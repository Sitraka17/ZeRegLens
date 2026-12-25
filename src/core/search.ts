/**
 * Full text search in one document: articles, points, sections, recitals, annexes and divisions, in their label,
 * their title and their text. Pure: no DOM, no network, no storage, and nothing of the query is kept.
 *
 * `buildSearchIndex` reads the document once, `search` then answers from the index on every key press.
 *
 * Matching rules:
 * - Case and accents do not count, nor does the kind of apostrophe, hyphen or white space.
 * - Every word of the query must be present. "Quoted words" must follow each other, and so must the parts of
 *   "2022/2554", "third-party" or "28(3)". A phrase never runs from one paragraph into the next.
 * - A word also matches the longer words it begins ("register" finds "registers"), its regular plural ("entity"
 *   finds "entities", "national" finds "nationaux") and, typed in the plural, its singular ("registers" finds
 *   "register", "Leistungen" finds "Leistung"). Nothing else: no fuzzy match, no synonym.
 * - A number matches whole: "28" does not find "280", "2.1" does not find "Article 2(1)" or "Section 4.2.1".
 * - A hyphen inside a word is optional on both sides: "information" finds "infor-" cut at the end of a line and
 *   "mation" on the next one, "subcontracting" finds "sub-contracting".
 * - Next to a reference, the name of the act being read is left out: "article 28 DORA" in DORA is "article 28".
 *
 * Order of the results: the unit named by the query ("art. 28", "point 101", "annexe I"), then the units with every
 * word in their heading, then those with the words of the query side by side, then the others. Within each group,
 * the order of the panel: units and divisions as printed, then recitals, then annexes.
 */
import { actCelex } from '@/core/act-links';
import type { OutlineKind, OutlineNode, Paragraph, PdfPassage, PdfPosition, RegDocument, UnitKind } from '@/core/model';

/** `division` is an entry of the outline (chapter, section...): it has a heading and no text of its own. */
export type SearchKind = UnitKind | 'recital' | 'annex' | 'division';

/** Offsets in a string of the result, `end` excluded. */
export interface TextRange {
  start: number;
  end: number;
}

export interface SearchExcerpt {
  /** One line of plain text, with an ellipsis where a sentence was cut. */
  text: string;
  /** Parts of `text` that match, in order, without overlap. */
  ranges: TextRange[];
}

export interface SearchResult {
  /** Id of the unit, recital, annex or outline node. */
  id: string;
  kind: SearchKind;
  /** As printed. Recitals have no printed label: "Recital 65", in the language of the document. */
  label: string;
  /** Parts of `label` that match. */
  labelRanges: TextRange[];
  title?: string;
  /** Parts of `title` that match. */
  titleRanges: TextRange[];
  /** Page of a document read from a PDF, counted from 1: the one of the passage quoted when there is a `place`. */
  page?: number;
  /** Number of the paragraph to open: the one named by the query ("article 28(3)"), or the one that is quoted. */
  paragraph?: string;
  /** Where the passage quoted is printed, in a document read from a PDF. */
  place?: PdfPosition;
  /** Why the result is there, which is also what the results are sorted by. */
  match: 'reference' | 'title' | 'phrase' | 'text';
  /**
   * Places that match in the label, the title and the text. Where the words are side by side as typed, that is one
   * place, and the same words on their own are left out. 0 for a reference that is not repeated: "article 28(3)".
   */
  matches: number;
  /** Absent when the item has no text. */
  excerpt?: SearchExcerpt;
}

export interface SearchResults {
  /** The first results, at most `limit`. */
  results: SearchResult[];
  /** Number of results before the limit. */
  total: number;
}

export interface SearchOptions {
  /** Largest number of results to return, SEARCH_LIMIT by default. */
  limit?: number;
}

export const SEARCH_LIMIT = 50;

/** Length of an excerpt, and of the part of it that comes before the first match. */
const EXCERPT_LENGTH = 180;
const EXCERPT_LEAD = 50;

// ---------------------------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------------------------

/** Letters that Unicode does not decompose. The degree sign makes "N\u00b0" the same word as "No" and "N\u00ba". */
const LETTERS: Record<string, string> = {
  '\u0153': 'oe',
  '\u00e6': 'ae',
  '\u00df': 'ss',
  '\u00f8': 'o',
  '\u0142': 'l',
  '\u0111': 'd',
  '\u03c2': '\u03c3',
  '\u00b0': 'o',
};

/** Soft hyphen, zero width spaces and joiners: part of the word they sit in, and never seen by the reader. */
const INVISIBLE = String.raw`\u00ad\u200b-\u200d\u2060\ufeff`;
const DROPPED = new RegExp(String.raw`\p{M}|[${INVISIBLE}]`, 'gu');
const WORD = new RegExp(String.raw`(?:[\p{L}\p{N}\u00b0]|\p{M}|[${INVISIBLE}])+`, 'gu');

/** Lower case, without accents, ligatures or invisible characters. */
function fold(value: string): string {
  return value
    .normalize('NFKD')
    .replace(DROPPED, '')
    .toLowerCase()
    .replace(/[\u0153\u00e6\u00df\u00f8\u0142\u0111\u03c2\u00b0]/g, (letter) => LETTERS[letter] ?? letter);
}

