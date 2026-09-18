/**
 * ENISA adapter (www.enisa.europa.eu: Drupal 10, theme `enisaweb`, English only).
 *
 * ENISA publishes no legal text in HTML: the reports live in PDFs. Every recognised page is
 * therefore a `landing` document made of heading sections (abstract or summary first, then the
 * editorial body, then the "Publication details" block) plus the downloadable files as attachments.
 * No articles, recitals, annexes or outline are ever produced.
 *
 * DOM ground truth: tests/fixtures/enisa/NOTES.md.
 */
import { emptyDocument, type Article, type Attachment, type RegDocument } from '@/core/model';
import {
  absoluteUrl,
  childElements,
  cleanText,
  declaredLanguage,
  firstMatch,
  inlineText,
  isPdfDocument,
  isPdfUrl,
  normalizeLanguage,
  pageUrl,
} from './dom-utils';
import { parseHeadingSections } from './generic';
import type { ElementSink, SiteAdapter } from './types';

const HOST = 'www.enisa.europa.eu';

/** Uploaded files (PDF, XLSX, ZIP, images) all live under this path. */
const FILES_PATH = '/sites/default/files/';

type ContentKind = 'publication' | 'topic' | 'news';

interface ContentPage {
  kind: ContentKind;
  /** Template wrapper of the content, inside the main block. */
  root: Element;
  /** Editorial text field. Absent on some publications. */
  body: Element | null;
}

/**
 * Left out of the text: media cards (with their screen-reader "Image" label, also the cover of a
 * topic), back links, the AddToAny widget (rewritten at runtime) and the metadata columns
 * (publication details are rebuilt apart because their markup glues labels and values together).
 * Kept short and tag-qualified on purpose: parseHeadingSections tests every element against it.
 */
const EXCLUDE: Record<ContentKind, string> = {
  publication:
    'article.media, p.btn-back, p.publish-date, p.key-search, div.shareLinks, div.publication-image, div.publication-metadata',
  news: 'article.media, p.btn-back, div.news-metadata',
  topic: 'article.media',
};

/**
 * Real headings. The CKEditor accordion (`dl.ckeditor-accordion`) is loaded site-wide but was never
 * captured: until it is, its terms and contents simply stay paragraphs of the current unit.
 */
const HEADINGS = 'h2, h3, h4';

/** Node pages use the first field name, taxonomy term pages the second. */
const BODY_FIELDS = ['.field--name-body', '.field--name-field-body'] as const;
const BODY_FIELD = BODY_FIELDS.join(', ');

/** Title of the unit that holds the text printed before the first heading. The site is English only. */
const INTRO_TITLE: Record<ContentKind, string> = { publication: 'Abstract', topic: 'Overview', news: 'News' };

/** Where a reader should land for the introduction unit, before falling back to the body field. */
const INTRO_TARGET: Record<ContentKind, string> = {
  publication: '.field--name-field-description',
  topic: '.quote-wrapper',
  news: '.quote-wrapper',
};

/** Listings whose body class was verified on the live site. */
const LISTING_BODY_CLASSES = ['path-publications', 'path-frontpage'] as const;

/** Home and section indexes. `/news`, `/events` and `/search` were not captured: the path is the only signal. */
const LISTING_PATH = /^\/(?:publications|news|events|topics|search)?\/?$/;

/**
 * Pseudo headings are addressed by position (see pseudoHeadingSelectors), which costs one scan of the
 * siblings per paragraph and per selector. Real bodies have about ten children; beyond these sizes
 * bold paragraphs simply stay plain text, so that a huge page still parses in linear time.
 */
const MAX_FIELD_CHILDREN = 300;
const MAX_PSEUDO_HEADINGS = 25;

/** Link texts that say nothing about the file they point at. */
const VAGUE_LINK_TEXT = /^(?:here|download|link|click here|this link|pdf)?$/i;

/**
 * ENISA editors write headings as a paragraph holding nothing but bold text (news bodies have no
 * real heading element). A bold sentence ending with a full stop is emphasis, not a heading.
 */
