/**
 * View model of the side panel: the page state from PanelClient, the settings, the AI availability and
 * download, the summaries, the review banner and what the export needs. The Preact components only read
 * it and call its actions.
 *
 * Document identity: the panel stays mounted while the reader moves from one act to another, and unit ids
 * repeat across acts ("art-5" exists in every regulation). Everything tied to a document (summaries,
 * the unit in view) is kept under the identity of that document, `${tabId} ${url without fragment}`, and
 * reset when another document arrives; a summary that comes back after the document changed is dropped.
 */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { getCachedSummary, putCachedSummary, summaryCacheKey, summarySource } from '@/ai/cache';
import { createAi, currentAvailability, prepareCurrent, summaryLanguages, type Ai } from '@/ai/index';
import {
  aiErrorInfo,
  type AiErrorInfo,
  type AiErrorReason,
  type ProviderAvailability,
  type SummaryResult,
} from '@/ai/provider';
import type { ExportSummaryMeta } from '@/core/export';
import { findGlossaryTerms, glossaryLanguage, keyTermsByUnit, type GlossaryMatch } from '@/core/glossary';
import type { ContentToPanel } from '@/core/messages';
import type { Article, PdfPosition, RefGraph, RegDocument } from '@/core/model';
import { buildRefGraph } from '@/core/refs';
import { endReview, incrementOpenCount, reviewUrl, shouldShowPrompt, snoozeReview } from '@/core/review';
import { DEFAULT_SETTINGS, type CsvSeparator, type Settings } from '@/core/settings';
import { loadSettings, saveSettings, watchStorage } from '@/core/storage';
import { PanelClient, type PanelState } from '@/ui/panel-client';

export type Tab = 'outline' | 'articles';

export interface SummaryState {
  loading: boolean;
  /** The summary, with the provider and model that wrote it (`result.provider`, `result.model`). */
  result?: SummaryResult;
  /** Why the last attempt failed: a stable code and reason to translate, and the English detail. */
  error?: AiErrorInfo;
  /** True when the result was read from the summary cache rather than written just now. */
  cached?: boolean;
}

/** What the export needs from the summaries: the bullets and who wrote them, by unit id. */
export interface SummaryExport {
  summaries: Record<string, string[]>;
  summaryMeta: Record<string, ExportSummaryMeta>;
}

/** The part of PanelClient the view model uses. Tests pass their own. */
export interface PanelClientLike {
  start(): void;
  stop(): void;
  refresh(): Promise<void>;
  requestHostPermissions(): Promise<boolean>;
  scrollTo(targetId: string, paragraph?: string, place?: PdfPosition): void;
  setPageLinks(enabled: boolean): void;
  readPdf(): Promise<void>;
  cancelPdf(): void;
  openInTab(url: string): void;
}

export interface UsePanelOptions {
  /** Replaces the PanelClient (tabs, messages, port). For tests. */
  createClient?: (onState: (state: PanelState) => void, onEvent: (event: ContentToPanel) => void) => PanelClientLike;
  /** Replaces createAi. For tests. */
  createAi?: (settings: Settings) => Ai;
  /** Interval of the availability checks while the local model downloads, in ms. */
  downloadPollMs?: number;
}

