/**
 * usePanel rendered with Preact into happy-dom, with a fake PanelClient (the test publishes the page
 * states) and a fake Ai (the test decides availability, downloads and summaries). Storage is
 * fakeBrowser's in-memory storage.local, so settings, the summary cache and the review counter are real.
 */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { Ai } from '@/ai/index';
import {
  AiError,
  type OutputLanguage,
  type ProviderAvailability,
  type SummaryRequest,
  type SummaryResult,
} from '@/ai/provider';
import type { ContentToPanel } from '@/core/messages';
import { emptyDocument, type Article, type RegDocument } from '@/core/model';
import { REVIEW_CHOICE_KEY, REVIEW_KEY } from '@/core/review';
import { DEFAULT_SETTINGS, SETTINGS_KEY, type Settings } from '@/core/settings';
import type { PanelState } from '@/ui/panel-client';
import { usePanel, type PanelClientLike, type PanelViewModel, type UsePanelOptions } from '@/ui/use-panel';

// Fixtures

const URL_A = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554';
const URL_B = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022L2555';

function article(id: string, text: string): Article {
  return {
    id,
    kind: 'article',
    number: id.replace('art-', ''),
    label: `Article ${id.replace('art-', '')}`,
    path: [],
    paragraphs: [{ text }],
    text,
  };
}

function legalText(url: string, language = 'en', text = 'Financial entities shall manage ICT risk.'): RegDocument {
  return emptyDocument({
    source: 'eurlex',
    url,
    title: `Act at ${url}`,
    language,
    pageKind: 'legal-text',
    articles: [article('art-5', text)],
    rootArticleIds: ['art-5'],
  });
}

function ready(document: RegDocument, tabId = 1): PanelState {
  return { kind: 'ready', tabId, document };
}

