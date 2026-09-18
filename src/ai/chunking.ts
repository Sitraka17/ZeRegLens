/**
 * Splits a unit into chunks that fit the context window of the model.
 *
 * Gemini Nano has 8K to 9K tokens for instructions, input and output, and a long article (DORA
 * Article 3 is about 20 kB) does not fit. Chunks are cut on paragraph boundaries. A single paragraph
 * that is still too long is cut on sentence ends, then on line breaks (points of a list), then after
 * semicolons, and only as a last resort between words: a summary of half a sentence invents things.
 *
 * Sizes are checked with the real token count when the session can measure, otherwise with a
 * character heuristic. Measuring is an IPC round trip to the model process, so the text is measured
 * once to calibrate a characters per token ratio, chunks are built on characters, and each chunk is
 * verified once: 1 + N calls instead of one per paragraph.
 *
 * Pure module: no DOM, no browser API. Cancellation goes through `measure` (it rejects with
 * AiError('aborted')).
 */
import { AiError } from '@/ai/provider';

/** Legal text in French or German tokenises worse than the 4 characters per token of English prose. */
export const CHARS_PER_TOKEN = 3;

/** Share of the quota left unused: tokenisers differ between model versions, and the measure is per text, not per request. */
export const HEADROOM = 0.15;

export const PARAGRAPH_SEPARATOR = '\n\n';

/** Tokens a text costs in one request, instructions included when the caller can count them. */
export type TokenMeasure = (text: string) => Promise<number>;

export interface ChunkOptions {
  /** Hard limit of one chunk, in tokens. Apply `withHeadroom` to the quota before passing it. */
  maxTokens: number;
  /** Real token count. Omitted, or failing, the character heuristic is used. */
  measure?: TokenMeasure;
  /** Joins the paragraphs of a chunk. Default: a blank line. */
  separator?: string;
}

/** Tighter than the calibrated ratio: token density varies along a text (numbers, citations, definitions). */
const CALIBRATION_MARGIN = 0.95;
const REFIT_MARGIN = 0.9;
const MAX_REFIT_DEPTH = 6;
/** Balanced chunks may exceed the mean by this factor, so that paragraphs rarely spill into an extra chunk. */
const BALANCE_SLACK = 1.1;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARS_PER_TOKEN);
}

/** Usable part of a quota, in tokens. */
export function withHeadroom(quota: number): number {
  return Math.max(1, Math.floor(quota * (1 - HEADROOM)));
}

/** Tokens of one text: the real measure when there is one and it works, the heuristic otherwise. */
export function countTokens(text: string, measure?: TokenMeasure): Promise<number> {
  return new Meter(measure).count(text);
}

/**
 * Groups paragraphs into chunks of at most `maxTokens`, in order.
 * Returns one chunk when everything fits, and an empty array when there is no text.
 */
export async function chunkParagraphs(paragraphs: readonly string[], options: ChunkOptions): Promise<string[]> {
  const separator = options.separator ?? PARAGRAPH_SEPARATOR;
  const maxTokens = Math.max(1, Math.floor(options.maxTokens));
  const pieces = paragraphs.map((paragraph) => paragraph.trim()).filter((paragraph) => paragraph !== '');
  if (pieces.length === 0) return [];

  const meter = new Meter(options.measure);
  const full = pieces.join(separator);
  const total = await meter.count(full);
  if (total <= maxTokens) return [full];

  // Characters one token is worth on this very text, a little pessimistic when it was really measured.
  const charsPerToken = (full.length / total) * (meter.real ? CALIBRATION_MARGIN : 1);
  const maxChars = Math.max(1, Math.floor(maxTokens * charsPerToken));
  return fit(pieces, maxChars, { meter, maxTokens, separator }, 0);
}

interface FitContext {
  meter: Meter;
  maxTokens: number;
  separator: string;
}

