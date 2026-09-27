import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { createAi, currentAvailability, type Ai } from '@/ai/index';
import { getCachedSummary, putCachedSummary, summaryCacheKey } from '@/ai/cache';
import type { OutputLanguage, ProviderAvailability, SummaryResult } from '@/ai/provider';
import { findGlossaryTerms, type GlossaryMatch } from '@/core/glossary';
import type { ContentToPanel } from '@/core/messages';
import type { Article, RefGraph, RegDocument } from '@/core/model';
import { buildRefGraph } from '@/core/refs';
import { dismissReview, incrementOpenCount, shouldShowPrompt, type ReviewState } from '@/core/review';
import type { Settings } from '@/core/settings';
import { loadSettings, watchStorage } from '@/core/storage';
import { PanelClient, type PanelState } from '@/ui/panel-client';

export type Tab = 'outline' | 'articles';

export interface SummaryState {
  loading: boolean;
  result?: SummaryResult;
  error?: string;
}

export interface PanelViewModel {
  state: PanelState;
  settings: Settings | null;
  aiAvailability: ProviderAvailability | null;
  tab: Tab;
  setTab: (tab: Tab) => void;
  visibleUnitId: string | null;
  summaries: Record<string, SummaryState>;
  glossary: GlossaryMatch[];
  graph: RefGraph | null;
  pageLinks: boolean;
  showReviewPrompt: boolean;
  requestSummary: (unit: Article) => void;
  requestPermissions: () => void;
  acceptConsent: () => void;
  scrollTo: (targetId: string, paragraph?: string) => void;
  togglePageLinks: () => void;
  dismissReviewPrompt: () => void;
}

export function usePanel(): PanelViewModel {
  const [state, setState] = useState<PanelState>({ kind: 'loading' });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [aiAvailability, setAiAvailability] = useState<ProviderAvailability | null>(null);
  const [tab, setTab] = useState<Tab>('outline');
  const [visibleUnitId, setVisibleUnitId] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<Record<string, SummaryState>>({});
  const [pageLinks, setPageLinks] = useState(true);
  const [showReviewPrompt, setShowReviewPrompt] = useState(false);

  const clientRef = useRef<PanelClient | null>(null);
  const aiRef = useRef<Ai | null>(null);

  const handleEvent = useCallback((event: ContentToPanel) => {
    if (event.type === 'visible-unit') setVisibleUnitId(event.unitId);
  }, []);

  useEffect(() => {
    const client = new PanelClient(setState, handleEvent);
    clientRef.current = client;
    client.start();

    let unwatchStorage: (() => void) | undefined;
    void loadSettings().then((s) => {
      setSettings(s);
      setPageLinks(s.pageLinks);
      const ai = createAi(s);
      aiRef.current = ai;
      void currentAvailability(ai, s).then(setAiAvailability);

      unwatchStorage = watchStorage((change) => {
        if (change.settings) {
          setSettings(change.settings);
          ai.updateSettings(change.settings);
          setPageLinks(change.settings.pageLinks);
          void currentAvailability(ai, change.settings).then(setAiAvailability);
        }
      });
    });

    return () => {
      client.stop();
      aiRef.current?.dispose();
      aiRef.current = null;
      unwatchStorage?.();
    };
  }, [handleEvent]);

  const document = state.kind === 'ready' ? state.document : null;

  const graph = useRefGraph(document);
  const glossary = useGlossary(document, visibleUnitId);

  const openCounted = useRef(false);
  useEffect(() => {
    if (state.kind === 'ready' && !openCounted.current) {
      openCounted.current = true;
      void incrementOpenCount().then((review) => {
        if (shouldShowPrompt(review)) setShowReviewPrompt(true);
      });
    }
    if (state.kind !== 'ready') openCounted.current = false;
  }, [state.kind]);

  const dismissReviewPrompt = useCallback(() => {
    setShowReviewPrompt(false);
    void dismissReview();
  }, []);

  const requestSummary = useCallback(
    (unit: Article) => {
      const ai = aiRef.current;
      const provider = ai?.provider;
      if (!provider || !document || !settings) return;

      const unitId = unit.id;
      setSummaries((prev) => ({ ...prev, [unitId]: { loading: true } }));

      const outputLanguage: OutputLanguage =
        settings.summaryLanguage === 'auto' ? langFromDocument(document.language) : settings.summaryLanguage;

      void (async () => {
        const cacheKeyInput = {
          url: document.url,
          unitId,
          text: unit.text,
          outputLanguage,
        };
        const key = await summaryCacheKey(cacheKeyInput);
        const cached = await getCachedSummary(key);
        if (cached) {
          setSummaries((prev) => ({ ...prev, [unitId]: { loading: false, result: cached } }));
          return;
        }

        try {
          const result = await provider.summarize({
            documentTitle: document.title,
            unitLabel: unit.label,
            unitTitle: unit.title,
            paragraphs: unit.paragraphs.map((p) => p.text),
            inputLanguage: document.language,
            outputLanguage,
          });
          await putCachedSummary(key, result);
          setSummaries((prev) => ({ ...prev, [unitId]: { loading: false, result } }));
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Summary failed';
          setSummaries((prev) => ({ ...prev, [unitId]: { loading: false, error: message } }));
        }
      })();
    },
    [document, settings],
  );

  const requestPermissions = useCallback(() => {
    void clientRef.current?.requestHostPermissions();
  }, []);

  const acceptConsent = useCallback(() => {
    void import('@/core/storage').then(({ acceptDisclosure }) => {
      void acceptDisclosure().then(() => clientRef.current?.refresh());
    });
  }, []);

  const scrollTo = useCallback((targetId: string, paragraph?: string) => {
    clientRef.current?.scrollTo(targetId, paragraph);
  }, []);

  const togglePageLinks = useCallback(() => {
    setPageLinks((prev) => {
      const next = !prev;
      clientRef.current?.setPageLinks(next);
      return next;
    });
  }, []);

  return {
    state,
    settings,
    aiAvailability,
    tab,
    setTab,
    visibleUnitId,
    summaries,
    glossary,
    graph,
    pageLinks,
    showReviewPrompt,
    requestSummary,
    requestPermissions,
    acceptConsent,
    scrollTo,
    togglePageLinks,
    dismissReviewPrompt,
  };
}

function useRefGraph(document: RegDocument | null): RefGraph | null {
  const [graph, setGraph] = useState<RefGraph | null>(null);
  const prevUrl = useRef<string | null>(null);

  useEffect(() => {
    if (document?.pageKind !== 'legal-text') {
      setGraph(null);
      prevUrl.current = null;
      return;
    }
    if (document.url === prevUrl.current) return;
    prevUrl.current = document.url;
    setGraph(buildRefGraph(document));
  }, [document]);

  return graph;
}

function useGlossary(document: RegDocument | null, visibleUnitId: string | null): GlossaryMatch[] {
  const [matches, setMatches] = useState<GlossaryMatch[]>([]);

  useEffect(() => {
    if (!document || !visibleUnitId) {
      setMatches([]);
      return;
    }
    const unit = document.articles.find((a) => a.id === visibleUnitId);
    if (!unit) {
      setMatches([]);
      return;
    }
    setMatches(findGlossaryTerms(unit.text, langFromDocument(document.language)));
  }, [document, visibleUnitId]);

  return matches;
}

function langFromDocument(language: string): OutputLanguage {
  if (language.startsWith('de')) return 'de';
  if (language.startsWith('fr')) return 'fr';
  return 'en';
}