function summaryOf(text: string, provider: 'local' | 'remote' = 'local'): SummaryResult {
  return {
    bullets: [text],
    disclaimer: 'AI-generated summary for reading assistance only.',
    outputLanguage: 'en',
    provider,
    model: provider === 'local' ? 'gemini-nano (Summarizer API)' : 'mistral-small',
    chunks: 1,
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Fakes

class FakeClient implements PanelClientLike {
  onState: (state: PanelState) => void = () => undefined;
  onEvent: (event: ContentToPanel) => void = () => undefined;
  readonly start = vi.fn<() => void>();
  readonly stop = vi.fn<() => void>();
  readonly refresh = vi.fn<() => Promise<void>>(() => Promise.resolve());
  readonly requestHostPermissions = vi.fn<() => Promise<boolean>>(() => Promise.resolve(true));
  readonly scrollTo = vi.fn<(targetId: string, paragraph?: string) => void>();
  readonly setPageLinks = vi.fn<(enabled: boolean) => void>();
  readonly readPdf = vi.fn<() => Promise<void>>(() => Promise.resolve());
  readonly cancelPdf = vi.fn<() => void>();
  readonly openInTab = vi.fn<(url: string) => void>();

  async publish(state: PanelState): Promise<void> {
    await act(() => {
      this.onState(state);
    });
  }

  async emit(event: ContentToPanel): Promise<void> {
    await act(() => {
      this.onEvent(event);
    });
  }
}

interface FakeAi {
  ai: Ai;
  summarize: ReturnType<typeof vi.fn<(request: SummaryRequest) => Promise<SummaryResult>>>;
  localAvailability: ReturnType<
    typeof vi.fn<(output: OutputLanguage, input?: string) => Promise<ProviderAvailability>>
  >;
  remoteAvailability: ReturnType<typeof vi.fn<() => Promise<ProviderAvailability>>>;
  prepare: ReturnType<
    typeof vi.fn<
      (
        output: OutputLanguage,
        onProgress?: (fraction: number) => void,
        signal?: AbortSignal,
        input?: string,
      ) => Promise<void>
    >
  >;
}

function fakeAi(): FakeAi & { create: (settings: Settings) => Ai } {
  const summarize = vi.fn<(request: SummaryRequest) => Promise<SummaryResult>>(() =>
    Promise.resolve(summaryOf('Financial entities manage ICT risk.')),
  );
  const localAvailability = vi.fn<(output: OutputLanguage, input?: string) => Promise<ProviderAvailability>>(() =>
    Promise.resolve({ status: 'available' }),
  );
  const remoteAvailability = vi.fn<() => Promise<ProviderAvailability>>(() => Promise.resolve({ status: 'available' }));
  const prepare = vi.fn<
    (
      output: OutputLanguage,
      onProgress?: (fraction: number) => void,
      signal?: AbortSignal,
      input?: string,
    ) => Promise<void>
  >(() => Promise.resolve());
  const local = { id: 'local', availability: localAvailability, prepare, summarize, define: vi.fn(), dispose: vi.fn() };
  const remote = {
    id: 'remote',
    availability: remoteAvailability,
    prepare: vi.fn(() => Promise.resolve()),
    summarize,
    define: vi.fn(),
    dispose: vi.fn(),
    configure: vi.fn(),
  };
  let mode: Settings['aiMode'] = 'local';
  const ai = {
    get provider() {
      if (mode === 'off') return null;
      return mode === 'remote' ? remote : local;
    },
    local,
    remote,
    updateSettings(next: Settings) {
      mode = next.aiMode;
    },
    dispose: vi.fn(),
  } as unknown as Ai;
  return {
    ai,
    summarize,
    localAvailability,
    remoteAvailability,
    prepare,
    create: (settings) => {
      mode = settings.aiMode;
      return ai;
    },
  };
}

// Harness

interface Mounted {
  readonly vm: PanelViewModel;
  unmount(): Promise<void>;
}

const mounted: Mounted[] = [];

async function mount(options: UsePanelOptions): Promise<Mounted> {
  const root = globalThis.document.createElement('div');
  globalThis.document.body.append(root);
  let current: PanelViewModel | undefined;
  function Harness() {
    current = usePanel(options);
    return null;
  }
  await act(() => {
    render(<Harness />, root);
  });
  const handle: Mounted = {
    get vm() {
      if (!current) throw new Error('not rendered');
      return current;
    },
    async unmount() {
      await act(() => {
        render(null, root);
      });
      root.remove();
    },
  };
  mounted.push(handle);
  return handle;
}

/** Lets promises, storage and timers run, until `condition` holds (or a few turns when there is none). */
async function settle(condition?: () => boolean): Promise<void> {
  for (let i = 0; i < 200; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    if (condition ? condition() : i >= 3) return;
  }
  throw new Error('condition not met');
}

/** settle() for a condition read from storage. */
async function settleStorage(condition: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200; i++) {
    await settle();
    if (await condition()) return;
  }
  throw new Error('condition not met');
}

async function saveStoredSettings(patch: Partial<Settings>): Promise<void> {
  const stored = (await fakeBrowser.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY] as Partial<Settings> | undefined;
  await act(async () => {
    await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: { ...DEFAULT_SETTINGS, ...stored, ...patch } });
  });
}

async function storedSettings(): Promise<Settings> {
  return (await fakeBrowser.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY] as Settings;
}

async function storedCacheKeys(): Promise<string[]> {
  return Object.keys(await fakeBrowser.storage.local.get(null)).filter((key) => key.startsWith('sum:'));
}

let client: FakeClient;
let ai: ReturnType<typeof fakeAi>;

function options(extra: Partial<UsePanelOptions> = {}): UsePanelOptions {
  return {
    createClient: (onState, onEvent) => {
      client.onState = onState;
      client.onEvent = onEvent;
      return client;
    },
    createAi: ai.create,
    ...extra,
  };
}

/** Mounts the panel and waits until the settings are loaded and the AI is checked. */
async function openPanel(extra: Partial<UsePanelOptions> = {}): Promise<Mounted> {
  const panel = await mount(options(extra));
  await settle(() => panel.vm.settings !== null && panel.vm.aiAvailability !== null);
  return panel;
}

beforeEach(() => {
  client = new FakeClient();
  ai = fakeAi();
});

afterEach(async () => {
  for (const panel of mounted.splice(0)) await panel.unmount();
  vi.unstubAllEnvs();
});

// Tests

