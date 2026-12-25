/**
 * Turns the text of a PDF into the RegDocument model, so that the outline, cross-references, glossary, summaries
 * and exports work as they do on a web page. Pure: no pdf.js, no DOM, no network.
 *
 * Written for the circulars of the CSSF, whose unit is the numbered point ("12. The institution shall ..."),
 * and for acts printed article by article. Files without either become sections, one per heading.
 */
import { cleanText } from '@/adapters/dom-utils';
import { parseCssfReference } from '@/adapters/cssf';
import { celexFromUrl, docTypeFromCelex, shortTitleForCelex } from '@/adapters/eurlex';
import {
  emptyDocument,
  type Annex,
  type Article,
  type DocType,
  type OutlineNode,
  type PdfPassage,
  type PdfPosition,
  type Recital,
  type RegDocument,
  type SourceId,
} from '@/core/model';
import { findHeadings, titleBlock, type PdfHeading } from './headings';
import { cleanLines, paragraphsOf, type BodyStyle, type CleanLines, type PdfLine, type PdfParagraph } from './lines';
import { MIN_PAGE_CHARACTERS } from './limits';
import type { PdfContent, PdfFailure, PdfOutcome } from './types';

export interface PdfParseContext {
  /** Address of the file. */
  url: string;
  source: SourceId;
}

