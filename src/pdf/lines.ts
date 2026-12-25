/** From positioned text items to clean lines: grouping, running headers, footnotes, contents pages, paragraphs. */
import { cleanText } from '@/adapters/dom-utils';
import type { PdfContent, PdfPage, PdfRole, PdfTextItem } from './types';

export interface PdfLine {
  page: number;
  /** Left edge of the first item. */
  x: number;
  y: number;
  /** Size and font of the line: those of its longest item. */
  size: number;
  font: string;
  role?: PdfRole;
  text: string;
  /** The line starts with a raised number, as footnotes do. */
  raisedStart: boolean;
}

/** The body text of a document, measured: headings and footnotes are told apart by comparison with it. */
export interface BodyStyle {
  size: number;
  font: string;
  /** Usual distance between two lines of the same paragraph. */
  leading: number;
}

/** A baseline further than this part of the font size starts another line. Numbers may sit 3 pt above their text. */
const LINE_TOLERANCE = 0.45;
/** Digits at most this size, relative to the line, are footnote calls. */
const RAISED_RATIO = 0.72;
const RAISED_NUMBER = /^[\d\s,]+$/;
/** What is left of "(12)" once the number of the footnote is gone. */
const EMPTY_BRACKETS = /[^\S\n]?\([^\S\n]*\)/g;
/** Bullets of the Symbol and Wingdings fonts come out as private use characters. */
const SYMBOL_BULLET = /[\ue000-\uf8ff]/g;

function joinItems(items: readonly PdfTextItem[]): string {
  let text = '';
  let end: number | undefined;
  for (const item of items) {
    const gap = end === undefined ? 0 : item.x - end;
    if (gap > Math.max(1, item.size * 0.13) && !/\s$/.test(text) && !/^\s/.test(item.text)) text += ' ';
    text += item.text;
    end = item.x + item.width;
  }
  return cleanText(text.replace(SYMBOL_BULLET, '\u2022'));
}

/** Lines of one page, top to bottom. */
export function pageLines(page: PdfPage): PdfLine[] {
  const rows: { y: number; size: number; items: PdfTextItem[] }[] = [];
  for (const item of page.items) {
    if (cleanText(item.text) === '') continue;
    const row = rows.find((candidate) => {
      const sameSize = Math.abs(candidate.size - item.size) < 1;
      const tolerance = (sameSize ? item.size : Math.min(8, Math.max(candidate.size, item.size))) * LINE_TOLERANCE;
      return Math.abs(candidate.y - item.y) <= tolerance;
    });
    if (!row) {
      rows.push({ y: item.y, size: item.size, items: [item] });
      continue;
    }
    row.items.push(item);
    if (item.size > row.size) {
      row.size = item.size;
      row.y = item.y;
    }
  }

  const lines: PdfLine[] = [];
  rows.sort((a, b) => b.y - a.y);
  let calls = false;
  for (const [index, row] of rows.entries()) {
    // A footnote call set too high for its line makes a row of its own, just above it.
    const below = rows[index + 1];
    const isLoneCall =
      below !== undefined &&
      row.y - below.y < below.size &&
      row.size <= below.size * RAISED_RATIO &&
      row.items.every((item) => RAISED_NUMBER.test(item.text));
    if (isLoneCall) {
      calls = true;
      continue;
    }
    const items = row.items.sort((a, b) => a.x - b.x);
    const raised = (item: PdfTextItem): boolean =>
      item.size <= row.size * RAISED_RATIO && RAISED_NUMBER.test(item.text);
    const kept = items.filter((item) => !raised(item));
    const hadCall = calls || kept.length < items.length;
    calls = false;
    const first = kept[0];
    if (!first) continue;
    const longest = kept.reduce((best, item) => (item.text.length > best.text.length ? item : best), first);
    const text = joinItems(kept);
    lines.push({
      page: page.number,
      x: first.x,
      y: row.y,
      size: row.size,
      font: longest.font,
      ...(first.role ? { role: first.role } : {}),
      text: hadCall ? text.replace(EMPTY_BRACKETS, '').trim() : text,
      raisedStart: items[0] !== undefined && raised(items[0]),
    });
  }
  return lines;
}

