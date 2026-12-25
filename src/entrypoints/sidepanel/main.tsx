/**
 * Side panel view. It only reads the view model (src/ui/use-panel.ts) and calls its actions.
 *
 * Every user-facing string goes through t() and public/_locales (en, fr, de). Text that comes from the
 * regulation itself (labels, headings, references, recitals) carries the language of the document in
 * `lang`, the rest of the panel the UI language set on <html> at startup.
 */
import { createContext, render, type ComponentChildren, type Ref } from 'preact';
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { DATA_COLLECTION_BUILD } from '@/ai/data-collection';
import type { AiErrorCode, AiErrorInfo, AiErrorReason } from '@/ai/provider';
import {
  csvSeparatorFor,
  excerpt,
  exportFileName,
  exportGenerator,
  toCsv,
  toJson,
  toMarkdown,
  toTsv,
  unitReferences,
  type ExportInput,
  type ExportLocale,
  type ExportReference,
  type ReportOptions,
} from '@/core/export';
import { glossaryLanguage, type GlossaryMatch } from '@/core/glossary';
import {
  findOutlineNode,
  labelSeparator,
  type Article,
  type Attachment,
  type DocNotice,
  type OutlineNode,
  type RefGraph,
  type RegDocument,
  type SourceId,
} from '@/core/model';
import { isSupportedUrl } from '@/core/urls';
import { t, uiLanguage, type MessageKey } from '@/i18n';
import { MAX_PDF_BYTES, MAX_PDF_PAGES } from '@/pdf/limits';
import type { OpenPdfFailureReason, OpenPdfProgress } from '@/pdf/open';
import type { PdfState } from '@/ui/panel-client';
import { usePanel, type PanelViewModel, type SummaryState, type Tab } from '@/ui/use-panel';
import './panel.css';

/** Privacy policy, linked from the first-run notice. */
export const PRIVACY_POLICY_URL = 'https://github.com/Sitraka17/ZeRegLens/blob/main/docs/PRIVACY.md';

/** One banner per notice of the model. A new DocNotice without a message is a compile error. */
export const NOTICE_KEYS: Record<DocNotice, MessageKey> = {
  consolidated: 'noticeConsolidated',
  'multilingual-view': 'noticeMultilingual',
  'landing-page': 'noticeLandingPage',
  partial: 'noticePartial',
};

/** What the reader can do about a state: open Settings, download the model, or nothing more than Retry. */
export type WayForward = 'settings' | 'download' | null;

export interface Explanation {
  key: MessageKey;
  action: WayForward;
}

/** Why summaries cannot be made, and the way forward. Exhaustive: a new reason without a message is a compile error. */
export const REASON_EXPLANATIONS: Record<AiErrorReason, Explanation> = {
  'unsupported-browser': { key: 'aiReasonBrowser', action: 'settings' },
  'unsupported-language': { key: 'aiReasonLanguage', action: 'settings' },
  'device-or-policy': { key: 'aiReasonDevice', action: 'settings' },
  'not-configured': { key: 'aiReasonNotConfigured', action: 'settings' },
  'consent-required': {
    key: DATA_COLLECTION_BUILD ? 'aiReasonActivationFirefox' : 'aiReasonActivation',
    action: 'settings',
  },
  'download-required': { key: 'aiReasonDownload', action: 'download' },
  'download-failed': { key: 'aiReasonDownloadFailed', action: 'download' },
};

/** Translated message of every error code. The English detail of the error goes in a collapsed line. */
export const ERROR_EXPLANATIONS: Record<AiErrorCode | 'unknown', Explanation> = {
  unavailable: { key: 'aiErrorUnavailable', action: null },
  aborted: { key: 'aiErrorAborted', action: null },
  // Retrying can work (a merge step depends on the model's output), and Settings offer another mode or model.
  'too-long': { key: 'aiErrorTooLong', action: 'settings' },
  filtered: { key: 'aiErrorFiltered', action: null },
  network: { key: 'aiErrorNetwork', action: 'settings' },
  cors: { key: 'aiErrorCors', action: 'settings' },
  auth: { key: 'aiErrorAuth', action: 'settings' },
  'rate-limited': { key: 'aiErrorRateLimited', action: null },
  'bad-response': { key: 'aiErrorBadResponse', action: null },
  'consent-required': REASON_EXPLANATIONS['consent-required'],
  redirect: { key: 'aiErrorRedirect', action: 'settings' },
  unknown: { key: 'summaryFailed', action: null },
};

/** The reason, when the error has one, is more precise than the code. */
export function explainError(error: AiErrorInfo): Explanation {
  return error.reason === undefined ? ERROR_EXPLANATIONS[error.code] : REASON_EXPLANATIONS[error.reason];
}

export type AiBadgeStatus =
  | 'checking'
  | 'off'
  /** A configuration that is simply not done yet: remote not set up or not activated, Firefox default. */
  | 'setup'
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'unavailable';

/** Reasons that are a step still to take, not a failure: the badge stays neutral for them. */
const SETUP_REASONS: ReadonlySet<AiErrorReason> = new Set([
  'not-configured',
  'consent-required',
  'unsupported-browser',
]);

export interface AiStatusView {
  /** data-status of the badge. 'off', 'checking' and 'setup' are neutral, not errors. */
  status: AiBadgeStatus;
  /** Short label of the header badge, short enough to leave room for the document title at 320 px. */
  label: string;
  /** Long wording of the status, when the badge label is a short form of it (the download). */
  detail?: string;
  /** Why summaries cannot be made and what to do, when there is something to explain. */
  explanation: Explanation | null;
  /** Download progress in percent; null when unknown (download started elsewhere) or not downloading. */
  percent: number | null;
}

/** The AI status as the badge and the summary section show it. */
export function aiStatusView(
  vm: Pick<PanelViewModel, 'settings' | 'aiAvailability' | 'aiUnavailableReason' | 'downloadProgress'>,
): AiStatusView {
  const checking: AiStatusView = { status: 'checking', label: t('aiChecking'), explanation: null, percent: null };
  if (vm.settings === null) return checking;
  if (vm.settings.aiMode === 'off') {
    return { status: 'off', label: t('aiOff'), explanation: { key: 'aiReasonOff', action: 'settings' }, percent: null };
  }
  const remote = vm.settings.aiMode === 'remote';
  const availability = vm.aiAvailability;
  if (availability === null) return checking;
  switch (availability.status) {
    case 'available':
      return { status: 'available', label: t(remote ? 'aiRemote' : 'aiLocal'), explanation: null, percent: null };
    case 'downloadable':
      return {
        status: 'downloadable',
        label: t('aiDownload'),
        explanation: REASON_EXPLANATIONS[vm.aiUnavailableReason ?? 'download-required'],
        percent: null,
      };
    case 'downloading': {
      const percent = vm.downloadProgress === null ? null : Math.round(vm.downloadProgress * 100);
      return {
        status: 'downloading',
        label: percent === null ? t('aiBadgeDownloadingNoProgress') : t('aiBadgeDownloading', String(percent)),
        detail: percent === null ? t('aiDownloadingNoProgress') : t('aiDownloading', String(percent)),
        explanation: null,
        percent,
      };
    }
    case 'unavailable': {
      const reason = vm.aiUnavailableReason ?? availability.reason;
      return {
        status: SETUP_REASONS.has(reason) ? 'setup' : 'unavailable',
        label: t(remote ? 'aiBadgeRemoteUnavailable' : 'aiBadgeUnavailable'),
        explanation: REASON_EXPLANATIONS[reason],
        percent: null,
      };
    }
  }
}

