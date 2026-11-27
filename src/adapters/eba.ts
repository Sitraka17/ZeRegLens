/**
 * EBA adapter: www.eba.europa.eu (Drupal 10, English only, fully server-rendered).
 *
 * The site never publishes legal text in HTML (ground truth: tests/fixtures/eba/NOTES.md):
 * - regulatory product pages (RTS, ITS, Guidelines) are landing pages built around PDF document cards;
 * - Interactive Single Rulebook (ISRB) pages give either the table of contents of a legal act, or the
 *   heading of ONE article with a deep link to EUR-Lex and the related RTS / ITS / GL / Q&A;
 * - Single Rulebook Q&A pages are the only ones with real prose (question, background, final answer).
 * Article and annex bodies therefore stay empty by construction: the adapter reports structure, titles,
 * page metadata and the links to where the text lives (PDF cards, EUR-Lex).
 */
import { emptyDocument } from '@/core/model';
import type {
  Annex,
  Article,
  Attachment,
  DocType,
  OutlineKind,
  OutlineNode,
  Paragraph,
  RegDocument,
} from '@/core/model';
import {
  absoluteUrl,
  blockText,
  childElements,
  cleanText,
  collectPdfLinks,
  declaredLanguage,
  firstMatch,
  inlineText,
  isPdfDocument,
  isPdfUrl,
  normalizeLanguage,
  pageUrl,
} from '@/adapters/dom-utils';
import { parseHeadingSections } from '@/adapters/generic';
import type { ElementSink, ParseContext, SiteAdapter } from '@/adapters/types';

const HOSTS: readonly string[] = ['www.eba.europa.eu'];

/** URL shapes documented in the notes. The page type itself is always decided from the DOM. */
const PATH_SHAPES: readonly RegExp[] = [
  /^\/activities\/single-rulebook\/regulatory-activities\/[^/]+/,
  /^\/legacy\/regulation-and-policy\/regulatory-activities\/[^/]+/,
  // Topic listings, the ISRB home, its search page and every ISRB node.
  /^\/regulation-and-policy(?:\/|$)/,
  /^\/single-rule-book-qa(?:\/|$)/,
  // Three generations of file paths coexist under /sites/default. Only PDFs open in a tab.
  /^\/sites\/default\/.+\.pdf$/i,
];

/** Breadcrumb panels pollute `main`: every query is scoped to the node or to the ISRB tree. */
const NODE_SELECTORS = ['main #block-eba-theme-content > article.node', 'main article.node'] as const;

const SITE_SUFFIX = /\s*\|\s*European Banking Authority\s*$/i;

const SECTION_SIGN = '\u00a7';

// ---------------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------------

export type IsrbLabelKind = Exclude<OutlineKind, 'heading'> | 'article' | 'annex';

export interface IsrbLabel {
  /** Undefined when the label does not start with one of the division words used by the ISRB. */
  kind?: IsrbLabelKind;
  /** Number as printed, inner spaces removed ("II", "ONE", "519e", "-1"). Empty when there is none. */
  number: string;
  /** Label without its heading, as printed: "CHAPTER II", "Article 519 e". */
  label: string;
  title?: string;
}

const LABEL_KINDS: Record<string, IsrbLabelKind> = {
  part: 'part',
  title: 'title',
  chapter: 'chapter',
  section: 'section',
  subsection: 'subsection',
  article: 'article',
  annex: 'annex',
};

const DIVISION_WORD = /^(PART|TITLE|CHAPTER|SUB-?\s?SECTION|SECTION|ARTICLE|ANNEX)\b\s*(.*)$/i;
const BARE_NUMBER = /^(?:\d+\s?[a-zA-Z]?|[IVXLC]+)$/;

/**
 * Reads one ISRB label, from the table of contents ("CHAPTER II: ICT risk management") or from the
 * breadcrumb of an article page ("CHAPTER II", "Section"). Tolerant on purpose, the data is dirty:
 * "Section: I", "Section I: Section I", "Article 519 e: Operational risk", "Sub-Section - 1: ...".
 */
