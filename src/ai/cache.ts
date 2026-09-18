/**
 * Summary cache, in `browser.storage.local`.
 *
 * PRIVACY DESIGN (store policy): the cache must not amount to a browsing history.
 * - The storage key is a truncated SHA-256 of (url, unit id, output language, hash of the text):
 *   it cannot be read back into a URL, and it changes when a consolidated version changes the text.
 * - The stored value holds the bullets and how they were produced. NO URL, NO title, NO unit label,
 *   NO timestamp. Eviction order comes from a plain counter kept under `sum-meta`, not from a clock.
 * - The disclaimer is not stored: it is attached again by code when an entry is read.
 *
 * Nothing here leaves the machine: storage.local only, never storage.sync.
 */
import { browser } from 'wxt/browser';
import { DISCLAIMER } from '@/ai/prompts';
import type { OutputLanguage, SummaryResult } from '@/ai/provider';

export const MAX_ENTRIES = 400;
export const CACHE_KEY_PREFIX = 'sum:';
export const CACHE_META_KEY = 'sum-meta';

const KEY_HEX_LENGTH = 32;

export interface SummaryCacheKeyInput {
  /** URL of the page. The fragment is ignored: the unit id already says where in the page. */
  url: string;
  /** "art-28" */
  unitId: string;
  /** Text that was summarised: a new consolidated version gives a new key. */
  text: string;
  outputLanguage: OutputLanguage;
}

/** What sits in storage. Deliberately nothing that identifies a page or a moment. */
interface StoredSummary {
  bullets: string[];
  outputLanguage: OutputLanguage;
  provider: SummaryResult['provider'];
  model: string;
  chunks: number;
  /** Value of the counter when the entry was last written or read. Lowest goes first. */
  seq: number;
}

export async function summaryCacheKey(input: SummaryCacheKeyInput): Promise<string> {
  const url = input.url.split('#', 1)[0] ?? '';
  const textHash = await sha256Hex(input.text);
  const digest = await sha256Hex([url, input.unitId, input.outputLanguage, textHash].join('\n'));
  return CACHE_KEY_PREFIX + digest.slice(0, KEY_HEX_LENGTH);
}

/** Reads one entry and marks it as recently used. Malformed entries read as absent. */
export function getCachedSummary(key: string): Promise<SummaryResult | undefined> {
  return serial(async () => {
    if (!isCacheKey(key)) return undefined;
    const stored = asStored((await browser.storage.local.get(key))[key]);
    if (!stored) return undefined;
    try {
      const seq = await nextSeq();
      await browser.storage.local.set({ [key]: { ...stored, seq }, [CACHE_META_KEY]: { seq } });
    } catch {
      // Recency is a nicety: a full or read-only storage must not hide a summary that is there.
    }
    return toResult(stored);
  });
}

/** Batch read for the export. Does not touch recency: exporting a document is not reading 300 units. */
export async function getCachedSummaries(keys: readonly string[]): Promise<Map<string, SummaryResult>> {
  const wanted = [...new Set(keys.filter(isCacheKey))];
  const found = new Map<string, SummaryResult>();
  if (wanted.length === 0) return found;
  const stored = await browser.storage.local.get(wanted);
  for (const key of wanted) {
    const entry = asStored(stored[key]);
    if (entry) found.set(key, toResult(entry));
  }
  return found;
}

/** Writes one entry, then evicts the least recently used ones beyond MAX_ENTRIES. */
export function putCachedSummary(key: string, result: SummaryResult): Promise<void> {
  return serial(async () => {
    if (!isCacheKey(key)) throw new TypeError('Not a summary cache key: use summaryCacheKey().');
    const seq = await nextSeq();
    const stored: StoredSummary = {
      bullets: [...result.bullets],
      outputLanguage: result.outputLanguage,
      provider: result.provider,
      model: result.model,
      chunks: result.chunks,
      seq,
    };
    await browser.storage.local.set({ [key]: stored, [CACHE_META_KEY]: { seq } });
    await evict();
  });
}

/** Removes every cached summary. Returns how many there were. */
export function clearSummaryCache(): Promise<number> {
  return serial(async () => {
    const keys = await cacheKeys();
    await browser.storage.local.remove([...keys, CACHE_META_KEY]);
    return keys.length;
  });
}

export async function summaryCacheCount(): Promise<number> {
  return (await cacheKeys()).length;
}

/**
 * Writes are read-modify-write on the counter: run them one after the other inside a context.
 * Two contexts can still race; the worst case is two entries with the same rank.
 */
let queue: Promise<unknown> = Promise.resolve();

function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function nextSeq(): Promise<number> {
  const meta: unknown = (await browser.storage.local.get(CACHE_META_KEY))[CACHE_META_KEY];
  const current = isRecord(meta) && typeof meta.seq === 'number' && Number.isSafeInteger(meta.seq) ? meta.seq : 0;
  return current + 1;
}

async function evict(): Promise<void> {
  const all = await browser.storage.local.get(null);
  const entries = Object.keys(all)
    .filter(isCacheKey)
    // Malformed entries rank lowest: they go first.
    .map((key) => ({ key, seq: asStored(all[key])?.seq ?? -1 }));
  if (entries.length <= MAX_ENTRIES) return;
  entries.sort((a, b) => a.seq - b.seq);
  await browser.storage.local.remove(entries.slice(0, entries.length - MAX_ENTRIES).map((entry) => entry.key));
}

async function cacheKeys(): Promise<string[]> {
  return Object.keys(await browser.storage.local.get(null)).filter(isCacheKey);
}

function isCacheKey(key: string): boolean {
  return key.startsWith(CACHE_KEY_PREFIX);
}

function toResult(stored: StoredSummary): SummaryResult {
  return {
    bullets: [...stored.bullets],
    disclaimer: DISCLAIMER[stored.outputLanguage],
    outputLanguage: stored.outputLanguage,
    provider: stored.provider,
    model: stored.model,
    chunks: stored.chunks,
  };
}

/** Old or corrupted storage never breaks the panel: anything unexpected reads as a miss. */
function asStored(value: unknown): StoredSummary | undefined {
  if (!isRecord(value)) return undefined;
  const { bullets, outputLanguage, provider, model, chunks, seq } = value;
  if (!Array.isArray(bullets) || bullets.length === 0 || !bullets.every((bullet) => typeof bullet === 'string')) {
    return undefined;
  }
  if (outputLanguage !== 'en' && outputLanguage !== 'fr') return undefined;
  if (provider !== 'local' && provider !== 'remote') return undefined;
  if (typeof model !== 'string' || typeof chunks !== 'number' || typeof seq !== 'number') return undefined;
  return { bullets, outputLanguage, provider, model, chunks, seq };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