/**
 * Article navigation from the keyboard: +1 for ArrowDown or j, -1 for ArrowUp or k, null when the key
 * belongs to something else. Combinations with a modifier, keys already handled, keys typed in a field
 * and keys in the unit detail pane (which scrolls on its own) are left alone.
 */
export function navigationStep(event: KeyboardEvent): 1 | -1 | null {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
  const step =
    event.key === 'ArrowDown' || event.key === 'j' ? 1 : event.key === 'ArrowUp' || event.key === 'k' ? -1 : null;
  if (step === null) return null;
  const target = event.target;
  if (target instanceof Element) {
    if (target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), .unit-detail')) {
      return null;
    }
    if (target instanceof HTMLElement && target.isContentEditable) return null;
  }
  return step;
}

/**
 * True when a glossary definition already cites its source, so the source line under it would only
 * repeat it: either the definition ends with a parenthesised group with a number, "... (DORA, Art. 3(19)).",
 * or, for the entries that describe an act, it already names the act's number ("Règlement (UE) 2022/2554 ...")
 * while the source is "Regulation (EU) 2022/2554".
 */
export function definitionCitesSource(definition: string, source?: string): boolean {
  const match = /\(((?:[^()]|\([^()]*\))*)\)\s*\.?$/.exec(definition.trim());
  if (match?.[1] !== undefined && /\d/.test(match[1])) return true;
  const actNumbers = source?.match(/\d+\/\d+/g) ?? [];
  return actNumbers.length > 0 && actNumbers.every((n) => definition.includes(n));
}

/** Opens the Settings page in a tab. */
export function openSettings(): void {
  try {
    void browser.runtime.openOptionsPage().catch(() => undefined);
  } catch {
    // No options page in this context: nothing to open.
  }
}

/** "ZeRegLens 0.1.2" for the exports; undefined when the manifest cannot be read. */
export function extensionGenerator(): string | undefined {
  try {
    return exportGenerator(browser.runtime.getManifest().version);
  } catch {
    return undefined;
  }
}

/**
 * What an export click passes to the encoders: the summaries of the open document only and who wrote
 * them, the key terms of every unit (computed once per document), and the date and version of this click.
 */
export function exportRequest(
  document: RegDocument,
  vm: Pick<PanelViewModel, 'summaryExport' | 'graph' | 'getKeyTerms'>,
  locale: ExportLocale,
  now: Date = new Date(),
): { input: ExportInput; report: ReportOptions } {
  const generator = extensionGenerator();
  return {
    input: {
      document,
      summaries: vm.summaryExport.summaries,
      summaryMeta: vm.summaryExport.summaryMeta,
      keyTerms: vm.getKeyTerms(),
      graph: vm.graph ?? undefined,
      locale,
    },
    report: { exportedAt: now.toISOString(), ...(generator === undefined ? {} : { generator }) },
  };
}

/** The UI language on <html>, so that assistive technology reads French and German as such. */
export function applyUiLanguage(): void {
  globalThis.document.documentElement.lang = uiLanguage();
}

// Live regions: one polite, one assertive, both mounted for the whole life of the panel and only ever
// changed in content (a region mounted together with its message is often not announced).

type Urgency = 'polite' | 'assertive';
type Announce = (message: string, urgency?: Urgency) => void;

/** Delay between emptying a region and filling it, so that the same message twice in a row is read twice. */
export const ANNOUNCE_DELAY_MS = 50;

const AnnounceContext = createContext<Announce>(() => undefined);

function App() {
  const vm = usePanel();
  return <Panel vm={vm} />;
}

export function Panel({ vm }: { vm: PanelViewModel }) {
  const [live, setLive] = useState<Record<Urgency, string>>({ polite: '', assertive: '' });
  const timers = useRef<Partial<Record<Urgency, ReturnType<typeof setTimeout>>>>({});

  const announce = useCallback<Announce>((message, urgency = 'polite') => {
    clearTimeout(timers.current[urgency]);
    setLive((current) => ({ ...current, [urgency]: '' }));
    timers.current[urgency] = setTimeout(() => {
      setLive((current) => ({ ...current, [urgency]: message }));
    }, ANNOUNCE_DELAY_MS);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      clearTimeout(pending.polite);
      clearTimeout(pending.assertive);
    };
  }, []);

  return (
    <AnnounceContext.Provider value={announce}>
      <PanelContent vm={vm} />
      <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {live.polite}
      </div>
      <div class="sr-only" role="alert" aria-atomic="true">
        {live.assertive}
      </div>
    </AnnounceContext.Provider>
  );
}

function PanelContent({ vm }: { vm: PanelViewModel }) {
  const { state } = vm;
  switch (state.kind) {
    case 'loading':
      return <StatusScreen message={t('panelLoading')} />;
    case 'unsupported':
      return <StatusScreen message={t('panelUnsupported')} hint={t('panelUnsupportedHint')} />;
    case 'permission-required':
      return (
        <StatusScreen message={t('panelPermissionRequired')}>
          <button type="button" class="btn btn-primary" onClick={vm.requestPermissions}>
            {t('panelPermissionGrant')}
          </button>
        </StatusScreen>
      );
    case 'pdf':
      return <PdfScreen vm={vm} state={state} />;
    case 'consent-required':
      return (
        <StatusScreen message={t('panelConsentRequired')}>
          <button type="button" class="btn btn-primary" onClick={vm.acceptConsent}>
            {t('panelConsentAccept')}
          </button>
          <a class="privacy-link" href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer">
            {t('panelPrivacyLink')}
          </a>
        </StatusScreen>
      );
    case 'error':
      return (
        <StatusScreen message={t('panelError')} hint={t('panelErrorHint')} alert>
          <button type="button" class="btn btn-primary" onClick={vm.retry}>
            {t('actionRetry')}
          </button>
          {state.detail && <TechnicalDetails detail={state.detail} />}
        </StatusScreen>
      );
    case 'ready':
      return <ReadyPanel vm={vm} document={state.document} />;
  }
}

export interface PdfFailureView {
  message: () => string;
  /** False when a second try would give the same answer. */
  retry: boolean;
  /** True when a web page version of the text, if the site has one, avoids the problem. */
  webPage?: boolean;
}

/** One message per way a PDF can fail. A new reason without a message is a compile error. */
export const PDF_FAILURES: Record<OpenPdfFailureReason, PdfFailureView> = {
  address: { message: () => t('pdfErrorAddress'), retry: false },
  redirect: { message: () => t('pdfErrorRedirect'), retry: true },
  http: { message: () => t('pdfErrorHttp'), retry: true },
  network: { message: () => t('pdfErrorNetwork'), retry: true },
  // EUR-Lex may answer a request without cookies with a check meant for browsers: the web page then still works.
  'not-a-pdf': { message: () => t('pdfErrorNotPdf'), retry: true, webPage: true },
  'too-large': {
    message: () => t('pdfErrorTooLarge', String(MAX_PDF_BYTES / (1024 * 1024))),
    retry: false,
    webPage: true,
  },
  'too-many-pages': { message: () => t('pdfErrorTooManyPages', String(MAX_PDF_PAGES)), retry: false, webPage: true },
  encrypted: { message: () => t('pdfErrorPassword'), retry: false, webPage: true },
  'no-text-layer': { message: () => t('pdfErrorScan'), retry: false, webPage: true },
  unreadable: { message: () => t('pdfErrorUnreadable'), retry: true, webPage: true },
  aborted: { message: () => t('pdfErrorUnreadable'), retry: true },
};