export function parseIsrbLabel(value: string | null | undefined): IsrbLabel {
  const text = cleanText(value);
  const colon = text.indexOf(':');
  const head = cleanText(colon === -1 ? text : text.slice(0, colon));
  let rest = cleanText(colon === -1 ? '' : text.slice(colon + 1));
  const match = DIVISION_WORD.exec(head);
  const word = match?.[1];
  if (!word) return { number: '', label: text };

  const kind = LABEL_KINDS[word.toLowerCase().replace(/[^a-z]/g, '')];
  let printed = cleanText(match[2]);
  let label = head;
  if (printed === '' && BARE_NUMBER.test(rest)) {
    // "Section: I": the number was typed where the heading belongs.
    printed = rest;
    rest = '';
    label = `${word} ${printed}`;
  }
  const compact = printed.replace(/\s+/g, '');
  const number = kind === 'article' ? compact.toLowerCase() : compact;
  // "Section I: Section I" repeats the label instead of giving a heading.
  const title = rest !== '' && rest.toLowerCase() !== label.toLowerCase() ? rest : undefined;
  return { ...(kind ? { kind } : {}), number, label, ...(title ? { title } : {}) };
}

/** CELEX number carried by a EUR-Lex URL (`?uri=CELEX:32024R1774`), when there is one. */
export function celexFromUrl(href: string): string | undefined {
  try {
    const url = new URL(href);
    if (url.hostname !== 'eur-lex.europa.eu') return undefined;
    const value = (url.searchParams.get('uri') ?? '').replace(/^CELEX:/i, '');
    return /^[0-9A-Z]\d{4}[A-Z]{1,2}\d{4}[\w()-]*$/.test(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** RTS and ITS are technical standards. When a title names both kinds of product, the first one wins. */
export function productDocType(title: string): DocType | undefined {
  const positions = [title.search(/\btechnical standards?\b/i), title.search(/\b(?:RTS|ITS)\b/)].filter(
    (position) => position !== -1,
  );
  const standard = positions.length > 0 ? Math.min(...positions) : -1;
  const guidelines = title.search(/\bguidelines?\b/i);
  if (standard === -1 && guidelines === -1) return undefined;
  return guidelines === -1 || (standard !== -1 && standard < guidelines) ? 'technical-standard' : 'guidelines';
}

/** Type of a legal act, from the type letter of its CELEX number, else from the name the ISRB gives it. */
function actDocType(title: string, celex: string | undefined): DocType | undefined {
  const letter = celex ? /^[0-9A-Z]\d{4}([A-Z])/.exec(celex)?.[1] : undefined;
  if (letter === 'R') return 'regulation';
  if (letter === 'L') return 'directive';
  if (letter === 'D') return 'decision';
  if (/\bregulation\b/i.test(title)) return 'regulation';
  if (/\bdirective\b/i.test(title)) return 'directive';
  return undefined;
}

/** "Capital Requirements Regulation (CRR)" gives "CRR". */
function acronym(title: string): string | undefined {
  return /\(([A-Z][A-Za-z0-9]{1,9})\)\s*$/.exec(title)?.[1];
}

function fileName(url: string): string {
  const last = url.split(/[?#]/)[0]?.split('/').pop() ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** model.ts: the text of a unit is its paragraphs joined by a blank line. */
function joinParagraphs(paragraphs: readonly Paragraph[]): string {
  return paragraphs.map((paragraph) => paragraph.text).join('\n\n');
}

function uniqueId(id: string, used: Set<string>): string {
  let candidate = id;
  for (let copy = 2; used.has(candidate); copy++) candidate = `${id}_${copy}`;
  used.add(candidate);
  return candidate;
}

/** A unit for a block that has a heading but no number of its own, numbered like parseHeadingSections does. */
function sectionUnit(sequence: number, title: string, paragraphs: Paragraph[], anchor?: string | null): Article {
  return {
    id: `sec-${sequence}`,
    kind: 'section',
    number: String(sequence),
    label: `${SECTION_SIGN} ${sequence}`,
    ...(title ? { title } : {}),
    path: [],
    paragraphs,
    text: joinParagraphs(paragraphs),
    ...(anchor ? { anchor } : {}),
  };
}

function introUnit(title: string, paragraphs: Paragraph[]): Article {
  return {
    id: 'sec-intro',
    kind: 'section',
    number: '0',
    label: SECTION_SIGN,
    title,
    path: [],
    paragraphs,
    text: joinParagraphs(paragraphs),
  };
}

// ---------------------------------------------------------------------------------------------
// Shared DOM readers
// ---------------------------------------------------------------------------------------------

function pageTitle(dom: Document): string {
  const heading = inlineText(dom.querySelector('main h1.page-title'));
  if (heading) return heading;
  const fallback =
    cleanText(dom.title) || cleanText(dom.querySelector('meta[property="og:title"]')?.getAttribute('content'));
  return fallback.replace(SITE_SUFFIX, '');
}

interface Crumb {
  label: string;
  href: string | null;
  element: Element;
}

/** Breadcrumb levels. The label is the first child only: levels with a dropdown also hold a huge link panel. */
function breadcrumb(dom: Document): Crumb[] {
  const list = dom.querySelector('main nav.breadcrumb-sw ol.breadcrumb-sw__list');
  if (!list) return [];
  const crumbs: Crumb[] = [];
  for (const item of childElements(list, 'li')) {
    const first = item.firstElementChild;
    if (!first) continue;
    crumbs.push({ label: cleanText(first.textContent), href: first.getAttribute('href'), element: item });
  }
  return crumbs;
}

class AttachmentList {
  readonly items: Attachment[] = [];
  private readonly seen = new Set<string>();

  add(attachment: Attachment | undefined): void {
    if (!attachment || this.seen.has(attachment.url)) return;
    this.seen.add(attachment.url);
    this.items.push(attachment);
  }

  addAll(attachments: readonly Attachment[]): void {
    for (const attachment of attachments) this.add(attachment);
  }
}

/** A EUR-Lex link is where the official text lives: reported next to the PDFs, as `other`. */
function eurlexAttachment(link: Element, base: URL): Attachment | undefined {
  const url = absoluteUrl(link.getAttribute('href'), base);
  if (!url) return undefined;
  const language = normalizeLanguage(/\/legal-content\/([A-Za-z]{2})\//.exec(url)?.[1]);
  return { title: inlineText(link) || 'EUR-Lex', url, type: 'other', ...(language ? { language } : {}) };
}

/** One file of a document card. `title` is given for translations, which have no heading of their own. */
function cardFile(item: Element, base: URL, title: string, language: string | undefined): Attachment | undefined {
  const url = absoluteUrl(item.querySelector('.document-download__download a[href]')?.getAttribute('href'), base);
  if (!url) return undefined;
  // The `--pdf` class modifier is also set on XLSX cards: trust the href, then the "(size - TYPE)" text.
  const pdf = isPdfUrl(url) || /-\s*PDF\s*\)/i.test(item.textContent);
  return { title: title || fileName(url), url, type: pdf ? 'pdf' : 'other', ...(language ? { language } : {}) };
}

function cardAttachments(node: Element, base: URL, documentLanguage: string): Attachment[] {
  const attachments: Attachment[] = [];
  for (const card of Array.from(node.querySelectorAll('section.card.document-download'))) {
    const body = childElements(card, '.card-body')[0];
    const main = body ? childElements(body, '.document-download__item')[0] : undefined;
    const cardTitle = inlineText(main?.querySelector('h6'));
    const translations = Array.from(card.querySelectorAll('.document-download__collapse .document-download__item'));
    if (main) {
      // The main file is only known to be the English one when the card lists the other languages.
      const file = cardFile(main, base, cardTitle, translations.length > 0 ? documentLanguage : undefined);
      if (file) attachments.push(file);
    }
    for (const item of translations) {
      const language = normalizeLanguage(item.querySelector('span.badge--langcode')?.textContent);
      const name = inlineText(item.querySelector('.document-download__document b'));
      const file = cardFile(item, base, [cardTitle, name ? `(${name})` : ''].filter(Boolean).join(' '), language);
      if (file) attachments.push(file);
    }
  }
  return attachments;
}

/** PDFs found outside the document cards. Card buttons all read "Download": the file name says more. */
function sweptPdfLinks(root: Element, base: URL): Attachment[] {
  return collectPdfLinks(root, base).map((attachment) =>
    /^download$/i.test(attachment.title) ? { ...attachment, title: fileName(attachment.url) } : attachment,
  );
}

// ---------------------------------------------------------------------------------------------
// Regulatory product pages (RTS, ITS, Guidelines): article.node--type-regulatory-activity
// ---------------------------------------------------------------------------------------------

/** Navigation and chrome inside the node. Translations are left to `attachments`. */
const PRODUCT_NOISE = [
  'header.node__header',
  '#activity-versions',
  'nav.timeline',
  'section.box-contacts',
  '.document-download__download',
  '.document-download__footer',
].join(', ');

/** "(1.74 MB - PDF)" sits in its own block under the card heading. */
const FILE_SIZE_LINE = /^\([\d.,]+\s?(?:bytes|KB|MB|GB)\s-\s[^)]+\)/i;

/** Labels of status boxes printed without a value ("Compliance deadline:" followed by an empty `b`). */
function emptyBoxLabels(node: Element): Set<string> {
  const labels = new Set<string>();
  for (const item of Array.from(node.querySelectorAll('.box-data__items > li'))) {
    const value = childElements(item, 'b')[0];
    if (value && cleanText(value.textContent) === '') labels.add(cleanText(item.textContent));
  }
  return labels;
}

function parseProduct(node: Element, doc: RegDocument, base: URL, sink?: ElementSink): void {
  doc.pageKind = 'landing';
  doc.notices.push('landing-page');
  const docType = productDocType(doc.title);
  if (docType) doc.docType = docType;

  const emptyLabels = emptyBoxLabels(node);
  const units = parseHeadingSections(node, {
    headingSelector: 'h2, h3, h4, h5',
    exclude: PRODUCT_NOISE,
    introTitle: 'Summary',
    ...(sink ? { sink } : {}),
  });
  for (const unit of units) {
    const paragraphs: Paragraph[] = [];
    for (const paragraph of unit.paragraphs) {
      if (emptyLabels.has(paragraph.text)) continue;
      const previous = paragraphs[paragraphs.length - 1];
      if (previous && FILE_SIZE_LINE.test(paragraph.text)) previous.text = `${previous.text} ${paragraph.text}`;
      else paragraphs.push({ ...paragraph });
    }
    doc.articles.push({ ...unit, paragraphs, text: joinParagraphs(paragraphs) });
    doc.rootArticleIds.push(unit.id);
  }
  // The introduction has no heading of its own: point at the abstract.
  const summary = node.querySelector('section.rich-text');
  if (sink && units.some((unit) => unit.id === 'sec-intro')) sink.set('sec-intro', summary ?? node);

  // Document order: legacy link blocks of the abstract, document cards, EUR-Lex, then whatever PDF is left.
  const attachments = new AttachmentList();
  if (summary) attachments.addAll(sweptPdfLinks(summary, base));
  attachments.addAll(cardAttachments(node, base, doc.language));
  const celexNumbers = new Set<string>();
  for (const link of Array.from(node.querySelectorAll('a[href*="eur-lex.europa.eu"]'))) {
    const attachment = eurlexAttachment(link, base);
    attachments.add(attachment);
    const celex = attachment ? celexFromUrl(attachment.url) : undefined;
    if (celex) celexNumbers.add(celex);
  }
  attachments.addAll(sweptPdfLinks(node, base));
  doc.attachments = attachments.items;
  // One act linked: the product was published under that number. Several: no way to tell which one it is.
  const [celex] = celexNumbers;
  if (celex && celexNumbers.size === 1) doc.celex = celex;
}

// ---------------------------------------------------------------------------------------------
// Interactive Single Rulebook: article.node--type-isrb
// ---------------------------------------------------------------------------------------------

const OUTLINE_PREFIX: Record<OutlineKind, string> = {
  part: 'prt',
  title: 'tis',
  chapter: 'cpt',
  section: 'sct',
  subsection: 'sub',
  heading: 'hdg',
};

function outlineNode(
  kind: OutlineKind,
  label: IsrbLabel,
  parentId: string | undefined,
  used: Set<string>,
): OutlineNode {
  const segment = label.number ? `${OUTLINE_PREFIX[kind]}-${label.number}` : OUTLINE_PREFIX[kind];
  return {
    id: uniqueId(parentId ? `${parentId}.${segment}` : segment, used),
    kind,
    label: label.label,
    // A plain heading is numbered by the adapter for its id only: nothing is printed.
    ...(label.number && kind !== 'heading' ? { number: label.number } : {}),
    ...(label.title ? { title: label.title } : {}),
    children: [],
    articleIds: [],
  };
}

function annexOf(label: IsrbLabel, text: string, used: Set<string>): Annex {
  return {
    id: uniqueId(label.number ? `anx-${label.number}` : 'anx', used),
    number: label.number,
    label: label.label,
    ...(label.title ? { title: label.title } : {}),
    text,
  };
}

interface TocState {
  doc: RegDocument;
  sink: ElementSink | undefined;
  used: Set<string>;
  /** Numbers the headings and units whose label gives nothing usable. */
  sequence: number;
}

/** Hierarchy is the `ul` nesting only: no class or attribute encodes the level. Children are walked, never queried. */
function walkTree(list: Element, parent: OutlineNode | undefined, path: readonly string[], state: TocState): void {
  const { doc, sink, used } = state;
  for (const item of childElements(list, 'li')) {
    let host: Element | undefined;
    let sublist: Element | undefined;
    for (const child of Array.from(item.children)) {
      if (child.tagName === 'UL') sublist ??= child;
      else host ??= child;
    }
    if (!host) {
      if (sublist) walkTree(sublist, parent, path, state);
      continue;
    }
    const label = parseIsrbLabel(host.textContent);
    if (label.label === '') continue;

    if (label.kind === 'article' && label.number !== '') {
      const id = uniqueId(`art-${label.number}`, used);
      doc.articles.push({
        id,
        kind: 'article',
        number: label.number,
        label: label.label,
        ...(label.title ? { title: label.title } : {}),
        path: [...path],
        paragraphs: [],
        text: '',
      });
      (parent ? parent.articleIds : doc.rootArticleIds).push(id);
      sink?.set(id, host);
      // Not expected under an article: keep the descendants at the same level rather than lose them.
      if (sublist) walkTree(sublist, parent, path, state);
      continue;
    }
    if (label.kind === 'annex') {
      const annex = annexOf(label, '', used);
      doc.annexes.push(annex);
      sink?.set(annex.id, host);
      if (sublist) walkTree(sublist, parent, path, state);
      continue;
    }

    const division = label.kind !== undefined && label.kind !== 'article' ? label.kind : undefined;
    if (!division && !sublist) {
      // A leaf that is neither an article nor an annex: keep it as a plain unit and say the page is odd.
      state.sequence += 1;
      const unit = { ...sectionUnit(state.sequence, label.label, []), path: [...path] };
      unit.id = uniqueId(unit.id, used);
      doc.articles.push(unit);
      (parent ? parent.articleIds : doc.rootArticleIds).push(unit.id);
      sink?.set(unit.id, host);
      if (!doc.notices.includes('partial')) doc.notices.push('partial');
      continue;
    }
    let node: OutlineNode;
    if (division) {
      node = outlineNode(division, label, parent?.id, used);
    } else {
      state.sequence += 1;
      node = outlineNode('heading', { number: String(state.sequence), label: label.label }, parent?.id, used);
    }
    (parent ? parent.children : doc.outline).push(node);
    sink?.set(node.id, host);
    if (sublist) walkTree(sublist, node, [...path, node.id], state);
  }
}

function parseIsrbToc(tree: Element, doc: RegDocument, sink?: ElementSink): void {
  const root = firstMatch(tree, ['.view-content > ul', 'ul']);
  if (root) walkTree(root, undefined, [], { doc, sink, used: new Set(), sequence: 0 });
  // An empty tree describes nothing: the page stays `unknown`.
  if (doc.outline.length + doc.articles.length + doc.annexes.length === 0) return;
  // A table of contents describes an act whose text lives elsewhere (EUR-Lex): a landing page.
  doc.pageKind = 'landing';
  doc.notices.unshift('landing-page');
  const shortTitle = acronym(doc.title);
  if (shortTitle) doc.shortTitle = shortTitle;
  const docType = actDocType(doc.title, undefined);
  if (docType) doc.docType = docType;
}

/** Paragraphs of the metadata list that say something about the article: not its heading, not the in-page menu. */
function leafMetadata(list: Element, base: URL): { description: string; paragraphs: Paragraph[]; source?: Element } {
  let description = '';
  let source: Element | undefined;
  const paragraphs: Paragraph[] = [];
  for (const term of childElements(list, 'dt')) {
    const definition = term.nextElementSibling;
    if (definition?.tagName !== 'DD') continue;
    const name = cleanText(term.textContent);
    if (definition.querySelector('.field--name-isrb-description')) {
      description = inlineText(definition);
      continue;
    }
    // "Links" only repeats the related groups as in-page anchors.
    if (definition.querySelector('.field--name-isrb-reference-type')) continue;
    const link = definition.querySelector('a[href]');
    if (link?.getAttribute('href')?.includes('eur-lex.europa.eu')) source ??= link;
    const target = link ? absoluteUrl(link.getAttribute('href'), base) : undefined;
    const value = [inlineText(definition), target].filter(Boolean).join(' ');
    if (value) paragraphs.push({ text: `${name}: ${value}` });
  }
  return { description, paragraphs, ...(source ? { source } : {}) };
}

/** One unit per related content group (RTS, ITS, GL, Q&A). Rows are keyed by a paragraph of the ARTICLE. */
function relatedGroups(node: Element, firstSequence: number, sink?: ElementSink): Article[] {
  const container = node.querySelector('.isrb-related-content-sections');
  if (!container) return [];
  const units: Article[] = [];
  let sequence = firstSequence;
  for (const group of childElements(container, '.isrb-related-content-section-group')) {
    const title = inlineText(group.querySelector('.field--name-isrb-reference-type'));
    // The column header is only printed in the first row of a group.
    const header = inlineText(group.querySelector('p > strong')) || 'Paragraph';
    const paragraphs: Paragraph[] = [];
    for (const row of childElements(group, 'section')) {
      const number = inlineText(row.querySelector('span.paragraph-number'));
      const prefix = number ? `${header} ${number}` : '';
      const links = Array.from(row.querySelectorAll('ul > li > a[href]'));
      // A row can name a paragraph and list nothing yet (CRR Article 26, RTS group).
      if (links.length === 0 && prefix) paragraphs.push({ text: prefix });
      for (const link of links) {
        const text = inlineText(link);
        if (text) paragraphs.push({ text: prefix ? `${prefix}: ${text}` : text });
      }
    }
    if (!title && paragraphs.length === 0) continue;
    sequence += 1;
    // `a#eba_anchor_rts` and friends are the only native fragments of the site.
    const unit = sectionUnit(sequence, title, paragraphs, group.querySelector('a[id]')?.getAttribute('id'));
    units.push(unit);
    sink?.set(unit.id, group);
  }
  return units;
}

function parseIsrbLeaf(
  dom: Document,
  node: Element,
  list: Element,
  doc: RegDocument,
  base: URL,
  sink?: ElementSink,
): void {
  doc.pageKind = 'landing';
  doc.notices.push('landing-page');
  const heading = doc.title;
  const used = new Set<string>();

  // The h1 and the tab title only say "Article 26": the act and the divisions come from the breadcrumb.
  const crumbs = breadcrumb(dom);
  const actIndex = crumbs.findIndex((crumb) => /\/interactive-single-rulebook\/\d+/.test(crumb.href ?? ''));
  const act = actIndex === -1 ? undefined : crumbs[actIndex];
  const path: string[] = [];
  let parent: OutlineNode | undefined;
  if (act) {
    doc.title = act.label;
    // Levels are truncated to their number ("CHAPTER 2", even a bare "Section"). The last one is the article
    // itself: skipped, like anything else that is not a division.
    for (const crumb of crumbs.slice(actIndex + 1)) {
      const level = parseIsrbLabel(crumb.label);
      if (level.kind === undefined || level.kind === 'article' || level.kind === 'annex') continue;
      const division = outlineNode(level.kind, level, parent?.id, used);
      (parent ? parent.children : doc.outline).push(division);
      sink?.set(division.id, crumb.element);
      path.push(division.id);
      parent = division;
    }
  }
  const shortTitle = acronym(doc.title);
  if (shortTitle) doc.shortTitle = shortTitle;

  const metadata = leafMetadata(list, base);
  const anchorElement = node.querySelector('h1.page-title') ?? node;
  const label = parseIsrbLabel(heading);
  let sequence = 0;
  if (label.kind === 'annex') {
    const annex = annexOf({ ...label, title: metadata.description }, joinParagraphs(metadata.paragraphs), used);
    doc.annexes.push(annex);
    sink?.set(annex.id, anchorElement);
  } else {
    let unit: Article;
    if (label.kind === 'article' && label.number !== '') {
      unit = {
        id: uniqueId(`art-${label.number}`, used),
        kind: 'article',
        number: label.number,
        label: label.label,
        ...(metadata.description ? { title: metadata.description } : {}),
        path,
        paragraphs: metadata.paragraphs,
        text: joinParagraphs(metadata.paragraphs),
      };
    } else {
      sequence += 1;
      unit = { ...sectionUnit(sequence, metadata.description || heading, metadata.paragraphs), path };
      doc.notices.push('partial');
    }
    doc.articles.push(unit);
    (parent ? parent.articleIds : doc.rootArticleIds).push(unit.id);
    sink?.set(unit.id, anchorElement);
  }

  for (const unit of relatedGroups(node, sequence, sink)) {
    doc.articles.push(unit);
    doc.rootArticleIds.push(unit.id);
  }

  const attachments = new AttachmentList();
  const celex = metadata.source ? celexFromUrl(metadata.source.getAttribute('href') ?? '') : undefined;
  if (metadata.source) attachments.add(eurlexAttachment(metadata.source, base));
  attachments.addAll(sweptPdfLinks(node, base));
  doc.attachments = attachments.items;
  if (celex) doc.celex = celex;
  const docType = actDocType(doc.title, celex);
  if (docType) doc.docType = docType;
}

// ---------------------------------------------------------------------------------------------
// Single Rulebook Q&A: article.node--type-qa
// ---------------------------------------------------------------------------------------------

const BLOCK_CHILD = /^(?:P|DIV|UL|OL|DL|TABLE|BLOCKQUOTE|PRE|SECTION|FIGURE|H[1-6])$/;

/** One paragraph per block of a rich text field. A `br` inside a block stays inside its paragraph. */
function richParagraphs(field: Element): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  let loose = '';
  const flush = (): void => {
    const text = cleanText(loose);
    if (text) paragraphs.push({ text });
    loose = '';
  };
  for (const child of Array.from(field.childNodes)) {
    if (child.nodeType === 1 && BLOCK_CHILD.test((child as Element).tagName)) {
      flush();
      const text = blockText(child as Element);
      if (text) paragraphs.push({ text });
    } else if (child.nodeType === 1 && (child as Element).tagName === 'BR') {
      flush();
    } else if (child.nodeType === 1 || child.nodeType === 3) {
      loose += child.textContent ?? '';
    }
  }
  flush();
  return paragraphs;
}

function parseQa(node: Element, doc: RegDocument, base: URL, sink?: ElementSink): void {
  const details: Paragraph[] = [];
  const units: Article[] = [];
  const list = childElements(node, 'dl')[0];
  let firstDetail: Element | undefined;
  // Four definitions have no field wrapper: terms are read from the `dt`, never from field classes alone.
  for (const term of list ? childElements(list, 'dt') : []) {
    const definition = term.nextElementSibling;
    if (definition?.tagName !== 'DD') continue;
    const name = cleanText(term.textContent);
    const prose = definition.querySelector('.field--type-text-long');
    if (prose) {
      const paragraphs = richParagraphs(prose);
      if (paragraphs.length === 0) continue;
      const unit = sectionUnit(units.length + 1, name, paragraphs);
      units.push(unit);
      sink?.set(unit.id, term);
      continue;
    }
    const value = inlineText(definition);
    if (value) {
      details.push({ text: `${name}: ${value}` });
      firstDetail ??= term;
    }
  }
  // Without question or answer there is no document to read: the page stays `unknown`.
  if (units.length === 0) return;
  // The page IS the document: the full question and answer are in HTML, nothing is deferred to a PDF.
  doc.pageKind = 'legal-text';
  doc.docType = 'other';

  for (const box of childElements(node, 'div.alert')) {
    const heading = childElements(box, 'h2, h3, h4, h5, h6')[0];
    const paragraphs = childElements(box)
      .filter((child) => child !== heading)
      .map((child) => ({ text: blockText(child) }))
      .filter((paragraph) => paragraph.text !== '');
    if (paragraphs.length === 0) continue;
    const unit = sectionUnit(units.length + 1, inlineText(heading), paragraphs);
    units.push(unit);
    sink?.set(unit.id, heading ?? box);
  }
  if (details.length > 0 && list) {
    doc.articles.push(introUnit('Q&A details', details));
    // Its first term, not the whole list: the list also holds the question and the answer, and the
    // panel follows the first unit in view, so it would never get past the details.
    sink?.set('sec-intro', firstDetail ?? list);
  }
  doc.articles.push(...units);
  doc.rootArticleIds = doc.articles.map((unit) => unit.id);

  // No h1 on this page type: the site itself titles the page "<id> <subject matter>".
  const questionId = inlineText(node.querySelector('.field--name-qa-question-id'));
  const subject = inlineText(node.querySelector('.field--name-qa-subject-matter'));
  const title = [questionId, subject].filter(Boolean).join(' ');
  if (title) doc.title = title;
  if (questionId) doc.shortTitle = `Q&A ${questionId}`;
  // EUR-Lex links inside the answer are citations of other acts, not versions of this document.
  doc.attachments = sweptPdfLinks(node, base);
}

// ---------------------------------------------------------------------------------------------
// Adapter
// ---------------------------------------------------------------------------------------------

function nodeType(node: Element): string {
  for (const name of Array.from(node.classList)) {
    if (name.startsWith('node--type-')) return name.slice('node--type-'.length);
  }
  return '';
}

function parsePage(dom: Document, url: URL, sink?: ElementSink): RegDocument {
  // English only site: the translations of a product exist as PDF attachments, never as pages.
  const doc = emptyDocument({ source: 'eba', url: url.href, language: declaredLanguage(dom) ?? 'en' });
  if (isPdfDocument(dom, url)) {
    doc.pageKind = 'pdf';
    doc.title = cleanText(dom.title) || fileName(url.href);
    return doc;
  }
  doc.title = pageTitle(dom);

  const node = firstMatch(dom, NODE_SELECTORS);
  if (!node) {
    // Listings and home pages share the content block of document pages but hold no full node.
    if (dom.querySelector('main #block-eba-theme-content')) doc.pageKind = 'listing';
    return doc;
  }
  switch (nodeType(node)) {
    case 'regulatory-activity':
      parseProduct(node, doc, url, sink);
      break;
    case 'isrb': {
      // Table of contents and article pages share URL shape, body class and node type.
      const tree = dom.querySelector('main #block-isrb-tree');
      const list = node.querySelector('dl.metadata');
      if (tree) parseIsrbToc(tree, doc, sink);
      else if (list) parseIsrbLeaf(dom, node, list, doc, url, sink);
      break;
    }
    case 'qa':
      parseQa(node, doc, url, sink);
      break;
    default:
      // Press releases, publications, events: not scouted, so nothing is guessed.
      break;
  }
  return doc;
}

export const ebaAdapter: SiteAdapter = {
  id: 'eba',
  hosts: HOSTS,

  matches(url: URL): boolean {
    return HOSTS.includes(url.hostname) && PATH_SHAPES.some((shape) => shape.test(url.pathname));
  },

  parseDocument(dom: Document, context?: ParseContext): RegDocument {
    let href = 'https://invalid.invalid/';
    try {
      const url = pageUrl(dom, context);
      href = url.href;
      return parsePage(dom, url, context?.sink);
    } catch {
      return emptyDocument({ source: 'eba', url: href });
    }
  },
};
