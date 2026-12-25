/** Finds the headings of a PDF: from its bookmarks when they are good, from the printed lines otherwise. */
import type { OutlineKind } from '@/core/model';
import { appendLine, CONTENTS_HEADING, normalise, type BodyStyle, type CleanLines, type PdfLine } from './lines';
import type { PdfBookmark } from './types';

export interface PdfHeading {
  /** Lines of the heading, as a half-open range. Empty range: the bookmark text is not printed as such. */
  start: number;
  end: number;
  /** Depth used for nesting: smaller is higher. Only the order matters. */
  rank: number;
  kind: OutlineKind | 'annex';
  /** "Chapter 1", "3.2.1", or the whole text when the heading has no number. */
  label: string;
  number?: string;
  title?: string;
  page: number;
  top: number;
}

type HeadingName = Pick<PdfHeading, 'kind' | 'label' | 'number' | 'title'>;

const DIVISIONS: readonly [RegExp, OutlineKind | 'annex', number][] = [
  [/^annexe?$/i, 'annex', 1],
  [/^part(?:ie)?$/i, 'part', 1],
  [/^tit(?:le|re)$/i, 'title', 2],
  [/^chap(?:ter|itre)$/i, 'chapter', 3],
  [/^(?:sub-?chapter|sous-chapitre)$/i, 'heading', 4],
  [/^section$/i, 'section', 5],
  [/^(?:sub-?section|sous-section)$/i, 'subsection', 6],
];
/** Rank of "3." when nothing else ranks it: under every named division. Each dot goes one step down. */
const NUMBERED_RANK = 7;

