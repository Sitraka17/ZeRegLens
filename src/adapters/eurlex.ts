/**
 * EUR-Lex adapter (eur-lex.europa.eu), the priority site: DORA, NIS2, MiFID II, GDPR.
 *
 * The legal text is server-rendered HTML, in four markup generations (tests/fixtures/eurlex/NOTES.md):
 * - A, OJ CONVEX: `oj-` classes, `div.eli-container`, ELI ids (`art_5`, `cpt_II.sct_I`, `005.002`).
 * - B, consolidated texts (CELEX starting with 0): other classes, amendment markers, same ELI ids.
 * - C, legacy OJ: classes without the `oj-` prefix, no container, no ids, flat siblings.
 * - D, multilingual display: flattened table, no structure, reported as such.
 * Structure is always read from ids and DOM nesting, never from localized words, except in
 * format C where the printed labels are the only source.
 */
import {
  emptyDocument,
  type Annex,
  type Article,
  type Attachment,
  type DocNotice,
  type DocType,
  type OutlineKind,
  type OutlineNode,
  type Paragraph,
  type RegDocument,
} from '@/core/model';
import {
  absoluteUrl,
  childElements,
  cleanText,
  firstMatch,
  isNumeroSuperscript,
  isPdfDocument,
  normalizeLanguage,
  pageUrl,
  pushNumeroSign,
} from '@/adapters/dom-utils';
import type { ElementSink, ParseContext, SiteAdapter } from '@/adapters/types';

const HOSTS: readonly string[] = ['eur-lex.europa.eu'];
const ORIGIN = 'https://eur-lex.europa.eu';

/** Common names of well known acts, keyed by the CELEX of the basic act. */
export const EURLEX_SHORT_TITLES: Readonly<Record<string, string>> = {
  '32022R2554': 'DORA',
  '32022L2555': 'NIS2',
  '32016R0679': 'GDPR',
  '32014L0065': 'MiFID II',
  '32014R0600': 'MiFIR',
  '32013R0575': 'CRR',
  '32013L0036': 'CRD IV',
  '32023R1114': 'MiCA',
  '32024R1689': 'AI Act',
  '32015L2366': 'PSD2',
  '32019R0881': 'Cybersecurity Act',
  '32024R2847': 'Cyber Resilience Act',
  '32022L2557': 'CER',
  '32009L0138': 'Solvency II',
  '32011L0061': 'AIFMD',
  '32009L0065': 'UCITS',
  '32024R1624': 'AMLR',
  '32022L2556': 'DORA amending directive',
  '32024R1774': 'DORA RTS on ICT risk management',
};

// ---------------------------------------------------------------------------------------------
// Identifiers: CELEX, ELI, document type
// ---------------------------------------------------------------------------------------------

export interface CelexParts {
  celex: string;
  /** "3" legislation, "0" consolidated text. */
  sector: string;
  year: string;
  /** Type letters: R regulation, L directive, D decision, H recommendation... */
  type: string;
  number: string;
  /** "R(01)" for a corrigendum. */
  corrigendum?: string;
  /** Consolidation date, "20260606". */
  date?: string;
}

const CELEX_PATTERN = /^([0-9CE])(\d{4})([A-Z]{1,2})(\d{4})(R\(\d{2}\))?(?:-(\d{8}))?$/;

/** Splits a CELEX number ("CELEX:" prefix and case tolerated). Undefined when the value is not one. */
export function parseCelex(value: string | null | undefined): CelexParts | undefined {
  const celex = cleanText(value)
    .replace(/^celex:/i, '')
    .toUpperCase();
  const match = CELEX_PATTERN.exec(celex);
  if (!match) return undefined;
  const [, sector = '', year = '', type = '', number = '', corrigendum, date] = match;
  return {
    celex,
    sector,
    year,
    type,
    number,
    ...(corrigendum ? { corrigendum } : {}),
    ...(date ? { date } : {}),
  };
}

/** CELEX of the basic act: consolidated versions and corrigenda map back to it. */
export function baseCelex(celex: string): string {
  const parts = parseCelex(celex);
  if (!parts) return celex;
  return `${parts.sector === '0' ? '3' : parts.sector}${parts.year}${parts.type}${parts.number}`;
}

export function shortTitleForCelex(celex: string): string | undefined {
  return EURLEX_SHORT_TITLES[baseCelex(celex)];
}

const TYPE_LETTERS: Readonly<Record<string, DocType>> = { R: 'regulation', L: 'directive', D: 'decision' };

/** Document type from the CELEX type letter. Only sectors 3 and 0 use R, L and D with that meaning. */
export function docTypeFromCelex(celex: string): DocType | undefined {
  const parts = parseCelex(celex);
  if (!parts) return undefined;
  if (parts.sector !== '3' && parts.sector !== '0') return 'other';
  return TYPE_LETTERS[parts.type] ?? 'other';
}

function uriParameter(url: URL): string | undefined {
  for (const [key, value] of url.searchParams) {
    if (key.toLowerCase() === 'uri') return value;
  }
  return undefined;
}

/** CELEX from `?uri=CELEX:...` (percent-encoded or not, any case). */
export function celexFromUrl(url: URL): string | undefined {
  const uri = uriParameter(url);
  return /^celex:/i.test(uri ?? '') ? parseCelex(uri)?.celex : undefined;
}

