/**
 * Side panel side of the conversation with the page: finds the tab the panel belongs to, asks the
 * content script for the parsed document, keeps a port open while the panel is visible (that port is
 * what keeps the cross-reference links in the page) and follows its tab. On Chrome and Edge that tab never
 * changes; a Firefox sidebar follows the active tab of its window.
 *
 * A tab that shows a PDF has no page to ask: the client offers to read the file, does it on a click only
 * (src/pdf/open.ts), keeps the result in memory, and moves the browser's PDF viewer through the address.
 *
 * Framework-free on purpose: the Preact components only subscribe to its state.
 */
import { browser, type Browser } from 'wxt/browser';
import { HOST_MATCH_PATTERNS } from '../adapters/hosts';
import { isFirefoxBuild } from '../core/browser-compat';
import {
  PANEL_PORT,
  type ContentToPanel,
  type GetDocumentRequest,
  type GetDocumentResponse,
  type PanelToContent,
} from '../core/messages';
import type { PdfDetails, PdfPosition, RegDocument } from '../core/model';
import { loadDisclosureAccepted } from '../core/storage';
import { isSupportedUrl, looksLikePdfUrl, withoutFragment } from '../core/urls';
import type { OpenPdfFailureReason, OpenPdfOptions, OpenPdfOutcome, OpenPdfProgress } from '../pdf/open';

/** The tab shows a PDF: an offer to read it, then the progress of the reading, or why it failed. */
export interface PdfState {
  kind: 'pdf';
  tabId: number;
  /** Address of the file, as the tab shows it. */
  url: string;
  /** Set while the file is downloaded and read. */
  progress?: OpenPdfProgress;
  failure?: { reason: OpenPdfFailureReason; detail?: string };
}

export type PanelState =
  | { kind: 'loading' }
  /** The active tab is not one of the supported sites. */
  | { kind: 'unsupported' }
  /** A page of a supported site that never holds a text: the EUR-Lex home page, its search results, a summary. */
  | { kind: 'no-text' }
  /** Firefox lets users withhold host permissions: the panel must ask, from a click. */
  | { kind: 'permission-required' }
  | PdfState
  /** First-run disclosure not accepted yet: the page has not been read. */
  | { kind: 'consent-required' }
  | { kind: 'error'; detail?: string }
  | { kind: 'ready'; tabId: number; document: RegDocument };

const CONTENT_SCRIPT_FILE = '/content-scripts/content.js';

/** Parsed PDFs kept while the panel is open, so that coming back to a tab downloads nothing again. */
const MAX_FILES = 5;
/** Wait before the PDF viewer moves: holding an arrow key must not reload it at every step. */
export const JUMP_DELAY_MS = 150;
/** Longest wait for the tab to report the new address before the reload. */
export const ADDRESS_TIMEOUT_MS = 1500;
/** While the page scrolls to the entry chosen, the units it passes are not a choice of the reader. */
export const SCROLL_SETTLE_MS = 1500;
/** Points left above the target, so that its first line is not cut by the edge of the viewer. */
const JUMP_MARGIN = 8;

type OpenPdf = (url: string, options: OpenPdfOptions) => Promise<OpenPdfOutcome>;

/** Loads the downloader, the parser and pdf.js on the first click, not with the panel. */
const openPdfOnDemand: OpenPdf = async (url, options) => (await import('../pdf/open')).openPdf(url, options);

interface OpenFile {
  document: RegDocument;
  /** The entry the reader chose last: nothing tells the panel where the PDF viewer is scrolled. */
  unitId: string | null;
}

export class PanelClient {
  private state: PanelState = { kind: 'loading' };
  private tabId: number | undefined;
  /**
   * Chrome and Edge: the tab the panel was opened in, for good. Each tab has a panel of its own there, which
   * stays alive, hidden, while another tab is shown. Unset on Firefox, whose sidebar serves all the tabs of a window.
   */
  private ownTabId: number | undefined;
  /** Window of the tab the panel follows: tab activations in other windows are not ours. */
  private windowId: number | undefined;
  /** Full URL of the tab when its state was last read: tells a same-page anchor from a reload. */
  private tabUrl: string | undefined;
  private port: Browser.runtime.Port | undefined;
  /** The page links preference, sent to the page each time the port opens. Unknown until the panel sets it. */
  private pageLinks: boolean | undefined;
  private generation = 0;
  private started = false;
  /** Parsed PDFs by address without fragment, the oldest first. In memory only. */
  private readonly files = new Map<string, OpenFile>();
  /** The unit the page is scrolling to: the ones it passes on the way are not reported. */
  private aim: { unitId: string; until: number } | undefined;
  /** The PDF being downloaded and read. */
  private reading: AbortController | undefined;
  private jumpTimer: ReturnType<typeof setTimeout> | undefined;
  private jumpSequence = 0;