const NAMES = String.raw`Part(?:ie)?|Tit(?:le|re)|Chap(?:ter|itre)|Sub-?chapter|Sous-chapitre|Section|Sub-?section|Sous-section|Annexe?`;
const ORDINAL = String.raw`[IVXLC]+|\d+(?:\.\d+)*|[A-Z](?=\s*(?:[.:\u2013-]|$))`;
/** "Chapter 1. Definitions", "Section 4.1.1 Outsourcing", "Annexe II : Formulaire", "ANNEX". */
const NAMED = new RegExp(String.raw`^(${NAMES})(?:\s+(${ORDINAL})(?![\p{L}\p{N}]))?\s*[.:\u2013-]*\s*(.*)$`, 'iu');
/** The same with a number, a separator and a capital: what a heading printed at body size must look like. */
const STRICT = new RegExp(
  String.raw`^(?:${NAMES})\s+(?:[IVXLC]+|\d+(?:\.\d+)*)\s*[.:\u2013-]\s*[\p{Lu}"\u201c\u00ab]`,
  'iu',
);
/** "3.2.1. Title", "4 Title". */
const NUMBERED = /^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+(["\u201c\u00ab]?\p{Lu}.*)$/u;

const LETTERED = /^([IVX]{1,5}|[A-Z])\.\s+(["\u201c\u00ab]?\p{Lu}.*)$/u;
/** A heading at body size without a named division: "3.2 Title" or "II. Title" in another font. */
const STYLED = /^(?:\d{1,2}(?:\.\d{1,2}){1,3}\.?|[IVX]{1,5}\.)\s+\p{Lu}/u;
/** "CHAPTER I" alone on its line, with its title under it: the Official Journal prints divisions this way. */
const BARE_DIVISION = new RegExp(String.raw`^(?:${NAMES})\s+(?:[IVXLC]+|\d+[a-z]?)$`, 'iu');
const BARE_ARTICLE = /^Art(?:icle|\.)\s+(?:\d+[a-z]?|premier|1er)$/i;
/** Lines between a division and its first article: other divisions, and titles on two or three lines. */
const MAX_DIVISION_LINES = 10;
/** Printed under the names of the signatories. */
const SIGNATORY = /^(?:Direct|Direkt|Commission de Surveillance)/i;

/** Splits a heading into its label, number and title. `rank` is undefined when the wording gives none. */
function nameHeading(text: string): { name: HeadingName; rank?: number } {
  const named = NAMED.exec(text);
  // "Section heads must ..." and "Part of the ..." are sentences: without a number, only "Annex" is a heading.
  if (named && (named[2] !== undefined || /^annexe?$/i.test(text.replace(/\s*[.:\u2013-].*$/, '')))) {
    const word = named[1] ?? '';
    const number = named[2];
    const division = DIVISIONS.find(([pattern]) => pattern.test(word));
    const title = named[3];
    const name: HeadingName = {
      kind: division?.[1] ?? 'heading',
      label: number === undefined ? word : `${word} ${number}`,
      ...(number === undefined ? {} : { number }),
      ...(title ? { title } : {}),
    };
    return { name, rank: division?.[2] };
  }
  const numbered = NUMBERED.exec(text);
  const number = numbered?.[1];
  if (numbered && number !== undefined) {
    const depth = number.split('.').length - 1;
    return { name: { kind: 'heading', label: number, number, title: numbered[2] }, rank: NUMBERED_RANK + depth };
  }
  // "II. Rapport", "A. Purpose": the number says nothing about the depth, the size does.
  const lettered = LETTERED.exec(text);
  if (lettered?.[1] !== undefined) {
    return { name: { kind: 'heading', label: lettered[1], number: lettered[1], title: lettered[2] } };
  }
  return { name: { kind: 'heading', label: text } };
}

/** Lines that carry no text of the document: the title block of the cover and its copy on the next page. */
export function titleBlock(lines: readonly PdfLine[], body: BodyStyle): { title: string; indexes: Set<number> } {
  const indexes = new Set<number>();
  const firstPage = lines[0]?.page ?? 1;
  let title = '';
  let previous: PdfLine | undefined;
  let copied = false;
  for (const [index, line] of lines.entries()) {
    if (line.page > firstPage + 1) break;
    if (line.size < body.size + 0.9 || nameHeading(line.text).name.number !== undefined) {
      if (previous && previous.page !== firstPage && line.page !== firstPage) copied = true;
      continue;
    }
    // Smaller print between two parts of the copy, such as "as amended by": only words of the title still count.
    if (copied && !normalise(title).includes(normalise(line.text))) break;
    if (title === '' || (previous?.page === line.page && line.page === firstPage && indexes.has(index - 1))) {
      title = title === '' ? line.text : `${title} ${line.text}`;
    }
    indexes.add(index);
    previous = line;
  }
  return { title, indexes };
}

/** Usual and largest distance between two lines of a heading, relative to the font size. */
const HEADING_SPACING = 1.7;
const WIDE_HEADING_SPACING = 2.2;

/** True when the next line continues the heading: same page, same style, normal spacing. */
function continues(line: PdfLine, next: PdfLine | undefined, spacing = HEADING_SPACING): next is PdfLine {
  return (
    next?.page === line.page &&
    Math.abs(next.size - line.size) < 0.3 &&
    next.font === line.font &&
    line.y - next.y < line.size * spacing
  );
}

const isNumberedHeading = (text: string): boolean => {
  const { number, kind } = nameHeading(text).name;
  return number !== undefined || kind === 'annex';
};

/**
 * End of the division that `start` opens ("CHAPTER II", then "ICT risk management"), when only other divisions and
 * their titles stand between it and an article. The wording alone is not enough: a sentence may end with "Chapter II".
 */
function divisionEnd(lines: readonly PdfLine[], start: number): number | undefined {
  if (!BARE_DIVISION.test(lines[start]?.text ?? '')) return undefined;
  let end: number | undefined;
  for (let index = start + 1; index <= start + MAX_DIVISION_LINES; index++) {
    const line = lines[index];
    if (!line) return undefined;
    const isArticle = BARE_ARTICLE.test(line.text);
    if (isArticle || BARE_DIVISION.test(line.text)) end ??= index;
    if (isArticle) return end;
    if (/[.;:,]$/.test(line.text)) return undefined;
  }
  return undefined;
}

/** Headings recognised from the size, the font and the wording of the lines. */
export function detectHeadings(clean: CleanLines, skipped: ReadonlySet<number>): PdfHeading[] {
  const { lines, body, words } = clean;
  const found: { heading: PdfHeading; size: number; ranked: boolean }[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    if (!line || skipped.has(index) || line.role === 'table' || !/\p{L}{2}/u.test(line.text)) continue;
    const bareEnd = divisionEnd(lines, index);
    if (bareEnd !== undefined) {
      const { name, rank = 0 } = nameHeading(line.text);
      let title = '';
      for (const { text } of lines.slice(index + 1, bareEnd)) title = appendLine(title, text, words);
      const heading = { ...name, ...(title ? { title } : {}), start: index, end: bareEnd, rank };
      const top = line.y + line.size;
      found.push({ heading: { ...heading, page: line.page, top }, size: line.size, ranked: true });
      index = bareEnd - 1;
      continue;
    }
    const big = line.size >= body.size + 0.9;
    const styled = line.font !== body.font && line.size >= body.size - 0.6 && line.text.length < 160;
    if (!big && !(styled && (STRICT.test(line.text) || STYLED.test(line.text)))) {
      continue;
    }
    let end = index + 1;
    let text = line.text;
    for (let last = line; ; end++) {
      const next = lines[end];
      if (!continues(last, next) || isNumberedHeading(next.text) || text.length > 240) break;
      text = appendLine(text, next.text, words);
      last = next;
    }
    const { name, rank } = nameHeading(text);
    if (name.number === undefined && (/^\p{Ll}/u.test(text) || SIGNATORY.test(lines[end]?.text ?? ''))) continue;
    found.push({
      heading: { ...name, start: index, end, rank: rank ?? 0, page: line.page, top: line.y + line.size },
      size: line.size,
      ranked: rank !== undefined,
    });
    index = end - 1;
  }

  // "5. Annexes" printed larger than "Title II" is above it, whatever the usual order.
  const ranked = found.filter((item) => item.ranked);
  for (const { heading, size } of ranked) {
    if (heading.rank < NUMBERED_RANK) continue;
    const smaller = ranked.filter((other) => other.heading.rank < NUMBERED_RANK && other.size < size - 1);
    if (smaller.length > 0) heading.rank = Math.min(...smaller.map((other) => other.heading.rank)) - 0.25;
  }
  // A heading that gives no rank takes the one of the ranked headings of its size, or goes just under them.
  for (const { heading, size, ranked: done } of found) {
    if (done) continue;
    const twin = ranked.find((other) => Math.abs(other.size - size) < 0.3);
    const larger = ranked.filter((other) => other.size > size).map((other) => other.heading.rank);
    heading.rank = twin?.heading.rank ?? (larger.length > 0 ? Math.max(...larger) + 0.5 : 0.5);
  }
  return found.map((item) => item.heading);
}

/** Bookmarks left by the word processor: file names, addresses, signatures. */
const JUNK_BOOKMARK = /https?:|www\.|\.(?:docx?|pdf|xlsx?)\b|@|\bsignatur|^_|^\s*$/i;

/** Finds the printed line of a bookmark on its page, or on the next one when the destination is a page end. */
function findPrinted(bookmark: PdfBookmark, lines: readonly PdfLine[], from: number): number {
  const wanted = normalise(bookmark.title);
  const page = bookmark.page ?? 0;
  let best = -1;
  let bestDistance = Infinity;
  for (let index = from; index < lines.length; index++) {
    const line = lines[index];
    if (!line || line.page < page) continue;
    if (line.page > page + 1) break;
    const printed = normalise(line.text);
    const length = Math.min(printed.length, wanted.length, 24);
    if (length < Math.min(4, wanted.length) || printed.slice(0, length) !== wanted.slice(0, length)) continue;
    const distance = Math.abs((bookmark.top ?? line.y) - line.y) + (line.page === page ? 0 : 1000);
    if (distance < bestDistance) [best, bestDistance] = [index, distance];
  }
  return best;
}

interface Bookmarked {
  headings: PdfHeading[];
  valid: number;
  printed: number;
}

/**
 * A bookmark left on a line of the contents: "Governance 4", next to the "Governance" of the real heading. Its line
 * is gone with the contents, so it would be placed on the page after them.
 */
function contentsBookmarks(
  bookmarks: readonly PdfBookmark[],
  clean: CleanLines,
): (bookmark: PdfBookmark, printed: boolean) => boolean {
  const titles = new Set(bookmarks.map((bookmark) => normalise(bookmark.title)));
  const printedPages = new Set(clean.lines.map((line) => line.page));
  return ({ title, page = 0 }, printed) => {
    if (!clean.contentsPages.has(page)) return false;
    const entry = /^(.*\D)\d{1,3}\s*$/.exec(title)?.[1];
    if (entry !== undefined && titles.has(normalise(entry))) return true;
    return !printed && (entry !== undefined || !printedPages.has(page) || CONTENTS_HEADING.test(title.trim()));
  };
}

/** Headings from the bookmarks, with the text printed on the page: bookmarks carry typing errors. */
export function bookmarkHeadings(
  bookmarks: readonly PdfBookmark[],
  clean: CleanLines,
  skipped: ReadonlySet<number>,
): Bookmarked {
  const { lines, words } = clean;
  const result: Bookmarked = { headings: [], valid: 0, printed: 0 };
  const isContents = contentsBookmarks(bookmarks, clean);
  let from = 0;
  for (const bookmark of bookmarks) {
    if (bookmark.page === undefined || JUNK_BOOKMARK.test(bookmark.title) || bookmark.title.length > 300) continue;
    const start = findPrinted(bookmark, lines, from);
    if (skipped.has(start) || isContents(bookmark, start >= 0)) continue;
    result.valid++;
    const line = lines[start];
    if (line) {
      result.printed++;
      const wanted = normalise(bookmark.title);
      let end = start + 1;
      let text = line.text;
      for (let last = line; normalise(text).length < wanted.length - 2; end++) {
        const next = lines[end];
        // The bookmark decides: a line that goes on with its title belongs to the heading, even set further apart.
        const named = next !== undefined && wanted.startsWith(normalise(appendLine(text, next.text, words)));
        if (!continues(last, next, named ? WIDE_HEADING_SPACING : HEADING_SPACING)) break;
        text = appendLine(text, next.text, words);
        last = next;
      }
      const { name } = nameHeading(text);
      const top = line.y + line.size;
      result.headings.push({ ...name, start, end, rank: bookmark.depth, page: line.page, top });
      from = end;
      continue;
    }
    // Not printed as such: the bookmark still says where the part starts.
    const { page, top = Infinity } = bookmark;
    const at = lines.findIndex((l, index) => index >= from && (l.page > page || (l.page === page && l.y <= top)));
    const target = lines[at];
    if (!target) continue;
    const { name } = nameHeading(bookmark.title.replace(/\s+/g, ' ').trim());
    result.headings.push({
      ...name,
      start: at,
      end: at,
      rank: bookmark.depth,
      page: target.page,
      top: target.y + target.size,
    });
    from = at;
  }
  return result;
}

/** Bookmarks win when they are printed in the text and cover at least about as much as the detected headings. */
export function findHeadings(
  bookmarks: readonly PdfBookmark[],
  clean: CleanLines,
  skipped: ReadonlySet<number>,
): PdfHeading[] {
  const detected = detectHeadings(clean, skipped);
  const marked = bookmarkHeadings(bookmarks, clean, skipped);
  const numbered = detected.filter((heading) => heading.number !== undefined || heading.kind === 'annex').length;
  const trusted = marked.valid >= 2 && marked.printed >= marked.valid * 0.5;
  if (!trusted || marked.valid < numbered * 0.8) return detected;
  // Annexes are often added to the file after its bookmarks: without them, the last point would swallow the forms.
  const covered = (heading: PdfHeading): boolean =>
    marked.headings.some((other) => other.start < heading.end && heading.start < Math.max(other.end, other.start + 1));
  const rank = Math.min(...marked.headings.map((heading) => heading.rank));
  const annexes = detected.filter((heading) => heading.kind === 'annex' && !covered(heading));
  return [...marked.headings, ...annexes.map((heading) => ({ ...heading, rank }))].sort((a, b) => a.start - b.start);
}