/** "Reading page 12 of 83", or the size received so far. */
export function pdfProgressText({ step, done, total }: OpenPdfProgress): string {
  if (step === 'reading') {
    return total === undefined ? t('pdfOpening') : t('pdfReading', [String(done), String(total)]);
  }
  if (done === 0) return t('pdfDownloading');
  const format = new Intl.NumberFormat(uiLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return t('pdfDownloadingSize', format.format(done / (1024 * 1024)));
}

/** A tab that shows a PDF: what reading it does, the button, the progress, or why it failed. */
function PdfScreen({ vm, state }: { vm: PanelViewModel; state: PdfState }) {
  const announce = useContext(AnnounceContext);
  const { progress } = state;
  const step = progress?.step;
  useEffect(() => {
    // Once per step: the page counter itself would be read out without end.
    if (step) announce(t(step === 'downloading' ? 'pdfDownloading' : 'pdfOpening'));
  }, [step, announce]);

  const failure = state.failure && PDF_FAILURES[state.failure.reason];
  const canRead = !failure || failure.retry;
  return (
    <div class="status-screen">
      {progress ? (
        <>
          <p key="message">{pdfProgressText(progress)}</p>
          <progress
            key="progress"
            class="download-progress"
            aria-label={t(step === 'downloading' ? 'pdfDownloading' : 'pdfOpening')}
            {...(progress.total === undefined
              ? {}
              : { max: progress.total, value: Math.min(progress.done, progress.total) })}
          />
        </>
      ) : failure ? (
        <>
          <p key="message" role="alert">
            {failure.message()}
          </p>
          {failure.webPage && (
            <p key="hint" class="hint">
              {t('pdfWebPageHint')}
            </p>
          )}
        </>
      ) : (
        <>
          <p key="message">{t('panelPdf')}</p>
          <p key="hint" class="hint">
            {t('pdfOfferHint', hostOf(state.url))}
          </p>
        </>
      )}
      {(progress ?? canRead) && (
        // One button for every step: it stays in place, so the focus stays on it.
        <button
          key="action"
          type="button"
          class={progress ? 'btn' : 'btn btn-primary'}
          onClick={progress ? vm.cancelPdf : vm.readPdf}
        >
          {t(progress ? 'pdfCancel' : failure ? 'actionRetry' : 'pdfRead')}
        </button>
      )}
      {state.failure?.detail && <TechnicalDetails detail={state.failure.detail} />}
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}

function StatusScreen({
  message,
  hint,
  alert,
  children,
}: {
  message: string;
  hint?: string;
  /** The message is an error: announced as soon as the screen shows. */
  alert?: boolean;
  children?: ComponentChildren;
}) {
  return (
    <div class="status-screen">
      <p role={alert ? 'alert' : undefined}>{message}</p>
      {hint && <p class="hint">{hint}</p>}
      {children}
    </div>
  );
}

/** While the page scrolls to the annex, the articles it passes are not a choice of the reader. */
export const SCROLL_SETTLE_MS = 1500;

/**
 * The annex or recital the reader chose last. The view model only knows units, so without this the detail pane would
 * keep the article read before. It goes when a unit is chosen, or when the page is scrolled to another one.
 */
function useChosenItem(vm: PanelViewModel, document: RegDocument) {
  const [chosen, setChosen] = useState<{ document: RegDocument; id: string; at: number } | null>(null);
  useEffect(() => {
    setChosen((current) => (current && Date.now() - current.at > SCROLL_SETTLE_MS ? null : current));
  }, [vm.visibleUnitId]);
  const { scrollTo } = vm;
  const choose = useCallback(
    (id: string, paragraph?: string) => {
      const isItem = [...document.annexes, ...document.recitals].some((item) => item.id === id);
      setChosen(isItem ? { document, id, at: Date.now() } : null);
      if (paragraph === undefined) scrollTo(id);
      else scrollTo(id, paragraph);
    },
    [document, scrollTo],
  );
  return { chosenId: chosen?.document === document ? chosen.id : null, choose };
}

function ReadyPanel({ vm: model, document }: { vm: PanelViewModel; document: RegDocument }) {
  const { chosenId, choose } = useChosenItem(model, document);
  const vm = useMemo(() => ({ ...model, scrollTo: choose }), [model, choose]);
  const shownId = chosenId ?? vm.visibleUnitId;
  const activeUnit = useMemo(
    () => (vm.visibleUnitId ? document.articles.find((a) => a.id === vm.visibleUnitId) : undefined),
    [document.articles, vm.visibleUnitId],
  );
  const view = aiStatusView(vm);
  useAnnouncements(vm, document);
  usePdfArrival(document);
  /** Set when an arrow key moved the highlight from a focused row: focus then follows the new row. */
  const focusFollows = useRef(false);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const step = navigationStep(e);
      if (step === null || !activeUnit) return;
      const next = document.articles[document.articles.indexOf(activeUnit) + step];
      if (!next) return;
      e.preventDefault();
      if (e.target instanceof Element && e.target.closest('.panel-body')) focusFollows.current = true;
      vm.scrollTo(next.id);
    },
    [activeUnit, document.articles, vm],
  );

  // With the paint as well: later, the next key press would find the flag set and the row of the previous one.
  useLayoutEffect(() => {
    if (!focusFollows.current) return;
    focusFollows.current = false;
    globalThis.document.querySelector<HTMLElement>(`#${PANEL_BODY_ID} [data-active="true"]`)?.focus();
  }, [vm.visibleUnitId]);

  // Before the paint: a key pressed quickly after another one must start from the new article.
  useLayoutEffect(() => {
    globalThis.addEventListener('keydown', handleKeyDown);
    return () => {
      globalThis.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleKeyDown]);

  return (
    <>
      <Header document={document} vm={vm} view={view} />
      {document.notices.length > 0 && <NoticeBanners notices={document.notices} />}
      {document.pdf && (
        <div class="notice-banner" role="note">
          {t('pdfNotice', String(document.pdf.pageCount))}
        </div>
      )}
      <PdfVersions document={document} showPdf={vm.showPdf} />
      <WebVersion document={document} open={vm.showPdf} />
      {vm.showReviewPrompt && vm.reviewUrl && (
        <ReviewBanner
          url={vm.reviewUrl}
          onRate={vm.rateReviewPrompt}
          onDismiss={() => {
            vm.dismissReviewPrompt();
            // The banner and its button go away: focus moves to the selected tab, not to <body>.
            globalThis.document.getElementById(TAB_IDS[vm.tab])?.focus();
          }}
        />
      )}
      <main class="panel-main">
        <TabBar tab={vm.tab} setTab={vm.setTab} />
        <div
          id={PANEL_BODY_ID}
          class="panel-body"
          role="tabpanel"
          aria-labelledby={TAB_IDS[vm.tab]}
          aria-keyshortcuts="j k ArrowDown ArrowUp"
        >
          {vm.tab === 'outline' ? (
            <OutlineView document={document} visibleUnitId={shownId} scrollTo={vm.scrollTo} />
          ) : (
            <ArticleList document={document} visibleUnitId={shownId} scrollTo={vm.scrollTo} />
          )}
        </div>
        {chosenId !== null ? (
          <ItemDetail id={chosenId} document={document} />
        ) : (
          activeUnit && <UnitDetail unit={activeUnit} document={document} vm={vm} view={view} />
        )}
        {/* A PDF has no page to add links to. */}
        {!document.pdf && <ToggleRow pageLinks={vm.pageLinks} onToggle={vm.togglePageLinks} />}
        <ExportBar document={document} vm={vm} />
      </main>
      <footer class="panel-footer">
        {activeUnit && <p class="panel-shortcuts-hint">{t('panelShortcutsHint')}</p>}
        <p class="panel-footer-disclaimer">{t('panelFooterDisclaimer')}</p>
      </footer>
    </>
  );
}

/** What changes on its own, without a click on the element that shows it: summaries and the model download. */
function useAnnouncements(vm: PanelViewModel, document: RegDocument): void {
  const announce = useContext(AnnounceContext);

  const previousSummaries = useRef(vm.summaries);
  useEffect(() => {
    const before = previousSummaries.current;
    previousSummaries.current = vm.summaries;
    if (before === vm.summaries) return;
    for (const [unitId, summary] of Object.entries(vm.summaries)) {
      const old = before[unitId];
      if (old === summary) continue;
      if (summary.loading) {
        if (!old?.loading) announce(t('unitSummarizing'));
      } else if (summary.result && summary.result !== old?.result) {
        const label = document.articles.find((unit) => unit.id === unitId)?.label ?? unitId;
        announce(t('summaryReady', label));
      } else if (summary.error && summary.error !== old?.error) {
        announce(t(explainError(summary.error).key), 'assertive');
      }
    }
  }, [vm.summaries, document, announce]);

  const status = vm.aiAvailability?.status;
  const previousStatus = useRef(status);
  useEffect(() => {
    const before = previousStatus.current;
    previousStatus.current = status;
    if (before === status) return;
    if (status === 'downloading') announce(t('aiDownloadingNoProgress'));
    else if (status === 'available' && before === 'downloading') announce(t('aiModelReady'));
  }, [status, announce]);

  const downloadError = vm.downloadError;
  useEffect(() => {
    if (downloadError) announce(t(REASON_EXPLANATIONS[downloadError.reason ?? 'download-failed'].key), 'assertive');
  }, [downloadError, announce]);
}

/** A PDF has just been read: said aloud, and the focus, lost with the Cancel button, goes to the selected tab. */
function usePdfArrival(document: RegDocument): void {
  const announce = useContext(AnnounceContext);
  const pages = document.pdf?.pageCount;
  useEffect(() => {
    if (pages === undefined) return;
    announce(t('pdfNotice', String(pages)));
    const { activeElement, body } = globalThis.document;
    if (activeElement === null || activeElement === body) {
      body.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    }
  }, [document.url, pages, announce]);
}

/**
 * The words that end the short title and also start the title: EBA Q&A "Q&A 2024_7178" in front of
 * "2024_7178 Elaboration on ...". Empty when they share no whole word.
 */
function sharedLead(shortTitle: string, title: string): string {
  const words = shortTitle.split(' ');
  for (let i = 0; i < words.length; i++) {
    const tail = words.slice(i).join(' ');
    if (tail && (title === tail || title.startsWith(`${tail} `))) return tail;
  }
  return '';
}

/**
 * The title as shown: "No", "nº", "Nº" or "Nr." stays on the line of the number that follows it
 * ("RÈGLEMENT (UE) Nº 575/2013" never breaks after "Nº"). One character for one: offsets are kept.
 */
function keepNumbersTogether(text: string): string {
  return text.replace(/(\b(?:No|N[º°]|n[º°]|Nr\.)) (?=\d)/gu, '$1\u00a0');
}

function Header({ document, vm, view }: { document: RegDocument; vm: PanelViewModel; view: AiStatusView }) {
  const { shortTitle } = document;
  const title = keepNumbersTogether(document.title);
  // When the title already names the short title (BIS "OPE25 Standardised approach", CSSF "Circular
  // CSSF 22/806 ..."), highlight it where it stands instead of repeating it in front.
  const at = shortTitle ? title.indexOf(shortTitle) : -1;
  // When the title starts with the end of the short title (the Q&A number), name that number once.
  const rest = shortTitle && at < 0 ? title.slice(sharedLead(shortTitle, title).length).trimStart() : title;
  return (
    <header class="panel-header">
      <h1 class="panel-title" lang={document.language} title={document.title}>
        {shortTitle && at >= 0 ? (
          <>
            {title.slice(0, at)}
            <span class="short">{shortTitle}</span>
            {title.slice(at + shortTitle.length)}
          </>
        ) : (
          <>
            {shortTitle && <span class="short">{shortTitle}</span>}
            {shortTitle && rest ? ' ' : ''}
            {rest}
          </>
        )}
      </h1>
      <AiBadge vm={vm} view={view} />
      <a
        class="settings-link"
        href="#"
        onClick={(e: Event) => {
          e.preventDefault();
          openSettings();
        }}
      >
        {t('settingsLink')}
      </a>
    </header>
  );
}

function AiBadge({ vm, view }: { vm: PanelViewModel; view: AiStatusView }) {
  const tooltip = view.explanation ? t(view.explanation.key) : view.detail;
  if (view.status === 'downloadable' || view.status === 'downloading') {
    const downloading = view.status === 'downloading';
    // One button for both states: the element stays in place when the download starts, so the focus
    // stays on it. Not `disabled` while downloading (the browser would move the focus away).
    return (
      <button
        type="button"
        class={downloading ? 'ai-badge' : 'ai-badge ai-badge-action'}
        data-status={view.status}
        title={tooltip}
        aria-disabled={downloading ? 'true' : undefined}
        onClick={() => {
          // Straight from the click: the browser only allows the download during its user activation.
          if (!downloading) vm.downloadModel();
        }}
      >
        {view.label}
      </button>
    );
  }
  return (
    <span class="ai-badge" data-status={view.status} title={tooltip}>
      {view.label}
    </span>
  );
}

function NoticeBanners({ notices }: { notices: readonly DocNotice[] }) {
  return (
    <>
      {notices.map((notice) => (
        <div class="notice-banner" role="note" key={notice}>
          {t(NOTICE_KEYS[notice])}
        </div>
      ))}
    </>
  );
}

/** Sites whose landing pages list the PDF of the document itself first. The others mix it with annexes and forms. */
const LANDING_SOURCES: readonly SourceId[] = ['cssf', 'eba', 'bis'];
/** Languages of the panel. The EBA translates some texts into 24: the page itself lists them all. */
const PDF_LANGUAGES: readonly string[] = ['', 'en', 'fr', 'de'];

/**
 * The PDF files of the document a landing page describes, one per language, the language of the page
 * first. Empty on every other page.
 */
export function documentPdfs(document: RegDocument): Attachment[] {
  if (!LANDING_SOURCES.includes(document.source) || document.pageKind !== 'landing') return [];
  const byLanguage = new Map<string, Attachment>();
  for (const file of document.attachments) {
    if (file.type !== 'pdf' || !isSupportedUrl(file.url)) continue;
    const language = file.language ?? '';
    if (language !== document.language && !PDF_LANGUAGES.includes(language)) continue;
    if (!byLanguage.has(language)) byLanguage.set(language, file);
  }
  // A file without a language, next to language versions, is something else linked from the text.
  if (byLanguage.size > 1) byLanguage.delete('');
  const own = (file: Attachment): number => (file.language === document.language ? 0 : 1);
  return [...byLanguage.values()].sort((a, b) => own(a) - own(b));
}

/** The web page of a EUR-Lex act read from its PDF, when the PDF gives a poor outline: the page has the full one. */
export function actWebPage(document: RegDocument): string | undefined {
  if (document.source !== 'eurlex' || !document.pdf || !document.celex) return undefined;
  if (!document.notices.includes('partial') || !document.url.includes('/TXT/PDF/')) return undefined;
  return document.url.replace('/TXT/PDF/', '/TXT/');
}

function WebVersion({ document, open }: { document: RegDocument; open: (url: string) => void }) {
  const url = actWebPage(document);
  if (url === undefined) return null;
  return (
    <div class="pdf-versions">
      <button
        type="button"
        class="btn btn-small"
        onClick={() => {
          open(url);
        }}
      >
        {t('pdfWebPage')}
      </button>
    </div>
  );
}

/** On a landing page, the way to the text itself: opens the PDF in the tab, where the panel offers to read it. */
function PdfVersions({ document, showPdf }: { document: RegDocument; showPdf: (url: string) => void }) {
  const files = documentPdfs(document);
  if (files.length === 0) return null;
  return (
    <div class="pdf-versions">
      {files.map((file, index) => (
        <button
          key={file.url}
          type="button"
          class={index === 0 ? 'btn btn-small btn-primary' : 'btn btn-small'}
          title={file.title}
          onClick={() => {
            showPdf(file.url);
          }}
        >
          {file.language ? t('pdfOpenLanguage', file.language.toUpperCase()) : t('pdfOpen')}
        </button>
      ))}
    </div>
  );
}

function ReviewBanner({ url, onRate, onDismiss }: { url: string; onRate: () => void; onDismiss: () => void }) {
  return (
    <div class="review-banner">
      <span>{t('reviewPrompt')}</span>
      <span class="review-actions">
        <a class="btn btn-small btn-primary" href={url} target="_blank" rel="noopener noreferrer" onClick={onRate}>
          {t('reviewAction')}
        </a>
        <button type="button" class="btn btn-small" onClick={onDismiss}>
          {t('reviewDismiss')}
        </button>
      </span>
    </div>
  );
}

const TABS: readonly { id: Tab; key: MessageKey }[] = [
  { id: 'outline', key: 'outlineTitle' },
  { id: 'articles', key: 'articlesTitle' },
];

/** Ids of the tab pattern: each tab controls the panel body, which is labelled by the selected tab. */
export const TAB_IDS: Record<Tab, string> = { outline: 'tab-outline', articles: 'tab-articles' };
export const PANEL_BODY_ID = 'panel-body';

function TabBar({ tab, setTab }: { tab: Tab; setTab: (tab: Tab) => void }) {
  const buttons = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const index = TABS.findIndex((entry) => entry.id === tab);
    const last = TABS.length - 1;
    const next =
      e.key === 'ArrowRight'
        ? index === last
          ? 0
          : index + 1
        : e.key === 'ArrowLeft'
          ? index === 0
            ? last
            : index - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : undefined;
    const target = next === undefined ? undefined : TABS[next];
    if (!target) return;
    e.preventDefault();
    setTab(target.id);
    buttons.current[target.id]?.focus();
  };

  return (
    <div class="tab-bar" role="tablist" aria-orientation="horizontal" onKeyDown={onKeyDown}>
      {TABS.map((entry) => (
        <button
          key={entry.id}
          ref={(element) => {
            buttons.current[entry.id] = element;
          }}
          id={TAB_IDS[entry.id]}
          type="button"
          class="tab-btn"
          role="tab"
          aria-selected={tab === entry.id}
          aria-controls={PANEL_BODY_ID}
          tabIndex={tab === entry.id ? 0 : -1}
          onClick={() => {
            setTab(entry.id);
          }}
        >
          {t(entry.key)}
        </button>
      ))}
    </div>
  );
}