const ELI_PATH = /^\/eli\/([a-z]+)(?:_[a-z]+)?\/(\d{4})\/(\d+)(?:\/(oj|\d{4}-\d{2}-\d{2}))?(?:\/([a-z]{3}))?(?:\/|$)/i;
const ELI_LETTERS: Readonly<Record<string, string>> = { reg: 'R', dir: 'L', dec: 'D' };

interface EliParts {
  celex?: string;
  /** ISO 639-3 code of the last segment: "eng", "fra". */
  language?: string;
}

function parseEli(pathname: string): EliParts | undefined {
  const match = ELI_PATH.exec(pathname);
  if (!match) return undefined;
  const [, type = '', year = '', number = '', version, language] = match;
  const letter = ELI_LETTERS[type.toLowerCase()];
  let celex: string | undefined;
  if (letter) {
    const stem = `${year}${letter}${number.padStart(4, '0')}`;
    // A dated ELI is a consolidated version: sector 0 and the date as suffix.
    celex = version && version !== 'oj' ? `0${stem}-${version.replace(/-/g, '')}` : `3${stem}`;
  }
  return { ...(celex ? { celex } : {}), ...(language ? { language: language.toLowerCase() } : {}) };
}

/** CELEX rebuilt from an ELI path: `/eli/reg/2022/2554/oj` gives "32022R2554" (delegated and implementing acts too). */
export function celexFromEli(pathname: string): string | undefined {
  return parseEli(pathname)?.celex;
}

// ---------------------------------------------------------------------------------------------
// URL shapes
// ---------------------------------------------------------------------------------------------

const DOCUMENT_PATH = /^\/legal-content\/[A-Z]{2}(?:-[A-Z]{2}){0,2}\/(?:TXT|ALL|AUTO)(?:\/HTML)?\/?$/i;
/** `/legal-content/EN/TXT/PDF/?uri=...` and `/eli/.../oj/eng/pdf`. */
const PDF_PATH = /\/pdf\/?$/i;
const LISTING_PATH = /^\/(?:$|homepage\.html|search\.html|oj\/|browse\/|collection\/)/i;
/** `uri=OJ:L:2022:333:TOC` is the table of contents of an OJ issue. */
const TOC_URI = /^OJ:.*:TOC$/i;

/** Procedure and national transposition tabs: same shell and title block as a document page, never the text. */
const TAB_WITHOUT_TEXT = /^\/legal-content\/[A-Z]{2}\/(?:HIS|NIM)\//i;

function isListingUrl(url: URL): boolean {
  return LISTING_PATH.test(url.pathname) || TOC_URI.test(uriParameter(url) ?? '');
}

// ---------------------------------------------------------------------------------------------
// Text extraction
// ---------------------------------------------------------------------------------------------

/** Never part of the clean text: footnote calls and bodies, amendment markers of consolidated texts. */
const TEXT_EXCLUDE = [
  'a[id^="ntc"]',
  'a[id^="src.E"]',
  'a.anchorarrow',
  'p.oj-note',
  'p.note',
  'p.footnote',
  'p.modref',
  'p.arrow',
].join(', ');

/** Direct children of a unit that carry no text of the unit. */
const SKIPPED_BLOCKS = 'p.modref, p.arrow, p.oj-note, p.note, p.footnote, hr, script, style';

const BLOCK_TAGS = new Set([
  'BLOCKQUOTE',
  'BR',
  'CAPTION',
  'DD',
  'DIV',
  'DL',
  'DT',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HR',
  'LI',
  'OL',
  'P',
  'PRE',
  'TABLE',
  'TBODY',
  'TFOOT',
  'THEAD',
  'TR',
  'UL',
]);
const IGNORED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'BUTTON', 'SELECT']);
/** Stands for an excluded element (private use character), so that the white space before it goes with it. */
const GAP = '\ue000';

/**
 * Lines of an element, one per block. Same idea as the shared `blockText`, which cannot be used here:
 * consolidated texts are pretty-printed, and `blockText` turns a line feed inside a sentence into a
 * line break ("Before / 3 March 2020 / the Commission shall").
 */
function rawLines(root: Element): string[] {
  const parts: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      parts.push((node.nodeValue ?? '').replace(/\s+/g, ' '));
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.tagName.toUpperCase();
    if (IGNORED_TAGS.has(tag)) return;
    if ((tag === 'A' || tag === 'P') && element !== root && element.matches(TEXT_EXCLUDE)) {
      parts.push(GAP);
      return;
    }
    if (isNumeroSuperscript(element, parts[parts.length - 1])) {
      pushNumeroSign(parts);
      return;
    }
    const block = BLOCK_TAGS.has(tag);
    const cell = tag === 'TD' || tag === 'TH';
    if (block) parts.push('\n');
    else if (cell) parts.push(' ');
    for (const child of Array.from(element.childNodes)) walk(child);
    if (block) parts.push('\n');
    else if (cell) parts.push(' ');
  };
  walk(root);
  return parts.join('').split('\n');
}