/** The letters and digits only: "NIS 2", "NIS-2" and "NIS2" are the same name. */
const lettersOf = (value: string): string => fold(value).replace(/[^\p{L}\p{N}]/gu, '');

interface Token {
  word: string;
  start: number;
  end: number;
  /** What separates it from the word before: a hyphen, the dot of "4.3", the end of a paragraph, or anything else. */
  after: 'hyphen' | 'dot' | 'break' | 'space';
}

const HYPHEN = /^[-\u2010\u2011]\s*$/;
const DIGIT = /\d/;

function* tokens(text: string, folded: Map<string, string>): Generator<Token> {
  let end = 0;
  let before = '';
  // The modifier letter apostrophe counts as a letter in Unicode. Same length, so the offsets do not move.
  for (const match of text.replaceAll('\u02bc', "'").matchAll(WORD)) {
    const [raw] = match;
    let word = folded.get(raw);
    if (word === undefined) folded.set(raw, (word = fold(raw)));
    if (word === '') continue;
    const gap = text.slice(end, match.index);
    let after: Token['after'] = 'space';
    if (gap !== ' ') {
      const digits = DIGIT.test(before.slice(-1)) && DIGIT.test(word.charAt(0));
      const hyphen = HYPHEN.test(gap) || (text[end - 1] === '\u00ad' && gap.trim() === '');
      if (/\n\s*\n/.test(gap)) after = 'break';
      // "24-7" is not "247".
      else if (before !== '' && hyphen && !digits) after = 'hyphen';
      else if (gap === '.' && digits) after = 'dot';
    }
    end = match.index + raw.length;
    before = word;
    yield { word, start: match.index, end, after };
  }
}

// ---------------------------------------------------------------------------------------------
// Index
// ---------------------------------------------------------------------------------------------

/** What a typed reference can name. `mark`: a section that prints no number, shown as "\u00a7 3" by the panel. */
type Sort = UnitKind | OutlineKind | 'recital' | 'annex' | 'mark';

interface Item {
  id: string;
  kind: SearchKind;
  sort: Sort;
  number: string;
  label: string;
  title?: string;
  text: string;
  paragraphs: readonly Paragraph[];
  /** Ids of the divisions that hold it. */
  path: readonly string[];
  page?: number;
  passages?: readonly PdfPassage[];
}

type Part = 'label' | 'title' | 'text';

interface Field {
  item: number;
  part: Part;
  text: string;
}

/** Built by `buildSearchIndex`, read by `search`. What it holds may change: treat it as opaque. */
export interface SearchIndex {
  readonly items: readonly Item[];
  readonly fields: readonly Field[];
  /** Every word of the document, field after field. An empty string ends a paragraph and a field. */
  readonly words: readonly string[];
  readonly starts: readonly number[];
  readonly ends: readonly number[];
  readonly fieldOf: readonly number[];
  /** Positions of the words followed by a hyphen that may be left out, in order and as a set. */
  readonly hyphenated: readonly number[];
  readonly beforeHyphen: ReadonlySet<number>;
  /** Positions of the numbers followed by a dot and another number: the "4" of "4.3". */
  readonly beforeDot: ReadonlySet<number>;
  /** The distinct words, sorted, and where each one is. */
  readonly vocabulary: readonly string[];
  readonly postings: ReadonlyMap<string, readonly number[]>;
  /** Letters of a standard of the Basel Framework, whose paragraphs are cited as "OPE25.3". */
  readonly standard?: string;
  /** What the document is called: its short name, letters and digits only, and the number of the original act. */
  readonly name: string;
  readonly celex?: string;
}

const RECITAL_WORDS: Record<string, string> = { fr: 'Consid\u00e9rant', de: 'Erw\u00e4gungsgrund' };

