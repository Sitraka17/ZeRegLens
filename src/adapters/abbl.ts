/**
 * abbl.lu adapter (Luxembourg Bankers' Association).
 *
 * The site never publishes legal text as HTML: there are no articles, recitals or annexes on this
 * domain, so every document is a `landing` page made of heading sections:
 * - publication pages (`/publications/<slug>/`): title, "Executive summary", one "Download PDF" link;
 * - news articles (`/<slug>/`) and topic pages: a hero lead, then blocks of text under `h2` headings.
 * Listings are rendered client-side (Vue + Algolia) and are reported as `listing`, never parsed.
 *
 * Tailwind utility classes change with every theme build. Only the stable hooks documented in
 * tests/fixtures/abbl/NOTES.md are used: body classes, main#main, data-summary-*, a.download-publication.
 */
import { emptyDocument, type Article, type Attachment, type DocNotice, type RegDocument } from '@/core/model';
import {
  absoluteUrl,
  blockText,
  childElements,
  cleanText,
  declaredLanguage,
  inlineText,
  isPdfDocument,
  isPdfUrl,
  normalizeLanguage,
  pageUrl,
} from './dom-utils';
import { parseHeadingSections } from './generic';
import type { ElementSink, SiteAdapter } from './types';

const HOSTS = ['www.abbl.lu'] as const;

/** First path segments that are never a news slug: post type archives, legal pages, WordPress internals. */
const RESERVED_ROOT = new Set([
  'publications',
  'professionals',
  'consumers',
  'hot-topics',
  'events',
  'topics',
  'people',
  'privacy-policy',
  'legal-notice',
  'cookie-policy',
  'app',
  'wp',
  'wp-admin',
  'wp-json',
  'feed',
]);

/** Sections of the site whose second segment is a listing (`publications`, `news`) or a topic page. */
const AUDIENCE_ROOTS = new Set(['professionals', 'consumers']);

const LISTING_BODY_CLASSES = [
  'home',
  'page-template-template-publications-index',
  'page-template-template-news-index',
] as const;
const LISTING_MOUNTS = '#publications-search-mount, #news-search-mount';

/** The only real document link of a publication page. Header links also point to membernet: never match the host. */
const DOWNLOAD_LINK = 'a.download-publication, a[href*="/newDocRequest/"]';
/** "More on this topic" carousels live inside main#main and link to other documents. */
const RELATED_SLIDERS = '#home-publications-slider, #home-news-slider';
/**
 * Navigation inside the body blocks: theme buttons ("See more"), and everything but the h3 title in a
 * related publication card (links, category and members badges).
 */
const BODY_NOISE = 'a.cta_element, article a, article span[aria-label]';

const PUBLISHED_ON = /^Published on \d{1,2} [A-Za-z]+ \d{4}$/;
const INTRO_TITLE = 'Introduction';
const SECTION_SIGN = '\u00a7';

/**
 * URL shapes served by the adapter. A news article (`/<slug>/`) cannot be told from a root level
 * static page by its URL: parseDocument settles it on the body classes.
 */
export function isSupportedPath(pathname: string): boolean {
  if (/\.pdf$/i.test(pathname)) return true;
  const segments = pathname.split('/').filter((segment) => segment !== '');
  const first = segments[0]?.toLowerCase();
  if (first === undefined) return true; // home page, reported as a listing
  // Sitemaps, feeds and PHP entry points are files, not pages.
  if (segments.some((segment) => segment.includes('.'))) return false;
  if (segments.length === 1) return !RESERVED_ROOT.has(first);
  if (segments.length === 2) return first === 'publications' || AUDIENCE_ROOTS.has(first);
  return false;
}

/**
 * Charset on which the slug rule of the theme was verified (13 headings, see the notes): letters,
 * digits, spaces, plus the typographic apostrophe, colon and comma, which are dropped.
 */
const PREDICTABLE_HEADING = /^[A-Za-z0-9 \u2019:,]+$/;

/**
 * Id that the theme script gives to a section heading once it has run (`h2 > a[id]`).
 * Raw server HTML does not have it yet, and the content script may run first: predicting it keeps the
 * result identical before and after. Returns undefined as soon as the heading holds a character whose
 * handling was not observed, so a wrong fragment is never produced.
 */
