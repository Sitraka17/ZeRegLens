/**
 * bis.org adapter. The site was relaunched on Drupal: every legacy URL (`/publ/bcbs239.htm`,
 * `/bcbs/publ/d516.htm`, `/basel_framework/...`) redirects to the shapes handled here, so a content
 * script only ever sees the new templates. DOM ground truth: tests/fixtures/bis/NOTES.md.
 *
 * Two document families:
 * - Basel Framework chapters, and the "all chapters" view of a standard: server-rendered normative text.
 *   The numbered paragraph ("10.1") is the unit, the unnumbered h4 headings form the outline.
 * - BCBS and CPMI publication pages (BCBS 239 among them): landing pages. The normative text only exists
 *   as PDF; the page gives the title, some metadata, an abstract and the PDF links.
 */
import {
  absoluteUrl,
  childElements,
  cleanText,
  collectPdfLinks,
  declaredLanguage,
  inlineText,
  isPdfDocument,
  isPdfUrl,
  pageUrl,
} from '@/adapters/dom-utils';
import { parseHeadingSections } from '@/adapters/generic';
import type { ElementSink, ParseContext, SiteAdapter } from '@/adapters/types';
import { emptyDocument, type Article, type DocType, type OutlineNode, type RegDocument } from '@/core/model';

const HOSTS: readonly string[] = ['www.bis.org'];

/** Chapters, the all-chapters view and the chapter listing of a standard all live under this prefix. */
const FRAMEWORK_PREFIX = '/committees/bcbs/basel-framework/standard/';
/** One segment only: `/publications/research/...` and friends are section pages. CPMI slugs carry no date. */
const PUBLICATION_PATH = /^\/publications\/[^/]+\/?$/;
const SITE_SUFFIX = /\s*\|\s*Bank for International Settlements\s*$/i;

/** Title given to the abstract of a publication page, which the site prints without a heading. */
const ABSTRACT_TITLE = 'Summary';
/** Formulas are external SVG images without alt text: the reader is told that something was there. */
const FORMULA_PLACEHOLDER = '[formula]';

/**
 * Footnote and FAQ machinery inside a paragraph body: the collapsed block that holds their text,
 * and the citation markers ("1", "FAQ2") with their separators.
 */
const BODY_NOISE =
  'details.footnote-details-list, table.footnote-list, .footnote__citations-wrapper, a.footnote-link, .footnote__citation-separator';

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'BUTTON', 'SELECT']);
const BLOCK_TAGS = new Set([
  'BLOCKQUOTE',
  'DD',
  'DETAILS',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HR',
  'LI',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
]);

interface KnownPublication {
  title: RegExp;
  /** Slug of the final document, for pages whose title was edited. Anchored: progress reports end alike. */
  slug?: RegExp;
  shortTitle: string;
  docType?: DocType;
}

/** Publications that practitioners call by another name than their title. */
const KNOWN_PUBLICATIONS: readonly KnownPublication[] = [
  {
    title: /^principles for effective risk data aggregation and risk reporting$/i,
    slug: /^(?:\d{6}-)?guidelines-principles-effective-risk-data-aggregation-and-risk-reporting$/,
    shortTitle: 'BCBS 239',
  },
  // Published in a numbered paper series, but the PFMI are the international standard for FMIs.
  { title: /^principles for financial market infrastructures$/i, shortTitle: 'PFMI', docType: 'standard' },
  { title: /^core principles for effective banking supervision$/i, shortTitle: 'BCP' },
];

/**
 * Label of a list item. The theme prints them with CSS counters, so they are absent from the DOM:
 * first level "(1)", second level "(a)", deeper levels "(i)".
 */
export function pointLabel(depth: number, index: number): string {
  if (depth <= 0) return `(${index})`;
  return `(${depth === 1 ? alphaNumeral(index) : romanNumeral(index)})`;
}

/** 1 gives "a", 26 gives "z", 27 gives "aa" (what CSS lower-alpha does). */
function alphaNumeral(index: number): string {
  let rest = Math.max(1, Math.floor(index));
  let result = '';
  while (rest > 0) {
    rest -= 1;
    result = String.fromCharCode(97 + (rest % 26)) + result;
    rest = Math.floor(rest / 26);
  }
  return result;
}

function romanNumeral(index: number): string {
  const steps: readonly (readonly [number, string])[] = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let rest = Math.max(1, Math.floor(index));
  let result = '';
  for (const [value, numeral] of steps) {
    while (rest >= value) {
      result += numeral;
      rest -= value;
    }
  }
  return result;
}