// Inline amendment markers of consolidated texts: opening arrow + family ("M3", "B", "C1"), closing arrow.
const MARKER_OPEN = /[\u25ba\u25bc](?:[A-Z]\d*(?![A-Za-z]))?/g;
const MARKER_CLOSE = /\u25c4/g;
/** A deleted passage is printed as a run of long dashes. */
const DELETED_RUN = /\u2014{3,}/g;
/** What is left of "(1)" once the consolidated footnote call inside the parentheses is excluded. */
const EMPTY_PARENTHESES = /\s*\(\s*\)/g;
const GAPS = /\s*\ue000/g;
/**
 * A line holding nothing but a list label: "(a)", "a)", "1.", "(xxviia)", a dash, and their quoted
 * forms in amending provisions (U+2018 + "(a)", guillemet + "a)"). It is joined with the text that follows.
 */
const LABEL_LINE =
  /^[\u2018\u201c\u201e\u00ab"']?\s?(?:\(?(?:[0-9]{1,3}[a-z]{0,2}|[a-zA-Z]{1,4}|[ivxlcdm]{1,8}[a-z]?)\)|[0-9]{1,3}[a-z]{0,2}\.|[\u2013\u2014\u2022\u00b7-])$/;

/** Cleans extracted lines: marker residue, NBSP, spaces left before punctuation, labels alone on their line. */
export function tidyLines(lines: readonly string[]): string[] {
  const cleaned: string[] = [];
  for (const raw of lines) {
    const line = cleanText(
      raw
        .replace(GAPS, '')
        .replace(MARKER_OPEN, '')
        .replace(MARKER_CLOSE, ' ')
        .replace(DELETED_RUN, '')
        .replace(EMPTY_PARENTHESES, ''),
    ).replace(/ ([,.;:])/g, '$1');
    if (line) cleaned.push(line);
  }
  const merged: string[] = [];
  let label = '';
  for (const line of cleaned) {
    const text = label ? `${label} ${line}` : line;
    if (LABEL_LINE.test(line)) label = text;
    else {
      merged.push(text);
      label = '';
    }
  }
  if (label) merged.push(label);
  return merged;
}

/** Clean multi-line text of a block: one line per sub-block, each point on its own line with its label. */
function unitText(element: Element): string {
  return tidyLines(rawLines(element)).join('\n');
}

/** Clean single-line text (labels, headings, titles, table cells). */
function lineText(element: Element | null | undefined): string {
  return element ? tidyLines([rawLines(element).join(' ')]).join(' ') : '';
}

/** Real data tables, as opposed to the two-column layout tables that carry points. */
const DATA_TABLE = 'table.oj-table, table.borderOj';

/** One line per row, cells separated by " | ". */
function tableLines(table: Element, lines: string[]): void {
  const sections = childElements(table).filter((child) => /^(?:THEAD|TBODY|TFOOT)$/.test(child.tagName.toUpperCase()));
  for (const section of sections.length > 0 ? sections : [table]) {
    for (const row of childElements(section, 'tr')) {
      const cells = childElements(row)
        .map((cell) => lineText(cell))
        .filter((cell) => cell !== '');
      if (cells.length > 0) lines.push(cells.join(' | '));
    }
  }
}

/** Text of an annex body: data tables flattened to lines, wrappers walked, everything else as blocks. */
function flattenBlocks(parent: Element, skipped: ReadonlySet<Element>, lines: string[]): void {
  for (const child of childElements(parent)) {
    if (skipped.has(child) || child.matches(SKIPPED_BLOCKS)) continue;
    if (child.matches(DATA_TABLE)) tableLines(child, lines);
    else if (child.tagName.toUpperCase() === 'DIV' && !child.classList.contains('grid-container')) {
      flattenBlocks(child, skipped, lines);
    } else {
      const text = unitText(child);
      if (text) lines.push(text);
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Parse state and unit builders
// ---------------------------------------------------------------------------------------------

interface State {
  doc: RegDocument;
  sink: ElementSink | undefined;
  usedIds: Set<string>;
  /** Running count of unnumbered headings, for `hdg-<n>` ids. */
  headings: number;
}

function uniqueId(state: State, wanted: string): string {
  let id = wanted;
  for (let copy = 2; state.usedIds.has(id); copy++) id = `${wanted}-${copy}`;
  state.usedIds.add(id);
  return id;
}

interface ParagraphDraft {
  number?: string;
  anchor?: string;
  element?: Element;
  lines: string[];
}

interface ArticleDraft {
  /** Element the reader is scrolled to. */
  element: Element;
  number: string;
  label: string;
  title?: string;
  anchor?: string;
  paragraphs: ParagraphDraft[];
}

/** Appends text to the open paragraph, or opens an unnumbered one (single-paragraph articles). */
function appendBlock(draft: ArticleDraft, text: string): void {
  if (!text) return;
  const last = draft.paragraphs[draft.paragraphs.length - 1];
  if (last) last.lines.push(text);
  else draft.paragraphs.push({ lines: [text] });
}

function commitArticle(state: State, draft: ArticleDraft, owner: OutlineNode | undefined, path: string[]): void {
  const id = uniqueId(state, `art-${draft.number.toLowerCase()}`);
  const paragraphs: Paragraph[] = [];
  const seenNumbers = new Set<string>();
  for (const item of draft.paragraphs) {
    const text = item.lines.join('\n');
    if (!text && item.number === undefined) continue;
    paragraphs.push({
      ...(item.number !== undefined ? { number: item.number } : {}),
      text,
      ...(item.anchor ? { anchor: item.anchor } : {}),
    });
    if (state.sink && item.element && item.number !== undefined && !seenNumbers.has(item.number)) {
      seenNumbers.add(item.number);
      state.sink.set(`${id}.p${item.number}`, item.element);
    }
  }
  const article: Article = {
    id,
    kind: 'article',
    number: draft.number,
    label: draft.label,
    ...(draft.title ? { title: draft.title } : {}),
    path: [...path],
    paragraphs,
    text: paragraphs.map((paragraph) => paragraph.text).join('\n\n'),
    ...(draft.anchor ? { anchor: draft.anchor } : {}),
  };
  state.doc.articles.push(article);
  if (owner) owner.articleIds.push(id);
  else state.doc.rootArticleIds.push(id);
  state.sink?.set(id, draft.element);
}

// ---------------------------------------------------------------------------------------------
// Formats A and B: ELI container, structure from ids and nesting
// ---------------------------------------------------------------------------------------------

const ARTICLE_ID = /^art_([^.\s]+)$/;
/** Article (3 digits, letters for inserted articles) dot paragraph (3 digits): "005.002". */
const PARAGRAPH_ID = /^\d{3}[A-Z]*\.(\d{3})[A-Z]*$/;
const PARAGRAPH_PREFIX = /^\(?(\d+[a-z]{0,2})[.)]\s+/;

const ARTICLE_LABEL = 'p.oj-ti-art, p.title-article-norm, p.ti-art';
const ARTICLE_HEADING = 'p.oj-sti-art, p.sti-art, p.stitle-article-norm';
const DIVISION_LABEL = 'p.oj-ti-section-1, p.title-division-1, p.ti-section-1';
const DIVISION_TITLE = 'p.oj-ti-section-2, p.title-division-2, p.ti-section-2';

/** ELI id prefix of a division: model kind and id prefix of the outline node. */
const DIVISIONS: Readonly<Record<string, readonly [OutlineKind, string]>> = {
  prt: ['part', 'prt'],
  tis: ['title', 'tis'],
  cpt: ['chapter', 'cpt'],
  sct: ['section', 'sct'],
  sbs: ['subsection', 'sub'],
  sub: ['subsection', 'sub'],
};
const DIVISION_SEGMENT = /^([a-z]{3})_(.+)$/;
/** Containers of the ELI skeleton that never hold articles: title, preamble, final part, annexes. */
const NON_ENACTING_ID = /^(?:tit|pbl|cit|rct|fnp|anx)_/;

function isTag(element: Element, tag: string): boolean {
  return element.tagName.toUpperCase() === tag;
}

function parseEliArticle(element: Element, number: string): ArticleDraft {
  const draft: ArticleDraft = { element, number, label: '', anchor: element.id, paragraphs: [] };
  for (const child of childElements(element)) {
    if (child.matches(SKIPPED_BLOCKS)) continue;
    if (!draft.label && child.matches(ARTICLE_LABEL)) {
      draft.label = lineText(child);
      continue;
    }
    // The heading may use any paragraph class (consolidated MiFID II, Article 51a: `p.norm`).
    if (draft.title === undefined && (child.classList.contains('eli-title') || child.matches(ARTICLE_HEADING))) {
      draft.title = lineText(child);
      continue;
    }
    if (isTag(child, 'DIV')) {
      const byId = PARAGRAPH_ID.exec(child.id);
      if (byId) {
        const text = unitText(child);
        const printed = PARAGRAPH_PREFIX.exec(text);
        draft.paragraphs.push({
          number: printed?.[1] ?? String(Number(byId[1])),
          anchor: child.id,
          element: child,
          lines: [printed ? text.slice(printed[0].length) : text],
        });
        continue;
      }
      const marker = child.firstElementChild;
      if (child.classList.contains('norm') && marker?.matches('span.no-parag')) {
        const lines = childElements(child)
          .filter((part) => part !== marker && !part.matches(SKIPPED_BLOCKS))
          .map((part) => unitText(part))
          .filter((line) => line !== '');
        draft.paragraphs.push({
          number: cleanText(marker.textContent).replace(/[().\s]/g, ''),
          element: child,
          // Text sitting directly in the paragraph div, without a body wrapper.
          lines: lines.length > 0 ? lines : [unitText(child).replace(PARAGRAPH_PREFIX, '')].filter(Boolean),
        });
        continue;
      }
    }
    // Consolidated texts put subparagraphs 2+ after the paragraph div, as siblings.
    appendBlock(draft, unitText(child));
  }
  if (!draft.label) draft.label = `Article ${number}`;
  return draft;
}

function divisionHeading(element: Element): { label?: Element; title?: Element } {
  let label: Element | undefined;
  let title: Element | undefined;
  for (const child of childElements(element)) {
    if (isTag(child, 'DIV') && !child.classList.contains('eli-title')) break;
    if (!label && child.matches(DIVISION_LABEL)) label = child;
    else if (!title && (child.classList.contains('eli-title') || child.matches(DIVISION_TITLE))) title = child;
  }
  return { ...(label ? { label } : {}), ...(title ? { title } : {}) };
}

function walkEnactingTerms(
  state: State,
  parent: Element,
  owner: OutlineNode | undefined,
  path: string[],
  consumedLabel?: Element,
): void {
  // A bare heading paragraph ("FINAL PROVISIONS" in consolidated MiFID II) opens an unnumbered
  // division that lasts until the next wrapped division.
  let current = owner;
  let currentPath = path;
  for (const child of childElements(parent)) {
    if (isTag(child, 'DIV')) {
      const articleId = ARTICLE_ID.exec(child.id);
      if (articleId?.[1] && child.classList.contains('eli-subdivision')) {
        commitArticle(state, parseEliArticle(child, articleId[1]), current, currentPath);
        continue;
      }
      const segment = DIVISION_SEGMENT.exec(child.id.split('.').pop() ?? '');
      const division = segment?.[1] ? DIVISIONS[segment[1]] : undefined;
      if (division && segment?.[2]) {
        current = owner;
        currentPath = path;
        const heading = divisionHeading(child);
        const number = segment[2];
        const local = `${division[1]}-${number}`;
        const title = lineText(heading.title);
        const node: OutlineNode = {
          id: uniqueId(state, owner ? `${owner.id}.${local}` : local),
          kind: division[0],
          label: lineText(heading.label) || local,
          number,
          ...(title ? { title } : {}),
          anchor: child.id,
          children: [],
          articleIds: [],
        };
        (owner ? owner.children : state.doc.outline).push(node);
        state.sink?.set(node.id, child);
        walkEnactingTerms(state, child, node, [...path, node.id], heading.label);
        continue;
      }
      if (NON_ENACTING_ID.test(child.id) || child.matches('.eli-title, .eli-main-title, .oj-final, .final')) continue;
      // Unknown wrapper (`enc_1` itself, or a level we have never seen): look inside.
      walkEnactingTerms(state, child, current, currentPath);
      continue;
    }
    if (child !== consumedLabel && child.matches(DIVISION_LABEL)) {
      state.headings += 1;
      const local = `hdg-${state.headings}`;
      const next = child.nextElementSibling;
      const title = next?.matches(DIVISION_TITLE) ? lineText(next) : '';
      const node: OutlineNode = {
        id: uniqueId(state, owner ? `${owner.id}.${local}` : local),
        kind: 'heading',
        label: lineText(child),
        ...(title ? { title } : {}),
        children: [],
        articleIds: [],
      };
      (owner ? owner.children : state.doc.outline).push(node);
      state.sink?.set(node.id, child);
      current = node;
      currentPath = [...path, node.id];
    }
  }
}

function parseRecitals(state: State, preamble: Element): void {
  for (const child of childElements(preamble)) {
    const match = /^rct_(.+)$/.exec(child.id);
    if (!match?.[1]) continue;
    const id = uniqueId(state, `rct-${match[1]}`);
    const text = unitText(child).replace(/^\(?\d+[a-z]?\)\s*/, '');
    state.doc.recitals.push({ id, number: match[1], text, anchor: child.id });
    state.sink?.set(id, child);
  }
}

const ANNEX_LABEL = 'p.oj-doc-ti, p.doc-ti, p.title-annex-1';

interface AnnexDraft {
  element: Element;
  idNumber: string;
  label: string;
  title: string;
  text: string;
}

function parseAnnex(element: Element): AnnexDraft {
  const children = childElements(element);
  const headings = new Set<Element>();
  const labelIndex = children.findIndex((child) => child.matches(ANNEX_LABEL));
  const label = children[labelIndex];
  const titleParts: string[] = [];
  if (label) {
    headings.add(label);
    for (const child of children.slice(labelIndex + 1)) {
      // OJ: every further `p.oj-doc-ti` belongs to the title. Consolidated: the first group heading only.
      const consolidatedTitle = child.matches('p.title-gr-seq-level-1') && titleParts.length === 0;
      if (!child.matches('p.oj-doc-ti, p.doc-ti') && !consolidatedTitle) break;
      headings.add(child);
      titleParts.push(lineText(child));
      if (consolidatedTitle) break;
    }
  }
  const lines: string[] = [];
  flattenBlocks(element, headings, lines);
  return {
    element,
    idNumber: /^anx_(.+)$/.exec(element.id)?.[1] ?? '',
    label: lineText(label),
    title: titleParts.filter(Boolean).join(' '),
    text: lines.join('\n'),
  };
}

function commitAnnexes(state: State, elements: Element[]): void {
  const drafts = elements.map((element) => parseAnnex(element));
  for (const draft of drafts) {
    // A single annex printed without number ("ANNEX") still gets an ELI id (`anx_1`): trust the label then.
    const printed = draft.label.split(' ').includes(draft.idNumber);
    const number = printed || drafts.length > 1 ? draft.idNumber : '';
    const id = uniqueId(state, number ? `anx-${number}` : 'anx');
    const annex: Annex = {
      id,
      number,
      label: draft.label || (number ? `Annex ${number}` : 'Annex'),
      ...(draft.title ? { title: draft.title } : {}),
      text: draft.text,
      ...(draft.element.id ? { anchor: draft.element.id } : {}),
    };
    state.doc.annexes.push(annex);
    state.sink?.set(id, draft.element);
  }
}

function parseEliDocument(state: State, main: Element | undefined, containers: Element[]): void {
  const annexes = containers.filter((container) => container.id.startsWith('anx_'));
  if (main) {
    for (const child of childElements(main)) {
      if (child.id.startsWith('pbl_')) parseRecitals(state, child);
      // Consolidated texts keep their annexes inside the main container.
      else if (child.id.startsWith('anx_') && !annexes.includes(child)) annexes.push(child);
    }
    walkEnactingTerms(state, main, undefined, []);
  }
  commitAnnexes(state, annexes);
}

// ---------------------------------------------------------------------------------------------
// Format C: legacy OJ, flat siblings, labels are the only source
// ---------------------------------------------------------------------------------------------

const LEGACY_DIVISIONS: readonly (readonly [RegExp, OutlineKind, string])[] = [
  [/^(?:part|partie|teil)\b/i, 'part', 'prt'],
  [/^(?:title|titre|titel)\b/i, 'title', 'tis'],
  [/^(?:chapter|chapitre|kapitel)\b/i, 'chapter', 'cpt'],
  [/^(?:sub-?section|sous-section|unterabschnitt)\b/i, 'subsection', 'sub'],
  [/^(?:section|abschnitt)\b/i, 'section', 'sct'],
];
const DIVISION_RANK: Readonly<Record<OutlineKind, number>> = {
  part: 0,
  title: 1,
  chapter: 2,
  section: 3,
  subsection: 4,
  heading: 5,
};
const LEGACY_END = 'div.final, div.oj-final, hr.note, hr.oj-note, hr.doc-sep, hr.oj-doc-sep, hr.doc-end, hr.oj-doc-end';
const FIRST_ARTICLE_WORDS = /\b(?:premier|first|erster|unique|sole|einziger)\b/i;

function parseFlatDocument(state: State, container: Element): void {
  const stack: OutlineNode[] = [];
  let lastNode: OutlineNode | undefined;
  let draft: ArticleDraft | undefined;
  let enacting = false;
  let sequence = 0;

  const flush = (): void => {
    if (draft)
      commitArticle(
        state,
        draft,
        stack[stack.length - 1],
        stack.map((node) => node.id),
      );
    draft = undefined;
  };

  for (const child of childElements(container)) {
    if (child.matches(LEGACY_END)) {
      flush();
      if (enacting) break;
      continue;
    }
    if (child.matches(DIVISION_LABEL)) {
      flush();
      enacting = true;
      const label = lineText(child);
      const known = LEGACY_DIVISIONS.find(([pattern]) => pattern.test(label));
      const number = /\s([0-9]+[a-z]?|[IVXLCDM]+)$/i.exec(label)?.[1];
      const kind: OutlineKind = known && number ? known[1] : 'heading';
      if (kind === 'heading') state.headings += 1;
      const local = known && number ? `${known[2]}-${number}` : `hdg-${state.headings}`;
      while (stack.length > 0 && DIVISION_RANK[stack[stack.length - 1]?.kind ?? 'heading'] >= DIVISION_RANK[kind]) {
        stack.pop();
      }
      const parent = stack[stack.length - 1];
      const node: OutlineNode = {
        id: uniqueId(state, parent ? `${parent.id}.${local}` : local),
        kind,
        label,
        ...(number ? { number } : {}),
        children: [],
        articleIds: [],
      };
      (parent ? parent.children : state.doc.outline).push(node);
      state.sink?.set(node.id, child);
      stack.push(node);
      lastNode = node;
      continue;
    }
    if (child.matches(DIVISION_TITLE)) {
      if (lastNode && lastNode.title === undefined && !draft) lastNode.title = lineText(child);
      continue;
    }
    if (child.matches(ARTICLE_LABEL)) {
      flush();
      enacting = true;
      sequence += 1;
      const label = lineText(child);
      const number =
        /\d+\s?[a-z]{0,2}\b/i.exec(label)?.[0].replace(/\s/g, '') ??
        (FIRST_ARTICLE_WORDS.test(label) ? '1' : String(sequence));
      draft = { element: child, number, label, paragraphs: [] };
      continue;
    }
    if (!enacting) {
      // Recitals of legacy acts: two-column tables whose first cell is "(12)".
      const number = isTag(child, 'TABLE') ? /^\((\d+)\)$/.exec(lineText(child.querySelector('td')))?.[1] : undefined;
      if (number) {
        const id = uniqueId(state, `rct-${number}`);
        state.doc.recitals.push({ id, number, text: unitText(child).replace(/^\(\d+\)\s*/, '') });
        state.sink?.set(id, child);
      }
      continue;
    }
    if (!draft || child.matches(SKIPPED_BLOCKS)) continue;
    if (child.matches(ARTICLE_HEADING) && draft.title === undefined && draft.paragraphs.length === 0) {
      draft.title = lineText(child);
      continue;
    }
    const text = unitText(child);
    const numbered = isTag(child, 'P') ? /^(\d+[a-z]?)\.\s+/.exec(text) : null;
    if (numbered?.[1]) {
      draft.paragraphs.push({ number: numbered[1], element: child, lines: [text.slice(numbered[0].length)] });
    } else appendBlock(draft, text);
  }
  flush();
}

// ---------------------------------------------------------------------------------------------
// Page level: shell, title, language, attachments
// ---------------------------------------------------------------------------------------------

/** "(Text with EEA relevance)" in the official languages: a fully parenthesised part naming the EEA. */
const EEA_RELEVANCE =
  /^\([^()]*(?<![A-Za-z])(?:EEA|EEE|EWR|SEE|EER|EES|ETA|EOG|EHP|EGP|EGT|EMP|EEZ|LEE|E\u00d8S|\u017bEE|\u0395\u039f\u03a7|\u0415\u0418\u041f)(?![A-Za-z])[^()]*\)$/;

function joinTitle(parts: string[]): string {
  return parts.filter((part) => part !== '' && !EEA_RELEVANCE.test(part)).join(' ');
}

function contentRoot(dom: Document): Element | null {
  return (
    dom.getElementById('document1') ??
    dom.getElementById('textTabContent') ??
    dom.getElementById('text') ??
    dom.getElementById('docHtml') ??
    dom.querySelector('body')
  );
}

interface ReferenceLine {
  celex: string;
  language: string;
}

/** Reference line of a consolidated text: CELEX stem, language, consolidation date, version. */
function parseReferenceLine(root: Element): ReferenceLine | undefined {
  const match = /^(\d{5}[A-Z]{1,2}\d{4})\s\u2014\s([A-Z]{2})\s\u2014\s(\d{2})\.(\d{2})\.(\d{4})/.exec(
    cleanText(root.querySelector('p.reference')?.textContent),
  );
  if (!match) return undefined;
  const [, stem = '', language = '', day = '', month = '', year = ''] = match;
  return { celex: `${stem}-${year}${month}${day}`, language };
}

/** ISO 639-3 codes of the official languages, as used by ELI URLs. */
const ELI_LANGUAGES: Readonly<Record<string, string>> = {
  bul: 'bg',
  ces: 'cs',
  dan: 'da',
  deu: 'de',
  ell: 'el',
  eng: 'en',
  est: 'et',
  fin: 'fi',
  fra: 'fr',
  gle: 'ga',
  hrv: 'hr',
  hun: 'hu',
  ita: 'it',
  lav: 'lv',
  lit: 'lt',
  mlt: 'mt',
  nld: 'nl',
  pol: 'pl',
  por: 'pt',
  ron: 'ro',
  slk: 'sk',
  slv: 'sl',
  spa: 'es',
  swe: 'sv',
};

/**
 * Language of the DOCUMENT. `html[lang]`, `WT.z_usr_lan` and the canonical link describe the
 * interface: a French text is served inside an English shell on `/eli/.../oj/fra`.
 */
function detectLanguage(dom: Document, root: Element, url: URL, reference: ReferenceLine | undefined): string {
  const fromTitle = /^[A-Z]{1,2}_\d+([A-Z]{2})\./.exec(cleanText(dom.querySelector('head > title')?.textContent));
  const eliLanguage = parseEli(url.pathname)?.language;
  const titleBlock = dom.getElementById('PP1Contents');
  const candidates = [
    root.querySelector('p.oj-hd-lg, p.hd-lg')?.textContent,
    reference?.language,
    titleBlock ? childElements(titleBlock, 'div[lang]')[0]?.getAttribute('lang') : undefined,
    dom.querySelector('form[name="multilingualForm"] input[name="from"]')?.getAttribute('value'),
    fromTitle?.[1],
    /^\/legal-content\/([A-Z]{2})[/-]/i.exec(url.pathname)?.[1],
    eliLanguage ? (ELI_LANGUAGES[eliLanguage] ?? eliLanguage) : undefined,
  ];
  for (const candidate of candidates) {
    const language = normalizeLanguage(candidate);
    if (language) return language;
  }
  return 'en';
}

function pdfAttachments(dom: Document, url: URL, languages: string[], celex: string | undefined): Attachment[] {
  const attachments: Attachment[] = [];
  for (const language of languages) {
    const code = language.toUpperCase();
    // Full page: the language and format table. Its hrefs are relative.
    const link = dom.getElementById(`format_language_table_PDF_${code}`);
    const href = absoluteUrl(link?.getAttribute('href'), url);
    if (link && href) {
      attachments.push({
        title: cleanText(link.getAttribute('title')) || `PDF ${code}`,
        url: href,
        type: 'pdf',
        language,
      });
    } else if (celex) {
      // Standalone and multilingual views link no PDF: the URL is predictable.
      attachments.push({
        title: `PDF ${code}`,
        url: `${ORIGIN}/legal-content/${code}/TXT/PDF/?uri=CELEX:${celex}`,
        type: 'pdf',
        language,
      });
    }
  }
  return attachments;
}

/** Title of the multilingual view: first column, between the OJ header row and the institution line. */
function multilingualTitle(table: Element): string {
  const parts: string[] = [];
  const body = childElements(table, 'tbody')[0] ?? table;
  for (const row of childElements(body, 'tr').slice(0, 12)) {
    const text = cleanText(row.firstElementChild?.textContent);
    // Header cells are flattened with " | " separators.
    if (!text || text.includes(' | ')) {
      if (parts.length > 0) break;
      continue;
    }
    if (text.endsWith(',') || EEA_RELEVANCE.test(text) || parts.length >= 5) break;
    parts.push(text);
  }
  return joinTitle(parts);
}

function addNotice(doc: RegDocument, notice: DocNotice): void {
  if (!doc.notices.includes(notice)) doc.notices.push(notice);
}

/**
 * A page that holds no document: only the identity read from the URL stays. The short title and the
 * consolidated notice describe a text, and a CELEX in the URL of an error page must not show as
 * "DORA", consolidated, with no text.
 */
function notADocument(doc: RegDocument): RegDocument {
  delete doc.shortTitle;
  delete doc.consolidated;
  doc.notices = [];
  return doc;
}

function parsePage(dom: Document, url: URL, sink: ElementSink | undefined): RegDocument {
  const doc = emptyDocument({ source: 'eurlex', url: url.href });
  const root = contentRoot(dom);
  const reference = root ? parseReferenceLine(root) : undefined;

  const celex =
    celexFromUrl(url) ??
    parseCelex(dom.querySelector('meta[name="WT.z_docID"]')?.getAttribute('content'))?.celex ??
    celexFromEli(url.pathname) ??
    reference?.celex;
  if (celex) {
    doc.celex = celex;
    doc.id = celex;
    const docType = docTypeFromCelex(celex);
    const shortTitle = shortTitleForCelex(celex);
    if (docType) doc.docType = docType;
    if (shortTitle) doc.shortTitle = shortTitle;
  }

  if (isPdfDocument(dom, url) || PDF_PATH.test(url.pathname)) {
    doc.pageKind = 'pdf';
    return doc;
  }
  if (!root) return notADocument(doc);
  doc.language = detectLanguage(dom, root, url, reference);

  const multilingual = dom.getElementById('multilingualText');
  if (multilingual) {
    const columns = childElements(multilingual.querySelector('tr') ?? multilingual, 'td[lang]')
      .map((cell) => normalizeLanguage(cell.getAttribute('lang')))
      .filter((language) => language !== undefined);
    doc.language = columns[0] ?? doc.language;
    doc.title = multilingualTitle(multilingual);
    doc.attachments = pdfAttachments(dom, url, columns.length > 0 ? columns : [doc.language], celex);
    addNotice(doc, 'multilingual-view');
    return doc;
  }

  const state: State = { doc, sink, usedIds: new Set(), headings: 0 };
  const containers = Array.from(root.querySelectorAll('div.eli-container'));
  const main = containers.find((container) => !container.id.startsWith('anx_'));
  let titleParts: Element[] = [];

  if (containers.length > 0) {
    parseEliDocument(state, main, containers);
    const mainTitle = main ? childElements(main, 'div.eli-main-title')[0] : undefined;
    if (mainTitle) titleParts = childElements(mainTitle, 'p.oj-doc-ti, p.title-doc-first, p.title-doc-last, p.doc-ti');
  } else {
    // Format C, or a format A page without ELI markup: the parent of the first heading holds the flat list.
    const anchor = firstMatch(root, ['p.ti-art, p.oj-ti-art', 'p.doc-ti, p.oj-doc-ti']);
    if (anchor?.parentElement) {
      parseFlatDocument(state, anchor.parentElement);
      titleParts = childElements(anchor.parentElement, 'p.doc-ti, p.oj-doc-ti');
    }
  }
  doc.title = joinTitle(titleParts.map((part) => lineText(part)));

  if (celex?.startsWith('0') || (reference && containers.length > 0)) {
    doc.consolidated = true;
    addNotice(doc, 'consolidated');
  }

  const pageTitle = dom.getElementById('PP1Contents') ? lineText(dom.getElementById('title')) : '';
  const recognised = doc.articles.length + doc.recitals.length + doc.annexes.length > 0;
  if (recognised) {
    doc.pageKind = 'legal-text';
    if (doc.articles.length === 0) addNotice(doc, 'partial');
  } else if (doc.title) {
    // A text is there but none of its structure was recognised.
    addNotice(doc, 'partial');
  } else if (pageTitle && !TAB_WITHOUT_TEXT.test(url.pathname)) {
    // Full page of an act that has no HTML version: title block and format table only.
    doc.pageKind = 'landing';
    doc.title = pageTitle;
    addNotice(doc, 'landing-page');
  } else if (isListingUrl(url)) {
    doc.pageKind = 'listing';
    doc.title = cleanText(dom.querySelector('head > title')?.textContent);
    return doc;
  } else {
    // WAF interstitial, error page ("The requested document does not exist"), tab without text: not a
    // document (yet). See notADocument.
    return notADocument(doc);
  }
  if (!doc.title) doc.title = pageTitle;
  doc.attachments = pdfAttachments(dom, url, [doc.language], celex);
  return doc;
}

export const eurlexAdapter: SiteAdapter = {
  id: 'eurlex',
  hosts: HOSTS,

  matches(url: URL): boolean {
    if (!HOSTS.includes(url.hostname)) return false;
    if (PDF_PATH.test(url.pathname)) return false;
    if (/^\/eli\/[a-z]/i.test(url.pathname)) return true;
    return DOCUMENT_PATH.test(url.pathname) && !TOC_URI.test(uriParameter(url) ?? '');
  },

  parseDocument(dom: Document, context?: ParseContext): RegDocument {
    let href = 'https://invalid.invalid/';
    try {
      const url = pageUrl(dom, context);
      href = url.href;
      return parsePage(dom, url, context?.sink);
    } catch {
      // Unexpected markup must never break the page: report "not a document".
      return emptyDocument({ source: 'eurlex', url: href });
    }
  },
};