export interface PanelViewModel {
  state: PanelState;
  settings: Settings | null;
  /** Availability of the provider the settings select, for the language pair of the open document. Null while checking. */
  aiAvailability: ProviderAvailability | null;
  /**
   * Why summaries cannot be made now, to explain it with a way forward: an UnavailableReason, or
   * 'download-required' (show the Download model button) or 'download-failed'. Null when there is
   * nothing to explain (available, downloading, still checking).
   */
  aiUnavailableReason: AiErrorReason | null;
  /** True when the Summarize button can be enabled (a unit may still be loading: see `summaries`). */
  canSummarize: boolean;
  /** Fraction 0..1 of the model download started from this panel; null when none is running. */
  downloadProgress: number | null;
  /** Failure of the last download started from this panel; cleared by a new attempt or a settings change. */
  downloadError: AiErrorInfo | null;
  /**
   * Downloads the local model. Call it straight from the click handler of the Download model button:
   * the download is started synchronously, inside the user activation of the click.
   */
  downloadModel: () => void;
  tab: Tab;
  setTab: (tab: Tab) => void;
  visibleUnitId: string | null;
  /** Summaries of the open document only, by unit id. */
  summaries: Record<string, SummaryState>;
  /** The summaries of the open document in the shape of ExportInput.summaries and .summaryMeta. */
  summaryExport: SummaryExport;
  /** Glossary terms of every unit of the open document (ExportInput.keyTerms), computed on first call per document. */
  getKeyTerms: () => Record<string, string[]>;
  /** CSV separator chosen in the settings ('auto' until they are loaded): pass it to csvSeparatorFor(). */
  csvSeparator: CsvSeparator;
  glossary: GlossaryMatch[];
  graph: RefGraph | null;
  pageLinks: boolean;
  showReviewPrompt: boolean;
  /** Store page of the review banner. Null on builds without a confirmed listing (Firefox, Edge): no banner there. */
  reviewUrl: string | null;
  /** Summarises a unit (the cache first). Also the retry after an error. */
  requestSummary: (unit: Article) => void;
  /** Summarises a unit again, bypassing the cache; the new summary replaces the cached one. */
  regenerate: (unit: Article) => void;
  /** Reads the page again: the way out of the error screen. */
  retry: () => void;
  requestPermissions: () => void;
  /** Downloads the PDF of the tab again and reads it. For the click on "Read this PDF" or "Retry" only. */
  readPdf: () => void;
  cancelPdf: () => void;
  /** Shows a page or a PDF of a supported site in the tab: a text of the start screen, a PDF of a landing page. */
  openInTab: (url: string) => void;
  acceptConsent: () => void;
  /** `place`: where to go in a PDF, when it is not the start of the entry. */
  scrollTo: (targetId: string, paragraph?: string, place?: PdfPosition) => void;
  togglePageLinks: () => void;
  /** "Not now": asks again after a few more days of use the first time, never again the second time. */
  dismissReviewPrompt: () => void;
  /** "Rate it": the banner never comes back. */
  rateReviewPrompt: () => void;
}

/** Interval of the availability checks while the model downloads. */
export const DOWNLOAD_POLL_MS = 3000;

// Document-scoped state, as a pure reducer.

/** Identity of the document of a panel state: `${tabId} ${url without fragment}`, null when no document is shown. */
export function documentIdentity(state: PanelState): string | null {
  if (state.kind !== 'ready') return null;
  return `${String(state.tabId)} ${state.document.url.split('#', 1)[0] ?? ''}`;
}

export interface DocumentScoped {
  /** Identity of the document the entries below belong to. */
  identity: string | null;
  summaries: Record<string, SummaryState>;
  visibleUnitId: string | null;
}

export type DocumentScopedAction =
  /** A document is shown. Another identity than the current one starts from nothing. */
  | { type: 'document'; identity: string }
  | { type: 'visible-unit'; identity: string | null; unitId: string | null }
  /** A summary entry of the document `identity`. Dropped when that is no longer the current document. */
  | { type: 'summary'; identity: string; unitId: string; summary: SummaryState }
  /**
   * AI settings changed: failed summaries get their button back, and summaries that were running
   * (aborted by the change) lose their loading state.
   */
  | { type: 'clear-errors' };

export const INITIAL_DOCUMENT_SCOPED: DocumentScoped = { identity: null, summaries: {}, visibleUnitId: null };

export function documentScopedReducer(state: DocumentScoped, action: DocumentScopedAction): DocumentScoped {
  switch (action.type) {
    case 'document':
      return action.identity === state.identity
        ? state
        : { identity: action.identity, summaries: {}, visibleUnitId: null };
    case 'visible-unit':
      if (action.identity !== state.identity || action.unitId === state.visibleUnitId) return state;
      return { ...state, visibleUnitId: action.unitId };
    case 'summary':
      if (action.identity !== state.identity) return state;
      return { ...state, summaries: { ...state.summaries, [action.unitId]: action.summary } };
    case 'clear-errors': {
      const kept = Object.entries(state.summaries).filter(([, summary]) => !summary.error && !summary.loading);
      if (kept.length === Object.keys(state.summaries).length) return state;
      return { ...state, summaries: Object.fromEntries(kept) };
    }
  }
}

/** The summaries in the shape of ExportInput.summaries and .summaryMeta: units with a result only. */
export function summaryExportOf(summaries: Record<string, SummaryState>): SummaryExport {
  const out: SummaryExport = { summaries: {}, summaryMeta: {} };
  for (const [unitId, summary] of Object.entries(summaries)) {
    if (!summary.result) continue;
    out.summaries[unitId] = summary.result.bullets;
    const { provider, model, endpoint } = summary.result;
    out.summaryMeta[unitId] = endpoint ? { provider, model, endpoint } : { provider, model };
  }
  return out;
}