/**
 * Third-level points are sometimes typed by hand: an attribute-less DIV holding two DIVs,
 * the literal label "(i)" and the content. Returns both, or undefined for any other element.
 */
function literalPoint(element: Element): { label: string; content: Element } | undefined {
  if (element.tagName.toUpperCase() !== 'DIV' || element.attributes.length > 0) return undefined;
  const [first, second, ...others] = Array.from(element.children);
  if (!first || !second || others.length > 0) return undefined;
  if (first.tagName.toUpperCase() !== 'DIV' || second.tagName.toUpperCase() !== 'DIV') return undefined;
  if (first.children.length > 0) return undefined;
  const label = cleanText(first.textContent);
  return /^\(?[a-z0-9]{1,5}\)$/i.test(label) ? { label, content: second } : undefined;
}

/**
 * One line for a table cell. Cells often stack short items in separate `p` ("Hardware", "Software"):
 * a semicolon keeps them apart, unless the previous line already ends with punctuation.
 */
function joinCellLines(lines: string[]): string {
  return lines.reduce((text, line) => (text === '' ? line : `${text}${/[.,;:!?]$/.test(text) ? '' : ';'} ${line}`), '');
}

/** Rows of a table in document order, its caption first. Walks children: cells may hold other tables. */
function tableRows(table: Element): Element[] {
  const rows: Element[] = [];
  for (const child of Array.from(table.children)) {
    const tag = child.tagName.toUpperCase();
    if (tag === 'TR' || tag === 'CAPTION') rows.push(child);
    else if (tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT') rows.push(...childElements(child, 'tr'));
  }
  return rows;
}

/**
 * Plain text of a piece of Basel Framework content, one line per block: list items get the label the
 * theme draws with CSS, table rows become one line with " | " between cells (empty spacer rows vanish),
 * footnote and FAQ markers are left out. Read-only.
 */
export function renderLines(root: Element): string[] {
  const lines: string[] = [];
  let current = '';
  let label = '';

  const flush = (): void => {
    const line = cleanText(current);
    current = '';
    if (!line) return;
    lines.push(label ? `${label} ${line}` : line);
    label = '';
  };
  /** A label waits for the first line of its item: "(1)" then "(a)" on an item that opens with a sub-list. */
  const openItem = (itemLabel: string, content: Element, depth: number): void => {
    flush();
    label = label ? `${label} ${itemLabel}` : itemLabel;
    for (const child of Array.from(content.childNodes)) walk(child, depth);
    flush();
    label = '';
  };
  const walkList = (list: Element, depth: number): void => {
    const ordered = list.tagName.toUpperCase() === 'OL';
    let index = 0;
    for (const item of Array.from(list.children)) {
      if (item.tagName.toUpperCase() !== 'LI') {
        walk(item, depth);
        continue;
      }
      index += 1;
      // Only OL ancestors count: the CSS counters are reset by `ol`, a `ul` in between changes nothing.
      openItem(ordered ? pointLabel(depth, index) : '-', item, ordered ? depth + 1 : depth);
    }
  };
  const walkTable = (table: Element): void => {
    flush();
    for (const row of tableRows(table)) {
      const cells = (row.tagName.toUpperCase() === 'CAPTION' ? [row] : childElements(row, 'td, th'))
        .map((cell) => joinCellLines(renderLines(cell)))
        .filter((cell) => cell !== '');
      if (cells.length > 0) current = cells.join(' | ');
      flush();
    }
  };
  const walk = (node: Node, depth: number): void => {
    if (node.nodeType === 3) {
      current += node.nodeValue ?? '';
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.tagName.toUpperCase();
    if (SKIPPED_TAGS.has(tag) || element.matches(BODY_NOISE)) return;
    if (tag === 'OL' || tag === 'UL') {
      flush();
      walkList(element, depth);
      return;
    }
    if (tag === 'TABLE') {
      walkTable(element);
      return;
    }
    if (tag === 'BR') {
      flush();
      return;
    }
    if (tag === 'IMG') {
      const alt = cleanText(element.getAttribute('alt'));
      if (alt || element.matches('.bcbsformula, .bcbsformula img')) current += ` ${alt || FORMULA_PLACEHOLDER} `;
      return;
    }
    const point = literalPoint(element);
    if (point) {
      openItem(point.label, point.content, depth);
      return;
    }
    const block = BLOCK_TAGS.has(tag);
    if (block) flush();
    for (const child of Array.from(element.childNodes)) walk(child, depth);
    if (block) flush();
  };

  walk(root, 0);
  flush();
  return lines;
}

/**
 * Splits a `.paragraph-body` into its prose blocks, each one a list of lines. A list, a hand-typed point
 * or a formula belongs to the sentence that introduces it, so it joins the previous block.
 */
export function paragraphBlocks(body: Element): string[][] {
  const blocks: string[][] = [];
  const visit = (container: Element): void => {
    for (const node of Array.from(container.childNodes)) {
      if (node.nodeType === 3) {
        const stray = cleanText(node.nodeValue);
        if (stray) blocks.push([stray]);
        continue;
      }
      if (node.nodeType !== 1) continue;
      const element = node as Element;
      const tag = element.tagName.toUpperCase();
      const point = literalPoint(element);
      // Attribute-less DIVs only group formulas or a table: look through them.
      if (tag === 'DIV' && !point && element.attributes.length === 0) {
        visit(element);
        continue;
      }
      const lines = renderLines(element);
      if (lines.length === 0) continue;
      const continuation =
        tag === 'OL' || tag === 'UL' || point !== undefined || lines.every((line) => line === FORMULA_PLACEHOLDER);
      const previous = blocks.at(-1);
      if (continuation && previous) previous.push(...lines);
      else blocks.push(lines);
    }
  };
  visit(body);
  return blocks;
}

/**
 * Sidebar of a publication page: each `h6` heading is followed by its value, plain text ("Guidelines")
 * or one badge per value (Sources, Topics). Keys are lower case: "series", "date published".
 */
export function readSidebar(root: ParentNode): Map<string, string[]> {
  const fields = new Map<string, string[]>();
  // Scoped to the first sidebar of the container: the class is reused by unrelated columns elsewhere.
  const sidebar = root.querySelector('.publication-sidebar');
  if (!sidebar) return fields;
  for (const heading of Array.from(sidebar.querySelectorAll('.publication-sidebar__heading'))) {
    const name = inlineText(heading).toLowerCase();
    const holder = heading.nextElementSibling;
    if (!name || !holder || holder.matches('.publication-sidebar__heading')) continue;
    const badges = childElements(holder, '.badge')
      .map((badge) => inlineText(badge))
      .filter((value) => value !== '');
    const values = badges.length > 0 ? badges : [inlineText(holder)].filter((value) => value !== '');
    if (values.length > 0) fields.set(name, values);
  }
  return fields;
}

function headTitle(dom: Document): string {
  return cleanText(dom.querySelector('title')?.textContent).replace(SITE_SUFFIX, '');
}

function hasClass(element: Element | null, name: string): boolean {
  return element?.classList.contains(name) ?? false;
}

function uniqueId(base: string, used: Set<string>): string {
  let id = base;
  for (let suffix = 2; used.has(id); suffix++) id = `${base}-${suffix}`;
  used.add(id);
  return id;
}

/** Last path segment, which for publications is the slug the series and the title are encoded in. */
function slugOf(url: URL): string {
  return url.pathname.replace(/\/+$/, '').split('/').pop() ?? '';
}

function knownPublication(title: string, slug: string, series: string): KnownPublication | undefined {
  // The consultative version of a text is published under the very same title: it is not "BCBS 239".
  if (/consult/i.test(series) || /(?:^|-)consult/.test(slug)) return undefined;
  return KNOWN_PUBLICATIONS.find((known) => known.title.test(title) || known.slug?.test(slug) === true);
}

function publicationDocType(series: string, slug: string, known: KnownPublication | undefined): DocType {
  if (known?.docType) return known.docType;
  const normative = /\b(?:standards?|guidelines?)\b/i.test(series) || /^\d{6}-(?:standards?|guidelines?)-/.test(slug);
  return normative ? 'standard' : 'publication';
}

/** Cards of the "Additional files" section (cover note, assessment methodology...). Comment letters are not ours. */
function additionalFiles(main: Element, base: URL, doc: RegDocument): void {
  const seen = new Set(doc.attachments.map((attachment) => attachment.url));
  for (const heading of Array.from(main.querySelectorAll('h2'))) {
    if (!/^additional files$/i.test(inlineText(heading))) continue;
    const section = heading.closest('section');
    if (!section) continue;
    // Count cards, not anchors: invalid nested anchors in the source are split by the HTML parser.
    for (const card of Array.from(section.querySelectorAll('.card-wrapper'))) {
      const url = absoluteUrl(card.querySelector('a[href]')?.getAttribute('href'), base);
      if (!url || !isPdfUrl(url) || seen.has(url)) continue;
      seen.add(url);
      const title = inlineText(card.querySelector('.card-heading')) || decodeURIComponent(url.split('/').pop() ?? url);
      doc.attachments.push({ title, url, type: 'pdf' });
    }
  }
}

function parsePublication(dom: Document, doc: RegDocument, base: URL, sink: ElementSink | undefined): void {
  const main = dom.querySelector('article[about]') ?? dom.querySelector('.block--system-main .block__content');
  doc.pageKind = 'landing';
  doc.notices.push('landing-page');
  doc.title =
    inlineText(main?.querySelector('h1.hero-publication__heading')) ||
    cleanText(dom.querySelector('meta[name="citation_title"]')?.getAttribute('content')) ||
    headTitle(dom);

  const series = (main ? readSidebar(main) : new Map<string, string[]>()).get('series')?.[0] ?? '';
  const slug = slugOf(base);
  const known = knownPublication(doc.title, slug, series);
  doc.docType = publicationDocType(series, slug, known);
  if (known) doc.shortTitle = known.shortTitle;
  if (!main) return;

  // The abstract is the only prose of the page: the principles themselves are in the PDF.
  const abstract = main.querySelector('.text__component');
  if (abstract) {
    for (const unit of parseHeadingSections(abstract, { introTitle: ABSTRACT_TITLE, ...(sink ? { sink } : {}) })) {
      // The model wants a blank line between paragraphs; the generic parser joins them with a line break.
      doc.articles.push({ ...unit, text: unit.paragraphs.map((paragraph) => paragraph.text).join('\n\n') });
      doc.rootArticleIds.push(unit.id);
      if (sink && !sink.has(unit.id)) sink.set(unit.id, abstract);
    }
  }

  // The main PDF is linked twice (hero and body). `article a[href$=".pdf"]` would also bring comment letters.
  doc.attachments = collectPdfLinks(
    main,
    base,
    '.hero-publication__buttons a[href], .publication-body__buttons a[href]',
  );
  additionalFiles(main, base, doc);
}

interface ChapterScope {
  /** Outline node of the chapter in the all-chapters view, undefined on a chapter page. */
  chapter: OutlineNode | undefined;
  used: Set<string>;
  sink: ElementSink | undefined;
}

/** Units of one `.chapters-content` block, in document order. Returns false when something was not recognised. */
function parseChapterBlock(block: Element, doc: RegDocument, scope: ChapterScope): boolean {
  const { chapter, used, sink } = scope;
  const siblings = chapter ? chapter.children : doc.outline;
  const looseIds = chapter ? chapter.articleIds : doc.rootArticleIds;
  let heading: OutlineNode | undefined;
  let complete = true;

  // The id filter matters: an id-less `.framework-paragraph` is a plain layout wrapper on some pages.
  for (const unit of Array.from(block.querySelectorAll('.framework-paragraph[id]'))) {
    const nativeId = unit.getAttribute('id') ?? '';
    const body = childElements(unit, '.paragraph-body')[0];
    const numberElement = childElements(unit, 'h5')[0];

    if (body || (numberElement && !nativeId.startsWith('bf-header-'))) {
      const number = inlineText(numberElement) || nativeId;
      const id = uniqueId(`par-${number.toLowerCase().replace(/\s+/g, '-')}`, used);
      const paragraphs = (body ? paragraphBlocks(body) : []).map((lines) => ({ text: lines.join('\n') }));
      const article: Article = {
        id,
        kind: 'paragraph',
        number,
        label: number,
        path: [...(chapter ? [chapter.id] : []), ...(heading ? [heading.id] : [])],
        paragraphs,
        text: paragraphs.map((paragraph) => paragraph.text).join('\n\n'),
        ...(nativeId ? { anchor: nativeId } : {}),
      };
      doc.articles.push(article);
      (heading ? heading.articleIds : looseIds).push(id);
      sink?.set(id, unit);
      continue;
    }

    const label = inlineText(childElements(unit, 'h1, h2, h3, h4, h5, h6')[0]);
    if (!label) {
      complete = false;
      continue;
    }
    // Sequence numbers, not the native `bf-header-NNNNN` ids: those change with every version of a chapter.
    const id = uniqueId(`${chapter ? `${chapter.id}.` : ''}hdg-${siblings.length + 1}`, used);
    heading = { id, kind: 'heading', label, ...(nativeId ? { anchor: nativeId } : {}), children: [], articleIds: [] };
    siblings.push(heading);
    sink?.set(id, unit);
  }
  return complete;
}

/** In the all-chapters view every chapter sits in `div#node-NNNNN` with a `.chapter-header` (code badge and title). */
function chapterNode(
  block: Element,
  used: Set<string>,
  sequence: number,
): { node: OutlineNode; element: Element } | undefined {
  const wrapper = block.parentElement;
  const header = wrapper ? childElements(wrapper, '.chapter-header')[0] : undefined;
  if (!wrapper || !header) return undefined;
  const label = inlineText(childElements(header, '.badge')[0]);
  const title = childElements(header, 'span:not(.badge)')
    .map((part) => inlineText(part))
    .filter((part) => part !== '')
    .join(' ');
  const number = /^[a-z]+\s*(\d+[a-z]?)$/i.exec(label)?.[1] ?? String(sequence);
  const anchor = wrapper.getAttribute('id');
  const node: OutlineNode = {
    id: uniqueId(`cpt-${number}`, used),
    kind: 'chapter',
    label: label || title || number,
    number,
    ...(label && title ? { title } : {}),
    ...(anchor ? { anchor } : {}),
    children: [],
    articleIds: [],
  };
  return { node, element: wrapper };
}

/** `.card-summary`: the chapter on a chapter page, the whole standard on the all-chapters and listing pages. */
function readCardSummary(dom: Document, doc: RegDocument, base: URL): void {
  const card = dom.querySelector('.card-summary');
  const code = inlineText(card?.querySelector('.card-summary__topics .badge'));
  // Not the h1: on framework pages it is the generic committee name.
  const name = inlineText(card?.querySelector('h3')) || headTitle(dom);
  doc.title = [code, name].filter((part) => part !== '').join(' ');
  if (code) doc.shortTitle = code;
  if (card) doc.attachments = collectPdfLinks(card, base, '.card-summary__buttons a[href]');
}

function parseFramework(
  dom: Document,
  doc: RegDocument,
  base: URL,
  blocks: Element[],
  sink: ElementSink | undefined,
): void {
  readCardSummary(dom, doc, base);
  doc.docType = 'standard';
  const used = new Set<string>();
  let complete = true;
  for (const [index, block] of blocks.entries()) {
    const chapter = chapterNode(block, used, index + 1);
    if (chapter) {
      doc.outline.push(chapter.node);
      sink?.set(chapter.node.id, chapter.element);
    }
    if (!parseChapterBlock(block, doc, { chapter: chapter?.node, used, sink })) complete = false;
  }
  doc.pageKind = doc.articles.length > 0 ? 'legal-text' : 'unknown';
  if (!complete || doc.articles.length === 0) doc.notices.push('partial');
}

function parsePage(dom: Document, doc: RegDocument, base: URL, sink: ElementSink | undefined): void {
  doc.language = declaredLanguage(dom) ?? 'en';
  if (isPdfDocument(dom, base)) {
    doc.pageKind = 'pdf';
    doc.title = headTitle(dom) || decodeURIComponent(slugOf(base));
    return;
  }

  // The URL is not enough: a standard listing and its all-chapters view only differ by the query string.
  const body = dom.querySelector('body');
  if (hasClass(body, 'node-type--publication') || dom.querySelector('h1.hero-publication__heading')) {
    parsePublication(dom, doc, base, sink);
    return;
  }
  const blocks = Array.from(dom.querySelectorAll('.chapters-content'));
  if (blocks.length > 0) {
    parseFramework(dom, doc, base, blocks, sink);
    return;
  }
  if (hasClass(body, 'path-taxonomy') || hasClass(body, 'node-type--page')) {
    doc.pageKind = 'listing';
    if (dom.querySelector('.card-summary')) readCardSummary(dom, doc, base);
  }
  doc.title ||= headTitle(dom) || inlineText(dom.querySelector('h1'));
}

export const bisAdapter: SiteAdapter = {
  id: 'bis',
  hosts: HOSTS,

  matches(url: URL): boolean {
    if (!HOSTS.includes(url.hostname)) return false;
    const path = url.pathname;
    if (/\.pdf$/i.test(path)) return false;
    return (path.startsWith(FRAMEWORK_PREFIX) && path.length > FRAMEWORK_PREFIX.length) || PUBLICATION_PATH.test(path);
  },

  parseDocument(dom: Document, context?: ParseContext): RegDocument {
    let url = 'https://invalid.invalid/';
    try {
      const base = pageUrl(dom, context);
      url = base.href;
      const doc = emptyDocument({ source: 'bis', url });
      parsePage(dom, doc, base, context?.sink);
      return doc;
    } catch {
      // Unexpected markup must never break the page: an unknown document simply keeps the panel quiet.
      return emptyDocument({ source: 'bis', url });
    }
  },
};