describe('usePanel, document identity', () => {
  it('does not show the summary of one act on another act with the same article id', async () => {
    const panel = await openPanel();
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await client.emit({ type: 'visible-unit', unitId: 'art-5' });
    expect(panel.vm.visibleUnitId).toBe('art-5');

    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => panel.vm.summaries['art-5']?.result !== undefined);
    expect(panel.vm.summaryExport.summaries).toEqual({ 'art-5': ['Financial entities manage ICT risk.'] });

    await client.publish({ kind: 'loading' });
    await client.publish(ready(legalText(URL_B)));
    expect(panel.vm.summaries).toEqual({});
    expect(panel.vm.summaries['art-5']).toBeUndefined();
    expect(panel.vm.visibleUnitId).toBeNull();
    expect(panel.vm.summaryExport).toEqual({ summaries: {}, summaryMeta: {} });
  });

  it('keeps the summaries and the unit in view when the same document is read again', async () => {
    const panel = await openPanel();
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await client.emit({ type: 'visible-unit', unitId: 'art-5' });
    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => panel.vm.summaries['art-5']?.result !== undefined);

    // A refresh (tab switch, document-changed) publishes 'loading' then the same document, maybe with a fragment.
    await client.publish({ kind: 'loading' });
    expect(panel.vm.summaries).toEqual({});
    await client.publish(ready(legalText(`${URL_A}#art_5`)));
    expect(panel.vm.summaries['art-5']?.result?.bullets).toEqual(['Financial entities manage ICT risk.']);
    expect(panel.vm.visibleUnitId).toBe('art-5');
  });

  it('drops a summary that arrives after the document changed, and aborts its request', async () => {
    const panel = await openPanel();
    const late = deferred<SummaryResult>();
    ai.summarize.mockReturnValueOnce(late.promise);
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => ai.summarize.mock.calls.length === 1);
    const signal = ai.summarize.mock.calls[0]![0].signal;
    expect(signal?.aborted).toBe(false);
    expect(panel.vm.summaries['art-5']).toEqual({ loading: true });

    await client.publish(ready(legalText(URL_B)));
    expect(signal?.aborted).toBe(true);

    late.resolve(summaryOf('Summary of the previous act.'));
    await settle();
    expect(panel.vm.summaries['art-5']).toBeUndefined();
    // Nothing of act A was cached under act B either.
    expect(await storedCacheKeys()).toEqual([]);
  });
});