/** Builds chunks on characters, then verifies each one with the real measure and cuts it again when it is over. */
async function fit(pieces: readonly string[], maxChars: number, context: FitContext, depth: number): Promise<string[]> {
  const chunks: string[] = [];
  for (const group of balance(pieces, maxChars, context.separator.length)) {
    const text = group.join(context.separator);
    if (!context.meter.real || depth >= MAX_REFIT_DEPTH || text.length <= 1) {
      chunks.push(text);
      continue;
    }
    const used = await context.meter.count(text);
    if (used <= context.maxTokens) {
      chunks.push(text);
      continue;
    }
    const tighter = Math.floor(Math.min(maxChars - 1, ((text.length * context.maxTokens) / used) * REFIT_MARGIN));
    chunks.push(...(await fit(group, Math.max(1, tighter), context, depth + 1)));
  }
  return chunks;
}

/**
 * Greedy packing leaves a tiny last chunk, whose few sentences would then weigh as much as a full
 * chunk in the merged summary. Same number of chunks, but of similar sizes, whenever possible.
 */
function balance(pieces: readonly string[], maxChars: number, separatorLength: number): string[][] {
  const flat = pieces.flatMap((piece) => splitToFit(piece, maxChars));
  const greedy = pack(flat, maxChars, separatorLength);
  if (greedy.length < 2) return greedy;
  const totalChars = flat.reduce((sum, piece) => sum + piece.length + separatorLength, -separatorLength);
  const target = Math.min(maxChars, Math.ceil((totalChars / greedy.length) * BALANCE_SLACK));
  const balanced = pack(flat, target, separatorLength);
  return balanced.length <= greedy.length ? balanced : greedy;
}

/** Consecutive pieces are grouped while the group stays within `limit`. A piece above the limit stays alone. */
function pack(pieces: readonly string[], limit: number, separatorLength: number): string[][] {
  const groups: string[][] = [];
  let current: string[] = [];
  let size = 0;
  for (const piece of pieces) {
    const grown = current.length === 0 ? piece.length : size + separatorLength + piece.length;
    if (current.length > 0 && grown > limit) {
      groups.push(current);
      current = [piece];
      size = piece.length;
    } else {
      current.push(piece);
      size = grown;
    }
  }
  if (current.length > 0) groups.push(current);
  return groups;
}

/** Counts tokens with the real measure for as long as it works, then with the heuristic. */
class Meter {
  real: boolean;

  constructor(private readonly measure: TokenMeasure | undefined) {
    this.real = measure !== undefined;
  }

  async count(text: string): Promise<number> {
    if (this.measure && this.real) {
      try {
        const value = await this.measure(text);
        if (Number.isFinite(value) && value >= 0) return value;
      } catch (error) {
        if (error instanceof AiError && error.code === 'aborted') throw error;
      }
      // A broken measure must not stop the summary: QuotaExceededError is caught further down the line.
      this.real = false;
    }
    return estimateTokens(text);
  }
}

/** Offsets at which a new segment starts, ascending, never 0. */
type Splitter = (text: string) => number[];

/**
 * Words that end with a period without ending a sentence, lower case, without the final period.
 * "etc" is left out on purpose: followed by a capital letter it does end the sentence.
 */
const ABBREVIATIONS = new Set([
  'no',
  'nos',
  'nr',
  'art',
  'arts',
  'par',
  'para',
  'paras',
  'pt',
  'pp',
  'cf',
  'e.g',
  'i.e',
  'eg',
  'ie',
  'vs',
  'al',
  'ex',
  'vol',
  'fig',
  'sec',
  'ch',
  'chap',
  'mr',
  'mrs',
  'ms',
  'dr',
  'mm',
  'mme',
  'st',
  'op',
  'cit',
  'ibid',
  'approx',
  'incl',
  'abs',
  'bzw',
  'lit',
  'ziff',
]);

/**
 * Sentence end: closing punctuation, optional closing quotes or brackets, white space.
 * French puts a space before the closing guillemet.
 */