  constructor(
    private readonly onState: (state: PanelState) => void,
    private readonly onEvent: (event: ContentToPanel) => void,
    /** Debug and end-to-end tests open the panel as a plain tab: `sidepanel.html?tabId=12`. */
    private readonly forcedTabId: number | undefined = readForcedTabId(),
    private readonly openPdf: OpenPdf = openPdfOnDemand,
  ) {}

  start(): void {
    if (this.started) return;
    this.started = true;
    browser.tabs.onActivated.addListener(this.handleActivated);
    browser.tabs.onUpdated.addListener(this.handleUpdated);
    void this.refresh();
  }

  stop(): void {
    this.started = false;
    browser.tabs.onActivated.removeListener(this.handleActivated);
    browser.tabs.onUpdated.removeListener(this.handleUpdated);
    this.closePort();
    this.stopPdfWork();
  }

  /** Reads the tab again. Called at start, on navigations and tab changes, and after the disclosure is accepted. */
  async refresh(): Promise<void> {
    const generation = ++this.generation;
    this.closePort();
    this.stopPdfWork();
    this.publish({ kind: 'loading' });
    const next = await this.resolveState();
    if (generation !== this.generation) return; // a newer refresh took over
    // The PDF viewer has no page to inject links into, and no visible unit to report.
    if (next.kind === 'ready' && !next.document.pdf) this.openPort(next.tabId);
    this.publish(next);
    this.announceFileUnit();
  }

  private async resolveState(): Promise<PanelState> {
    const tab = await this.findTab();
    this.tabId = tab?.id;
    if (!isFirefoxBuild()) this.ownTabId ??= tab?.id;
    this.windowId = tab?.windowId;
    this.tabUrl = tab?.url;
    if (tab?.id === undefined) return { kind: 'unsupported' };

    if (!isSupportedUrl(tab.url)) {
      // Without host permission the URL is hidden from us: on Firefox that is a state the user can fix.
      const missing = isFirefoxBuild() && !(await this.hasHostPermissions());
      return { kind: missing ? 'permission-required' : 'unsupported' };
    }
    const url = tab.url ?? '';
    if (looksLikePdfUrl(url)) {
      // Same gate as for a page: nothing is read, or offered, before the first-run notice is accepted.
      const accepted = await loadDisclosureAccepted().catch(() => false);
      return accepted ? this.pdfState(tab.id, url) : { kind: 'consent-required' };
    }

    const response = await this.requestDocument(tab.id);
    if (!response) return { kind: 'error' };
    if (!response.ok) {
      if (response.reason === 'consent-required') return { kind: 'consent-required' };
      if (response.reason === 'unsupported') return { kind: 'no-text' };
      return { kind: 'error', ...(response.detail ? { detail: response.detail } : {}) };
    }
    if (response.document.pageKind === 'pdf') return this.pdfState(tab.id, url);
    return { kind: 'ready', tabId: tab.id, document: response.document };
  }

  /** The document when this file was already read in this panel, the offer to read it otherwise. */
  private pdfState(tabId: number, url: string): PanelState {
    const file = this.files.get(withoutFragment(url));
    return file ? { kind: 'ready', tabId, document: file.document } : { kind: 'pdf', tabId, url };
  }

  /**
   * Downloads the PDF of the tab from its own site and reads it. Only ever called from the click on "Read
   * this PDF" or "Retry": nothing else in the panel makes this request.
   */
  async readPdf(): Promise<void> {
    if (this.state.kind !== 'pdf' || this.reading) return;
    const { tabId, url } = this.state;
    const controller = new AbortController();
    this.reading = controller;
    const base: PdfState = { kind: 'pdf', tabId, url };
    this.publish({ ...base, progress: { step: 'downloading', done: 0 } });
    // The browser may not have reported a navigation yet: only the file that the tab shows is downloaded.
    const tab = await browser.tabs.get(tabId).catch(() => undefined);
    if (this.reading !== controller) return;
    if (withoutFragment(tab?.url ?? '') !== withoutFragment(url)) {
      void this.refresh();
      return;
    }
    const outcome = await this.openPdf(url, {
      signal: controller.signal,
      onProgress: (progress) => {
        if (this.reading === controller) this.publish({ ...base, progress });
      },
    }).catch((error: unknown): OpenPdfOutcome => ({ ok: false, reason: 'unreadable', detail: String(error) }));
    if (this.reading !== controller) return; // cancelled, or the tab went elsewhere
    this.reading = undefined;
    if (!outcome.ok) {
      const { reason, detail } = outcome;
      this.publish({ ...base, failure: { reason, ...(detail === undefined ? {} : { detail }) } });
      return;
    }
    const { document } = outcome;
    this.files.set(withoutFragment(url), { document, unitId: firstUnit(document, url) });
    for (const oldest of this.files.keys()) {
      if (this.files.size <= MAX_FILES) break;
      this.files.delete(oldest);
    }
    this.publish({ kind: 'ready', tabId, document });
    this.announceFileUnit();
  }

