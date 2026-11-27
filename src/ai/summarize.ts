/**
 * Provider-independent summary pipeline: split, map, reduce, clean up.
 *
 * A provider (local Summarizer API, local Prompt API, remote endpoint) only supplies a SummaryEngine:
 * how to summarise one chunk, how to merge partial summaries, how many tokens fit in one call and,
 * when it can, how to count them. Everything else is shared, so that every provider splits on the
 * same boundaries, cleans the output the same way and fails with the same codes.
 *
 * The output of a model is never trusted as is: bullets are parsed, markdown and duplicates are
 * removed, and any disclaimer the model adds is stripped, because the legal line is appended by
 * code in a fixed wording (see toSummaryResult). The invisible watermark that Edge 158+ inserts
 * into the output of its built-in model is removed too: the visible "AI-generated" notice that
 * comes with every summary marks it instead.
 * The source stays ASCII: typographic characters are written as \u escapes.
 */
import {
  PARAGRAPH_SEPARATOR,
  type TokenMeasure,
  chunkParagraphs,
  countTokens,
  splitSentences,
  withHeadroom,
} from '@/ai/chunking';
import { DISCLAIMER } from '@/ai/prompts';
import { AiError, type OutputLanguage, type SummaryRequest, type SummaryResult } from '@/ai/provider';

export const MAX_BULLETS = 5;
const MAX_DEFINITION_SENTENCES = 3;
/** Levels of "summary of summaries". Each level drifts further from the source: past this, fail instead. */
const MAX_REDUCE_DEPTH = 3;

/** 1-based position of a chunk. `parts: 1` means the unit fits in one call and the answer is the final summary. */
export interface ChunkPosition {
  part: number;
  parts: number;
}

export type SummaryStep = 'chunk' | 'merge';

/**
 * What a provider plugs into the pipeline. Methods return the raw text of the model.
 * A call whose input is too long must reject with AiError('too-long'): the pipeline then cuts smaller, once.
 */
export interface SummaryEngine {
  /**
   * Tokens one call may spend, on the same scale as `measure`: the whole quota when `measure` counts
   * the instructions too, otherwise the quota minus the instructions and the room kept for the answer.
   * The pipeline takes the 15 percent headroom off by itself.
   */
  readonly budget: number;
  /** Real token count of a text for one step. Absent, or failing: 3 characters per token. */
  readonly measure?: (text: string, step: SummaryStep, signal?: AbortSignal) => Promise<number>;
  summarizeChunk: (text: string, position: ChunkPosition, signal?: AbortSignal) => Promise<string>;
  /** `partials`: the bullets of the successive parts, in order, one "- " line each. */
  merge: (partials: string, signal?: AbortSignal) => Promise<string>;
}

export interface PipelineResult {
  bullets: string[];
  /** Number of chunks the unit was split into. */
  chunks: number;
}

/**
 * Summarises one unit. Progress is reported as (done, total) model calls: `total` is the number of
 * chunks, plus one for the merge when there are several, so the bar only fills up when the work is done.
 */