/** Units and divisions in the order of the text, then recitals and annexes, as in the outline of the panel. */
function itemsOf(document: RegDocument): Item[] {
  const items: Item[] = [];
  const add = (item: Omit<Item, 'page' | 'passages'>, printedPage?: number): void => {
    const page = printedPage ?? document.pdf?.positions[item.id]?.page;
    const passages = document.pdf?.passages?.[item.id];
    items.push({ ...item, ...(page === undefined ? {} : { page }), ...(passages === undefined ? {} : { passages }) });
  };

  const units = new Map(document.articles.map((unit) => [unit.id, unit]));
  const divisions: { node: OutlineNode; path: string[] }[] = [];
  const walk = (nodes: readonly OutlineNode[], path: string[]): void => {
    for (const node of nodes) {
      divisions.push({ node, path });
      walk(node.children, [...path, node.id]);
    }
  };
  walk(document.outline, []);
  const rankOf = new Map(divisions.map(({ node }, rank) => [node.id, rank]));

  let next = 0;
  const addDivisions = (end: number): void => {
    for (; next < end; next++) {
      const division = divisions[next];
      if (!division) return;
      const { node, path } = division;
      // The text under a heading is a unit with the same heading: one result is enough, the one with the text.
      const repeated = node.articleIds.some((id) => {
        const unit = units.get(id);
        if (!unit) return false;
        return node.title === undefined && unit.title !== undefined
          ? unit.title === node.label
          : unit.label === node.label && unit.title === node.title;
      });
      if (repeated) continue;
      const { id, kind: sort, number = '', label, title } = node;
      const heading = title === undefined ? {} : { title };
      add({ id, kind: 'division', sort, number, label, ...heading, text: '', paragraphs: [], path });
    }
  };
  for (const unit of document.articles) {
    addDivisions((rankOf.get(unit.path.at(-1) ?? '') ?? -1) + 1);
    const { id, kind, number, label, title, text, paragraphs, path } = unit;
    const sort = label.startsWith('\u00a7') ? 'mark' : kind;
    const heading = title === undefined ? {} : { title };
    add({ id, kind, sort, number, label, ...heading, text, paragraphs, path }, unit.page);
  }
  addDivisions(divisions.length);

  const recital = RECITAL_WORDS[document.language.slice(0, 2).toLowerCase()] ?? 'Recital';
  for (const { id, number, text } of document.recitals) {
    const label = `${recital} ${number}`;
    add({ id, kind: 'recital', sort: 'recital', number, label, text, paragraphs: [], path: [] });
  }
  for (const { id, number, label, title, text } of document.annexes) {
    const heading = title === undefined ? {} : { title };
    add({ id, kind: 'annex', sort: 'annex', number, label, ...heading, text, paragraphs: [], path: [] });
  }
  return items;
}

/** Reads the whole document once. Keep the index as long as the document is the same. */
export function buildSearchIndex(document: RegDocument): SearchIndex {
  const items = itemsOf(document);
  const fields: Field[] = [];
  const words: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  const fieldOf: number[] = [];
  const hyphenated: number[] = [];
  const beforeDot = new Set<number>();
  const postings = new Map<string, number[]>();
  const folded = new Map<string, string>();

  const push = (word: string, start: number, end: number): void => {
    words.push(word);
    starts.push(start);
    ends.push(end);
    fieldOf.push(fields.length - 1);
  };
  const addField = (item: number, part: Part, text: string | undefined): void => {
    if (!text) return;
    fields.push({ item, part, text });
    for (const { word, start, end, after } of tokens(text, folded)) {
      if (after === 'break') push('', start, start);
      else if (after === 'hyphen') hyphenated.push(words.length - 1);
      else if (after === 'dot') beforeDot.add(words.length - 1);
      const at = postings.get(word);
      if (at) at.push(words.length);
      else postings.set(word, [words.length]);
      push(word, start, end);
    }
    push('', text.length, text.length);
  };
  items.forEach((item, at) => {
    addField(at, 'label', item.label);
    addField(at, 'title', item.title);
    addField(at, 'text', item.text);
  });

  const standard =
    document.source === 'bis' ? /^[a-z]{3}(?=\d|$)/.exec(fold(document.shortTitle ?? ''))?.[0] : undefined;
  // "02014L0065-20260606" is a consolidated version of "32014L0065".
  const celex = document.celex?.replace(/^0(\d{4}[A-Z]\d{4})\b.*$/, '3$1');
  return {
    ...{ items, fields, words, starts, ends, fieldOf, hyphenated, beforeDot, postings },
    beforeHyphen: new Set(hyphenated),
    vocabulary: [...postings.keys()].sort(),
    ...(standard === undefined ? {} : { standard }),
    name: lettersOf(document.shortTitle ?? ''),
    ...(celex === undefined ? {} : { celex }),
  };
}

// ---------------------------------------------------------------------------------------------
// Query
// ---------------------------------------------------------------------------------------------

interface QueryWord {
  /** The word, then its regular plural when it is not the word with letters added. */
  forms: readonly string[];
  /** What it may be the plural of. Only found as a whole word: "acts" is not a search for "actors". */
  singulars: readonly string[];
  /** Longer words do not match. */
  whole: boolean;
  /** Typed after a dot and another number: the "3" of "4.3". */
  dotted?: boolean;
}

/** Words that must follow each other. */
type Phrase = readonly QueryWord[];

/** One thing that must be present. The ways to write it differ by the hyphens only. */
interface Term {
  spellings: readonly Phrase[];
  /** "of", "the", a single letter: must be present, but is neither counted nor highlighted on its own. */
  minor: boolean;
}

interface Query {
  terms: readonly Term[];
  /** All the words as typed, side by side. Absent for a single word and for a query with quotes. */
  asTyped?: readonly Phrase[];
}

/** Words found in nearly every unit. "it" is left out, because of "IT". */
const MINOR_WORDS = new Set(
  (
    'a an and as at by for from in no of on or the to with ' +
    'au aux d de des du en et l la le les ou par pour sur un une ' +
    'das dem den der die ein eine fur im mit oder und von zu zur'
  ).split(' '),
);

/** French "l'", "d'", "qu'" in front of a word: "l'information" is a search for "information". */
const ELISION = /^(?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu|quoiqu)'(?=\p{L})/iu;