/** See PanelViewModel.aiUnavailableReason. */
export function unavailableReasonOf(
  availability: ProviderAvailability | null,
  downloadError: AiErrorInfo | null,
): AiErrorReason | null {
  if (!availability) return null;
  if (availability.status === 'unavailable') return availability.reason;
  if (availability.status === 'downloadable') {
    return downloadError ? (downloadError.reason ?? 'download-failed') : 'download-required';
  }
  return null;
}

const keyTermsCache = new WeakMap<RegDocument, Record<string, string[]>>();

/** keyTermsByUnit, once per document object: scanning every unit of a long act takes a moment. */
export function keyTermsOf(document: RegDocument): Record<string, string[]> {
  let terms = keyTermsCache.get(document);
  if (!terms) {
    terms = keyTermsByUnit(document);
    keyTermsCache.set(document, terms);
  }
  return terms;
}

const EMPTY_SUMMARIES: Record<string, SummaryState> = Object.freeze({});

/** Settings the availability and the summaries depend on. */
function aiSettingsChanged(previous: Settings, next: Settings): boolean {
  const pick = (s: Settings) => [s.aiMode, s.remote, s.remoteConsent, s.summaryLanguage];
  return JSON.stringify(pick(previous)) !== JSON.stringify(pick(next));
}

/**
 * The language pair of a local download, or null outside local mode: a download only stands for the
 * availability of the same mode and pair.
 */
function localPairOf(settings: Settings | null, documentLanguage?: string): string | null {
  if (settings?.aiMode !== 'local') return null;
  const { outputLanguage, inputLanguage } = summaryLanguages(settings, documentLanguage);
  return `${outputLanguage} ${inputLanguage}`;
}

/** What an availability check depends on: the mode and the language pair. */
function probeKeyOf(settings: Settings, documentLanguage?: string): string {
  const { outputLanguage, inputLanguage } = summaryLanguages(settings, documentLanguage);
  return `${settings.aiMode} ${outputLanguage} ${inputLanguage}`;
}

function abortAll(controllers: Map<string, AbortController>): void {
  for (const controller of controllers.values()) controller.abort();
  controllers.clear();
}

/** Re-checks availability when a permission is granted or revoked (Firefox: websiteContent, in about:addons too). */
function listenToPermissions(listener: () => void): () => void {
  const removers: (() => void)[] = [];
  for (const event of [browser.permissions.onAdded, browser.permissions.onRemoved]) {
    try {
      event.addListener(listener);
      removers.push(() => {
        event.removeListener(listener);
      });
    } catch {
      // Not available in this context: the checks on settings and visibility changes remain.
    }
  }
  return () => {
    for (const remove of removers) {
      try {
        remove();
      } catch {
        // already gone
      }
    }
  };
}