describe('usePanel, summaries', () => {
  it('stores the AiError code of a failed summary, and a new request can follow', async () => {
    const panel = await openPanel();
    ai.summarize.mockRejectedValueOnce(new AiError('network', 'Failed to fetch'));
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));

    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => panel.vm.summaries['art-5']?.error !== undefined);
    expect(panel.vm.summaries['art-5']).toEqual({
      loading: false,
      error: { code: 'network', detail: 'Failed to fetch' },
    });

    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => panel.vm.summaries['art-5']?.result !== undefined);
    expect(panel.vm.summaries['art-5']?.error).toBeUndefined();
    expect(ai.summarize).toHaveBeenCalledTimes(2);
  });

  it('gives failed summaries their button back when the AI settings change', async () => {
    const panel = await openPanel();
    ai.summarize.mockRejectedValueOnce(new AiError('unavailable', 'no model', { reason: 'unsupported-language' }));
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => panel.vm.summaries['art-5']?.error !== undefined);
    expect(panel.vm.summaries['art-5']?.error?.reason).toBe('unsupported-language');

    await saveStoredSettings({ summaryLanguage: 'en' });
    await settle(() => panel.vm.summaries['art-5'] === undefined);
  });

  it('treats a cache that cannot be read or written as a miss, and never stays loading', async () => {
    interface LooseArea {
      get(keys?: unknown): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    }
    const area = fakeBrowser.storage.local as unknown as LooseArea;
    const get = area.get.bind(area);
    const set = area.set.bind(area);
    // Every summary cache key ("sum:...", "sum-meta") fails; settings and the rest still work.
    const touchesCache = (keys: unknown) => JSON.stringify(keys ?? null).includes('sum');
    vi.spyOn(area, 'get').mockImplementation((keys) =>
      touchesCache(keys) ? Promise.reject(new Error('storage broken')) : get(keys),
    );
    vi.spyOn(area, 'set').mockImplementation((items) =>
      touchesCache(Object.keys(items)) ? Promise.reject(new Error('quota')) : set(items),
    );

    const panel = await openPanel();
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => panel.vm.summaries['art-5']?.loading === false);
    expect(panel.vm.summaries['art-5']?.result?.bullets).toEqual(['Financial entities manage ICT risk.']);
    await settle();
    expect(panel.vm.summaries['art-5']?.result).toBeDefined();
  });

  it('serves a summary from the cache of the same provider, and regenerate bypasses it', async () => {
    const first = await openPanel();
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await act(() => {
      first.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => first.vm.summaries['art-5']?.result !== undefined);
    // The cache is written after the panel shows the summary, without waiting.
    await settleStorage(async () => (await storedCacheKeys()).length === 1);
    await first.unmount();

    // A new panel: the summary comes from the cache, with who wrote it.
    client = new FakeClient();
    const second = await openPanel();
    await client.publish(ready(documentA));
    await act(() => {
      second.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => second.vm.summaries['art-5']?.result !== undefined);
    expect(ai.summarize).toHaveBeenCalledTimes(1);
    expect(second.vm.summaries['art-5']).toMatchObject({
      cached: true,
      result: { provider: 'local', model: 'gemini-nano (Summarizer API)' },
    });
    expect(second.vm.summaryExport.summaryMeta).toEqual({
      'art-5': { provider: 'local', model: 'gemini-nano (Summarizer API)' },
    });

    ai.summarize.mockResolvedValueOnce(summaryOf('A fresh summary.'));
    await act(() => {
      second.vm.regenerate(documentA.articles[0]!);
    });
    await settle(() => second.vm.summaries['art-5']?.result?.bullets[0] === 'A fresh summary.');
    expect(ai.summarize).toHaveBeenCalledTimes(2);
    expect(second.vm.summaries['art-5']?.cached).toBeUndefined();
  });

  it('does not serve a summary written by another provider', async () => {
    const panel = await openPanel();
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => panel.vm.summaries['art-5']?.result !== undefined);
    await settle();

    await saveStoredSettings({
      aiMode: 'remote',
      remote: { kind: 'openai-compatible', baseUrl: 'https://api.example.eu/v1', model: 'mistral-small', apiKey: '' },
      remoteConsent: { origin: 'https://api.example.eu', model: 'mistral-small', acceptedAt: '2026-11-27T10:00:00Z' },
    });
    ai.summarize.mockResolvedValueOnce(summaryOf('Written by the remote model.', 'remote'));
    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => panel.vm.summaries['art-5']?.result?.provider === 'remote');
    expect(ai.summarize).toHaveBeenCalledTimes(2);
    expect(panel.vm.summaries['art-5']?.cached).toBeUndefined();
  });

  it('asks the provider for the language pair of the document', async () => {
    const panel = await openPanel();
    const documentFr = legalText(URL_A, 'fr', 'Les entités financières gèrent le risque lié aux TIC.');
    await client.publish(ready(documentFr));
    await act(() => {
      panel.vm.requestSummary(documentFr.articles[0]!);
    });
    await settle(() => ai.summarize.mock.calls.length === 1);
    expect(ai.summarize.mock.calls[0]![0]).toMatchObject({ inputLanguage: 'fr', outputLanguage: 'fr' });
  });
});