/** What a reference is typed with, in the three languages of the panel and whatever the document is written in. */
const REFERENCE_WORDS: readonly [string, readonly Sort[]][] = [
  ['art arts article articles artikel', ['article']],
  ['point points pt pts punkt para paras paragraph paragraphs paragraphe paragraphes par', ['paragraph']],
  ['abs absatz', ['paragraph']],
  ['\u00a7', ['mark', 'paragraph']],
  ['annex annexe annexes anx anh anhang', ['annex']],
  ['recital recitals rec considerant considerants cons consid erwagungsgrund erwg', ['recital']],
  ['chapter chapters chapitre chapitres chap ch kapitel kap', ['chapter']],
  // A PDF also has numbered headings that print no such word: "13.1 Sub-outsourcing".
  ['section sections sec sect abschnitt', ['section', 'subsection', 'heading']],
  ['sub-section subsection sous-section unterabschnitt', ['subsection', 'section', 'heading']],
  ['sub-chapter subchapter sous-chapitre', ['heading', 'section', 'subsection', 'chapter']],
  ['title titles titre titres tit titel', ['title']],
  ['part parts partie parties teil', ['part']],
  ['principle principles principe principes grundsatz', ['principle']],
];
const SORTS = new Map(REFERENCE_WORDS.flatMap(([words, sorts]) => words.split(' ').map((word) => [word, sorts])));

const ROMAN = /^(?=.)m*(?:c[md]|d?c{0,3})(?:x[cl]|l?x{0,3})(?:i[xv]|v?i{0,3})$/;