export function usePanel(options: UsePanelOptions = {}): PanelViewModel {
  const optionsRef = useRef(options);
  const [state, setState] = useState<PanelState>({ kind: 'loading' });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [aiAvailability, setAiAvailability] = useState<ProviderAvailability | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadError, setDownloadError] = useState<AiErrorInfo | null>(null);
  const [tab, setTab] = useState<Tab>('outline');
  const [scoped, dispatch] = useReducer(documentScopedReducer, INITIAL_DOCUMENT_SCOPED);
  const [pageLinks, setPageLinks] = useState(true);
  const [showReviewPrompt, setShowReviewPrompt] = useState(false);

  const clientRef = useRef<PanelClientLike | null>(null);
  const aiRef = useRef<Ai | null>(null);
  const settingsRef = useRef<Settings | null>(null);
  /** Identity and object of the last document shown: kept while the panel reloads the same one. */
  const identityRef = useRef<string | null>(null);
  const documentRef = useRef<RegDocument | null>(null);
  const pageLinksRef = useRef(true);
  /** One AbortController per unit being summarised, for the current document. */
  const inflightRef = useRef(new Map<string, AbortController>());
  const downloadingRef = useRef(false);
  /** Language pair the running download was started for (see localPairOf). */
  const downloadPairRef = useRef<string | null>(null);
  /** Mode and language pair of the last availability check, so that a document in the same pair does not check again. */
  const lastProbeRef = useRef<string | null>(null);
  const availabilitySeq = useRef(0);
  const mountedRef = useRef(true);

  /** Checks availability for the current settings and document language. Only the latest check is applied. */
  const checkAvailability = useCallback(() => {
    const ai = aiRef.current;
    const current = settingsRef.current;
    if (!ai || !current) return;
    const language = documentRef.current?.language;
    lastProbeRef.current = probeKeyOf(current, language);
    const seq = ++availabilitySeq.current;
    const apply = (result: ProviderAvailability) => {
      if (!mountedRef.current || seq !== availabilitySeq.current) return;
      // While a download started here runs, its mode and language pair show 'downloading' until it
      // ends (or the model is available). Any other mode or pair gets its real availability.
      const sameDownload =
        downloadingRef.current &&
        downloadPairRef.current !== null &&
        localPairOf(settingsRef.current, documentRef.current?.language) === downloadPairRef.current;
      if (sameDownload && result.status !== 'available') {
        setAiAvailability({ status: 'downloading' });
        return;
      }
      setAiAvailability(result);
    };
    currentAvailability(ai, current, language).then(apply, (error: unknown) => {
      apply({ status: 'unavailable', reason: 'device-or-policy', detail: aiErrorInfo(error).detail });
    });
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    const inflight = inflightRef.current;
    const makeClient = optionsRef.current.createClient ?? ((onState, onEvent) => new PanelClient(onState, onEvent));
    const makeAi = optionsRef.current.createAi ?? createAi;

    const onState = (next: PanelState) => {
      if (next.kind === 'ready') {
        const identity = documentIdentity(next);
        const previous = documentRef.current;
        if (identity !== null && identity !== identityRef.current) {
          // Another document: what was running for the previous one is cancelled and its results dropped.
          abortAll(inflight);
          identityRef.current = identity;
          dispatch({ type: 'document', identity });
        }
        documentRef.current = next.document;
        // Checked again only when the language pair changes: the check made when the settings loaded
        // already covers a document in the same pair (each check runs the browser's AI probe).
        const current = settingsRef.current;
        const changed = previous?.url !== next.document.url || previous.language !== next.document.language;
        if (changed && current && probeKeyOf(current, next.document.language) !== lastProbeRef.current) {
          checkAvailability();
        }
      }
      setState(next);
    };
    const onEvent = (event: ContentToPanel) => {
      if (event.type === 'visible-unit') {
        dispatch({ type: 'visible-unit', identity: identityRef.current, unitId: event.unitId });
      }
    };

    const client = makeClient(onState, onEvent);
    clientRef.current = client;
    client.start();

    let disposed = false;
    let unwatchStorage: (() => void) | undefined;
    void loadSettings()
      .catch(() => DEFAULT_SETTINGS)
      .then((loaded) => {
        if (disposed) return;
        settingsRef.current = loaded;
        setSettings(loaded);
        pageLinksRef.current = loaded.pageLinks;
        setPageLinks(loaded.pageLinks);
        client.setPageLinks(loaded.pageLinks);
        const ai = makeAi(loaded);
        aiRef.current = ai;
        checkAvailability();

        unwatchStorage = watchStorage((change) => {
          const next = change.settings;
          if (!next) return;
          const previous = settingsRef.current;
          settingsRef.current = next;
          setSettings(next);
          ai.updateSettings(next);
          // Changed in another panel or in Settings: the page follows.
          if (next.pageLinks !== pageLinksRef.current) {
            pageLinksRef.current = next.pageLinks;
            setPageLinks(next.pageLinks);
            client.setPageLinks(next.pageLinks);
          }
          if (!previous || aiSettingsChanged(previous, next)) {
            // A summary in progress stops here: its requests belong to the mode, destination and
            // activation that just changed ("switching back to local AI ends this activation").
            abortAll(inflight);
            dispatch({ type: 'clear-errors' });
            setDownloadError(null);
            checkAvailability();
          }
        });
      });

    // A model downloaded from another panel, or a change in the browser settings, shows up on return.
    const onVisibility = () => {
      if (globalThis.document.visibilityState === 'visible') checkAvailability();
    };
    globalThis.document.addEventListener('visibilitychange', onVisibility);
    const unlistenPermissions = listenToPermissions(checkAvailability);

    return () => {
      disposed = true;
      mountedRef.current = false;
      client.stop();
      abortAll(inflight);
      aiRef.current?.dispose();
      aiRef.current = null;
      unwatchStorage?.();
      globalThis.document.removeEventListener('visibilitychange', onVisibility);
      unlistenPermissions();
    };
  }, [checkAvailability]);

  // While the model downloads (here or elsewhere), check again until it is ready.
  const aiStatus = aiAvailability?.status;
  useEffect(() => {
    if (aiStatus !== 'downloading') return;
    const timer = setInterval(checkAvailability, optionsRef.current.downloadPollMs ?? DOWNLOAD_POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }, [aiStatus, checkAvailability]);

  const identity = documentIdentity(state);
  const document = state.kind === 'ready' ? state.document : null;
  const ownsScoped = identity !== null && scoped.identity === identity;
  const summaries = ownsScoped ? scoped.summaries : EMPTY_SUMMARIES;
  const visibleUnitId = ownsScoped ? scoped.visibleUnitId : null;

  const graph = useRefGraph(document);
  const glossary = useGlossary(document, visibleUnitId);
  const summaryExport = useMemo(() => summaryExportOf(summaries), [summaries]);
  const getKeyTerms = useCallback(() => (document ? keyTermsOf(document) : {}), [document]);

  const downloadModel = useCallback(() => {
    const ai = aiRef.current;
    const current = settingsRef.current;
    if (!ai || current?.aiMode !== 'local' || downloadingRef.current) return;
    // First call, nothing awaited before it: the browser only allows the download during the user
    // activation of the click. Same language pair as the availability check that offered the download.
    const pending = prepareCurrent(ai, current, documentRef.current?.language, (fraction) => {
      if (mountedRef.current) setDownloadProgress(Math.min(1, Math.max(0, fraction)));
    });
    downloadingRef.current = true;
    downloadPairRef.current = localPairOf(current, documentRef.current?.language);
    setDownloadError(null);
    setDownloadProgress(0);
    setAiAvailability({ status: 'downloading' });
    pending
      .catch((error: unknown) => {
        if (mountedRef.current) setDownloadError(aiErrorInfo(error));
      })
      .finally(() => {
        downloadingRef.current = false;
        downloadPairRef.current = null;
        if (!mountedRef.current) return;
        setDownloadProgress(null);
        checkAvailability();
      });
  }, [checkAvailability]);

  const runSummary = useCallback((unit: Article, bypassCache: boolean) => {
    const ai = aiRef.current;
    const provider = ai?.provider;
    const current = settingsRef.current;
    const doc = documentRef.current;
    const docIdentity = identityRef.current;
    if (!provider || !current || !doc || docIdentity === null) return;

    const unitId = unit.id;
    const inflight = inflightRef.current;
    if (!bypassCache && inflight.has(unitId)) return; // already on its way
    inflight.get(unitId)?.abort();
    const controller = new AbortController();
    inflight.set(unitId, controller);
    dispatch({ type: 'summary', identity: docIdentity, unitId, summary: { loading: true } });

    const { outputLanguage, inputLanguage } = summaryLanguages(current, doc.language);
    const source = summarySource(current);

    /** Stores the outcome, unless a newer request replaced this one or the document changed. */
    const finish = (summary: SummaryState): boolean => {
      if (inflight.get(unitId) !== controller) return false;
      inflight.delete(unitId);
      if (!mountedRef.current || identityRef.current !== docIdentity) return false;
      dispatch({ type: 'summary', identity: docIdentity, unitId, summary });
      return true;
    };

    void (async () => {
      let key: string | undefined;
      let cached: SummaryResult | undefined;
      if (source) {
        try {
          key = await summaryCacheKey({ url: doc.url, unitId, text: unit.text, outputLanguage, ...source });
          if (!bypassCache) cached = await getCachedSummary(key);
        } catch {
          cached = undefined; // a cache that cannot be read is a miss, not a failure
        }
      }
      if (cached) {
        // The cache key already names the remote origin: it is put back on the result, not stored.
        const endpoint = source?.provider === 'remote' ? source.remoteOrigin : undefined;
        const result = endpoint ? { ...cached, endpoint } : cached;
        finish({ loading: false, result, cached: true });
        return;
      }
      try {
        const result = await provider.summarize({
          documentTitle: doc.title,
          unitLabel: unit.label,
          unitTitle: unit.title,
          paragraphs: unit.paragraphs.map((p) => p.text),
          inputLanguage,
          outputLanguage,
          signal: controller.signal,
        });
        // The panel first, the cache after, and a cache that cannot be written loses nothing on screen.
        if (finish({ loading: false, result }) && key) void putCachedSummary(key, result).catch(() => undefined);
      } catch (error) {
        finish({ loading: false, error: aiErrorInfo(error) });
      }
    })().catch((error: unknown) => {
      finish({ loading: false, error: aiErrorInfo(error) });
    });
  }, []);

  const requestSummary = useCallback(
    (unit: Article) => {
      runSummary(unit, false);
    },
    [runSummary],
  );

  const regenerate = useCallback(
    (unit: Article) => {
      runSummary(unit, true);
    },
    [runSummary],
  );

  const retry = useCallback(() => {
    void clientRef.current?.refresh();
  }, []);

  // Review banner: Chrome build only, counted at most once per mount (and once per day, in review.ts).
  const reviewLink = useMemo(() => reviewUrl(), []);
  const reviewCounted = useRef(false);
  useEffect(() => {
    if (state.kind !== 'ready' || reviewCounted.current || reviewLink === null) return;
    reviewCounted.current = true;
    incrementOpenCount().then(
      (review) => {
        if (mountedRef.current && shouldShowPrompt(review)) setShowReviewPrompt(true);
      },
      () => undefined,
    );
  }, [state.kind, reviewLink]);

  const dismissReviewPrompt = useCallback(() => {
    setShowReviewPrompt(false);
    snoozeReview().catch(() => undefined);
  }, []);

  const rateReviewPrompt = useCallback(() => {
    setShowReviewPrompt(false);
    endReview().catch(() => undefined);
  }, []);

  const requestPermissions = useCallback(() => {
    void clientRef.current?.requestHostPermissions();
  }, []);

  const readPdf = useCallback(() => {
    void clientRef.current?.readPdf();
  }, []);

  const cancelPdf = useCallback(() => {
    clientRef.current?.cancelPdf();
  }, []);

  const openInTab = useCallback((url: string) => {
    clientRef.current?.openInTab(url);
  }, []);

  const acceptConsent = useCallback(() => {
    void import('@/core/storage').then(({ acceptDisclosure }) => {
      void acceptDisclosure().then(() => clientRef.current?.refresh());
    });
  }, []);

  const scrollTo = useCallback((targetId: string, paragraph?: string, place?: PdfPosition) => {
    clientRef.current?.scrollTo(targetId, paragraph, place);
  }, []);

  const togglePageLinks = useCallback(() => {
    const next = !pageLinksRef.current;
    pageLinksRef.current = next;
    setPageLinks(next);
    clientRef.current?.setPageLinks(next);
    // Saved on a fresh read, so that a change made meanwhile in Settings is not overwritten.
    loadSettings()
      .then((fresh) => (fresh.pageLinks === next ? undefined : saveSettings({ ...fresh, pageLinks: next })))
      .catch(() => undefined);
  }, []);

  const aiUnavailableReason = unavailableReasonOf(aiAvailability, downloadError);
  const canSummarize = aiAvailability?.status === 'available' && settings !== null && settings.aiMode !== 'off';

  return {
    state,
    settings,
    aiAvailability,
    aiUnavailableReason,
    canSummarize,
    downloadProgress,
    downloadError,
    downloadModel,
    tab,
    setTab,
    visibleUnitId,
    summaries,
    summaryExport,
    getKeyTerms,
    csvSeparator: settings?.csvSeparator ?? 'auto',
    glossary,
    graph,
    pageLinks,
    showReviewPrompt: showReviewPrompt && reviewLink !== null,
    reviewUrl: reviewLink,
    requestSummary,
    regenerate,
    retry,
    requestPermissions,
    readPdf,
    cancelPdf,
    openInTab,
    acceptConsent,
    scrollTo,
    togglePageLinks,
    dismissReviewPrompt,
    rateReviewPrompt,
  };
}

/**
 * Citation graph of the document, rebuilt when the document changes: another URL, or the same page
 * parsed again with other units (client-rendered pages). Computed during render, so the graph shown
 * always belongs to the document shown.
 */
function useRefGraph(document: RegDocument | null): RefGraph | null {
  const legal = document?.pageKind === 'legal-text' ? document : null;
  const key = legal ? `${legal.url}\n${String(legal.articles.length)}\n${legal.articles.at(-1)?.id ?? ''}` : '';
  // `legal` is the document of the render where the key changed: the one the graph is for.
  return useMemo(() => (legal ? buildRefGraph(legal) : null), [key]);
}

function useGlossary(document: RegDocument | null, visibleUnitId: string | null): GlossaryMatch[] {
  return useMemo(() => {
    if (!document || !visibleUnitId) return [];
    const unit = document.articles.find((a) => a.id === visibleUnitId);
    return unit ? findGlossaryTerms(unit.text, glossaryLanguage(document.language)) : [];
  }, [document, visibleUnitId]);
}