export function predictHeadingAnchor(heading: string): string | undefined {
  const text = cleanText(heading);
  if (!PREDICTABLE_HEADING.test(text)) return undefined;
  const stripped = text
    .toLowerCase()
    .replace(/[\u2019:,]/g, '')
    .trim();
  if (stripped === '' || stripped.includes('  ')) return undefined;
  return stripped.replace(/ /g, '-');
}

const STOPWORDS = {
  en: new Set('the of and to in is for that with on this are as by its has have from will be which their'.split(' ')),
  fr: new Set(
    'le la les des du de et en un une est pour dans que qui par sur au aux ce cette ses son sont avec l d qu'.split(
      ' ',
    ),
  ),
  de: new Set(
    'der die das und den von zu mit ist auf dem ein eine im nicht sich werden wird sowie bei auch oder'.split(' '),
  ),
} as const;

type DetectedLanguage = keyof typeof STOPWORDS;

/**
 * Language of a text, from its function words. `<html lang>` is always en-US on this site, even when
 * the summary and the PDF are French or German, and the page exposes the document language nowhere.
 * Returns undefined when the evidence is thin or ambiguous.
 */
export function detectTextLanguage(text: string): DetectedLanguage | undefined {
  const scores: Record<DetectedLanguage, number> = { en: 0, fr: 0, de: 0 };
  const words = text
    .slice(0, 4000)
    .toLowerCase()
    .split(/[^a-z\u00e0-\u00ff]+/);
  for (const word of words) {
    if (STOPWORDS.en.has(word)) scores.en += 1;
    if (STOPWORDS.fr.has(word)) scores.fr += 1;
    if (STOPWORDS.de.has(word)) scores.de += 1;
  }
  const ranked = (Object.keys(scores) as DetectedLanguage[]).sort((a, b) => scores[b] - scores[a]);
  const best = ranked[0];
  const second = ranked[1];
  if (best === undefined || second === undefined) return undefined;
  return scores[best] >= 4 && scores[best] >= 1.5 * scores[second] ? best : undefined;
}

/**
 * Language suffix of a publication slug or title ("...-context-fr", "...-FR", "-eng").
 * A weak hint, good enough for the PDF and as a fallback for the document.
 */
export function languageSuffixHint(value: string): string | undefined {
  const match = /[-_](fr|eng?|de)\/?$/i.exec(value.trim());
  return match ? normalizeLanguage(match[1]) : undefined;
}

type AbblPageType = 'publication' | 'news' | 'page' | 'listing' | 'unknown';

function classify(dom: Document, main: Element | null): AbblPageType {
  const bodyClasses = dom.querySelector('body')?.classList;
  const has = (name: string): boolean => bodyClasses?.contains(name) ?? false;
  if (has('single-publication')) return 'publication';
  if (has('single-post')) return 'news';
  if (LISTING_BODY_CLASSES.some(has) || dom.querySelector(LISTING_MOUNTS)) return 'listing';
  if (!main) return 'unknown';
  // Secondary signals, in case the theme renames its body classes.
  if (main.querySelector('a.download-publication')) return 'publication';
  if (main.querySelector('[data-summary-content]')) {
    return dom.querySelector('meta[property="article:published_time"]') ? 'news' : 'page';
  }
  return 'unknown';
}

/** The h1 is the title. `<title>` and og:title carry a custom SEO phrase on some pages: last resort only. */
function readTitle(dom: Document, main: Element | null): string {
  const heading = inlineText(main?.querySelector('h1') ?? dom.querySelector('h1'));
  if (heading) return heading;
  const meta = cleanText(dom.querySelector('meta[property="og:title"]')?.getAttribute('content'));
  return (meta || cleanText(dom.title)).replace(/\s*\|\s*ABBL.*$/, '');
}

/** Canonical URL declared by the page, when it stays on this site. A stable id despite tracking parameters. */
function canonicalUrl(dom: Document, base: URL): string | undefined {
  const href = absoluteUrl(dom.querySelector('link[rel="canonical"]')?.getAttribute('href'), base);
  if (!href) return undefined;
  const url = new URL(href);
  if (!(HOSTS as readonly string[]).includes(url.hostname)) return undefined;
  url.hash = '';
  return url.href;
}