function mostCommon(weights: ReadonlyMap<string, number>): string | undefined {
  let best: string | undefined;
  for (const [key, weight] of weights) if (best === undefined || weight > (weights.get(best) ?? 0)) best = key;
  return best;
}

function add(weights: Map<string, number>, key: string, weight: number): void {
  weights.set(key, (weights.get(key) ?? 0) + weight);
}

/** The size and font that carry the most characters, and the usual line spacing at that size. */
export function measureBody(lines: readonly PdfLine[]): BodyStyle {
  const sizes = new Map<string, number>();
  for (const line of lines) add(sizes, String(line.size), line.text.length);
  const size = Number(mostCommon(sizes) ?? 10);

  const fonts = new Map<string, number>();
  const steps = new Map<string, number>();
  lines.forEach((line, index) => {
    if (line.size !== size) return;
    add(fonts, line.font, line.text.length);
    const next = lines[index + 1];
    if (next?.page !== line.page || next.size !== size) return;
    const step = Math.round((line.y - next.y) * 2) / 2;
    if (step > size * 0.8 && step < size * 2.5) add(steps, String(step), 1);
  });
  return { size, font: mostCommon(fonts) ?? '', leading: Number(mostCommon(steps) ?? size * 1.3) };
}

const TOP_MARGIN = 0.93;
const BOTTOM_MARGIN = 0.1;
/** "12", "iii", "2/46", "- 3 -", "Page 3 of 12", "Page 3 sur 12". */
const PAGE_NUMBER =
  /^(?:page\s*)?[\u2013-]?\s*(?:\d{1,4}|[ivxl]{1,6})\s*(?:(?:[/|]|of|sur|de)\s*\d{1,4})?\s*[\u2013-]?$/i;

