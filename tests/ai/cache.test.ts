import { describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  CACHE_KEY_PREFIX,
  CACHE_META_KEY,
  MAX_ENTRIES,
  clearSummaryCache,
  getCachedSummaries,
  getCachedSummary,
  putCachedSummary,
  summaryCacheCount,
  summaryCacheKey,
} from '@/ai/cache';
import { DISCLAIMER } from '@/ai/prompts';
import type { SummaryResult } from '@/ai/provider';

const URL_DORA = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554';
const TEXT = 'Financial entities shall have in place an internal governance and control framework.';

const BASE = { url: URL_DORA, unitId: 'art-5', text: TEXT, outputLanguage: 'en' } as const;

function summary(extra: Partial<SummaryResult> = {}): SummaryResult {
  return {
    bullets: ['The management body shall define the ICT risk framework.', 'It shall approve it and review it.'],
    disclaimer: DISCLAIMER.en,
    outputLanguage: 'en',
    provider: 'local',
    model: 'gemini-nano (Summarizer API)',
    chunks: 1,
    ...extra,
  };
}

/** A well formed key that no real input produced: enough for the storage tests. */
function keyOf(index: number): string {
  return CACHE_KEY_PREFIX + index.toString(16).padStart(32, '0');
}

async function storedValues(): Promise<Record<string, unknown>> {
  return fakeBrowser.storage.local.get(null);
}