/** Page of an entry, for a document read from a PDF. */
function pageOf(document: RegDocument, id: string): number | undefined {
  return document.pdf?.positions[id]?.page;
}

/** "Point 12: First words of the point": the points of a PDF have no heading, so the text itself tells them apart. */
function unitHeading(unit: Article, document: RegDocument): string | undefined {
  return unit.title ?? (document.pdf ? excerpt(unit.text) : undefined);
}

/** The text of a row, with the page number at the end of the line for a PDF, as in a table of contents. */
function RowText({ page, children }: { page: number | undefined; children: ComponentChildren }) {
  if (page === undefined) return <>{children}</>;
  return (
    <>
      <span class="name">{children}</span>
      <PageNumber page={page} />
    </>
  );
}

function PageNumber({ page }: { page: number }) {
  return (
    <span class="page" lang={uiLanguage()}>
      {t('pdfPage', String(page))}
    </span>
  );
}

/** The divisions of a level then its units; for a PDF, both in the order of the pages. */
function levelEntries(
  divisions: readonly OutlineNode[],
  unitIds: readonly string[],
  document: RegDocument,
): (OutlineNode | string)[] {
  const entries: (OutlineNode | string)[] = [...divisions, ...unitIds];
  const positions = document.pdf?.positions;
  if (!positions) return entries;
  const placeOf = (entry: OutlineNode | string) => positions[typeof entry === 'string' ? entry : entry.id];
  return entries.sort((a, b) => {
    const [first, second] = [placeOf(a), placeOf(b)];
    if (!first || !second) return 0;
    return first.page - second.page || second.top - first.top;
  });
}