const SENTENCE_END = /[.!?](?:["'\u2019\u201d)\]]|\s?\u00bb)*\s+/g;
/** A sentence starts with a capital letter, a digit, or an opening quote or bracket. */
const SENTENCE_START = /^[\p{Lu}\p{N}"'\u2018\u201c\u00ab([]/u;
/**
 * List label right after a line start or the end of a sentence: "1.", "12a.", "(a).".
 * Whitespace is normalised by the adapters, so paragraph numbers often sit in the middle of a line.
 */
const LABEL_BEFORE = /[\n.!?;:]\s*(?:\([0-9a-zA-Z]{1,4}\)|[0-9]{1,3}[a-z]?)$/;
const LAST_WORD = /([\p{L}.]+)$/u;
const ROMAN_NUMERAL = /^[IVX]$/;
const LOOK_BEHIND = 24;

const sentenceStarts: Splitter = (text) => {
  const starts: number[] = [];
  for (const match of text.matchAll(SENTENCE_END)) {
    const next = match.index + match[0].length;
    if (next >= text.length || !SENTENCE_START.test(text.slice(next, next + 2))) continue;
    if (match[0].startsWith('.') && isAbbreviationAt(text, match.index)) continue;
    starts.push(next);
  }
  return starts;
};

/** True when the period at `index` closes an abbreviation, an initial or a list label instead of a sentence. */
function isAbbreviationAt(text: string, index: number): boolean {
  const from = Math.max(0, index - LOOK_BEHIND);
  // The start of the text counts as a line start.
  const before = (from === 0 ? '\n' : '') + text.slice(from, index);
  if (LABEL_BEFORE.test(before)) return true;
  const word = LAST_WORD.exec(before)?.[1] ?? '';
  // Single letters are initials or labels ("p. 12", "J. Smith"), except the numerals of "Annex I." or "Title V.".
  if (word.length === 1) return !ROMAN_NUMERAL.test(word);
  return ABBREVIATIONS.has(word.toLowerCase());
}

function startsAfter(pattern: RegExp): Splitter {
  return (text) =>
    Array.from(text.matchAll(pattern), (match) => match.index + match[0].length).filter((start) => start < text.length);
}

/** From the most to the least respectful cut. */
const SPLITTERS: readonly Splitter[] = [sentenceStarts, startsAfter(/\n+/g), startsAfter(/;\s+/g), startsAfter(/\s+/g)];

/** Splits a text into sentences. Also used to turn a prose answer of the model into bullets. */
export function splitSentences(text: string): string[] {
  return slices(text, sentenceStarts(text));
}

function slices(text: string, starts: readonly number[]): string[] {
  const out: string[] = [];
  let from = 0;
  for (const start of [...starts, text.length]) {
    const part = text.slice(from, start).trim();
    if (part !== '') out.push(part);
    from = start;
  }
  return out;
}

/**
 * Cuts one paragraph into pieces of at most `maxChars`, on the most respectful boundary that works.
 * Lengths are taken before trimming, which only errs on the safe side.
 */
export function splitToFit(text: string, maxChars: number, level = 0): string[] {
  const limit = Math.max(1, Math.floor(maxChars));
  if (text.length <= limit) return [text];
  const splitter = SPLITTERS[level];
  if (!splitter) return hardCut(text, limit);
  const starts = splitter(text);
  if (starts.length === 0) return splitToFit(text, limit, level + 1);

  const pieces: string[] = [];
  let pieceStart = 0;
  let lastBound = 0;
  for (const bound of [...starts, text.length]) {
    if (bound - pieceStart > limit) {
      if (lastBound > pieceStart) {
        pieces.push(text.slice(pieceStart, lastBound).trim());
        pieceStart = lastBound;
      }
      if (bound - pieceStart > limit) {
        // One segment alone is over the limit: cut it on the next kind of boundary.
        pieces.push(...splitToFit(text.slice(pieceStart, bound).trim(), limit, level + 1));
        pieceStart = bound;
      }
    }
    lastBound = bound;
  }
  if (pieceStart < text.length) pieces.push(text.slice(pieceStart).trim());
  return pieces.filter((piece) => piece !== '');
}

/** A single "word" longer than the limit (a URL, a table flattened without spaces): never crash, cut it. */
function hardCut(text: string, limit: number): string[] {
  const pieces: string[] = [];
  for (let index = 0; index < text.length; index += limit) pieces.push(text.slice(index, index + limit));
  return pieces;
}