describe('summaryCacheKey', () => {
  it('is "sum:" followed by 32 hexadecimal characters', async () => {
    expect(await summaryCacheKey(BASE)).toMatch(/^sum:[0-9a-f]{32}$/);
  });

  it('is stable for the same input', async () => {
    expect(await summaryCacheKey(BASE)).toBe(await summaryCacheKey({ ...BASE }));
  });

  it('is the documented derivation, so that another implementation finds the same entries', async () => {
    const hex = async (value: string): Promise<string> => {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
      return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
    };
    const expected = (await hex(`${URL_DORA}\nart-5\nen\n${await hex(TEXT)}`)).slice(0, 32);
    expect(await summaryCacheKey(BASE)).toBe(`sum:${expected}`);
  });

  it('changes with the url, the unit, the language and the text', async () => {
    const keys = await Promise.all([
      summaryCacheKey(BASE),
      summaryCacheKey({ ...BASE, url: URL_DORA.replace('32022R2554', '32022L2555') }),
      summaryCacheKey({ ...BASE, unitId: 'art-6' }),
      summaryCacheKey({ ...BASE, outputLanguage: 'fr' }),
      // A consolidated version that changes one word invalidates the entry.
      summaryCacheKey({ ...BASE, text: TEXT.replace('shall', 'may') }),
    ]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('does not let a field bleed into the next one', async () => {
    const a = await summaryCacheKey({ ...BASE, url: 'https://a.example/x', unitId: 'art-1' });
    const b = await summaryCacheKey({ ...BASE, url: 'https://a.example/x\nart-1', unitId: '' });
    expect(a).not.toBe(b);
  });

  it('ignores the fragment of the url', async () => {
    expect(await summaryCacheKey({ ...BASE, url: `${URL_DORA}#art_5` })).toBe(await summaryCacheKey(BASE));
  });
});

describe('summary cache', () => {
  it('misses on an empty cache', async () => {
    expect(await getCachedSummary(await summaryCacheKey(BASE))).toBeUndefined();
    expect(await summaryCacheCount()).toBe(0);
  });

  it('round-trips a summary and attaches the disclaimer again by code', async () => {
    const key = await summaryCacheKey({ ...BASE, outputLanguage: 'fr' });
    const french = summary({ outputLanguage: 'fr', disclaimer: 'whatever the caller passed', chunks: 3 });
    await putCachedSummary(key, french);

    expect(await getCachedSummary(key)).toEqual({ ...french, disclaimer: DISCLAIMER.fr });
    expect(await summaryCacheCount()).toBe(1);
  });

  it('stores no url, no title, no unit, no timestamp: the cache is not a browsing history', async () => {
    const key = await summaryCacheKey(BASE);
    await putCachedSummary(key, summary());
    await getCachedSummary(key);

    const stored = await storedValues();
    expect(Object.keys(stored).sort()).toEqual([CACHE_META_KEY, key].sort());
    expect(Object.keys(stored[key] as object).sort()).toEqual([
      'bullets',
      'chunks',
      'model',
      'outputLanguage',
      'provider',
      'seq',
    ]);
    expect(stored[CACHE_META_KEY]).toEqual({ seq: 2 });

    const dump = JSON.stringify(stored);
    for (const secret of ['eur-lex', 'europa', 'http', 'CELEX', '32022R2554', 'art-5', 'art_5', TEXT.slice(0, 20)]) {
      expect(dump).not.toContain(secret);
    }
    // No clock value: neither epoch milliseconds or seconds, nor an ISO date.
    expect(dump).not.toMatch(/\d{9,}/);
    expect(dump).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    // The disclaimer is fixed text: it is not stored either.
    expect(dump).not.toContain('legal advice');
  });

  it('never touches storage.sync', async () => {
    await putCachedSummary(await summaryCacheKey(BASE), summary());
    expect(await fakeBrowser.storage.sync.get(null)).toEqual({});
  });

  it('overwrites an entry in place', async () => {
    const key = await summaryCacheKey(BASE);
    await putCachedSummary(key, summary());
    await putCachedSummary(key, summary({ bullets: ['Only one now.'], provider: 'remote', model: 'mistral-small' }));
    expect(await summaryCacheCount()).toBe(1);
    expect(await getCachedSummary(key)).toMatchObject({ bullets: ['Only one now.'], provider: 'remote' });
  });

  it('reads malformed entries as misses and refuses foreign keys', async () => {
    await fakeBrowser.storage.local.set({
      [keyOf(1)]: { bullets: 'not an array', outputLanguage: 'en', provider: 'local', model: 'm', chunks: 1, seq: 1 },
      [keyOf(2)]: { bullets: ['ok'], outputLanguage: 'de', provider: 'local', model: 'm', chunks: 1, seq: 2 },
      [keyOf(3)]: null,
      settings: { aiMode: 'remote', remote: { apiKey: 'secret' } },
    });
    expect(await getCachedSummary(keyOf(1))).toBeUndefined();
    expect(await getCachedSummary(keyOf(2))).toBeUndefined();
    expect(await getCachedSummary(keyOf(3))).toBeUndefined();
    // The cache API cannot be used to read or overwrite anything else in storage.
    expect(await getCachedSummary('settings')).toBeUndefined();
    expect((await getCachedSummaries(['settings', keyOf(2)])).size).toBe(0);
    await expect(putCachedSummary('settings', summary())).rejects.toThrow(TypeError);
    expect((await storedValues()).settings).toEqual({ aiMode: 'remote', remote: { apiKey: 'secret' } });
  });

  it('gets several entries at once, for the export', async () => {
    await putCachedSummary(keyOf(1), summary({ bullets: ['One.'] }));
    await putCachedSummary(keyOf(2), summary({ bullets: ['Two.'], outputLanguage: 'fr' }));
    const before = await storedValues();

    const found = await getCachedSummaries([keyOf(1), keyOf(2), keyOf(3), keyOf(1)]);
    expect([...found.keys()]).toEqual([keyOf(1), keyOf(2)]);
    expect(found.get(keyOf(1))?.bullets).toEqual(['One.']);
    expect(found.get(keyOf(2))?.disclaimer).toBe(DISCLAIMER.fr);
    expect((await getCachedSummaries([])).size).toBe(0);
    // An export is not a read of every unit: recency is left alone.
    expect(await storedValues()).toEqual(before);
  });

  it('clears the summaries and nothing else, and reports how many there were', async () => {
    await fakeBrowser.storage.local.set({ settings: { aiMode: 'off' } });
    await putCachedSummary(keyOf(1), summary());
    await putCachedSummary(keyOf(2), summary());
    await putCachedSummary(keyOf(3), summary());

    expect(await clearSummaryCache()).toBe(3);
    expect(await summaryCacheCount()).toBe(0);
    expect(await storedValues()).toEqual({ settings: { aiMode: 'off' } });
    expect(await clearSummaryCache()).toBe(0);
  });

  it('numbers the entries with a counter that only grows, even after a clear of single entries', async () => {
    await putCachedSummary(keyOf(1), summary());
    await putCachedSummary(keyOf(2), summary());
    await putCachedSummary(keyOf(1), summary());
    const stored = await storedValues();
    expect((stored[keyOf(1)] as { seq: number }).seq).toBe(3);
    expect((stored[keyOf(2)] as { seq: number }).seq).toBe(2);
    expect(stored[CACHE_META_KEY]).toEqual({ seq: 3 });
  });

  it('keeps concurrent writes consistent', async () => {
    await Promise.all(Array.from({ length: 20 }, (_, index) => putCachedSummary(keyOf(index), summary())));
    const stored = await storedValues();
    const sequence = Array.from({ length: 20 }, (_, index) => (stored[keyOf(index)] as { seq: number }).seq);
    expect(new Set(sequence).size).toBe(20);
    expect(stored[CACHE_META_KEY]).toEqual({ seq: 20 });
  });
});

describe('eviction', () => {
  /** Fills the cache through storage directly: 400 real writes would only test the fake browser. */
  async function fill(count: number): Promise<void> {
    const entries: Record<string, unknown> = { [CACHE_META_KEY]: { seq: count } };
    for (let index = 1; index <= count; index += 1) {
      entries[keyOf(index)] = {
        bullets: [`Bullet ${index}.`],
        outputLanguage: 'en',
        provider: 'local',
        model: 'm',
        chunks: 1,
        seq: index,
      };
    }
    await fakeBrowser.storage.local.set(entries);
  }

  it('keeps 400 entries at most and evicts the oldest first', async () => {
    expect(MAX_ENTRIES).toBe(400);
    await fill(MAX_ENTRIES);
    await putCachedSummary(keyOf(1001), summary());
    await putCachedSummary(keyOf(1002), summary());

    expect(await summaryCacheCount()).toBe(MAX_ENTRIES);
    expect(await getCachedSummary(keyOf(1))).toBeUndefined();
    expect(await getCachedSummary(keyOf(2))).toBeUndefined();
    expect(await getCachedSummary(keyOf(3))).toBeDefined();
    expect(await getCachedSummary(keyOf(1001))).toBeDefined();
    expect(await getCachedSummary(keyOf(1002))).toBeDefined();
  });

  it('is least recently used, not first in first out: a read protects an entry', async () => {
    await fill(MAX_ENTRIES);
    expect(await getCachedSummary(keyOf(1))).toBeDefined();
    await putCachedSummary(keyOf(1001), summary());

    expect(await getCachedSummary(keyOf(1))).toBeDefined();
    expect(await getCachedSummary(keyOf(2))).toBeUndefined();
    expect(await summaryCacheCount()).toBe(MAX_ENTRIES);
  });

  it('evicts malformed entries before any good one, and leaves other keys alone', async () => {
    await fill(MAX_ENTRIES - 1);
    await fakeBrowser.storage.local.set({ [keyOf(5000)]: 'garbage', settings: { aiMode: 'local' } });
    await putCachedSummary(keyOf(1001), summary());

    const stored = await storedValues();
    expect(stored[keyOf(5000)]).toBeUndefined();
    expect(stored[keyOf(1)]).toBeDefined();
    expect(stored.settings).toEqual({ aiMode: 'local' });
    expect(await summaryCacheCount()).toBe(MAX_ENTRIES);
  });
});