export async function summarizeUnit(request: SummaryRequest, engine: SummaryEngine): Promise<PipelineResult> {
  const { signal } = request;
  throwIfAborted(signal);
  const paragraphs = request.paragraphs.map((paragraph) => paragraph.trim()).filter((paragraph) => paragraph !== '');
  if (paragraphs.length === 0) throw new AiError('bad-response', 'Nothing to summarise: the unit has no text.');

  const run: Run = { engine, signal, maxTokens: withHeadroom(engine.budget) };
  const chunks = await chunkParagraphs(paragraphs, { maxTokens: run.maxTokens, measure: measureFor(run, 'chunk') });
  const queue: Work[] = chunks.map((text) => ({ text, retried: false }));
  const steps = (): number => (queue.length > 1 ? queue.length + 1 : 1);
  request.onProgress?.(0, steps());

  const partials: string[][] = [];
  while (partials.length < queue.length) {
    const work = queue[partials.length];
    if (!work) break;
    const position: ChunkPosition = { part: partials.length + 1, parts: queue.length };
    try {
      const raw = await guarded(signal, () => engine.summarizeChunk(work.text, position, signal));
      partials.push(requireBullets(raw));
      request.onProgress?.(partials.length, steps());
    } catch (error) {
      if (!isTooLong(error) || work.retried) throw error;
      // The count was optimistic (heuristic, or a tokeniser that changed): cut this chunk again, in
      // halves at least, once. Half of the budget alone would leave a small chunk as it is.
      const measure = measureFor(run, 'chunk');
      const half = Math.ceil((await countTokens(work.text, measure)) / 2);
      const smaller = await chunkParagraphs(work.text.split(PARAGRAPH_SEPARATOR), {
        maxTokens: Math.max(1, Math.min(half, Math.floor(run.maxTokens / 2))),
        measure,
      });
      queue.splice(partials.length, 1, ...smaller.map((text) => ({ text, retried: true })));
    }
  }

  const [only] = partials;
  if (partials.length === 1 && only) return { bullets: only, chunks: 1 };
  const bullets = await reduce(partials.flat(), run, 0);
  request.onProgress?.(steps(), steps());
  return { bullets, chunks: queue.length };
}

/** The one place where the disclaimer is attached: by code, in the fixed wording, never by the model. */
export function toSummaryResult(
  outputLanguage: OutputLanguage,
  pipeline: PipelineResult,
  provider: SummaryResult['provider'],
  model: string,
): SummaryResult {
  return {
    bullets: pipeline.bullets,
    disclaimer: DISCLAIMER[outputLanguage],
    outputLanguage,
    provider,
    model,
    chunks: pipeline.chunks,
  };
}

interface Run {
  engine: SummaryEngine;
  signal: AbortSignal | undefined;
  maxTokens: number;
}

interface Work {
  text: string;
  /** Already the result of a second, smaller cut: a new "too long" is final. */
  retried: boolean;
}

function measureFor(run: Run, step: SummaryStep): TokenMeasure | undefined {
  const { measure } = run.engine;
  if (!measure) return undefined;
  return (text) => guarded(run.signal, () => measure(text, step, run.signal));
}

/**
 * Merges the partial bullets into the final ones, by groups and over several levels when they do
 * not fit in one call. `force`: merge even a short list (one half of a merge that was refused).
 */
async function reduce(partials: readonly string[], run: Run, depth: number, force = false): Promise<string[]> {
  const bullets = dedupe(partials);
  // Nothing to gain from one more generation: each bullet is already faithful to its part.
  if (bullets.length <= (force ? 1 : MAX_BULLETS)) return bullets;

  const lines = bullets.map((bullet) => `- ${bullet}`);
  const groups = await chunkParagraphs(lines, {
    maxTokens: run.maxTokens,
    measure: measureFor(run, 'merge'),
    separator: '\n',
  });
  const [first] = groups;
  if (groups.length === 1 && first !== undefined) {
    try {
      return await mergeOnce(first, run);
    } catch (error) {
      if (!isTooLong(error) || depth >= MAX_REDUCE_DEPTH) throw error;
      // The count was optimistic here too: merge each half, then what comes out of them.
      const middle = Math.ceil(bullets.length / 2);
      const head = await reduce(bullets.slice(0, middle), run, depth + 1, true);
      const tail = await reduce(bullets.slice(middle), run, depth + 1, true);
      return await reduce([...head, ...tail], run, depth + 1);
    }
  }

  if (depth >= MAX_REDUCE_DEPTH) throw tooLong();
  const next: string[] = [];
  for (const group of groups) next.push(...(await mergeOnce(group, run)));
  if (next.length >= bullets.length) throw tooLong();
  return reduce(next, run, depth + 1);
}

async function mergeOnce(partials: string, run: Run): Promise<string[]> {
  return requireBullets(await guarded(run.signal, () => run.engine.merge(partials, run.signal)));
}