/**
 * A row that scrolls the page to its target: link semantics, Enter activates it. One row per list is
 * in the Tab order (`focusable`, roving tabindex): the arrow keys and j/k move between articles.
 */
function UnitRow({
  id,
  active,
  focusable,
  className,
  lang,
  scrollTo,
  children,
}: {
  id: string;
  active?: boolean;
  focusable?: boolean;
  className: string;
  lang?: string;
  scrollTo: (id: string) => void;
  children: ComponentChildren;
}) {
  return (
    <div
      class={className}
      data-active={active ?? false}
      aria-current={active ? 'location' : undefined}
      lang={lang}
      onClick={() => {
        scrollTo(id);
      }}
      onKeyDown={(e: KeyboardEvent) => {
        if (e.key === 'Enter') scrollTo(id);
      }}
      role="link"
      tabIndex={focusable ? 0 : -1}
    >
      {children}
    </div>
  );
}

/** The id of the row of a list that takes the Tab stop: the article in view if the list shows it, else the first. */
function focusTarget(ids: readonly string[], visibleUnitId: string | null): string | undefined {
  return visibleUnitId !== null && ids.includes(visibleUnitId) ? visibleUnitId : ids[0];
}

/**
 * Keeps the row of the article in view visible in its list: when the article changes, and when the list
 * gets smaller because the unit detail below it grows (a section opened).
 */