/** Removes headers, footers and page numbers: margin lines that come back on a quarter of the pages. */
export function dropRunningLines(lines: readonly PdfLine[], pages: readonly PdfPage[]): PdfLine[] {
  const heights = new Map(pages.map((page) => [page.number, page.height]));
  const inMargin = (line: PdfLine): boolean => {
    const height = heights.get(line.page) ?? 842;
    return line.y > height * TOP_MARGIN || line.y < height * BOTTOM_MARGIN;
  };
  // Without its numbers: the page number may be on the same line as the footer.
  const key = (line: PdfLine): string =>
    line.text
      .toLowerCase()
      .replace(/\d+/g, '#')
      .replace(/(?:[\s#/|]|(?<=\s)[ivxl]+$)+$/, '');
  const seen = new Map<string, Set<number>>();
  for (const line of lines) {
    if (!inMargin(line)) continue;
    const set = seen.get(key(line)) ?? new Set<number>();
    seen.set(key(line), set.add(line.page));
  }
  const threshold = Math.max(3, pages.length * 0.25);
  return lines.filter(
    (line) => !inMargin(line) || !(PAGE_NUMBER.test(line.text) || (seen.get(key(line))?.size ?? 0) >= threshold),
  );
}

/** Splits off the footnotes: the block of smaller lines that ends a page and starts with a number. */
export function splitFootnotes(lines: readonly PdfLine[], body: BodyStyle): { lines: PdfLine[]; footnotes: number } {
  const kept: PdfLine[] = [];
  let footnotes = 0;
  let start = 0;
  while (start < lines.length) {
    const page = lines[start]?.page;
    let end = start;
    while (end < lines.length && lines[end]?.page === page) end++;
    const own = lines.slice(start, end);
    let cut = own.length;
    while (cut > 0 && (own[cut - 1]?.size ?? body.size) <= body.size - 0.6) cut--;
    // The block may begin with the end of a small-print table: the first note is the first numbered line.
    while (cut < own.length && !(own[cut]?.raisedStart || own[cut]?.role === 'note')) cut++;
    footnotes += own.slice(cut).filter((line) => line.raisedStart).length;
    kept.push(...own.slice(0, cut));
    start = end;
  }
  return { lines: kept, footnotes };
}

export const CONTENTS_HEADING =
  /^(?:table of contents|contents|table des mati\u00e8res|sommaire|inhaltsverzeichnis)\s*[.:]?$/i;
/** Dot leaders and page number at the end of an entry. */
const ENTRY_END = /(?:\s*\.{4,}|(?:\s\.){4,}|\s)\s*\d{0,3}$/;
const CONTENTS_ENTRY = /(?:\.{4,}|(?:\.\s){4,}|\s)\s*\d{1,3}$/;
const MAX_CONTENTS_PAGES = 5;

/** Letters and digits only, to compare texts that differ by spaces, quotes and footnote calls. */
export const normalise = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** End of the contents that start at `heading`: where the first entry is printed again, as a real heading. */
function contentsEnd(lines: readonly PdfLine[], heading: number): number | undefined {
  const start = lines[heading];
  const entry = normalise((lines[heading + 1]?.text ?? '').replace(ENTRY_END, '')).slice(0, 24);
  if (!start || entry.length < 5) return undefined;
  const lengths = lines.map((line) => line.text.length).sort((a, b) => a - b);
  const long = (lengths[Math.floor(lengths.length * 0.9)] ?? 0) * 0.75;
  let prose = 0;
  for (let index = heading + 2; index < lines.length; index++) {
    const line = lines[index];
    if (!line || line.page > start.page + MAX_CONTENTS_PAGES) return undefined;
    if (normalise(line.text).startsWith(entry)) return prose <= (index - heading) * 0.4 ? index : undefined;
    if (line.text.replace(ENTRY_END, '').length > long) prose++;
  }
  return undefined;
}

/**
 * Removes the contents pages: they repeat every heading, so they would double the outline. They run from their
 * own title to the place where their first entry comes back, or as long as the lines end with a page number.
 */
export function dropContents(lines: readonly PdfLine[]): PdfLine[] {
  const heading = lines.findIndex((line) => CONTENTS_HEADING.test(line.text));
  const untagged = (part: readonly PdfLine[]): PdfLine[] => part.filter((line) => line.role !== 'contents');
  if (heading < 0) return untagged(lines);
  let end = contentsEnd(lines, heading);
  if (end === undefined) {
    end = heading + 1;
    for (let index = end; index < Math.min(lines.length, end + 4); index++) {
      if (CONTENTS_ENTRY.test(lines[index]?.text ?? '')) end = index + 1;
    }
  }
  return untagged([...lines.slice(0, heading), ...lines.slice(end)]);
}

/** Fewer lines than this on a page are not a list of contents. */
const MIN_ENTRIES = 3;

/**
 * Removes the entries of a contents list that has no title of its own, or whose structure tags miss some lines:
 * "4.1 Impact assessment 55", printed again further on without the number, as a real heading on up to three lines.
 */
export function dropEntries(lines: readonly PdfLine[]): PdfLine[] {
  const texts = lines.map((line) => normalise(line.text));
  const lastPage = new Map<string, number>();
  lines.forEach((line, index) => {
    let printed = '';
    for (let end = index; end < index + 3; end++) {
      printed += texts[end] ?? '';
      lastPage.set(printed, line.page);
    }
  });
  const entries = new Set<number>();
  const perPage = new Map<number, number>();
  lines.forEach((line, index) => {
    const title = normalise(/^(.*\D)\d{1,3}$/.exec(line.text)?.[1] ?? '');
    if (title.length < 5 || (lastPage.get(title) ?? 0) <= line.page) return;
    entries.add(index);
    perPage.set(line.page, (perPage.get(line.page) ?? 0) + 1);
  });
  return lines.filter((line, index) => !(entries.has(index) && (perPage.get(line.page) ?? 0) >= MIN_ENTRIES));
}

/** Words of the document, to tell a word cut at the end of a line from a real compound such as "sous-traitant". */
export function vocabulary(lines: readonly PdfLine[]): Set<string> {
  const words = new Set<string>();
  for (const line of lines) {
    for (const match of line.text.matchAll(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*(?![\p{L}\p{N}-])/gu))
      words.add(match[0].toLowerCase());
  }
  return words;
}

/**
 * Appends a line to a paragraph. A hyphen at the end of a line goes when the document writes the word in one
 * piece elsewhere ("immé-" "diatement"). Otherwise it stays: nearly all of them belong to the word, as in
 * "In-" "Scope" or "sous-" "traitant", and a word glued by mistake is worse than a hyphen too many.
 */
export function appendLine(text: string, line: string, words: ReadonlySet<string>): string {
  if (text === '') return line;
  if (text.endsWith('\u00ad')) return text.slice(0, -1) + line;
  const head = /([\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*)-$/u.exec(text)?.[1];
  const tail = /^[\p{L}\p{N}]+/u.exec(line)?.[0];
  if (head === undefined || tail === undefined) return `${text} ${line}`;
  const cut =
    /^\p{Ll}/u.test(tail) && !words.has(`${head}-${tail}`.toLowerCase()) && words.has((head + tail).toLowerCase());
  return (cut ? text.slice(0, -1) : text) + line;
}

/** "- ", "a) ", "(iv) ", "2) ", "b. ": a new paragraph whatever the spacing. */
const LIST_ITEM =
  /^(?:[-\u2013\u2022\u25aa\u25e6\u2192o]\s|\(?(?:[a-z]|([a-z])\1|[ivx]{1,5}|\d{1,2})\)\s|(?:[a-z]|[ivx]{1,5})\.\s)/;
const SENTENCE_END = /[.;:!?\u00bb\u201d]$/;

export interface PdfParagraph {
  text: string;
  /** Its first line, then the first one on each page it runs on to, with their offset in `text`. */
  places: { start: number; line: PdfLine }[];
}

/** Groups lines into paragraphs, from the spacing between them. */
export function paragraphsOf(lines: readonly PdfLine[], body: BodyStyle, words: ReadonlySet<string>): PdfParagraph[] {
  const paragraphs: PdfParagraph[] = [];
  let open: PdfParagraph = { text: '', places: [] };
  let previous: PdfLine | undefined;
  for (const line of lines) {
    const breaks =
      previous === undefined ||
      LIST_ITEM.test(line.text) ||
      (line.page === previous.page
        ? previous.y - line.y > Math.max(body.leading, line.size * 1.2) * 1.22 || line.size - previous.size > 1
        : SENTENCE_END.test(previous.text));
    if (breaks && open.text !== '') {
      paragraphs.push(open);
      open = { text: '', places: [] };
    }
    const text = appendLine(open.text, line.text, words);
    if (open.text === '' || line.page !== previous?.page) {
      open.places.push({ start: text.length - line.text.length, line });
    }
    open.text = text;
    previous = line;
  }
  if (open.text !== '') paragraphs.push(open);
  return paragraphs;
}

export interface CleanLines {
  /** Lines of the text itself, in reading order. */
  lines: PdfLine[];
  body: BodyStyle;
  words: Set<string>;
  footnotes: number;
  /** Pages where a list of contents was removed: a bookmark may still lead there. */
  contentsPages: ReadonlySet<number>;
}

export function cleanLines(content: PdfContent): CleanLines {
  const all = content.pages.flatMap(pageLines);
  const body = measureBody(all);
  const printed = splitFootnotes(dropRunningLines(all, content.pages), body);
  const lines = dropEntries(dropContents(printed.lines));
  const kept = new Set(lines);
  const contentsPages = new Set(printed.lines.filter((line) => !kept.has(line)).map((line) => line.page));
  return { lines, body, words: vocabulary(lines), footnotes: printed.footnotes, contentsPages };
}