  /** Stops the download or the reading, and shows the offer again. */
  cancelPdf(): void {
    if (this.state.kind !== 'pdf' || !this.reading) return;
    const { tabId, url } = this.state;
    this.stopPdfWork();
    this.publish({ kind: 'pdf', tabId, url });
  }

  /**
   * Shows a page or a PDF of a supported site in the tab, as its link in a page does. The panel then reads the
   * page, or offers to read the PDF.
   */
  openInTab(url: string): void {
    if (this.tabId === undefined || !isSupportedUrl(url)) return;
    void browser.tabs.update(this.tabId, { url }).catch(() => undefined);
  }

  private stopPdfWork(): void {
    this.reading?.abort();
    this.reading = undefined;
    clearTimeout(this.jumpTimer);
    this.jumpSequence++;
  }

  /** The PDF on screen, once it has been read. */
  private openFile(): OpenFile | undefined {
    if (this.state.kind !== 'ready' || !this.state.document.pdf) return undefined;
    return this.files.get(this.state.document.url);
  }

  private announceFileUnit(): void {
    const file = this.openFile();
    if (file) this.onEvent({ type: 'visible-unit', unitId: file.unitId });
  }

  /** Must be called from a click handler (Firefox only). */
  async requestHostPermissions(): Promise<boolean> {
    const granted = await browser.permissions.request({ origins: HOST_MATCH_PATTERNS });
    if (granted) await this.refresh();
    return granted;
  }

  /** Shows an entry of the document: from its start, or from one of its paragraphs (in a PDF, from a `place` in it). */
  scrollTo(targetId: string, paragraph?: string, place?: PdfPosition): void {
    const file = this.openFile();
    if (file) {
      const { articles, pdf } = file.document;
      const unit = articles.find((u) => u.id === targetId) ?? articles.find((u) => u.path.includes(targetId));
      if (unit) file.unitId = unit.id;
      this.announceFileUnit();
      const fragment = pdf && pdfFragment(pdf, place ?? targetId, isFirefoxBuild());
      if (fragment) this.scheduleJump(`${file.document.url}#${fragment}`);
      return;
    }
    this.send({ type: 'scroll-to', targetId, ...(paragraph ? { paragraph } : {}) });
    // The unit chosen is the one to show at once. The page only reports it at the end of its scroll.
    const isUnit = this.state.kind === 'ready' && this.state.document.articles.some((unit) => unit.id === targetId);
    this.aim = isUnit ? { unitId: targetId, until: Date.now() + SCROLL_SETTLE_MS } : undefined;
    if (isUnit) this.onEvent({ type: 'visible-unit', unitId: targetId });
  }

  /** True for a unit that the page only passes while it scrolls to the one chosen. */
  private isOnTheWay(unitId: string | null): boolean {
    if (!this.aim) return false;
    const passing = unitId !== this.aim.unitId && Date.now() < this.aim.until;
    if (!passing) this.aim = undefined;
    return passing;
  }

  private scheduleJump(target: string): void {
    clearTimeout(this.jumpTimer);
    const sequence = ++this.jumpSequence;
    this.jumpTimer = setTimeout(() => {
      void this.jump(target, sequence).catch(() => undefined); // the tab went away
    }, JUMP_DELAY_MS);
  }

  /**
   * Moves the browser's PDF viewer. On Chrome, a new fragment alone changes the address and nothing else:
   * the viewer reads it when the tab loads, and a reload asked before the tab reports the new address
   * brings back the old place. Firefox follows the fragment by itself.
   */
  private async jump(target: string, sequence: number): Promise<void> {
    const tabId = this.tabId;
    if (tabId === undefined) return;
    const { url } = await browser.tabs.get(tabId);
    // The reader may have left the file meanwhile: never bring the tab back to it.
    if (sequence !== this.jumpSequence || url === undefined) return;
    if (withoutFragment(url) !== withoutFragment(target)) return;
    const moved = url !== target;
    if (moved) {
      const reported = waitForAddress(tabId, target);
      await browser.tabs.update(tabId, { url: target });
      await reported;
      if (sequence !== this.jumpSequence) return;
    }
    if (!moved || !isFirefoxBuild()) await browser.tabs.reload(tabId);
  }