function tooLong(): AiError {
  return new AiError('too-long', 'The partial summaries of this unit do not fit in the context window of the model.');
}

// Errors and cancellation.

export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new AiError('aborted', 'The request was cancelled.', { cause: signal.reason });
}

/** DOMException AbortError from the built-in AI sessions, from fetch, or an AiError already mapped. */
export function isAbortError(error: unknown): boolean {
  if (error instanceof AiError) return error.code === 'aborted';
  return errorName(error) === 'AbortError';
}

/** `name` of anything thrown. Duck typed: QuotaExceededError is no longer a plain DOMException in recent Chrome. */
export function errorName(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('name' in error)) return '';
  return typeof error.name === 'string' ? error.name : '';
}

function isTooLong(error: unknown): boolean {
  return error instanceof AiError && error.code === 'too-long';
}

/** Runs one model call: checks the signal first, and reports a cancellation as AiError('aborted') whatever was thrown. */
async function guarded<T>(signal: AbortSignal | undefined, task: () => Promise<T>): Promise<T> {
  throwIfAborted(signal);
  try {
    return await task();
  } catch (error) {
    if (signal?.aborted || isAbortError(error)) {
      throw error instanceof AiError ? error : new AiError('aborted', 'The request was cancelled.', { cause: error });
    }
    throw error;
  }
}

// Output clean-up.

/** "- ", "* ", "+ ", a bullet or dash character, "1." "1)" "(1)". Group 1: indentation, group 2: content. */
const BULLET_LINE =
  /^(\s*)(?:[-*+\u2022\u2023\u25e6\u2043\u2219\u00b7\u25aa\u25cf\u2013\u2014]|\(?\d{1,2}[.)])\s+(.*)$/;
const HEADING_LINE = /^\s*#{1,6}\s/;
const HAS_CONTENT = /[\p{L}\p{N}]/u;

/**
 * Watermark of the Edge built-in model (Edge 158+, Summarizer and Prompt APIs): the four code points
 * U+200B U+034F U+2060 U+200B, zero, one or several times, at places chosen by heuristics that
 * change over time (Microsoft, "Watermarking in Windows AI text APIs", October 2026).
 */
const EDGE_WATERMARK = /\u200b\u034f\u2060\u200b/g;
/**
 * What a cut or altered copy leaves behind. None of the three has a use in a plain-text bullet.
 * An alternation, not a class: U+034F is a combining mark.
 */
const WATERMARK_PART = /\u200b|\u034f|\u2060/g;

/**
 * Removes the Edge watermark, whole copies first, then any stray part of one, so that bullet
 * markers, headings and disclaimers are recognised and nothing invisible reaches the panel or an export.
 */
export function stripWatermark(raw: string): string {
  return raw.replace(EDGE_WATERMARK, '').replace(WATERMARK_PART, '');
}

/**
 * Lines a model adds on its own although the rules forbid it. Patterns are narrow on purpose: a real
 * provision may mention legal advice (professional secrecy in AML texts), and dropping it would be worse
 * than keeping a stray disclaimer.
 */