function useActiveRowInView(list: { current: HTMLElement | null }, visibleUnitId: string | null): void {
  useEffect(() => {
    const element = list.current;
    if (!visibleUnitId || !element) return;
    const reveal = () => {
      element.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
    };
    reveal();
    const body = element.closest('.panel-body');
    if (!body || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(reveal);
    observer.observe(body);
    return () => {
      observer.disconnect();
    };
  }, [list, visibleUnitId]);
}

function OutlineView({
  document,
  visibleUnitId,
  scrollTo,
}: {
  document: RegDocument;
  visibleUnitId: string | null;
  scrollTo: (id: string) => void;
}) {
  const recitals = useMemo(
    () =>
      document.recitals.map((recital) => ({
        id: recital.id,
        label: `(${recital.number}) ${excerpt(recital.text)}`,
        page: pageOf(document, recital.id),
      })),
    [document],
  );
  const separator = labelSeparator(document.language);
  const annexes = useMemo(
    () =>
      document.annexes.map((annex) => ({
        id: annex.id,
        label: annex.title ? `${annex.label}${separator}${annex.title}` : annex.label,
        page: pageOf(document, annex.id),
      })),
    [document, separator],
  );
  const rootEntries = useMemo(() => levelEntries(document.outline, document.rootArticleIds, document), [document]);
  const treeIds = useMemo(() => outlineUnitIds(rootEntries, document), [rootEntries, document]);
  const focusId = focusTarget(treeIds, visibleUnitId);
  const treeRef = useRef<HTMLDivElement>(null);
  useActiveRowInView(treeRef, visibleUnitId);

  if (
    document.outline.length === 0 &&
    document.articles.length === 0 &&
    recitals.length === 0 &&
    annexes.length === 0
  ) {
    return (
      <div class="status-screen">
        <p>{t('noArticles')}</p>
      </div>
    );
  }

  return (
    <div class="outline-tree" ref={treeRef}>
      <div lang={document.language}>
        <OutlineEntries
          entries={rootEntries}
          document={document}
          visibleUnitId={visibleUnitId}
          focusId={focusId}
          scrollTo={scrollTo}
        />
      </div>
      {recitals.length > 0 && (
        <OutlineGroup
          title={t('outlineRecitals')}
          items={recitals}
          activeId={visibleUnitId}
          lang={document.language}
          scrollTo={scrollTo}
        />
      )}
      {annexes.length > 0 && (
        <OutlineGroup
          title={t('outlineAnnexes')}
          items={annexes}
          activeId={visibleUnitId}
          lang={document.language}
          scrollTo={scrollTo}
        />
      )}
    </div>
  );
}

/** Unit ids of the outline tree, in the order the tree shows them. */
function outlineUnitIds(entries: readonly (OutlineNode | string)[], document: RegDocument): string[] {
  return entries.flatMap((entry) =>
    typeof entry === 'string'
      ? entry
      : outlineUnitIds(levelEntries(entry.children, entry.articleIds, document), document),
  );
}

/** Recitals or annexes: a group at the end of the outline, collapsed until opened. */
function OutlineGroup({
  title,
  items,
  activeId,
  lang,
  scrollTo,
}: {
  title: string;
  items: readonly { id: string; label: string; page?: number | undefined }[];
  activeId: string | null;
  lang: string;
  scrollTo: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  return (
    <div class="outline-group">
      <button
        type="button"
        class="outline-group-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <span class="chevron" aria-hidden="true">
          {'▶'}
        </span>
        <span class="name">{title}</span>
        <span class="count">{items.length}</span>
      </button>
      {open && (
        <div id={bodyId} class="outline-group-items" lang={lang}>
          {items.map((item, index) => (
            <UnitRow
              key={item.id}
              id={item.id}
              className="outline-unit"
              active={item.id === activeId}
              focusable={index === 0}
              scrollTo={scrollTo}
            >
              <RowText page={item.page}>{item.label}</RowText>
            </UnitRow>
          ))}
        </div>
      )}
    </div>
  );
}

interface OutlineLevelProps {
  document: RegDocument;
  visibleUnitId: string | null;
  /** The one row of the tree in the Tab order. */
  focusId: string | undefined;
  scrollTo: (id: string) => void;
}

/** One level of the tree: divisions and units. */
function OutlineEntries({
  entries,
  parent,
  ...level
}: OutlineLevelProps & { entries: readonly (OutlineNode | string)[]; parent?: OutlineNode }) {
  const { document, visibleUnitId, focusId, scrollTo } = level;
  return (
    <>
      {entries.map((entry) => {
        if (typeof entry !== 'string') return <OutlineNodeView key={entry.id} node={entry} {...level} />;
        const unit = document.articles.find((a) => a.id === entry);
        if (!unit) return null;
        return (
          <UnitRow
            key={entry}
            id={entry}
            className="outline-unit"
            active={entry === visibleUnitId}
            focusable={entry === focusId}
            scrollTo={scrollTo}
          >
            <RowText page={pageOf(document, entry)}>{outlineText(unit, parent, document)}</RowText>
          </UnitRow>
        );
      })}
    </>
  );
}

/** "Article 5: Governance". In a PDF, the text right under a heading is a unit of its own: its words, not the heading twice. */
function outlineText(unit: Article, parent: OutlineNode | undefined, document: RegDocument): string {
  // "§ 3" under a heading without a number repeats it as its title.
  if (document.pdf && parent && (parent.label === unit.label || parent.label === unit.title)) return excerpt(unit.text);
  const heading = unitHeading(unit, document);
  return heading ? `${unit.label}${labelSeparator(document.language)}${heading}` : unit.label;
}

function OutlineNodeView({ node, ...level }: OutlineLevelProps & { node: OutlineNode }) {
  const { document, scrollTo } = level;
  const page = pageOf(document, node.id);
  const goToFirst = () => {
    // A PDF gives the place of the heading itself, even above a division that only holds other divisions.
    const target = page === undefined ? node.articleIds[0] : node.id;
    if (target) scrollTo(target);
  };
  return (
    <div class="outline-node">
      <div
        class="outline-label"
        role="button"
        // Out of the Tab order: the arrow keys reach every article, and a click still works.
        tabIndex={-1}
        onClick={goToFirst}
        onKeyDown={(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            goToFirst();
          }
        }}
      >
        <span class="name">
          {node.label}
          {node.title ? ` ${node.title}` : ''}
        </span>
        {page !== undefined && <PageNumber page={page} />}
      </div>
      <div class="outline-children">
        <OutlineEntries entries={levelEntries(node.children, node.articleIds, document)} parent={node} {...level} />
      </div>
    </div>
  );
}

function ArticleList({
  document,
  visibleUnitId,
  scrollTo,
}: {
  document: RegDocument;
  visibleUnitId: string | null;
  scrollTo: (id: string) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useActiveRowInView(listRef, visibleUnitId);
  const ids = useMemo(() => document.articles.map((unit) => unit.id), [document.articles]);
  const focusId = focusTarget(ids, visibleUnitId);

  if (document.articles.length === 0) {
    return (
      <div class="status-screen">
        <p>{t('noArticles')}</p>
      </div>
    );
  }

  return (
    <div class="article-list" ref={listRef} lang={document.language}>
      {document.articles.map((unit) => (
        <UnitRow
          key={unit.id}
          id={unit.id}
          className="article-item"
          active={unit.id === visibleUnitId}
          focusable={unit.id === focusId}
          scrollTo={scrollTo}
        >
          <span class="label">{unit.label}</span>
          {unitHeading(unit, document) && <span class="title">{unitHeading(unit, document)}</span>}
          {unit.page !== undefined && <PageNumber page={unit.page} />}
        </UnitRow>
      ))}
    </div>
  );
}

/** The detail pane of an annex or a recital: what it is and where. Summaries and references are for units. */
function ItemDetail({ id, document }: { id: string; document: RegDocument }) {
  const annex = document.annexes.find((item) => item.id === id);
  const recital = document.recitals.find((item) => item.id === id);
  const page = pageOf(document, id);
  const label = annex?.label ?? (recital && `(${recital.number})`);
  const title = annex ? annex.title : recital && excerpt(recital.text);
  return (
    <div class="unit-detail">
      <h2 class="unit-detail-header" lang={document.language}>
        <span class="unit-label">{label}</span>
        {title && <span class="unit-title">{title}</span>}
        {page !== undefined && <PageNumber page={page} />}
      </h2>
    </div>
  );
}

function UnitDetail({
  unit,
  document,
  vm,
  view,
}: {
  unit: Article;
  document: RegDocument;
  vm: PanelViewModel;
  view: AiStatusView;
}) {
  return (
    <div class="unit-detail">
      <h2 class="unit-detail-header" lang={document.language}>
        <span class="unit-label">{unit.label}</span>
        {unit.title && <span class="unit-title">{unit.title}</span>}
        {unit.page !== undefined && <PageNumber page={unit.page} />}
      </h2>
      <SummarySection unit={unit} vm={vm} view={view} />
      <GlossarySection matches={vm.glossary} document={document} />
      <RefsSection unit={unit} document={document} graph={vm.graph} scrollTo={vm.scrollTo} />
    </div>
  );
}

function SummarySection({ unit, vm, view }: { unit: Article; vm: PanelViewModel; view: AiStatusView }) {
  const summary: SummaryState | undefined = vm.summaries[unit.id];
  const bodyRef = useRef<HTMLDivElement>(null);
  /**
   * Set by the buttons that remove themselves when clicked (Summarize, Regenerate, Retry, Download):
   * after that render, the focus goes to what replaced them in the section instead of <body>.
   */
  const refocus = useRef(false);
  const markRefocus = () => {
    refocus.current = true;
  };
  // Runs after every render and resets the flag each time, so a later render never moves the focus.
  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const body = bodyRef.current;
    if (!body || body.contains(globalThis.document.activeElement)) return;
    (body.querySelector<HTMLElement>('button:not([disabled]):not([aria-disabled="true"])') ?? body).focus();
  });
  const off = view.status === 'off';
  return (
    // AI turned off on purpose: the section starts collapsed (the badge already says so). The key
    // remounts it with the right default when the mode changes.
    <CollapsibleSection key={off ? 'off' : 'on'} title={t('summaryTitle')} defaultOpen={!off} bodyRef={bodyRef}>
      {summary?.result ? (
        <SummaryResultView unit={unit} summary={summary} result={summary.result} vm={vm} onAct={markRefocus} />
      ) : summary?.loading ? (
        <p class="summary-loading">{t('unitSummarizing')}</p>
      ) : summary?.error ? (
        <SummaryError
          error={summary.error}
          vm={vm}
          view={view}
          onAct={markRefocus}
          onRetry={() => {
            markRefocus();
            vm.requestSummary(unit);
          }}
        />
      ) : (
        <SummaryStart unit={unit} vm={vm} view={view} onAct={markRefocus} />
      )}
    </CollapsibleSection>
  );
}