  /**
   * Shows or removes the cross-reference links in the page. The preference is also remembered and sent
   * again each time the port opens (tab switch, reload), so the page always follows the panel. The
   * content script injects no link until it has received this preference.
   */
  setPageLinks(enabled: boolean): void {
    this.pageLinks = enabled;
    this.send({ type: 'set-page-links', enabled });
  }

  private send(message: PanelToContent): void {
    try {
      this.port?.postMessage(message);
    } catch {
      this.port = undefined; // the page went away; tabs.onUpdated will bring us back
    }
  }

  private publish(state: PanelState): void {
    this.state = state;
    this.onState(state);
  }

  private async findTab(): Promise<Browser.tabs.Tab | undefined> {
    try {
      const known = this.forcedTabId ?? this.ownTabId;
      if (known !== undefined) return await browser.tabs.get(known);
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      return tab;
    } catch {
      return undefined;
    }
  }

  private async hasHostPermissions(): Promise<boolean> {
    try {
      return await browser.permissions.contains({ origins: HOST_MATCH_PATTERNS });
    } catch {
      return true;
    }
  }

  /**
   * Asks the content script for the document. A tab that was already open when the extension was
   * installed or updated has no content script yet: inject it once, then ask again. This is the one
   * and only use of the `scripting` permission.
   *
   * The content script reads no storage: the request tells it whether the first-run disclosure was
   * accepted. A failed read counts as not accepted, so the page is not read.
   */
  private async requestDocument(tabId: number): Promise<GetDocumentResponse | undefined> {
    const disclosureAccepted = await loadDisclosureAccepted().catch(() => false);
    const request: GetDocumentRequest = { type: 'reglens:get-document', disclosureAccepted };
    try {
      return await browser.tabs.sendMessage<GetDocumentRequest, GetDocumentResponse>(tabId, request);
    } catch {
      // No receiver in the tab: fall through to the injection.
    }
    try {
      await browser.scripting.executeScript({ target: { tabId }, files: [CONTENT_SCRIPT_FILE] });
      return await browser.tabs.sendMessage<GetDocumentRequest, GetDocumentResponse>(tabId, request);
    } catch {
      return undefined;
    }
  }

  private openPort(tabId: number): void {
    try {
      const port = browser.tabs.connect(tabId, { name: PANEL_PORT });
      port.onMessage.addListener((message: unknown) => {
        const event = message as ContentToPanel;
        if (event.type === 'document-changed') void this.refresh();
        else if (event.type !== 'visible-unit' || !this.isOnTheWay(event.unitId)) this.onEvent(event);
      });
      port.onDisconnect.addListener(() => {
        if (this.port === port) this.port = undefined;
      });
      this.port = port;
      if (this.pageLinks !== undefined) this.send({ type: 'set-page-links', enabled: this.pageLinks });
    } catch {
      this.port = undefined;
    }
  }

  private closePort(): void {
    try {
      this.port?.disconnect();
    } catch {
      // already gone
    }
    this.port = undefined;
    this.aim = undefined;
  }

  private readonly handleActivated = (activeInfo?: Browser.tabs.OnActivatedInfo): void => {
    if (this.forcedTabId !== undefined) return;
    if (this.ownTabId !== undefined) {
      // The panel of another tab is not this one, which keeps its text, its search and its download.
      if (activeInfo?.tabId === this.ownTabId) void this.refreshIfStale();
      return;
    }
    // A Firefox sidebar lives in one window: a tab activated in another window changes nothing here.
    if (activeInfo && this.windowId !== undefined && activeInfo.windowId !== this.windowId) return;
    void this.refresh();
  };

  /**
   * The tab of the panel is shown again. Its navigations were followed meanwhile, so there is something to do only
   * if one was missed, or if the panel shows no text: the first-run notice may have been accepted in another tab.
   */
  private async refreshIfStale(): Promise<void> {
    const { kind } = this.state;
    if (kind === 'loading') return;
    if (kind === 'ready' || kind === 'pdf') {
      const tab = await this.findTab();
      if (withoutFragment(tab?.url ?? '') === withoutFragment(this.tabUrl ?? '')) return;
    }
    await this.refresh();
  }