const DISCLAIMER_PATTERNS: readonly RegExp[] = [
  // English. Old wording: "This summary is generated automatically and does not constitute legal advice."
  // Current wording (summaryDisclaimer): "AI-generated summary for reading assistance only. Always verify
  // against the original text. This does not constitute legal advice or an official interpretation."
  /(?:do(?:es)? not|doesn['\u2019]t|is not|isn['\u2019]t|not be (?:considered|construed|taken|relied upon) as|not a substitute for|cannot replace)\s+(?:constitute\s+|provide\s+|offer\s+)?(?:professional\s+)?legal (?:advice|opinion|counsel)/i,
  /^\W*(?:this is )?not legal advice\W*$/i,
  /\b(?:automatically|AI)[- ]generated\b/i,
  /\b(?:navigation and )?reading (?:aid|assistance) only\b/i,
  // Addressed to the reader ("always", "please", "all content"): a provision may say who shall verify what.
  /\b(?:always|please) verify (?:this(?: summary)? |it )?(?:against|with) (?:the )?(?:original text|official sources?)\b/i,
  /\bverify all content against (?:the )?(?:original text|official sources?)\b/i,
  /\bconsult (?:a|an|your) (?:qualified )?(?:lawyer|attorney|legal (?:professional|advis[eo]r|counsel))/i,
  // French. Old: "Ce r\u00e9sum\u00e9 est g\u00e9n\u00e9r\u00e9 automatiquement et ne constitue pas un avis juridique."
  // Current: "R\u00e9sum\u00e9 g\u00e9n\u00e9r\u00e9 par IA, fourni uniquement comme aide \u00e0 la lecture. V\u00e9rifiez toujours
  // avec le texte original. Ceci ne constitue ni un avis juridique ni une interpr\u00e9tation officielle."
  /(?:ne (?:constitue|constituent|remplace|remplacent|saurait|vaut)|n['\u2019]est) (?:pas|ni|en aucun cas)\s+(?:\S+\s+){0,3}?(?:avis|conseils?|consultation) juridiques?/i,
  /(?:summary|r\u00e9sum\u00e9)[^.]{0,40}(?:generated|produced|g\u00e9n\u00e9r\u00e9|produit)[^.]{0,30}(?:automati|\bAI\b|\bIA\b|artificial|artificielle)/i,
  /(?:uniquement|seulement) comme aide \u00e0 la lecture|aide \u00e0 la lecture (?:uniquement|seulement)/i,
  // The imperative only: a provision says who "v\u00e9rifie" or must "v\u00e9rifier".
  /\bv\u00e9rifiez (?:toujours )?(?:avec|aupr\u00e8s des?) (?:le texte original|les sources officielles)/i,
  /\bconsulte[rz] un (?:avocat|juriste|professionnel du droit)/i,
  // German. Old: "Diese Zusammenfassung wird automatisch erstellt und stellt keine Rechtsberatung dar."
  // Current: "KI-generierte Zusammenfassung, nur als Lesehilfe. \u00dcberpr\u00fcfen Sie immer den Originaltext.
  // Dies stellt keine Rechtsberatung oder offizielle Auslegung dar."
  // \b is not used in front of a letter with an umlaut: it only knows ASCII letters.
  /\bKI-generierte Zusammenfassung\b/i,
  /Zusammenfassung[^.]{0,40}(?:automatisch|von (?:einer )?KI|durch (?:eine )?KI)[^.]{0,30}(?:erstellt|generiert|erzeugt)/i,
  /\bnur (?:als )?(?:Navigations- und )?Lesehilfe\b/i,
  /[\u00dc\u00fc]berpr\u00fcfen Sie (?:immer |stets )?(?:alle Inhalte )?(?:den Originaltext|anhand (?:der )?offizielle[nr]? Quellen)/i,
  /\b(?:stellt|stellen|ist|sind|ersetzt|ersetzen) (?:\S+ ){0,2}?keine (?:\S+ )?Rechtsberatung\b/i,
  /^\W*keine Rechtsberatung\W*$/i,
  /\b(?:konsultieren|fragen) Sie (?:einen|Ihren) (?:Anwalt|Rechtsanwalt|Juristen)\b/i,
];

export function isDisclaimer(text: string): boolean {
  return DISCLAIMER_PATTERNS.some((pattern) => pattern.test(text));
}

/**
 * Turns the raw answer of a model into clean bullets: markdown or plain lists, numbered lists, or
 * prose (then one bullet per sentence). Titles, introductions, disclaimers, empty and duplicate
 * bullets are dropped. At most `max` bullets, possibly none.
 */
export function parseBullets(raw: string, max: number = MAX_BULLETS): string[] {
  const items: string[] = [];
  const prose: string[] = [];
  // `open`: the last item can still take continuation lines. `nested`: sub-bullets folded into it so far.
  let open = false;
  let nested = 0;
  for (const rawLine of stripWatermark(raw).replace(/\r\n?/g, '\n').split('\n')) {
    const line = withoutDisclaimer(rawLine);
    // Blank lines, rules ("---"), titles and disclaimers close the current bullet and are dropped.
    if (!HAS_CONTENT.test(line) || HEADING_LINE.test(line)) {
      open = false;
      continue;
    }
    const match = BULLET_LINE.exec(line);
    const last = items.at(-1);
    if (match) {
      const indent = match[1]?.length ?? 0;
      const content = match[2] ?? '';
      const isLabel = last !== undefined && (nested > 0 || /:\s*\**\s*$/.test(last));
      if (open && indent >= 2 && last !== undefined && isLabel) {
        // "- Scope:" followed by sub-bullets: one bullet, not a label and orphans.
        items[items.length - 1] = `${last}${nested === 0 ? ' ' : '; '}${content}`;
        nested += 1;
      } else {
        items.push(content);
        nested = 0;
      }
      open = true;
    } else if (open && last !== undefined) {
      items[items.length - 1] = `${last} ${line.trim()}`;
    } else {
      prose.push(line.trim());
    }
  }

  // Lines before the first bullet are an introduction. Without any bullet, the prose is the answer.
  const isIntroduction = (text: string): boolean => text.endsWith(':');
  const candidates =
    items.length > 0
      ? items
      : splitSentences(prose.filter((line) => !isIntroduction(line)).join(' ')).filter(
          (sentence) => !isIntroduction(sentence),
        );
  return dedupe(candidates.map(cleanBullet).filter((bullet) => HAS_CONTENT.test(bullet))).slice(0, max);
}

/** Bullets of a model answer, or AiError('bad-response') when nothing usable came back. */
export function requireBullets(raw: string, max: number = MAX_BULLETS): string[] {
  const bullets = parseBullets(raw, max);
  if (bullets.length === 0) throw new AiError('bad-response', 'The model returned no usable bullet point.');
  return bullets;
}

/** Cleans the answer to a definition request: plain text, a few sentences at most, no disclaimer. */
export function cleanDefinition(raw: string): string {
  const flat = stripWatermark(raw)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => !HEADING_LINE.test(line))
    .map((line) => BULLET_LINE.exec(line)?.[2] ?? line)
    .join(' ');
  const sentences = splitSentences(stripMarkdown(flat)).filter((sentence) => !isDisclaimer(sentence));
  const definition = unquote(sentences.slice(0, MAX_DEFINITION_SENTENCES).join(' '));
  if (!HAS_CONTENT.test(definition)) throw new AiError('bad-response', 'The model returned no usable definition.');
  return definition;
}

function cleanBullet(text: string): string {
  // Once more on the whole bullet: a disclaimer can be wrapped over two lines.
  return withoutDisclaimer(stripMarkdown(text));
}

/** Drops the disclaimer sentences of a line and keeps the rest: a disclaimer can be glued to a real bullet. */
function withoutDisclaimer(text: string): string {
  if (!isDisclaimer(text)) return text;
  return splitSentences(text)
    .filter((sentence) => !isDisclaimer(sentence))
    .join(' ');
}

/** Removes links, emphasis and code marks, keeps the words, collapses white space. */
function stripMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)\s]*\)/g, '$1')
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])/g, '$1')
    .replace(/(?<![\w_])_(?=[^\s_])(.+?)(?<=[^\s_])_(?![\w_])/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A whole answer wrapped in quotes, as small models like to do. */
function unquote(text: string): string {
  const match = /^["\u201c\u00ab]\s*(.*?)\s*["\u201d\u00bb]$/.exec(text);
  const inner = match?.[1];
  return inner !== undefined && !/["\u201c\u201d\u00ab\u00bb]/.test(inner) ? inner : text;
}

/** First occurrence wins. Case, punctuation and spacing are ignored when comparing. */
function dedupe(bullets: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const bullet of bullets) {
    const key = bullet.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
    if (key === '' || seen.has(key)) continue;
    seen.add(key);
    out.push(bullet);
  }
  return out;
}