/** Last path segment, decoded when possible (a malformed escape must not abort the parse). */
function fileName(path: string): string {
  const last = path.split('/').pop() ?? path;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

interface Hero {
  membersOnly: boolean;
  /** Lead paragraphs: real text on news pages, an empty `p` on publication pages. */
  lead: string[];
  leadElement: Element | null;
}

function readHero(main: Element): Hero {
  // The hero is the direct child of main that holds the h1: the first one on every observed page.
  let hero: Element | null = main.querySelector('h1');
  while (hero && hero.parentElement !== main) hero = hero.parentElement;
  hero ??= main.firstElementChild;
  const result: Hero = { membersOnly: false, lead: [], leadElement: null };
  if (!hero) return result;
  // On a detail page the badge has no aria-label (cards have one): only its text identifies it.
  result.membersOnly = Array.from(hero.querySelectorAll('span')).some(
    (span) => cleanText(span.textContent).toLowerCase() === 'members only',
  );
  const richText = hero.querySelector('div.wysiwyg');
  if (!richText) return result;
  for (const paragraph of childElements(richText, 'p')) {
    const text = inlineText(paragraph);
    if (!text || PUBLISHED_ON.test(text)) continue;
    result.lead.push(text);
    result.leadElement ??= paragraph;
  }
  return result;
}

function makeSection(id: string, number: string, label: string, title: string, lines: string[]): Article {
  return {
    id,
    kind: 'section',
    number,
    label,
    ...(title ? { title } : {}),
    path: [],
    paragraphs: lines.map((text) => ({ text })),
    text: lines.join('\n\n'),
  };
}

/** The abstract heading: "Executive summary", or failing that the first h2 directly followed by rich text. */
function findSummaryHeading(main: Element): Element | null {
  let fallback: Element | null = null;
  for (const heading of Array.from(main.querySelectorAll('h2'))) {
    if (!heading.nextElementSibling?.matches('.wysiwyg')) continue;
    if (/^executive summary$/i.test(cleanText(heading.textContent))) return heading;
    fallback ??= heading;
  }
  return fallback;
}

function parseSummary(main: Element, sink: ElementSink): Article[] {
  const heading = findSummaryHeading(main);
  const body = heading?.nextElementSibling;
  if (!heading || !body) return [];
  const lines = blockText(body)
    .split('\n')
    .filter((line) => line !== '');
  if (lines.length === 0) return [];
  sink.set('sec-1', heading);
  return [makeSection('sec-1', '1', `${SECTION_SIGN} 1`, inlineText(heading), lines)];
}

function headingAnchor(heading: Element): string | undefined {
  // The theme injects an empty `a[id]` as first child of the h2: the id is not on the heading itself.
  const native = heading.getAttribute('id') ?? childElements(heading, 'a[id]')[0]?.getAttribute('id');
  if (native) return native;
  // Blocks flagged data-summary-ignore are skipped by the theme script: their heading never gets an id.
  if (heading.closest('[data-summary-ignore]')) return undefined;
  return predictHeadingAnchor(cleanText(heading.textContent));
}

/** Hero lead plus one section per `h2` of the body blocks. */
function parseBody(content: Element | null, hero: Hero, sink: ElementSink): Article[] {
  const parsed = content
    ? parseHeadingSections(content, { headingSelector: 'h2', exclude: BODY_NOISE, introTitle: INTRO_TITLE, sink })
    : [];

  // Text before the first h2 joins the hero lead. Editors often paste the lead again as first block.
  const bodyIntro = parsed[0]?.id === 'sec-intro' ? parsed.shift() : undefined;
  const seen = new Set<string>();
  const introLines: string[] = [];
  for (const line of [...hero.lead, ...(bodyIntro?.paragraphs.map((paragraph) => paragraph.text) ?? [])]) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    introLines.push(line);
  }

  const units: Article[] = [];
  if (introLines.length > 0) {
    units.push(makeSection('sec-intro', '0', SECTION_SIGN, INTRO_TITLE, introLines));
    const target = hero.leadElement ?? content?.firstElementChild ?? content;
    if (target) sink.set('sec-intro', target);
  }

  const usedAnchors = new Set<string>();
  for (const section of parsed) {
    const heading = sink.get(section.id);
    const anchor = heading ? headingAnchor(heading) : undefined;
    const lines = section.paragraphs.map((paragraph) => paragraph.text);
    const unit = makeSection(section.id, section.number, section.label, section.title ?? '', lines);
    // Two headings with the same text: what the theme does with the second id was not observed.
    if (anchor && !usedAnchors.has(anchor)) {
      usedAnchors.add(anchor);
      unit.anchor = anchor;
    }
    units.push(unit);
  }
  return units;
}