  private readonly handleUpdated = (
    tabId: number,
    changeInfo: Browser.tabs.OnUpdatedInfo,
    tab?: Browser.tabs.Tab,
  ): void => {
    if (tabId !== this.tabId) return;
    // A same-page anchor (a footnote call, a table of contents link, `#art_10`) is a navigation too:
    // the browser reports 'loading' then 'complete'. The document is the same, so the panel keeps
    // everything (open groups and sections, scroll position) instead of reading the page again.
    const url = tab?.url ?? changeInfo.url;
    if (url !== undefined && this.isFileOnScreen(url)) {
      if (changeInfo.status === 'complete') this.tabUrl = url;
      return;
    }
    if (this.state.kind === 'ready' && url !== undefined && this.isFragmentOnly(url)) {
      if (changeInfo.status === 'complete') this.tabUrl = url;
      return;
    }
    // `complete` covers reloads and navigations, including the EUR-Lex WAF interstitial reloading itself.
    if (changeInfo.status === 'complete') void this.refresh();
    else if (changeInfo.status === 'loading' && (this.state.kind === 'ready' || this.state.kind === 'pdf')) {
      // The offer goes too: a click must not download a file that the tab no longer shows.
      this.stopPdfWork();
      this.publish({ kind: 'loading' });
    }
  };

  /**
   * True when `url` is the PDF being read or already read. Every load of it is ignored, reloads included:
   * the panel reloads the viewer itself to move it, and reading the file again takes a click.
   */
  private isFileOnScreen(url: string): boolean {
    const { state } = this;
    if (state.kind === 'ready') return state.document.pdf !== undefined && withoutFragment(url) === state.document.url;
    return state.kind === 'pdf' && this.reading !== undefined && withoutFragment(url) === withoutFragment(state.url);
  }

  /** True when `url` is the page read last time with another fragment only: not a reload, not another page. */
  private isFragmentOnly(url: string): boolean {
    const previous = this.tabUrl;
    if (previous === undefined || url === previous) return false;
    return withoutFragment(url) === withoutFragment(previous);
  }
}

/**
 * The place of an entry, given by its id or as it is, in the parameters that the PDF viewer of the browser reads from the address, with the
 * page as wide as the window. Chrome counts from the top of the page in pixels (96 per inch), Firefox from
 * the bottom in points (72 per inch). A viewer that knows neither still opens the right page.
 */
export function pdfFragment(pdf: PdfDetails, entry: string | PdfPosition, firefox: boolean): string | undefined {
  const position = typeof entry === 'string' ? pdf.positions[entry] : entry;
  if (!position) return undefined;
  const page = `page=${position.page}`;
  const top = position.top + JUMP_MARGIN;
  if (firefox) return `${page}&zoom=page-width,0,${Math.round(top)}`;
  const height = pdf.pageHeights[position.page - 1];
  return height === undefined ? page : `${page}&view=FitH,${Math.max(0, Math.round(((height - top) * 96) / 72))}`;
}

/** The unit to show first: the one at the page named in the address (`#page=12`), else the first one. */
function firstUnit(document: RegDocument, url: string): string | null {
  const units = document.articles;
  const page = Number(/[#&]page=(\d+)/.exec(url)?.[1] ?? '1');
  const before = units.filter((unit) => (unit.page ?? 1) <= page);
  return (units.find((unit) => unit.page === page) ?? before.at(-1) ?? units[0])?.id ?? null;
}

/** Resolves when the tab reports the address, or after a while: some browsers write it differently. */
function waitForAddress(tabId: number, address: string): Promise<void> {
  return new Promise((resolve) => {
    const finish = (): void => {
      clearTimeout(timer);
      browser.tabs.onUpdated.removeListener(listener);
      resolve();
    };
    const listener = (id: number, change: Browser.tabs.OnUpdatedInfo, tab?: Browser.tabs.Tab): void => {
      if (id === tabId && (change.url ?? tab?.url) === address) finish();
    };
    const timer = setTimeout(finish, ADDRESS_TIMEOUT_MS);
    browser.tabs.onUpdated.addListener(listener);
  });
}

function readForcedTabId(): number | undefined {
  if (typeof location === 'undefined') return undefined;
  const value = new URLSearchParams(location.search).get('tabId');
  const tabId = value === null ? Number.NaN : Number(value);
  return Number.isInteger(tabId) && tabId >= 0 ? tabId : undefined;
}