export function isPseudoHeading(element: Element): boolean {
  if (element.tagName.toUpperCase() !== 'P' || element.children.length !== 1) return false;
  const only = element.children[0];
  if (!only || !/^(?:STRONG|B)$/i.test(only.tagName)) return false;
  const text = cleanText(element.textContent);
  return text !== '' && text.length <= 120 && text === cleanText(only.textContent) && !/[.,;]$/.test(text);
}

/**
 * Selectors pointing at the pseudo headings of a body field. parseHeadingSections takes a selector
 * and the page must not be modified, so the paragraphs are addressed by their position.
 */
function pseudoHeadingSelectors(field: Element | null): string[] {
  if (!field) return [];
  const fieldSelector = BODY_FIELDS.find((selector) => field.matches(selector));
  const children = childElements(field);
  if (!fieldSelector || children.length > MAX_FIELD_CHILDREN) return [];
  const selectors: string[] = [];
  children.forEach((child, index) => {
    if (isPseudoHeading(child)) selectors.push(`${fieldSelector} > p:nth-child(${index + 1})`);
  });
  return selectors.length <= MAX_PSEUDO_HEADINGS ? selectors : [];
}

/**
 * Template blocks sit in the first levels of their wrapper. A subtree query walks the whole body text
 * on every miss, so look level by level instead, and never inside a text field.
 */
function findBlock(root: Element, selector: string, maxDepth = 4): Element | null {
  let level: Element[] = [root];
  for (let depth = 0; depth < maxDepth && level.length > 0; depth++) {
    const next: Element[] = [];
    for (const parent of level) {
      if (parent !== root && parent.classList.contains('text-formatted')) continue;
      for (const child of childElements(parent)) {
        if (child.matches(selector)) return child;
        next.push(child);
      }
    }
    level = next;
  }
  return null;
}

const WRAPPERS: readonly (readonly [ContentKind, string])[] = [
  ['publication', 'article.node--type-publications'],
  ['news', 'article.node-news-content'],
  ['topic', 'div.node-topic-content'],
];

/** The page type is decided from the template wrapper inside the main block, never from the URL. */
function detectContent(content: Element | null): ContentPage | undefined {
  if (!content) return undefined;
  let kind: ContentKind = 'topic';
  let root: Element | null = null;
  for (const [candidate, selector] of WRAPPERS) {
    root = childElements(content, selector)[0] ?? null;
    if (root) {
      kind = candidate;
      break;
    }
  }
  // Top-level topics are taxonomy terms rendered through a view: the wrapper sits four levels down.
  root ??= findBlock(content, '.taxonomy-term.vocabulary-topics');
  if (!root) return undefined;
  return { kind, root, body: findBlock(root, BODY_FIELD) ?? firstMatch(root, BODY_FIELDS) };
}

function isListing(dom: Document, url: URL, content: Element | null): boolean {
  const body = dom.querySelector('body');
  if (body && LISTING_BODY_CLASSES.some((name) => body.classList.contains(name))) return true;
  const titleBlock = dom.getElementById('block-enisaweb-page-title');
  // Views such as /publications are rendered straight into the page template, without the main block.
  if (titleBlock && !content) return true;
  return (titleBlock !== null || content !== null) && LISTING_PATH.test(url.pathname);
}

/** The h1 is the only trustworthy title: the breadcrumb is Title Cased and the meta tags are site-wide. */
function pageTitle(dom: Document): string {
  const heading = dom.querySelector('#block-enisaweb-page-title h1') ?? dom.querySelector('h1');
  return inlineText(heading) || cleanText(dom.title).replace(/\s*\|\s*ENISA$/i, '');
}