function SummaryResultView({
  unit,
  summary,
  result,
  vm,
  onAct,
}: {
  unit: Article;
  summary: SummaryState;
  result: NonNullable<SummaryState['result']>;
  vm: PanelViewModel;
  onAct: () => void;
}) {
  // A remote summary also says where the text went.
  const generated =
    result.provider === 'remote'
      ? result.endpoint
        ? t('summaryGeneratedRemoteAt', [result.model, result.endpoint])
        : t('summaryGeneratedRemote', result.model)
      : t('summaryGeneratedLocal', result.model);
  return (
    <>
      <ul class="summary-bullets" lang={result.outputLanguage}>
        {result.bullets.map((bullet, i) => (
          <li key={i}>{bullet}</li>
        ))}
      </ul>
      <p class="summary-meta">{summary.cached ? `${generated} ${t('summaryCached')}` : generated}</p>
      <p class="summary-disclaimer">{t('summaryDisclaimer')}</p>
      <div class="summary-actions">
        <button
          type="button"
          class="btn btn-small"
          disabled={!vm.canSummarize}
          onClick={() => {
            onAct();
            vm.regenerate(unit);
          }}
        >
          {t('summaryRegenerate')}
        </button>
      </div>
    </>
  );
}

function SummaryError({
  error,
  vm,
  view,
  onAct,
  onRetry,
}: {
  error: AiErrorInfo;
  vm: PanelViewModel;
  view: AiStatusView;
  onAct: () => void;
  onRetry: () => void;
}) {
  const explanation = explainError(error);
  return (
    <div class="summary-error-block">
      <p class="summary-error">{t(explanation.key)}</p>
      <div class="summary-actions">
        <button type="button" class="btn btn-small" onClick={onRetry}>
          {t('actionRetry')}
        </button>
        <WayForwardButton action={explanation.action} vm={vm} view={view} onAct={onAct} />
      </div>
      <TechnicalDetails detail={error.detail} />
    </div>
  );
}

/**
 * The Summarize button, and when it cannot be used, why and what to do. A blocked Summarize stays in the
 * Tab order (aria-disabled, not disabled), so that a keyboard user hears why it is blocked.
 */
function SummaryStart({
  unit,
  vm,
  view,
  onAct,
}: {
  unit: Article;
  vm: PanelViewModel;
  view: AiStatusView;
  onAct: () => void;
}) {
  const noteId = useId();
  const blocked = !vm.canSummarize;
  // AI turned off: Summarize could never work, so only the explanation and Open Settings are shown.
  const off = view.status === 'off';
  return (
    <>
      {!off && (
        <div class="summary-actions">
          <button
            type="button"
            // Primary only when it can be used: otherwise the way forward below is the action to take.
            class={blocked ? 'btn btn-small' : 'btn btn-small btn-primary'}
            aria-disabled={blocked ? 'true' : undefined}
            aria-describedby={blocked ? noteId : undefined}
            onClick={() => {
              if (blocked) return;
              onAct();
              vm.requestSummary(unit);
            }}
          >
            {t('unitSummarize')}
          </button>
        </div>
      )}
      {blocked && (
        <div class="ai-note" data-status={view.status}>
          {view.status === 'downloading' ? (
            <>
              <p id={noteId}>{view.detail ?? view.label}</p>
              <progress
                class="download-progress"
                max={100}
                aria-label={t('aiDownloadingNoProgress')}
                {...(view.percent === null ? {} : { value: view.percent })}
              />
            </>
          ) : view.explanation ? (
            <>
              <p id={noteId}>{t(view.explanation.key)}</p>
              <div class="summary-actions">
                <WayForwardButton
                  action={view.explanation.action}
                  vm={vm}
                  view={view}
                  onAct={onAct}
                  describedBy={noteId}
                />
              </div>
            </>
          ) : (
            <p id={noteId}>{t('aiChecking')}</p>
          )}
          {vm.downloadError && view.status !== 'downloading' && <TechnicalDetails detail={vm.downloadError.detail} />}
        </div>
      )}
    </>
  );
}

function WayForwardButton({
  action,
  vm,
  view,
  onAct,
  describedBy,
}: {
  action: WayForward;
  vm: PanelViewModel;
  view: AiStatusView;
  /** Called first when the button removes itself (the download starts), see SummarySection. */
  onAct?: () => void;
  /** Id of the explanation the button answers, so that a screen reader reads why it is offered. */
  describedBy?: string;
}) {
  if (action === 'settings') {
    return (
      <button type="button" class="btn btn-small" aria-describedby={describedBy} onClick={openSettings}>
        {t('aiOpenSettings')}
      </button>
    );
  }
  if (action === 'download' && vm.settings?.aiMode === 'local' && view.status !== 'downloading') {
    return (
      <button
        type="button"
        class="btn btn-small btn-primary"
        aria-describedby={describedBy}
        onClick={() => {
          // Straight from the click: the browser only allows the download during its user activation.
          // Setting a ref first awaits nothing.
          onAct?.();
          vm.downloadModel();
        }}
      >
        {t('aiDownload')}
      </button>
    );
  }
  return null;
}

/** The raw English message, collapsed: useful in a bug report, not as the main text. */
function TechnicalDetails({ detail }: { detail: string }) {
  if (!detail.trim()) return null;
  const shown = detail.length > 600 ? `${detail.slice(0, 600)}…` : detail;
  return (
    <details class="tech-details">
      <summary>{t('technicalDetails')}</summary>
      <code lang="en">{shown}</code>
    </details>
  );
}

function GlossarySection({ matches, document }: { matches: GlossaryMatch[]; document: RegDocument }) {
  if (matches.length === 0) return null;
  // German documents read the English entries for now (no German glossary yet). Remove the note, or
  // make it per entry, once data/glossary.json gets `de` blocks.
  const fallback = glossaryLanguage(document.language) === 'de';
  const language = glossaryLanguage(document.language) === 'fr' ? 'fr' : 'en';

  return (
    <CollapsibleSection title={t('glossaryTitle')} count={matches.length}>
      {fallback && <p class="glossary-note">{t('glossaryEnglishOnly')}</p>}
      <div class="glossary-list" lang={language}>
        {matches.map((m) => (
          <div key={m.id} class="glossary-term">
            <div class="term-name">{m.term}</div>
            <div class="term-def">{m.definition}</div>
            {!definitionCitesSource(m.definition, m.source) && <div class="term-source">{m.source}</div>}
          </div>
        ))}
      </div>
    </CollapsibleSection>
  );
}