function plainQuotes(query: string): string {
  return query
    .replace(/[\u2018\u2019\u02bc\u2032\u00b4`]/g, "'")
    .replace(/[\u201c-\u201f\u00ab\u00bb\u2033]/g, '"')
    .replace(/\s+/g, ' ');
}

function plurals(word: string): string[] {
  const irregular = word.replace(/([^aeiou])y$/, '$1ies').replace(/al$/, 'aux');
  return irregular === word || word.length < 3 ? [word] : [word, irregular];
}

/** What a regular plural is the plural of, in the three languages. Some guesses are no words, and then find nothing. */
function singulars(word: string): string[] {
  if (word.length < 4 || DIGIT.test(word)) return [];
  if (word.endsWith('aux')) return [`${word.slice(0, -3)}al`];
  if (/[^s]s$/.test(word)) {
    const stem = word.slice(0, -1);
    if (word.endsWith('ies')) return [`${word.slice(0, -3)}y`, stem];
    return /(?:s|x|z|ch|sh)es$/.test(word) ? [stem, word.slice(0, -2)] : [stem];
  }
  return /(?:ung|heit|keit|schaft|ion|tat)en$/.test(word) ? [word.slice(0, -2)] : [];
}

const queryWord = (word: string): QueryWord => ({ forms: plurals(word), singulars: singulars(word), whole: false });

/** `isReference`: the query names a unit of the document, so that its numbers are complete. */
function parseQuery(text: string, isReference: boolean): Query {
  const terms = new Map<string, Term>();
  const all: QueryWord[] = [];
  const allJoined: QueryWord[] = [];
  let previous = '';

  const addTerm = (words: readonly Token[], isLast: boolean): void => {
    const list = words.map(({ word, after }, at): QueryWord => {
      // "Annex I" is not "Annex II", nor is "Article 5" "Article 5a".
      const isNumber = /^(?:\d.*|[a-z])$/.test(word) || ROMAN.test(word);
      const named = isReference ? !SORTS.has(word) : isNumber && SORTS.has(previous);
      previous = word;
      // The last word may still be growing under the fingers of the reader.
      const growing = isLast && at === words.length - 1;
      const whole = named || (!growing && (MINOR_WORDS.has(word) || /^\p{L}$/u.test(word)));
      return { ...(whole ? { forms: [word], singulars: [], whole } : queryWord(word)), dotted: after === 'dot' };
    });
    // "third-party" also finds "thirdparty", and "infor-mation", pasted from a line that ends there, "information".
    const joined: QueryWord[] = [];
    list.forEach((word, at) => {
      const last = joined.at(-1);
      if (last && words[at]?.after === 'hyphen') {
        joined[joined.length - 1] = queryWord((last.forms[0] ?? '') + (word.forms[0] ?? ''));
      } else joined.push(word);
    });
    all.push(...list);
    allJoined.push(...joined);
    const name = words.map(({ word }) => word).join('-');
    // In "article 28", the number is what the reader looks for.
    const minor = MINOR_WORDS.has(name) || /^\p{L}$/u.test(name) || (isReference && SORTS.has(name));
    const spellings = list.length === joined.length ? [list] : [list, joined];
    if (words.length > 0) terms.set(name, { spellings, minor });
  };

  const folded = new Map<string, string>();
  const segments = text.split('"');
  segments.forEach((segment, at) => {
    const lastSegment = at === segments.length - 1;
    if (at % 2 === 1) {
      addTerm([...tokens(segment, folded)], lastSegment);
      return;
    }
    const chunks = segment.split(' ').filter((chunk) => chunk !== '');
    chunks.forEach((chunk, index) => {
      const elided = ELISION.exec(chunk)?.[0] ?? '';
      // Kept in the phrase, where the text has it too, unless the phrase starts there.
      if (elided !== '' && all.length > 0) {
        const particle = { forms: [fold(elided.slice(0, -1))], singulars: [], whole: true };
        all.push(particle);
        allJoined.push(particle);
      }
      const isLast = lastSegment && index === chunks.length - 1 && !segment.endsWith(' ');
      addTerm([...tokens(chunk.slice(elided.length), folded)], isLast);
    });
  });

  let list = [...terms.values()];
  if (list.every((term) => term.minor)) list = list.map((term) => ({ ...term, minor: false }));
  if (segments.length > 1 || all.length < 2) return { terms: list };
  return { terms: list, asTyped: all.length === allJoined.length ? [all] : [all, allJoined] };
}

// ---------------------------------------------------------------------------------------------
// References: "28", "art. 28", "article 28(3)", "point 101", "annexe I"
// ---------------------------------------------------------------------------------------------

/** What a number on its own can name, most likely first. */
const UNIT_SORTS: readonly Sort[] = ['article', 'paragraph', 'principle', 'section', 'annex', 'recital'];
const DOTTED_SORTS: readonly Sort[] = ['paragraph', 'section', 'subsection', 'heading', 'chapter', 'principle'];
const ROMAN_SORTS: readonly Sort[] = ['annex', 'title', 'chapter', 'section', 'part'];

const LATIN = 'bis|ter|quater|quinquies|sexies|septies|octies|nonies|decies';
/** A value in brackets, a number, a word, or any other sign, which means that the query is not a reference. */
const REFERENCE_TOKEN = new RegExp(
  String.raw`\(?([a-z0-9]{1,5})\)|(\d+(?:[.-]\d+)*(?:\s?(?:${LATIN})|[a-z]{1,2})?(?![a-z\d]))|([a-z]+(?:-[a-z]+)*|\u00a7)|[^\s,.]`,
  'g',
);
const NUMBER_SIGN = /^n(?:o|r|um|umero)?$/;

const FIRST: Record<string, string> = { premier: '1', '1er': '1', '1re': '1', ier: 'i' };

function numberKey(printed: string): string {
  const key = fold(printed).replace(/\s+/g, '');
  return FIRST[key] ?? key;
}

/** "iv" gives "4": annexes and chapters are often typed with the other kind of number. */
function arabic(key: string): string {
  if (!ROMAN.test(key)) return key;
  const values: Record<string, number> = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  const digits = Array.from(key, (letter) => values[letter] ?? 0);
  return String(digits.reduce((sum, value, at) => sum + (value < (digits[at + 1] ?? 0) ? -value : value), 0));
}

/** The items named by the query with, for an article, the paragraph. Empty when the query is not a reference. */
function findReference(index: SearchIndex, query: string): Map<number, string | undefined> {
  const none = new Map<number, string | undefined>();
  const itemAt = (at: number): Item | undefined => index.items[at];

  const named = (value: string, sorts: readonly Sort[], loose: boolean, divisions = true): number[] => {
    const key = numberKey(value);
    const equal = (other: string): boolean => other === key || (loose && arabic(other) === arabic(key));
    return sorts.flatMap((sort) =>
      index.items.flatMap((item, at) =>
        item.sort === sort &&
        item.number !== '' &&
        equal(numberKey(item.number)) &&
        (divisions || item.kind !== 'division')
          ? [at]
          : [],
      ),
    );
  };

  let found: number[] = [];
  let paragraph: string | undefined;
  let sorts: readonly Sort[] | undefined;
  for (const token of fold(query).matchAll(REFERENCE_TOKEN)) {
    const [, bracketed, number, word] = token as (string | undefined)[];
    const wordSorts = word === undefined ? undefined : word === index.standard ? DOTTED_SORTS : SORTS.get(word);
    if (wordSorts) {
      sorts = wordSorts;
      continue;
    }
    if (word !== undefined && NUMBER_SIGN.test(word)) continue;
    const value = bracketed ?? number ?? word;
    if (value === undefined) return none;

    if (found.length === 0) {
      const isRoman = ROMAN.test(value);
      if (sorts) found = named(value, sorts, true);
      // "(65)" is how recitals are printed.
      else if (bracketed !== undefined) found = named(value, ['recital', ...UNIT_SORTS], false, false);
      else if (isRoman) found = named(value, ROMAN_SORTS, false);
      else if (value.includes('.')) found = named(value, DOTTED_SORTS, false);
      else found = named(value, UNIT_SORTS, false, false);
      const cut = value.lastIndexOf('.');
      if (found.length === 0 && cut > 0) {
        // "Article 28.3", when Article 28 has a paragraph 3.
        const last = value.slice(cut + 1);
        const units = named(value.slice(0, cut), sorts ?? UNIT_SORTS, false, false);
        found = units.filter((at) => itemAt(at)?.paragraphs.some(({ number: own }) => own === last));
        paragraph = last;
      }
      if (found.length === 0) return none;
    } else if (sorts) {
      const above = new Set(found.map((at) => itemAt(at)?.id));
      const below = named(value, sorts, true).filter((at) => itemAt(at)?.path.some((id) => above.has(id)));
      if (below.length > 0) found = below;
      else if (sorts.includes('paragraph')) paragraph ??= value;
    } else if (bracketed !== undefined) paragraph ??= value;
    // "28 register", "28 30"
    else return none;
    sorts = undefined;
  }
  const reference = found.map((at): [number, string | undefined] => {
    const own = itemAt(at)?.paragraphs.find(({ number }) => number !== undefined && number === paragraph);
    return [at, own?.number];
  });
  // "28(3)" is Article 28, not Recital 28.
  const precise = reference.filter(([, own]) => own !== undefined);
  return new Map(precise.length > 0 ? precise : reference);
}

/** Between a unit and its act: "article 28 of the DORA Regulation", "point 12 de la circulaire CSSF 24/847". */
const OF_THE_ACT = /^(?:(?:of|the|du|de|la|des|der|circular|circulaire)\s)+/i;

/** No longer text is the name of an act: "of the Regulation (EU) 2022/2554 on digital operational resilience". */
const NAME_LIMIT = 100;

/** The query without the name of the act being read, typed after or before a reference that the act has. */
function withoutOwnName(index: SearchIndex, query: string): string {
  const isOwnName = (typed: string): boolean => {
    // A sentence pasted in the field is cut at each of its words.
    if (typed.length > NAME_LIMIT) return false;
    const name = typed.replace(OF_THE_ACT, '');
    const letters = lettersOf(name);
    return letters !== '' && (letters === index.name || (index.celex !== undefined && actCelex(name) === index.celex));
  };
  const words = query.trim().split(' ');
  for (let at = 1; at < words.length; at++) {
    const [before, after] = [words.slice(0, at).join(' '), words.slice(at).join(' ')];
    if (isOwnName(after) && findReference(index, before).size > 0) return before;
    if (isOwnName(before) && findReference(index, after).size > 0) return after;
  }
  return query;
}

// ---------------------------------------------------------------------------------------------
// Lookup
// ---------------------------------------------------------------------------------------------

/** A run of words of the index. `length`: letters that match in the last one, once folded. */
interface Hit {
  from: number;
  to: number;
  length: number;
}

function fits(token: string, form: string, whole: boolean): boolean {
  if (!token.startsWith(form)) return false;
  if (token.length === form.length) return true;
  return !whole && !(DIGIT.test(form.slice(-1)) && DIGIT.test(token.charAt(form.length)));
}

/** The word at this position, or the words when a hyphen cuts it. */
function matchAt(index: SearchIndex, word: QueryWord, from: number): Hit | undefined {
  const formAt = (form: string, whole: boolean): Hit | undefined => {
    let rest = form;
    for (let to = from; ; to++) {
      const token = index.words[to] ?? '';
      if (token === '') return undefined;
      if (fits(token, rest, whole)) return { from, to, length: rest.length };
      if (!index.beforeHyphen.has(to) || !rest.startsWith(token)) return undefined;
      rest = rest.slice(token.length);
    }
  };
  for (const form of word.forms) {
    const hit = formAt(form, word.whole);
    if (hit) return hit;
  }
  for (const form of word.singulars) {
    const hit = formAt(form, true);
    if (hit) return hit;
  }
  return undefined;
}

/** First word of the vocabulary that is not before `word`. */
function lowerBound(vocabulary: readonly string[], word: string): number {
  let low = 0;
  let high = vocabulary.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((vocabulary[middle] ?? '') < word) low = middle + 1;
    else high = middle;
  }
  return low;
}

function findPhrase(index: SearchIndex, phrase: Phrase): Hit[] {
  const [first, ...others] = phrase;
  if (!first) return [];
  const { vocabulary, postings, words } = index;
  const positions: number[] = [];
  const addAll = (word: string): void => {
    for (const position of postings.get(word) ?? []) positions.push(position);
  };
  for (const form of first.forms) {
    for (let at = lowerBound(vocabulary, form); vocabulary[at]?.startsWith(form); at++) addAll(vocabulary[at] ?? '');
  }
  first.singulars.forEach(addAll);
  for (const form of [...first.forms, ...first.singulars]) {
    for (const position of index.hyphenated) {
      const token = words[position] ?? '';
      if (token.length < form.length && form.startsWith(token)) positions.push(position);
    }
  }
  const hits: Hit[] = [];
  for (const from of positions) {
    // "2.1" is not the end of "4.2.1".
    if (others[0]?.dotted && index.beforeDot.has(from - 1)) continue;
    let hit = matchAt(index, first, from);
    for (const word of others) {
      if (hit) hit = word.dotted && !index.beforeDot.has(hit.to) ? undefined : matchAt(index, word, hit.to + 1);
    }
    if (hit) hits.push({ ...hit, from });
  }
  return hits;
}

/** Hits of one term, by item. */
function findTerm(index: SearchIndex, spellings: readonly Phrase[]): Map<number, Hit[]> {
  const byItem = new Map<number, Hit[]>();
  for (const spelling of spellings) {
    for (const hit of findPhrase(index, spelling)) {
      const item = fieldAt(index, hit)?.item ?? -1;
      const own = byItem.get(item);
      if (own) own.push(hit);
      else byItem.set(item, [hit]);
    }
  }
  return byItem;
}

function fieldAt(index: SearchIndex, hit: Hit): Field | undefined {
  return index.fields[index.fieldOf[hit.from] ?? -1];
}

// ---------------------------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------------------------

/** A place to highlight. `term` and `exact` choose the excerpt. */
interface Place extends TextRange {
  term: number;
  /** The word as typed, not a longer one. */
  exact: boolean;
}

/** Offsets of a hit in the text of its field. */
function placeOf(index: SearchIndex, hit: Hit, text: string, term: number): Place {
  const start = index.starts[hit.from] ?? 0;
  const last = index.starts[hit.to] ?? 0;
  const wordEnd = index.ends[hit.to] ?? last;
  if (index.words[hit.to]?.length === hit.length) {
    // "Article 28(3)" with its closing bracket.
    const open = text.charAt(wordEnd) === ')' && /\([^)]*$/.test(text.slice(start, wordEnd));
    return { start, end: open ? wordEnd + 1 : wordEnd, term, exact: true };
  }
  let end = last;
  let length = 0;
  // Letter by letter, with the accents and invisible characters that follow the last one.
  for (const letter of text.slice(last, wordEnd)) {
    const folded = fold(letter).length;
    if (length >= hit.length && folded > 0) break;
    length += folded;
    end += letter.length;
  }
  return { start, end, term, exact: false };
}

/** The places to highlight in one part of an item, in order, without overlap. */
function placesIn(
  index: SearchIndex,
  part: Part,
  asTyped: readonly Hit[],
  terms: readonly (readonly Hit[])[],
): Place[] {
  const read = (hits: readonly Hit[], term: number): Place[] =>
    hits.flatMap((hit) => {
      const field = fieldAt(index, hit);
      return field?.part === part ? [placeOf(index, hit, field.text, term)] : [];
    });
  const phrases = read(asTyped, 0);
  const places = phrases.length > 0 ? phrases : terms.flatMap(read);
  places.sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Place[] = [];
  for (const place of places) {
    const last = merged.at(-1);
    if (last && place.start < last.end) last.end = Math.max(last.end, place.end);
    else merged.push({ ...place });
  }
  return merged;
}

/** Where the excerpt should be: around the most words of the query, whole ones first, as early as possible. */
function bestPlace(places: readonly Place[]): number {
  let best = 0;
  let top = 0;
  places.forEach((first, at) => {
    const seen = new Map<number, number>();
    for (let k = at; k < places.length; k++) {
      const place = places[k];
      if (!place || place.end > first.start + EXCERPT_LENGTH - EXCERPT_LEAD) break;
      seen.set(place.term, Math.max(seen.get(place.term) ?? 0, place.exact ? 1.01 : 1));
    }
    const score = [...seen.values()].reduce((sum, value) => sum + value, 0);
    if (score > top) [best, top] = [first.start, score];
  });
  return best;
}

/** One line of text around `focus`, cut between two words. With `opening`, the excerpt starts at `focus`. */
function excerptAt(text: string, focus: number, places: readonly Place[], opening: boolean): SearchExcerpt {
  let from = opening ? focus : Math.max(0, Math.min(focus - EXCERPT_LEAD, text.length - EXCERPT_LENGTH));
  if (from > 0 && !opening) {
    // From the start of the line when it is near, else from the next word.
    const line = text.lastIndexOf('\n', focus - 1) + 1;
    if (line >= from) from = line;
    else {
      const space = text.slice(from - 1, focus).search(/\s\S/);
      from = space < 0 ? focus : from + space;
    }
  }
  let to = Math.min(text.length, from + EXCERPT_LENGTH);
  if (to < text.length) {
    const space = text.slice(from, to + 1).search(/\s\S*$/);
    if (space > 0) to = from + space;
  }

  const startsLine = from === 0 || text[from - 1] === '\n';
  let line = startsLine ? '' : '\u2026';
  /** Offset in the excerpt of each character of the text. */
  const offsets: number[] = [];
  for (let at = from; at < to; at++) {
    const letter = text.charAt(at);
    offsets.push(line.length);
    if (!/\s/.test(letter)) line += letter;
    else if (line !== '' && !line.endsWith(' ')) line += ' ';
  }
  line = line.trimEnd();
  if (to < text.length) line = line.replace(/[,;:]$/, '');
  const ranges = places
    .filter((place) => place.start >= from && place.start < to)
    .map((place) => ({
      start: offsets[place.start - from] ?? 0,
      end: Math.min(line.length, (offsets[Math.min(place.end, to) - 1 - from] ?? 0) + 1),
    }));
  // Cut right after a full stop: the sentence is whole, and four dots in a row would say nothing more.
  return { text: to < text.length && !/[.!?]$/.test(line) ? `${line}\u2026` : line, ranges };
}

/** The numbered paragraphs of an article, in order, with their offset in its text. */
function numberedParagraphs(item: Item): { number: string; start: number }[] {
  const numbered: { number: string; start: number }[] = [];
  let cursor = 0;
  for (const { number, text } of item.paragraphs) {
    const start = item.text.indexOf(text, cursor);
    if (start < 0) break;
    if (number !== undefined) numbered.push({ number, start });
    cursor = start + text.length;
  }
  return numbered;
}

/** Where a click leads, inside the item: the paragraph or, in a PDF, the place that holds this offset of its text. */
function destination(item: Item, offset: number): Pick<SearchResult, 'paragraph' | 'place' | 'page'> {
  const paragraph = numberedParagraphs(item).findLast(({ start }) => start <= offset)?.number;
  const passage = item.passages?.findLast(({ start }) => start <= offset);
  return {
    ...(paragraph === undefined ? {} : { paragraph }),
    ...(passage === undefined ? {} : { page: passage.page, place: { page: passage.page, top: passage.top } }),
  };
}

const rangesOf = (places: readonly Place[]): TextRange[] => places.map(({ start, end }) => ({ start, end }));

const MATCH_ORDER: readonly SearchResult['match'][] = ['reference', 'title', 'phrase', 'text'];

/** Searches the document of the index. A query shorter than two characters gives nothing, unless it is a number. */
export function search(index: SearchIndex, query: string, options: SearchOptions = {}): SearchResults {
  let text = plainQuotes(query);
  const typed = fold(text).replace(/[^\p{L}\p{N}]/gu, '');
  if (typed.length < 2 && !/^\p{Nd}$/u.test(typed)) return { results: [], total: 0 };

  let references = findReference(index, text);
  if (references.size === 0) {
    text = withoutOwnName(index, text);
    references = findReference(index, text);
  }
  const { terms, asTyped } = parseQuery(text, references.size > 0);
  const found = terms.map(({ spellings }) => findTerm(index, spellings));
  const phrases = asTyped ? findTerm(index, asTyped) : undefined;
  const quoted = text.includes('"');

  const inHeading = (hits: readonly Hit[] | undefined): boolean =>
    hits?.some((hit) => fieldAt(index, hit)?.part !== 'text') ?? false;
  const matchOf = (at: number): SearchResult['match'] | undefined => {
    if (references.has(at)) return 'reference';
    if (terms.length === 0 || !found.every((term) => term.has(at))) return undefined;
    // "of" may be missing from a title. The word of a reference may not: "chapter 2" is not in the heading "Point 2".
    const optional = (term: Term): boolean => term.minor && references.size === 0;
    if (terms.every((term, k) => optional(term) || inHeading(found[k]?.get(at)))) return 'title';
    if (phrases ? phrases.has(at) : quoted) return 'phrase';
    return 'text';
  };

  const groups = new Map<SearchResult['match'], number[]>(MATCH_ORDER.map((match) => [match, []]));
  // A reference is already sorted, most likely unit first.
  groups.set('reference', [...references.keys()]);
  index.items.forEach((_, at) => {
    const match = matchOf(at);
    if (match && match !== 'reference') groups.get(match)?.push(at);
  });
  const ordered = MATCH_ORDER.flatMap((match) => (groups.get(match) ?? []).map((at) => ({ at, match })));

  const major = found.filter((_, k) => !terms[k]?.minor);
  const results = ordered.slice(0, options.limit ?? SEARCH_LIMIT).flatMap(({ at, match }): SearchResult[] => {
    const item = index.items[at];
    if (!item) return [];
    const whole = phrases?.get(at) ?? [];
    const single = major.map((term) => term.get(at) ?? []);
    const labelPlaces = placesIn(index, 'label', whole, single);
    const titlePlaces = placesIn(index, 'title', whole, single);
    const textPlaces = placesIn(index, 'text', whole, single);
    const paragraph = references.get(at);
    const opening = match === 'reference';
    const named = numberedParagraphs(item).find(({ number }) => number === paragraph)?.start ?? 0;
    const focus = opening ? named : bestPlace(textPlaces);
    // A heading that matches opens the unit at its heading.
    const leadsInside = paragraph !== undefined || (match !== 'title' && !opening && textPlaces.length > 0);
    return [
      {
        id: item.id,
        kind: item.kind,
        label: item.label,
        labelRanges: rangesOf(labelPlaces),
        ...(item.title === undefined ? {} : { title: item.title }),
        titleRanges: rangesOf(titlePlaces),
        ...(item.page === undefined ? {} : { page: item.page }),
        ...(leadsInside ? destination(item, focus) : {}),
        match,
        matches: labelPlaces.length + titlePlaces.length + textPlaces.length,
        ...(item.text === '' ? {} : { excerpt: excerptAt(item.text, focus, textPlaces, opening) }),
      },
    ];
  });
  return { results, total: ordered.length };
}