describe('usePanel, AI availability and download', () => {
  it('checks availability for the language pair of the open document', async () => {
    await openPanel();
    await client.publish(ready(legalText(URL_A, 'fr')));
    await settle(() => ai.localAvailability.mock.calls.some(([output]) => output === 'fr'));
    expect(ai.localAvailability).toHaveBeenLastCalledWith('fr', 'fr');

    await client.publish(ready(legalText(URL_B, 'de')));
    await settle(() => ai.localAvailability.mock.calls.some(([output]) => output === 'de'));
    expect(ai.localAvailability).toHaveBeenLastCalledWith('de', 'de');
  });

  it('downloads the model from the click, synchronously, with the same language pair, and shows progress', async () => {
    ai.localAvailability.mockResolvedValue({ status: 'downloadable' });
    const panel = await openPanel();
    await client.publish(ready(legalText(URL_A, 'fr')));
    await settle(() => ai.localAvailability.mock.lastCall?.[0] === 'fr');
    await settle();
    expect(panel.vm.aiAvailability).toEqual({ status: 'downloadable' });
    expect(panel.vm.aiUnavailableReason).toBe('download-required');
    expect(panel.vm.canSummarize).toBe(false);

    const download = deferred<undefined>();
    ai.prepare.mockReturnValueOnce(download.promise);
    await act(() => {
      panel.vm.downloadModel();
      // Called before anything was awaited: inside the user activation of the click.
      expect(ai.prepare).toHaveBeenCalledTimes(1);
    });
    expect(ai.prepare.mock.calls[0]![0]).toBe('fr');
    expect(ai.prepare.mock.calls[0]![3]).toBe('fr');
    expect(panel.vm.aiAvailability).toEqual({ status: 'downloading' });
    expect(panel.vm.downloadProgress).toBe(0);
    expect(panel.vm.aiUnavailableReason).toBeNull();

    const onProgress = ai.prepare.mock.calls[0]![1]!;
    await act(() => {
      onProgress(0.42);
    });
    expect(panel.vm.downloadProgress).toBe(0.42);

    ai.localAvailability.mockResolvedValue({ status: 'available' });
    download.resolve(undefined);
    await settle(() => panel.vm.aiAvailability?.status === 'available');
    expect(panel.vm.downloadProgress).toBeNull();
    expect(panel.vm.canSummarize).toBe(true);
  });

  it('exposes a failed download, and the model can be downloaded again', async () => {
    ai.localAvailability.mockResolvedValue({ status: 'downloadable' });
    const panel = await openPanel();
    await client.publish(ready(legalText(URL_A)));
    await settle();
    ai.prepare.mockRejectedValueOnce(new AiError('unavailable', 'NetworkError', { reason: 'download-failed' }));
    await act(() => {
      panel.vm.downloadModel();
    });
    await settle(() => panel.vm.downloadError !== null && panel.vm.aiAvailability?.status === 'downloadable');
    expect(panel.vm.downloadError).toEqual({ code: 'unavailable', reason: 'download-failed', detail: 'NetworkError' });
    expect(panel.vm.aiUnavailableReason).toBe('download-failed');

    await act(() => {
      panel.vm.downloadModel();
    });
    expect(ai.prepare).toHaveBeenCalledTimes(2);
    expect(panel.vm.downloadError).toBeNull();
  });

  it('checks again while the model is downloading, until it is available', async () => {
    ai.localAvailability.mockResolvedValue({ status: 'downloading' });
    const panel = await openPanel({ downloadPollMs: 5 });
    expect(panel.vm.aiAvailability).toEqual({ status: 'downloading' });
    const calls = ai.localAvailability.mock.calls.length;
    ai.localAvailability.mockResolvedValue({ status: 'available' });
    await settle(() => panel.vm.aiAvailability?.status === 'available');
    expect(ai.localAvailability.mock.calls.length).toBeGreaterThan(calls);
  });

  it('checks again when the panel becomes visible, and exposes the reason', async () => {
    const panel = await openPanel();
    expect(panel.vm.aiUnavailableReason).toBeNull();
    ai.localAvailability.mockResolvedValue({ status: 'unavailable', reason: 'device-or-policy' });
    await act(() => {
      globalThis.document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle(() => panel.vm.aiUnavailableReason === 'device-or-policy');
    expect(panel.vm.canSummarize).toBe(false);
  });

  it('checks the remote provider in remote mode, and again when the settings change', async () => {
    await saveStoredSettings({ aiMode: 'remote' });
    ai.remoteAvailability.mockResolvedValue({ status: 'unavailable', reason: 'consent-required' });
    const panel = await openPanel();
    expect(panel.vm.aiUnavailableReason).toBe('consent-required');

    ai.remoteAvailability.mockResolvedValue({ status: 'available' });
    await saveStoredSettings({
      remoteConsent: { origin: 'https://api.example.eu', model: 'm', acceptedAt: '2026-11-27T10:00:00Z' },
    });
    await settle(() => panel.vm.aiAvailability?.status === 'available');
  });
});

describe('usePanel, page links, retry and export data', () => {
  it('persists the page links choice on a fresh read of the settings', async () => {
    const panel = await openPanel();
    expect(client.setPageLinks).toHaveBeenLastCalledWith(true);
    // Settings changed elsewhere after this panel loaded them.
    await saveStoredSettings({ csvSeparator: ';' });

    await act(() => {
      panel.vm.togglePageLinks();
    });
    expect(panel.vm.pageLinks).toBe(false);
    expect(client.setPageLinks).toHaveBeenLastCalledWith(false);
    await settle(() => panel.vm.settings?.pageLinks === false);
    expect(await storedSettings()).toMatchObject({ pageLinks: false, csvSeparator: ';' });
    expect(panel.vm.csvSeparator).toBe(';');
  });

  it('sends a page links change made in another window to the page', async () => {
    const panel = await openPanel();
    client.setPageLinks.mockClear();
    await saveStoredSettings({ pageLinks: false });
    await settle(() => !panel.vm.pageLinks);
    expect(client.setPageLinks).toHaveBeenCalledWith(false);

    client.setPageLinks.mockClear();
    await saveStoredSettings({ csvSeparator: ',' }); // pageLinks unchanged: nothing to send
    await settle();
    expect(client.setPageLinks).not.toHaveBeenCalled();
  });

  it('reads the page again on retry', async () => {
    const panel = await openPanel();
    await client.publish({ kind: 'error', detail: 'parse failed' });
    await act(() => {
      panel.vm.retry();
    });
    expect(client.refresh).toHaveBeenCalledTimes(1);
  });

  it('gives the glossary terms of every unit, computed once per document', async () => {
    const panel = await openPanel();
    expect(panel.vm.getKeyTerms()).toEqual({});
    const documentA = legalText(
      URL_A,
      'en',
      'An ICT third-party service provider shall notify the competent authority.',
    );
    await client.publish(ready(documentA));
    const terms = panel.vm.getKeyTerms();
    expect(Object.keys(terms)).toEqual(['art-5']);
    expect(terms['art-5']!.length).toBeGreaterThan(0);
    expect(panel.vm.getKeyTerms()).toBe(terms);
  });
});

describe('usePanel, review banner', () => {
  it('counts one day of use per panel, however many times the page is read again', async () => {
    await fakeBrowser.storage.local.set({ [REVIEW_KEY]: { openCount: 4, lastCountedDay: '2026-01-01' } });
    const reads = vi.spyOn(fakeBrowser.storage.local, 'get');
    const panel = await openPanel();
    expect(panel.vm.reviewUrl).toMatch(/^https:\/\/chromewebstore\.google\.com\//);

    await client.publish(ready(legalText(URL_A)));
    await client.publish({ kind: 'loading' });
    await client.publish(ready(legalText(URL_A)));
    await client.publish(ready(legalText(URL_B)));
    await settle(() => panel.vm.showReviewPrompt);
    // Once per mount: the counter was not even read again on the later refreshes.
    expect(reads.mock.calls.filter(([keys]) => JSON.stringify(keys).includes(REVIEW_KEY))).toHaveLength(1);
    expect((await fakeBrowser.storage.local.get(REVIEW_KEY))[REVIEW_KEY]).toMatchObject({ openCount: 5 });

    await act(() => {
      panel.vm.dismissReviewPrompt();
    });
    expect(panel.vm.showReviewPrompt).toBe(false);
    await settle();
    expect((await fakeBrowser.storage.local.get(REVIEW_CHOICE_KEY))[REVIEW_CHOICE_KEY]).toEqual({
      dismissed: false,
      snoozedUntil: 15,
    });
  });

  it('"Rate it" ends the prompt for good', async () => {
    await fakeBrowser.storage.local.set({ [REVIEW_KEY]: { openCount: 5, lastCountedDay: '2026-01-01' } });
    const panel = await openPanel();
    await client.publish(ready(legalText(URL_A)));
    await settle(() => panel.vm.showReviewPrompt);
    await act(() => {
      panel.vm.rateReviewPrompt();
    });
    await settle();
    expect((await fakeBrowser.storage.local.get(REVIEW_CHOICE_KEY))[REVIEW_CHOICE_KEY]).toMatchObject({
      dismissed: true,
    });
  });

  it('neither shows nor counts on the Firefox build', async () => {
    vi.stubEnv('CHROME', 'false');
    vi.stubEnv('FIREFOX', 'true');
    await fakeBrowser.storage.local.set({ [REVIEW_KEY]: { openCount: 9, lastCountedDay: '2026-01-01' } });
    const panel = await openPanel();
    await client.publish(ready(legalText(URL_A)));
    await settle();
    expect(panel.vm.reviewUrl).toBeNull();
    expect(panel.vm.showReviewPrompt).toBe(false);
    expect((await fakeBrowser.storage.local.get(REVIEW_KEY))[REVIEW_KEY]).toEqual({
      openCount: 9,
      lastCountedDay: '2026-01-01',
    });
  });
});

describe('usePanel, AI settings changed while work is running', () => {
  it('aborts a summary in progress when the AI settings change, and drops its loading state', async () => {
    await saveStoredSettings({
      aiMode: 'remote',
      remote: { kind: 'openai-compatible', baseUrl: 'https://api.example.eu/v1', model: 'mistral-small', apiKey: 'k' },
      remoteConsent: { origin: 'https://api.example.eu', model: 'mistral-small', acceptedAt: '2026-11-27T10:00:00Z' },
    });
    const panel = await openPanel();
    const pending = deferred<SummaryResult>();
    ai.summarize.mockReturnValueOnce(pending.promise);
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => ai.summarize.mock.calls.length === 1);
    const signal = ai.summarize.mock.calls[0]![0].signal;
    expect(panel.vm.summaries['art-5']).toEqual({ loading: true });

    // Back to local AI: this ends the remote activation, so the running summary stops.
    await saveStoredSettings({ aiMode: 'local', remoteConsent: null });
    await settle(() => signal?.aborted === true);
    await settle(() => panel.vm.summaries['art-5'] === undefined);

    pending.resolve(summaryOf('Written by the remote model.', 'remote'));
    await settle();
    expect(panel.vm.summaries['art-5']).toBeUndefined();
    expect(await storedCacheKeys()).toEqual([]);
  });

  it('keeps a running summary when a setting the AI does not depend on changes', async () => {
    const panel = await openPanel();
    const pending = deferred<SummaryResult>();
    ai.summarize.mockReturnValueOnce(pending.promise);
    const documentA = legalText(URL_A);
    await client.publish(ready(documentA));
    await act(() => {
      panel.vm.requestSummary(documentA.articles[0]!);
    });
    await settle(() => ai.summarize.mock.calls.length === 1);
    await saveStoredSettings({ csvSeparator: ';' });
    await settle();
    expect(ai.summarize.mock.calls[0]![0].signal?.aborted).toBe(false);
    pending.resolve(summaryOf('Still here.'));
    await settle(() => panel.vm.summaries['art-5']?.result !== undefined);
  });

  it('shows the real availability of another mode while a local download runs, and "downloading" again on return', async () => {
    ai.localAvailability.mockResolvedValue({ status: 'downloadable' });
    const panel = await openPanel();
    await client.publish(ready(legalText(URL_A)));
    await settle();
    const download = deferred<undefined>();
    ai.prepare.mockReturnValueOnce(download.promise);
    await act(() => {
      panel.vm.downloadModel();
    });
    expect(panel.vm.aiAvailability).toEqual({ status: 'downloading' });

    ai.remoteAvailability.mockResolvedValue({ status: 'unavailable', reason: 'consent-required' });
    await saveStoredSettings({ aiMode: 'remote' });
    await settle(() => panel.vm.aiUnavailableReason === 'consent-required');
    expect(panel.vm.aiAvailability).toEqual({ status: 'unavailable', reason: 'consent-required' });

    await saveStoredSettings({ aiMode: 'local' });
    await settle(() => panel.vm.aiAvailability?.status === 'downloading');

    ai.localAvailability.mockResolvedValue({ status: 'available' });
    download.resolve(undefined);
    await settle(() => panel.vm.aiAvailability?.status === 'available');
  });

  it('shows the availability of another language pair while a download runs for the first one', async () => {
    ai.localAvailability.mockResolvedValue({ status: 'downloadable' });
    const panel = await openPanel();
    await client.publish(ready(legalText(URL_A)));
    await settle();
    ai.prepare.mockReturnValueOnce(deferred<undefined>().promise);
    await act(() => {
      panel.vm.downloadModel();
    });
    ai.localAvailability.mockImplementation((output) =>
      Promise.resolve(
        output === 'fr' ? { status: 'unavailable', reason: 'unsupported-language' } : { status: 'downloadable' },
      ),
    );
    await saveStoredSettings({ summaryLanguage: 'fr' });
    await settle(() => panel.vm.aiUnavailableReason === 'unsupported-language');
  });

  it('checks availability once when a document in the same language pair arrives after the settings', async () => {
    await openPanel();
    expect(ai.localAvailability).toHaveBeenCalledTimes(1);
    await client.publish(ready(legalText(URL_A)));
    await settle();
    expect(ai.localAvailability).toHaveBeenCalledTimes(1);
    await client.publish(ready(legalText(URL_B, 'fr')));
    await settle(() => ai.localAvailability.mock.calls.length === 2);
    expect(ai.localAvailability).toHaveBeenLastCalledWith('fr', 'fr');
  });
});