/** Node pages declare a canonical URL, which survives the legacy aliases that redirect to them. */
function canonicalUrl(dom: Document, url: URL): string {
  const canonical = absoluteUrl(dom.querySelector('link[rel="canonical"]')?.getAttribute('href'), url);
  if (canonical && new URL(canonical).hostname === HOST) return canonical.replace(/#.*$/, '');
  return url.href;
}

function fileName(url: string): string {
  const last = url.split(/[?#]/)[0]?.split('/').pop() ?? url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

interface FileCollector {
  /** Adds the target of `link` when it is a PDF or an uploaded file. The first title wins. */
  add(link: Element, title: (link: Element) => string, language?: string): void;
  /** Files that editors link from the text: mapping tables (.xlsx), bundles (.zip), extra PDFs. */
  addLinksOf(field: Element | null): void;
  list(): Attachment[];
}

/** Collects downloadable files, deduplicated by resolved URL (the primary PDF is linked three times). */
function createFileCollector(base: URL): FileCollector {
  const byUrl = new Map<string, Attachment>();
  const add: FileCollector['add'] = (link, title, language) => {
    const url = absoluteUrl(link.getAttribute('href'), base);
    if (!url || byUrl.has(url)) return;
    const pdf = isPdfUrl(url);
    if (!pdf && !new URL(url).pathname.includes(FILES_PATH)) return;
    const text = title(link);
    byUrl.set(url, {
      title: VAGUE_LINK_TEXT.test(text) ? fileName(url) : text,
      url,
      type: pdf ? 'pdf' : 'other',
      ...(language ? { language } : {}),
    });
  };
  return {
    add,
    addLinksOf(field) {
      if (!field) return;
      // Far cheaper than a selector query on a long body; links without href resolve to nothing.
      for (const link of Array.from(field.getElementsByTagName('a'))) add(link, inlineText);
    },
    list: () => Array.from(byUrl.values()),
  };
}

/** Primary PDF first, then the language versions in page order, companion files, files linked from the text. */
function publicationAttachments(page: ContentPage, base: URL, title: string): Attachment[] {
  const { root } = page;
  const files = createFileCollector(base);
  // Link text is the upper-case EU language code ("FR"), which is also the ISO 639-1 code.
  const metadata = findBlock(root, '.publication-metadata');
  const versions = Array.from(metadata?.querySelectorAll('li.lang span.text a') ?? []).map((link) => ({
    link,
    url: absoluteUrl(link.getAttribute('href'), base),
    code: inlineText(link),
  }));
  // "Download" and "FR" are poor titles: name the files after the publication.
  const versionTitle = (code: string | undefined): string =>
    versions.length > 1 && code ? `${title} (${code.toUpperCase()})` : title;

  const primary = findBlock(root, 'p.btn-download-file')?.querySelector('a');
  if (primary) {
    const primaryUrl = absoluteUrl(primary.getAttribute('href'), base);
    const version = versions.find((item) => item.url !== undefined && item.url === primaryUrl);
    files.add(primary, () => versionTitle(version?.code), normalizeLanguage(version?.code));
  }
  for (const version of versions) {
    files.add(version.link, () => versionTitle(version.code), normalizeLanguage(version.code));
  }
  const materials = findBlock(root, '.additional-materials');
  for (const link of Array.from(materials?.querySelectorAll('ul.additional-files > li > a') ?? [])) {
    // The label ends with the MIME type: "Booklet.pdf (application/pdf)".
    files.add(link, () => inlineText(link).replace(/\s*\([a-z]+\/[\w.+-]+\)$/i, ''));
  }
  files.addLinksOf(findBlock(root, '.field--name-field-description'));
  files.addLinksOf(page.body);
  return files.list();
}

/**
 * "Publication details" as a unit: the model has no metadata field, and the date, type, audience and
 * languages matter to a compliance officer. Built by hand because the template prints
 * `<span>label</span><span>value</span>` without any white space in between.
 */
function publicationDetails(root: Element, sequence: number, sink: ElementSink): Article | undefined {
  const lines: string[] = [];
  const date = findBlock(root, 'p.publish-date');
  if (date) {
    const label = inlineText(date.querySelector('.label-detail')).replace(/\s*:$/, '');
    const value = inlineText(date.querySelector('.date'));
    if (value) lines.push(label ? `${label}: ${value}` : value);
  }

  const metadata = findBlock(root, '.publication-metadata');
  const list = metadata?.querySelector('ul.publication-metadata-detail') ?? null;
  for (const item of list ? childElements(list, 'li') : []) {
    const label = inlineText(childElements(item, 'span.label-detail')[0]);
    // One span.text per value; topics are a nested list instead.
    const values = [
      ...childElements(item, 'span.text'),
      ...childElements(item, 'ul').flatMap((nested) => childElements(nested, 'li')),
    ]
      .map((value) => inlineText(value))
      .filter((value) => value !== '');
    if (label && values.length > 0) lines.push(`${label}: ${values.join(', ')}`);
  }
  if (lines.length === 0) return undefined;

  const heading = metadata?.querySelector('h2.publication-detail') ?? null;
  const id = `sec-${sequence}`;
  sink.set(id, heading ?? list ?? date ?? root);
  return {
    id,
    kind: 'section',
    number: String(sequence),
    label: `\u00a7 ${sequence}`,
    title: inlineText(heading) || 'Publication details',
    path: [],
    paragraphs: lines.map((text) => ({ text })),
    text: lines.join('\n\n'),
  };
}

function parseContent(page: ContentPage, sink: ElementSink): Article[] {
  const { kind, root, body } = page;
  const units = parseHeadingSections(root, {
    headingSelector: [HEADINGS, ...pseudoHeadingSelectors(body)].join(', '),
    exclude: EXCLUDE[kind],
    introTitle: INTRO_TITLE[kind],
    sink,
  }).map((unit) => ({
    ...unit,
    // The model wants paragraphs separated by a blank line.
    text: unit.paragraphs.map((paragraph) => paragraph.text).join('\n\n'),
  }));

  // parseHeadingSections only reports headings: point the introduction at the abstract or the summary.
  if (units[0]?.id === 'sec-intro') sink.set('sec-intro', findBlock(root, INTRO_TARGET[kind]) ?? body ?? root);

  if (kind === 'publication') {
    const headed = units.filter((unit) => unit.id !== 'sec-intro').length;
    const details = publicationDetails(root, headed + 1, sink);
    if (details) units.push(details);
  }
  return units;
}

function parse(dom: Document, url: URL, sink: ElementSink): RegDocument {
  if (isPdfDocument(dom, url)) {
    return emptyDocument({
      source: 'enisa',
      url: url.href,
      pageKind: 'pdf',
      title: cleanText(dom.title) || fileName(url.href),
    });
  }

  const content = dom.getElementById('block-enisaweb-content');
  const base = {
    source: 'enisa' as const,
    url: url.href,
    id: canonicalUrl(dom, url),
    title: pageTitle(dom),
    language: declaredLanguage(dom) ?? 'en',
  };

  const page = detectContent(content);
  if (!page) return emptyDocument({ ...base, pageKind: isListing(dom, url, content) ? 'listing' : 'unknown' });

  const articles = parseContent(page, sink);
  let attachments: Attachment[];
  if (page.kind === 'publication') {
    attachments = publicationAttachments(page, url, base.title);
  } else {
    const files = createFileCollector(url);
    files.addLinksOf(page.body);
    attachments = files.list();
  }

  return emptyDocument({
    ...base,
    pageKind: 'landing',
    docType: page.kind === 'publication' ? 'publication' : 'other',
    articles,
    rootArticleIds: articles.map((unit) => unit.id),
    attachments,
    notices: articles.length > 0 ? ['landing-page'] : ['landing-page', 'partial'],
  });
}

export const enisaAdapter: SiteAdapter = {
  id: 'enisa',
  hosts: [HOST],

  matches(url: URL): boolean {
    if (url.protocol !== 'https:' || url.hostname !== HOST) return false;
    // Uploaded files are binaries. Only a PDF opened in the tab is worth reporting (as `pdf`).
    return !url.pathname.startsWith('/sites/') || /\.pdf$/i.test(url.pathname);
  },

  parseDocument(dom, context) {
    let url: URL;
    try {
      url = pageUrl(dom, context);
    } catch {
      url = new URL('https://invalid.invalid/');
    }
    try {
      // Elements reach the caller's sink only when the whole parse succeeded.
      const sink: ElementSink = new Map();
      const parsed = parse(dom, url, sink);
      if (context?.sink) for (const [id, element] of sink) context.sink.set(id, element);
      return parsed;
    } catch {
      return emptyDocument({ source: 'enisa', url: url.href });
    }
  },
};