const SECTION_SIGN = '\u00a7';
const POINT = /^(\d{1,3})\s*\.\s*(?=[\p{L}\u201c\u201d"\u00ab([])/u;
const RECITAL = /^\((\d{1,3})\)\s*(?=\S)/;
const ARTICLE = /^Art(?:icle|\.)\s+(\d+[a-z]?|premier|1er|unique)\s*(?:$|[.:\u2013-]\s*(.*)$)/i;
/** Points and recitals sit at the usual left position, give or take this many PDF points. */
const INDENT_TOLERANCE = 16;
/** A number may be missing (a point printed inside a table), not a whole run of them. */
const MAX_GAP = 3;
/** Fewer numbered items than this are a list, not the structure of the text. */
const MIN_CHAIN = 3;

interface Numbered {
  index: number;
  number: number;
  /** Length of the matched "12. ". */
  prefix: number;
}

/**
 * The longest run of growing numbers, which leaves out lists numbered inside a point. On a tie, the candidate
 * closest to the usual indent wins, then the first one.
 */
function longestChain(candidates: readonly Numbered[], indentOf: (item: Numbered) => number): Numbered[] {
  const score: number[] = [];
  const before: number[] = [];
  let best = -1;
  candidates.forEach((item, at) => {
    let top = 0;
    let from = -1;
    for (let k = at - 1; k >= 0; k--) {
      const gap = item.number - (candidates[k]?.number ?? 0);
      const value = (score[k] ?? 0) - (gap - 1) * 0.5;
      if (gap >= 1 && gap <= MAX_GAP && value >= top) [top, from] = [value, k];
    }
    score[at] = top + 1 - Math.min(0.4, indentOf(item) / 100);
    before[at] = from;
    if (best < 0 || (score[at] ?? 0) > (score[best] ?? 0)) best = at;
  });
  const chain: Numbered[] = [];
  for (let at = best; at >= 0; at = before[at] ?? -1) {
    const item = candidates[at];
    if (item) chain.unshift(item);
  }
  return chain;
}

function numberedLines(lines: readonly PdfLine[], pattern: RegExp, usable: (index: number) => boolean): Numbered[] {
  const found: Numbered[] = [];
  lines.forEach((line, index) => {
    const match = usable(index) ? pattern.exec(line.text) : null;
    if (match) found.push({ index, number: Number(match[1]), prefix: match[0].length });
  });
  return found;
}

/** Left position shared by most candidates. */
function usualIndent(items: readonly Numbered[], lines: readonly PdfLine[]): number {
  const counts = new Map<number, number>();
  for (const item of items) {
    const x = Math.round((lines[item.index]?.x ?? 0) / 4);
    counts.set(x, (counts.get(x) ?? 0) + 1);
  }
  let best = 0;
  let most = 0;
  for (const [x, count] of counts) if (count > most) [best, most] = [x, count];
  return best * 4;
}

/** Smallest left position that a fair part of the lines share: a list or a stamp does not count as the margin. */
function leftMargin(lines: readonly PdfLine[]): number {
  const counts = new Map<number, number>();
  for (const { x } of lines) counts.set(Math.round(x / 4), (counts.get(Math.round(x / 4)) ?? 0) + 1);
  const shared = [...counts].filter(([, count]) => count >= lines.length * 0.1).map(([x]) => x);
  return shared.length === 0 ? 0 : Math.min(...shared) * 4;
}

/** Files made to be printed on both sides have another margin on even pages: brings their lines to the odd ones. */
function withSameMargin(lines: readonly PdfLine[], body: BodyStyle): readonly PdfLine[] {
  const text = lines.filter((line) => Math.abs(line.size - body.size) < 0.6);
  const [odd, even] = [1, 0].map((side) => leftMargin(text.filter((line) => line.page % 2 === side)));
  const shift = odd && even ? odd - even : 0;
  return shift === 0 ? lines : lines.map((line) => (line.page % 2 === 0 ? { ...line, x: line.x + shift } : line));
}

/** Runs of points. The numbering may restart after a heading (one run per Part), never in the middle of a text. */
function findPoints(
  clean: CleanLines,
  headings: readonly PdfHeading[],
  usable: (index: number) => boolean,
): Numbered[][] {
  const { lines, body } = clean;
  const count = (runs: readonly Numbered[][]): number => runs.reduce((sum, run) => sum + run.length, 0);
  const asPrinted = pointRuns(lines, body, headings, usable);
  const aligned = withSameMargin(lines, body);
  if (aligned === lines) return asPrinted;
  // In a short file, the two margins may differ by chance: the correction must bring more points.
  const corrected = pointRuns(aligned, body, headings, usable);
  return count(corrected) > count(asPrinted) ? corrected : asPrinted;
}

function pointRuns(
  lines: readonly PdfLine[],
  body: BodyStyle,
  headings: readonly PdfHeading[],
  usable: (index: number) => boolean,
): Numbered[][] {
  const all = numberedLines(
    lines,
    POINT,
    (index) => usable(index) && Math.abs((lines[index]?.size ?? 0) - body.size) < 0.6,
  );
  const indent = usualIndent(all, lines);
  const distance = (item: Numbered): number => Math.abs((lines[item.index]?.x ?? 0) - indent);
  const candidates = all.filter((item) => distance(item) <= INDENT_TOLERANCE);

  const runs: Numbered[][] = [[]];
  let next = 0;
  let fresh = false;
  for (const item of candidates) {
    for (let heading = headings[next]; heading && heading.start <= item.index; heading = headings[++next]) fresh = true;
    const run = runs.at(-1) ?? [];
    if (fresh && item.number === 1 && run.length > 0) runs.push([item]);
    else run.push(item);
    fresh = false;
  }
  const chains = runs.map((run) => longestChain(run, distance)).filter((chain) => chain.length > 0);
  return chains.reduce((sum, chain) => sum + chain.length, 0) >= MIN_CHAIN ? chains : [];
}

/** "Article 5" on its own line or before a separator, numbered in order. */
function findArticles(lines: readonly PdfLine[], usable: (index: number) => boolean): Numbered[] {
  const found: Numbered[] = [];
  lines.forEach((line, index) => {
    const match = usable(index) ? ARTICLE.exec(line.text) : null;
    if (!match) return;
    const number = /^\d+/.test(match[1] ?? '') ? parseInt(match[1] ?? '', 10) : 1;
    found.push({
      index,
      number,
      prefix: match[2] === undefined ? line.text.length : line.text.length - match[2].length,
    });
  });
  const chain = longestChain(found, () => 0);
  return chain.length >= MIN_CHAIN ? chain : [];
}

const STOP_WORDS: readonly [string, ReadonlySet<string>][] = [
  ['en', new Set(['the', 'of', 'and', 'to', 'in', 'shall', 'that', 'with', 'by'])],
  ['fr', new Set(['le', 'la', 'les', 'des', 'du', 'et', 'une', 'dans', 'par', 'aux'])],
  ['de', new Set(['der', 'die', 'das', 'und', 'den', 'von', 'zu', 'mit', 'ist'])],
];

/** Language of the text, counted on its most common words: the language declared in the file is often wrong. */
function detectLanguage(lines: readonly PdfLine[], declared: string | undefined): string {
  const counts = new Map<string, number>();
  for (const line of lines.slice(0, 3000)) {
    for (const word of line.text.toLowerCase().split(/[^\p{L}]+/u)) {
      for (const [language, words] of STOP_WORDS) {
        if (words.has(word)) counts.set(language, (counts.get(language) ?? 0) + 1);
      }
    }
  }
  const [first] = [...counts].sort((a, b) => b[1] - a[1]);
  return first?.[0] ?? /^[a-z]{2}/i.exec(declared ?? '')?.[0].toLowerCase() ?? 'en';
}

function fileName(url: string): string {
  const last = url.split(/[?#]/)[0]?.split('/').pop() ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** Names typed by a word processor in the metadata: "Microsoft Word - draft.docx", "untitled". */
const JUNK_TITLE = /microsoft|untitled|\.(?:docx?|pdf|indd)\b|^\W*$/i;
const REFERENCE_LINE = /\b(?:Circula(?:r|ire)|Regulation|R\u00e8glement|Guidelines|Orientations|Directive)\b.*\d/i;

/** "CIRCULAIRE IML 96/125" on its own line: better than a larger "Abrog\u00e9e par ..." stamped above it. */
const CIRCULAR_LINE = /^circula(?:r|ire)\s+(?:CSSF|IML)\s+\d{2}\/\d{1,3}$/i;

const cut = (title: string): string => (title.length > 300 ? `${title.slice(0, 299).trim()}\u2026` : title);

/** "REGULATION (EU) 2022/2554 OF ..." with its date and its subject, printed under it in the same type. */
function actTitle(lines: readonly PdfLine[], start: number): string {
  const first = lines[start];
  const title: string[] = [];
  for (const line of lines.slice(start, start + 12)) {
    if (line.page !== first?.page || line.font !== first.font || Math.abs(line.size - first.size) > 0.3) break;
    title.push(line.text);
  }
  return cut(title.join(' '));
}

function documentTitle(
  printed: string,
  content: PdfContent,
  lines: readonly PdfLine[],
  url: string,
  isAct: boolean,
): string {
  const circular = lines.find((line) => line.page <= 2 && CIRCULAR_LINE.test(line.text));
  if (circular && !/^circula/i.test(printed)) return circular.text;
  if (/\p{L}{3}/u.test(printed)) return cut(printed);
  const at = lines.findIndex((line) => line.page <= 2 && line.text.length < 160 && REFERENCE_LINE.test(line.text));
  const reference = lines[at];
  if (reference && isAct) return actTitle(lines, at);
  if (reference) return reference.text;
  const declared = cleanText(content.title);
  return declared && !JUNK_TITLE.test(declared) ? declared : fileName(url);
}

/** Older circulars print "CIRCULAR CSSF 18/698": the reference is read the same way in both cases. */
function cssfReference(title: string): ReturnType<typeof parseCssfReference> {
  return parseCssfReference(title.replace(/\bCIRCULAR\b/g, 'Circular').replace(/\bCIRCULAIRE\b/g, 'Circulaire'));
}

function documentType(title: string): DocType {
  const earliest = (
    [
      ['circular', /circula(?:r|ire)/i],
      ['guidelines', /guidelines|orientations|leitlinien/i],
      ['directive', /directive|richtlinie/i],
      ['regulation', /regulation|r\u00e8glement|verordnung/i],
    ] as const
  )
    .map(([type, pattern]) => ({ type, at: title.search(pattern) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)[0];
  return earliest?.type ?? 'other';
}

const slug = (number: string): string => number.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-');

const NODE_PREFIX: Record<PdfHeading['kind'], string> = {
  part: 'prt',
  title: 'tis',
  chapter: 'cpt',
  section: 'sct',
  subsection: 'sbs',
  heading: 'hdg',
  annex: 'anx',
};

/** One heading with what follows it, before it becomes an outline node or a unit. */
interface Draft {
  heading: PdfHeading;
  children: Draft[];
  parent?: Draft;
  /** Numbered units under this heading, before any child heading. */
  units: Article[];
  /** Lines between the heading and its first unit or child. */
  own: PdfLine[];
}

const positionOf = (line: PdfLine): PdfPosition => ({ page: line.page, top: Math.round(line.y + line.size) });

/** A paragraph as read, with the number printed in front of it. */
type NumberedParagraph = PdfParagraph & { number?: string };

const PARAGRAPH_BREAK = '\n\n';

class Builder {
  readonly articles: Article[] = [];
  readonly recitals: Recital[] = [];
  readonly annexes: Annex[] = [];
  readonly outline: OutlineNode[] = [];
  readonly rootArticleIds: string[] = [];
  readonly positions: Record<string, PdfPosition> = {};
  readonly passages: Record<string, PdfPassage[]> = {};
  private readonly used = new Set<string>();
  private sequence = 0;

  constructor(
    private readonly body: BodyStyle,
    private readonly words: ReadonlySet<string>,
  ) {}

  id(wanted: string, position: PdfPosition): string {
    let id = wanted;
    for (let copy = 2; this.used.has(id); copy++) id = `${wanted}_${copy}`;
    this.used.add(id);
    this.positions[id] = position;
    return id;
  }

  paragraphs(lines: readonly PdfLine[]): PdfParagraph[] {
    return paragraphsOf(lines, this.body, this.words);
  }

  /** The text of an item, with the place of its paragraphs kept under its id. */
  text(id: string, paragraphs: readonly PdfParagraph[]): string {
    const passages: PdfPassage[] = [];
    let offset = 0;
    for (const { text, places } of paragraphs) {
      for (const { start, line } of places) passages.push({ start: offset + start, ...positionOf(line) });
      offset += text.length + PARAGRAPH_BREAK.length;
    }
    if (passages.length > 0) this.passages[id] = passages;
    return paragraphs.map((paragraph) => paragraph.text).join(PARAGRAPH_BREAK);
  }

  unit(
    init: Omit<Article, 'path' | 'text' | 'page' | 'paragraphs'> & { paragraphs: readonly NumberedParagraph[] },
    position: PdfPosition,
  ): Article {
    const id = this.id(init.id, position);
    const paragraphs = init.paragraphs.map(({ number, text }) => (number === undefined ? { text } : { number, text }));
    return { ...init, id, path: [], paragraphs, text: this.text(id, init.paragraphs), page: position.page };
  }

  /** A unit for text under a heading, numbered in sequence when the heading prints no number. */
  section(heading: PdfHeading, lines: readonly PdfLine[]): Article {
    this.sequence++;
    const { number, label, title } = heading;
    const named = number === undefined ? { title: label } : title === undefined ? {} : { title };
    return this.unit(
      {
        id: number === undefined ? `sec-n${this.sequence}` : `sec-${slug(number)}`,
        kind: 'section',
        number: number ?? String(this.sequence),
        label: number === undefined ? `${SECTION_SIGN} ${this.sequence}` : label,
        ...named,
        paragraphs: this.paragraphs(lines),
      },
      heading,
    );
  }
}

/**
 * Puts the drafts of one level in the outline. Headings that hold nothing but text become units of their parent:
 * a node with a single unit of the same name would only repeat it. A level that mixes both keeps every node,
 * because the panel lists the units of a node after its children.
 */
function placeLevel(
  drafts: readonly Draft[],
  builder: Builder,
  path: string[],
): { nodes: OutlineNode[]; ids: string[] } {
  const leaves = drafts.every((draft) => draft.children.length === 0 && draft.units.length === 0);
  const nodes: OutlineNode[] = [];
  const ids: string[] = [];
  for (const draft of drafts) {
    const { heading } = draft;
    if (leaves) {
      const unit = builder.section(heading, draft.own);
      // "Chapter D. Repealed" is all there is to read.
      if (unit.text === '') {
        unit.text = heading.title ?? heading.label;
        unit.paragraphs = [{ text: unit.text }];
      }
      unit.path = path;
      builder.articles.push(unit);
      ids.push(unit.id);
      continue;
    }
    const prefix = NODE_PREFIX[heading.kind];
    const segment = `${prefix}-${heading.number === undefined ? `n${heading.start}` : slug(heading.number).toUpperCase()}`;
    const parent = path.at(-1);
    const id = builder.id(parent === undefined ? segment : `${parent}.${segment}`, {
      page: heading.page,
      top: Math.round(heading.top),
    });
    const node: OutlineNode = {
      id,
      kind: heading.kind === 'annex' ? 'heading' : heading.kind,
      label: heading.label,
      ...(heading.number === undefined ? {} : { number: heading.number }),
      ...(heading.title === undefined ? {} : { title: heading.title }),
      children: [],
      articleIds: [],
    };
    const own = [...path, id];
    if (draft.own.length > 0) {
      const unit = builder.section(heading, draft.own);
      unit.path = own;
      builder.articles.push(unit);
      node.articleIds.push(unit.id);
    }
    for (const unit of draft.units) {
      unit.path = own;
      builder.articles.push(unit);
      node.articleIds.push(unit.id);
    }
    const below = placeLevel(draft.children, builder, own);
    node.children = below.nodes;
    node.articleIds.push(...below.ids);
    nodes.push(node);
  }
  return { nodes, ids };
}

function noTextLayer(content: PdfContent): boolean {
  const empty = content.pages.filter(
    (page) => page.items.reduce((sum, item) => sum + item.text.trim().length, 0) < MIN_PAGE_CHARACTERS,
  );
  return empty.length > content.pages.length / 2;
}

/** Marks the lines of the annexes: everything from an annex heading to the next heading of the same rank or above. */
function annexRanges(headings: readonly PdfHeading[], total: number): { heading: PdfHeading; end: number }[] {
  const ranges: { heading: PdfHeading; end: number }[] = [];
  headings.forEach((heading, index) => {
    if (heading.kind !== 'annex' || heading.start < (ranges.at(-1)?.end ?? 0)) return;
    const next = headings.slice(index + 1).find((other) => other.rank <= heading.rank);
    ranges.push({ heading, end: next?.start ?? total });
  });
  return ranges;
}

/** Parses the text of a PDF. Never throws and never returns an empty document: a file without text is a failure. */
export function parsePdfContent(content: PdfContent, context: PdfParseContext): PdfOutcome<'document', RegDocument> {
  const failure: PdfFailure = { ok: false, reason: 'no-text-layer' };
  if (noTextLayer(content)) return failure;
  const clean = cleanLines(content);
  const { lines, body, words } = clean;
  if (lines.length === 0) return failure;

  const cover = titleBlock(lines, body);
  const headings = findHeadings(content.bookmarks, clean, cover.indexes);
  const annexes = annexRanges(headings, lines.length);
  const isAnnex = (index: number): boolean =>
    annexes.some((range) => index >= range.heading.start && index < range.end);
  const isHeading = new Set<number>(cover.indexes);
  for (const heading of headings) for (let k = heading.start; k < heading.end; k++) isHeading.add(k);
  const usable = (index: number): boolean => !isHeading.has(index) && !isAnnex(index) && lines[index]?.role !== 'table';

  const language = detectLanguage(lines, content.language);
  const builder = new Builder(body, words);
  const url = context.url.split('#')[0] ?? context.url;
  const celex = context.source === 'eurlex' ? celexFromUrl(new URL(url)) : undefined;
  // An old scan of the Official Journal may print no title that can be read: the address still names the act.
  const printedTitle = documentTitle(cover.title, content, lines, url, celex !== undefined);
  const title = printedTitle || (celex === undefined ? url : `CELEX ${celex}`);
  const shortTitle = celex === undefined ? undefined : shortTitleForCelex(celex);
  const reference = context.source === 'cssf' ? cssfReference(title) : undefined;

  // Articles are often set in the style of a heading: look for them among the headings too.
  const articles = findArticles(lines, (index) => !cover.indexes.has(index) && !isAnnex(index));
  const points = findPoints(clean, headings, usable);
  const pointCount = points.reduce((sum, run) => sum + run.length, 0);
  const byArticle = articles.length >= pointCount || (articles.length >= MIN_CHAIN && context.source === 'eurlex');
  const starts = new Map<number, Numbered & { run: number }>();
  if (byArticle) for (const item of articles) starts.set(item.index, { ...item, run: 0 });
  else
    points.forEach((run, at) => {
      for (const item of run) starts.set(item.index, { ...item, run: at });
    });
  const numbers = byArticle ? [] : points.flat().map((item) => item.number);
  const restarts = new Set(numbers).size < numbers.length;

  const divisions = headings.filter((heading) => !isAnnex(heading.start) && !(byArticle && starts.has(heading.start)));

  // Walk through the text once: every line goes to a heading, a unit or the introduction.
  const roots: Draft[] = [];
  const intro: PdfLine[] = [];
  const looseUnits: Article[] = [];
  let current: Draft | undefined;
  let next = 0;
  let open: { item: Numbered & { run: number }; draft?: Draft; lines: PdfLine[] } | undefined;

  const closeUnit = (): void => {
    if (!open) return;
    const { item, draft } = open;
    const unit = byArticle
      ? articleUnit(open.lines, item, builder)
      : pointUnit(open.lines, item, draft, restarts, language, builder);
    if (unit) (draft?.units ?? looseUnits).push(unit);
    open = undefined;
  };

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line || cover.indexes.has(index)) continue;
    let skipTo = index;
    for (let heading = divisions[next]; heading && heading.start <= index; heading = divisions[++next]) {
      closeUnit();
      let parent = current;
      while (parent && parent.heading.rank >= heading.rank) parent = parent.parent;
      current = { heading, children: [], ...(parent ? { parent } : {}), units: [], own: [] };
      (parent?.children ?? roots).push(current);
      skipTo = Math.max(skipTo, heading.end);
    }
    if (isAnnex(index)) {
      closeUnit();
      continue;
    }
    if (skipTo > index) {
      index = skipTo - 1;
      continue;
    }
    const start = starts.get(index);
    if (start) {
      closeUnit();
      open = { item: start, ...(current ? { draft: current } : {}), lines: [line] };
    } else if (open) open.lines.push(line);
    else if (current) current.own.push(line);
    else intro.push(line);
  }
  closeUnit();

  const preface = byArticle ? takeRecitals(intro, builder) : intro;
  const introText = builder.paragraphs(preface);
  const firstLine = preface[0];
  if (firstLine && introText.reduce((sum, { text }) => sum + text.length, 0) >= MIN_PAGE_CHARACTERS) {
    const name = reference?.shortTitle ?? shortTitle ?? title;
    const unit = builder.unit(
      { id: 'sec-intro', kind: 'section', number: '0', label: SECTION_SIGN, title: name, paragraphs: introText },
      positionOf(firstLine),
    );
    builder.articles.push(unit);
    builder.rootArticleIds.push(unit.id);
  }
  for (const unit of looseUnits) {
    builder.articles.push(unit);
    builder.rootArticleIds.push(unit.id);
  }
  const placed = placeLevel(roots, builder, []);
  builder.rootArticleIds.push(...placed.ids);
  for (const { heading, end } of annexes) {
    // An annex without text is an entry of a list of annexes.
    if (end > heading.end) builder.annexes.push(annexOf(heading, lines.slice(heading.end, end), builder));
  }

  if (builder.articles.length === 0 && builder.annexes.length === 0) return failure;
  // Points may restart in each Part. Articles start at 1.
  const order = byArticle ? [0, ...articles.map((item) => item.number)] : numbers;
  const missing = printedTitle === '' || order.some((number, at) => at > 0 && number > (order[at - 1] ?? 0) + 1);
  return {
    ok: true,
    document: {
      ...emptyDocument({ source: context.source, url }),
      ...(celex === undefined ? {} : { id: celex, celex }),
      title,
      ...(reference ? { shortTitle: reference.shortTitle } : shortTitle ? { shortTitle } : {}),
      language,
      pageKind: 'legal-text',
      docType: reference?.docType ?? (celex ? docTypeFromCelex(celex) : undefined) ?? documentType(title),
      outline: placed.nodes,
      rootArticleIds: builder.rootArticleIds,
      articles: builder.articles,
      recitals: builder.recitals,
      annexes: builder.annexes,
      notices: missing ? ['partial'] : [],
      pdf: {
        pageCount: content.pages.length,
        pageHeights: content.pages.map((page) => page.height),
        positions: builder.positions,
        passages: builder.passages,
        footnotes: clean.footnotes,
      },
    },
  };
}

function withoutPrefix(lines: readonly PdfLine[], prefix: number): PdfLine[] {
  const [first, ...rest] = lines;
  if (!first) return [];
  const text = first.text.slice(prefix).trim();
  return text === '' ? rest : [{ ...first, text }, ...rest];
}

/** "Point 12": the word used by the circulars themselves when they refer to it, in English and in French. */
function pointUnit(
  lines: readonly PdfLine[],
  item: Numbered & { run: number },
  draft: Draft | undefined,
  restarts: boolean,
  language: string,
  builder: Builder,
): Article | undefined {
  const first = lines[0];
  if (!first) return undefined;
  // The numbering restarts in some circulars: "prt-II.pt-1" stays unique and says where the point is.
  let top = draft;
  while (top?.parent) top = top.parent;
  const scope =
    restarts && top?.heading.number !== undefined
      ? `${NODE_PREFIX[top.heading.kind]}-${slug(top.heading.number).toUpperCase()}.`
      : '';
  const word = language === 'de' ? 'Punkt' : 'Point';
  return builder.unit(
    {
      id: `${scope}pt-${item.number}`,
      kind: 'paragraph',
      number: String(item.number),
      label: `${word} ${item.number}`,
      paragraphs: builder.paragraphs(withoutPrefix(lines, item.prefix)),
    },
    positionOf(first),
  );
}

/** "Article 5", its heading when the next lines have another style, then its paragraphs. */
function articleUnit(lines: readonly PdfLine[], item: Numbered, builder: Builder): Article | undefined {
  const first = lines[0];
  if (!first) return undefined;
  const match = ARTICLE.exec(first.text);
  const printed = match?.[1] ?? String(item.number);
  const number = /^\d/.test(printed) && printed !== '1er' ? printed : '1';
  let rest = lines.slice(1);
  let title = match?.[2] ?? '';
  const isTitle =
    title === '' && rest[0] !== undefined && !/^\d+\.|^\(|[.;:]$/.test(rest[0].text) && rest[0].font !== rest[1]?.font;
  if (isTitle) {
    const font = rest[0]?.font;
    let end = 1;
    while (end < 4 && rest[end]?.font === font) end++;
    title = rest
      .slice(0, end)
      .map((line) => line.text)
      .join(' ');
    rest = rest.slice(end);
  } else if (title.length > 150 || /[.;:]$/.test(title)) {
    rest = [{ ...first, text: title }, ...rest];
    title = '';
  }
  // "1. ", "2. " open a numbered paragraph whatever the spacing, as long as they follow each other.
  const groups: { number?: string; lines: PdfLine[] }[] = [{ lines: [] }];
  let expected = 1;
  for (const line of rest) {
    const numbered = /^(\d{1,2})\.\s+(?=\S)/.exec(line.text);
    if (numbered && Number(numbered[1]) === expected) {
      groups.push({ number: String(expected), lines: withoutPrefix([line], numbered[0].length) });
      expected++;
    } else groups.at(-1)?.lines.push(line);
  }
  const paragraphs = groups.flatMap(({ number: own, lines: grouped }) =>
    builder
      .paragraphs(grouped)
      .map((paragraph, at): NumberedParagraph => (own && at === 0 ? { number: own, ...paragraph } : paragraph)),
  );
  const label = /^art\./i.test(first.text) ? `Art. ${printed}` : `Article ${printed}`;
  return builder.unit(
    { id: `art-${number}`, kind: 'article', number, label, ...(title ? { title } : {}), paragraphs },
    positionOf(first),
  );
}

/** Recitals are printed "(1) ..." before the first article. Returns what is left of the introduction. */
function takeRecitals(intro: PdfLine[], builder: Builder): PdfLine[] {
  const all = numberedLines(intro, RECITAL, () => true);
  const indent = usualIndent(all, intro);
  const distance = (item: Numbered): number => Math.abs((intro[item.index]?.x ?? 0) - indent);
  const chain = longestChain(
    all.filter((item) => distance(item) <= INDENT_TOLERANCE),
    distance,
  );
  const first = chain[0];
  if (!first || chain.length < MIN_CHAIN) return intro;
  chain.forEach((item, at) => {
    const lines = intro.slice(item.index, chain[at + 1]?.index ?? intro.length);
    const start = lines[0];
    if (!start) return;
    const id = builder.id(`rct-${item.number}`, positionOf(start));
    const text = builder.text(id, builder.paragraphs(withoutPrefix(lines, item.prefix)));
    builder.recitals.push({ id, number: String(item.number), text });
  });
  return intro.slice(0, first.index);
}

function annexOf(heading: PdfHeading, lines: readonly PdfLine[], builder: Builder): Annex {
  const { number = '', label, title } = heading;
  const position = { page: heading.page, top: Math.round(heading.top) };
  const id = builder.id(number === '' ? 'anx' : `anx-${number}`, position);
  const text = builder.text(id, builder.paragraphs(lines));
  return { id, number, label, ...(title === undefined ? {} : { title }), text };
}