function RefsSection({
  unit,
  document,
  graph,
  scrollTo,
}: {
  unit: Article;
  document: RegDocument;
  graph: RefGraph | null;
  scrollTo: (id: string) => void;
}) {
  // Labels, ranges, acts and the self-citation rule are the export's: the panel shows the same list.
  const references = useMemo(
    () => unitReferences({ document, graph: graph ?? undefined }, unit.id),
    [document, graph, unit.id],
  );
  const internal = references.filter(
    (r): r is ExportReference & { targetId: string } => r.scope === 'internal' && r.targetId !== null,
  );
  const external = references.filter((r) => r.scope === 'external');
  const incoming = graph?.incoming[unit.id] ?? [];

  if (references.length === 0 && incoming.length === 0) return null;

  const unitOf = (id: string) => document.articles.find((a) => a.id === id);
  const separator = labelSeparator(document.language);
  /** The heading of a cited division ("Chapter V, Section II: Oversight framework"), when it has one. */
  const divisionTitle = (id: string) => findOutlineNode(document.outline, id)?.title;

  return (
    <CollapsibleSection title={t('refsTitle')} count={references.length + incoming.length}>
      {internal.length > 0 && (
        <div class="ref-group">
          <div class="ref-group-label">{t('refsCited')}</div>
          <div lang={document.language}>
            {internal.map((reference) => {
              const target = unitOf(reference.targetId);
              // The heading of the cited article or division, unless the label is a range ("Articles 5 to 14").
              const title = target
                ? target.title &&
                  (reference.label === target.label ||
                    reference.label.startsWith(`${target.label}(`) ||
                    reference.label.startsWith(`${target.label},`))
                  ? target.title
                  : undefined
                : divisionTitle(reference.targetId);
              return (
                <RefLink key={reference.label} targetId={reference.targetId} scrollTo={scrollTo}>
                  {reference.label}
                  {title && <span class="ref-title">{`${separator}${title}`}</span>}
                </RefLink>
              );
            })}
          </div>
        </div>
      )}
      {incoming.length > 0 && (
        <div class="ref-group">
          <div class="ref-group-label">{t('refsCitedBy')}</div>
          <div lang={document.language}>
            {incoming.map((sourceId) => {
              const source = unitOf(sourceId);
              return (
                <RefLink key={sourceId} targetId={sourceId} scrollTo={scrollTo}>
                  {source?.label ?? sourceId}
                  {source?.title && <span class="ref-title">{`${separator}${source.title}`}</span>}
                </RefLink>
              );
            })}
          </div>
        </div>
      )}
      {external.length > 0 && (
        <div class="ref-group">
          <div class="ref-group-label">{t('refsExternal')}</div>
          <div lang={document.language}>
            {external.map((reference) => (
              <span key={reference.label} class="ref-link ref-external">
                {reference.label}
              </span>
            ))}
          </div>
        </div>
      )}
    </CollapsibleSection>
  );
}

function RefLink({
  targetId,
  scrollTo,
  children,
}: {
  targetId: string;
  scrollTo: (id: string) => void;
  children: ComponentChildren;
}) {
  return (
    <a
      class="ref-link"
      href="#"
      onClick={(e: Event) => {
        e.preventDefault();
        scrollTo(targetId);
      }}
    >
      {children}
    </a>
  );
}

/** A section of the unit detail: a heading with a toggle button (the WAI-ARIA accordion pattern). */
function CollapsibleSection({
  title,
  count,
  defaultOpen,
  bodyRef,
  children,
}: {
  title: string;
  count?: number;
  defaultOpen?: boolean;
  /** The body, which can take the focus (tabIndex -1) when the control that had it goes away. */
  bodyRef?: Ref<HTMLDivElement>;
  children: ComponentChildren;
}) {
  const [open, setOpen] = useState(defaultOpen ?? false);
  const bodyId = useId();

  return (
    <div class="section">
      <h3 class="section-heading">
        <button
          type="button"
          class="section-header"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => {
            setOpen(!open);
          }}
        >
          <span class="chevron" aria-hidden="true">
            {'▶'}
          </span>
          <span class="section-title">{title}</span>
          {count !== undefined && <span class="count">{count}</span>}
        </button>
      </h3>
      {open && (
        <div id={bodyId} class="section-body" tabIndex={-1} ref={bodyRef}>
          {children}
        </div>
      )}
    </div>
  );
}

function ToggleRow({ pageLinks, onToggle }: { pageLinks: boolean; onToggle: () => void }) {
  const descriptionId = useId();
  return (
    <>
      <label class="toggle-row" title={t('optionsPageLinksDesc')}>
        <input type="checkbox" checked={pageLinks} onChange={onToggle} aria-describedby={descriptionId} />
        {t('pageLinksToggle')}
      </label>
      {/* The title is a mouse tooltip only: screen readers get the description from here. */}
      <span id={descriptionId} class="sr-only">
        {t('optionsPageLinksDesc')}
      </span>
    </>
  );
}

function ExportBar({ document, vm }: { document: RegDocument; vm: PanelViewModel }) {
  const announce = useContext(AnnounceContext);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const locale: ExportLocale = uiLanguage();

  useEffect(
    () => () => {
      clearTimeout(toastTimer.current);
    },
    [],
  );

  const showToast = useCallback(
    (message: string, urgency: Urgency) => {
      clearTimeout(toastTimer.current);
      setToast(message);
      announce(message, urgency);
      toastTimer.current = setTimeout(() => {
        setToast(null);
      }, 2000);
    },
    [announce],
  );

  const download = useCallback(
    (content: string, ext: 'csv' | 'md' | 'json') => {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = globalThis.document.createElement('a');
      a.href = url;
      a.download = exportFileName(document, ext);
      a.click();
      URL.revokeObjectURL(url);
    },
    [document],
  );

  const copyTsv = () => {
    const { input } = exportRequest(document, vm, locale);
    void navigator.clipboard.writeText(toTsv(input)).then(
      () => {
        showToast(t('exportCopied'), 'polite');
      },
      () => {
        showToast(t('exportCopyFailed'), 'assertive');
      },
    );
  };

  return (
    <>
      <div class="export-bar">
        <span class="bar-label">{t('exportTitle')}</span>
        <button
          type="button"
          class="btn btn-small"
          onClick={() => {
            const { input } = exportRequest(document, vm, locale);
            download(toCsv(input, { separator: csvSeparatorFor(vm.csvSeparator, locale) }), 'csv');
          }}
        >
          {t('exportCsv')}
        </button>
        <button type="button" class="btn btn-small" onClick={copyTsv}>
          {t('exportTsv')}
        </button>
        <button
          type="button"
          class="btn btn-small"
          onClick={() => {
            const { input, report } = exportRequest(document, vm, locale);
            download(toMarkdown(input, report), 'md');
          }}
        >
          {t('exportMarkdown')}
        </button>
        <button
          type="button"
          class="btn btn-small"
          onClick={() => {
            const { input, report } = exportRequest(document, vm, locale);
            download(toJson(input, report), 'json');
          }}
        >
          {t('exportJson')}
        </button>
      </div>
      {toast && (
        // Visual only: the live regions of the panel read the message.
        <div class="toast" aria-hidden="true">
          {toast}
        </div>
      )}
    </>
  );
}

const root = globalThis.document.getElementById('app');
if (root) {
  applyUiLanguage();
  render(<App />, root);
}