function collectAttachments(main: Element, base: URL, title: string, hero: Hero, language?: string): Attachment[] {
  const seen = new Set<string>();
  const attachments: Attachment[] = [];
  for (const link of Array.from(main.querySelectorAll('a[href]'))) {
    const url = absoluteUrl(link.getAttribute('href'), base);
    if (!url || seen.has(url)) continue;
    const isDownload = link.matches(DOWNLOAD_LINK);
    if (!isDownload && !isPdfUrl(url)) continue;
    if (link.closest(RELATED_SLIDERS)) continue;
    seen.add(url);
    // "Download PDF" says nothing in an export: name the document, and warn when a login is needed.
    const name = isDownload
      ? `${title || inlineText(link)}${hero.membersOnly ? ' (Members only)' : ''}`
      : inlineText(link) || fileName(url);
    attachments.push({ title: name, url, type: 'pdf', ...(isDownload && language ? { language } : {}) });
  }
  return attachments;
}

function parse(dom: Document, base: URL, sink?: ElementSink): RegDocument {
  const doc = emptyDocument({ source: 'abbl', url: base.href, language: declaredLanguage(dom) ?? 'en' });
  if (isPdfDocument(dom, base)) {
    return { ...doc, pageKind: 'pdf', title: fileName(base.pathname) };
  }

  const main = dom.querySelector('main#main') ?? dom.querySelector('main');
  const type = classify(dom, main);
  doc.id = canonicalUrl(dom, base) ?? doc.url;
  doc.title = readTitle(dom, main);
  if (type === 'listing') return { ...doc, pageKind: 'listing' };
  if (type === 'unknown' || !main) return doc;

  const hero = readHero(main);
  // Collected apart so that a failure half way never leaves a partial sink behind.
  const elements: ElementSink = new Map();
  const notices: DocNotice[] = ['landing-page'];

  if (type === 'publication') {
    const hint = languageSuffixHint(base.pathname) ?? languageSuffixHint(doc.id) ?? languageSuffixHint(doc.title);
    doc.docType = 'publication';
    doc.articles = parseSummary(main, elements);
    doc.attachments = collectAttachments(main, base, doc.title, hero, hint);
    doc.language = detectTextLanguage(doc.articles.map((unit) => unit.text).join(' ')) ?? hint ?? doc.language;
    if (doc.articles.length === 0 || doc.attachments.length === 0) notices.push('partial');
  } else {
    doc.docType = 'other';
    const content = main.querySelector('[data-summary-content]');
    doc.articles = parseBody(content, hero, elements);
    doc.attachments = collectAttachments(main, base, doc.title, hero);
    doc.language = detectTextLanguage(doc.articles.map((unit) => unit.text).join(' ')) ?? doc.language;
    // A short post without any h2 is complete; a post without its body container is not.
    if (!content || doc.articles.length === 0) notices.push('partial');
  }

  doc.pageKind = 'landing';
  doc.notices = notices;
  // No division exists above the sections: every unit hangs from the root.
  doc.rootArticleIds = doc.articles.map((unit) => unit.id);
  if (sink) for (const [id, element] of elements) sink.set(id, element);
  return doc;
}

export const abblAdapter: SiteAdapter = {
  id: 'abbl',
  hosts: HOSTS,

  matches(url: URL): boolean {
    return (
      url.protocol === 'https:' && (HOSTS as readonly string[]).includes(url.hostname) && isSupportedPath(url.pathname)
    );
  },

  parseDocument(dom, context) {
    let url = 'https://invalid.invalid/';
    try {
      const base = pageUrl(dom, context);
      url = base.href;
      return parse(dom, base, context?.sink);
    } catch {
      return emptyDocument({ source: 'abbl', url });
    }
  },
};
