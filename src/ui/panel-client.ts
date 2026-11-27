/**
 * Side panel side of the conversation with the page: finds the tab the panel belongs to, asks the
 * content script for the parsed document, keeps a port open while the panel is visible (that port is
 * what keeps the cross-reference links in the page) and follows tab changes.
 *
 * Framework-free on purpose: the Preact components only subscribe to its state.
 */
import { browser, type Browser } from 'wxt/browser';
import { HOST_MATCH_PATTERNS } from '../adapters/hosts';
import {
  PANEL_PORT,
  type ContentToPanel,
  type GetDocumentRequest,
  type GetDocumentResponse,
  type PanelToContent,
} from '../core/messages';
import type { RegDocument } from '../core/model';
import { loadDisclosureAccepted } from '../core/storage';
import { isSupportedUrl, looksLikePdfUrl } from '../core/urls';

export type PanelState =
  | { kind: 'loading' }
  /** The active tab is not one of the supported sites. */
  | { kind: 'unsupported' }
  /** Firefox lets users withhold host permissions: the panel must ask, from a click. */
  | { kind: 'permission-required' }
  /** PDF pages are out of scope in v1: the panel says so and offers the empty export. */
  | { kind: 'pdf'; url: string }
  /** First-run disclosure not accepted yet: the page has not been read. */
  | { kind: 'consent-required' }
  | { kind: 'error'; detail?: string }
  | { kind: 'ready'; tabId: number; document: RegDocument };

const CONTENT_SCRIPT_FILE = '/content-scripts/content.js';

export class PanelClient {
  private state: PanelState = { kind: 'loading' };
  private tabId: number | undefined;
  /** Window of the tab the panel follows: tab activations in other windows are not ours. */
  private windowId: number | undefined;
  /** Full URL of the tab when its state was last read: tells a same-page anchor from a reload. */
  private tabUrl: string | undefined;
  private port: Browser.runtime.Port | undefined;
  /** The page links preference, sent to the page each time the port opens. Unknown until the panel sets it. */
  private pageLinks: boolean | undefined;
  private generation = 0;
  private started = false;

  constructor(
    private readonly onState: (state: PanelState) => void,
    private readonly onEvent: (event: ContentToPanel) => void,
    /** Debug and end-to-end tests open the panel as a plain tab: `sidepanel.html?tabId=12`. */
    private readonly forcedTabId: number | undefined = readForcedTabId(),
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
  }

  /** Reads the active tab again. Called at start, on tab changes, and after the disclosure is accepted. */
  async refresh(): Promise<void> {
    const generation = ++this.generation;
    this.closePort();
    this.publish({ kind: 'loading' });
    const next = await this.resolveState();
    if (generation !== this.generation) return; // a newer refresh took over
    if (next.kind === 'ready') this.openPort(next.tabId);
    this.publish(next);
  }

  private async resolveState(): Promise<PanelState> {
    const tab = await this.findTab();
    this.tabId = tab?.id;
    this.windowId = tab?.windowId;
    this.tabUrl = tab?.url;
    if (tab?.id === undefined) return { kind: 'unsupported' };

    if (!isSupportedUrl(tab.url)) {
      // Without host permission the URL is hidden from us: on Firefox that is a state the user can fix.
      const missing = isFirefoxBuild() && !(await this.hasHostPermissions());
      return { kind: missing ? 'permission-required' : 'unsupported' };
    }
    if (looksLikePdfUrl(tab.url)) return { kind: 'pdf', url: tab.url ?? '' };

    const response = await this.requestDocument(tab.id);
    if (!response) return { kind: 'error' };
    if (!response.ok) {
      if (response.reason === 'consent-required') return { kind: 'consent-required' };
      if (response.reason === 'unsupported') return { kind: 'unsupported' };
      return { kind: 'error', ...(response.detail ? { detail: response.detail } : {}) };
    }
    if (response.document.pageKind === 'pdf') return { kind: 'pdf', url: response.document.url };
    return { kind: 'ready', tabId: tab.id, document: response.document };
  }

  /** Must be called from a click handler (Firefox only). */
  async requestHostPermissions(): Promise<boolean> {
    const granted = await browser.permissions.request({ origins: HOST_MATCH_PATTERNS });
    if (granted) await this.refresh();
    return granted;
  }

  scrollTo(targetId: string, paragraph?: string): void {
    this.send({ type: 'scroll-to', targetId, ...(paragraph ? { paragraph } : {}) });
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
      if (this.forcedTabId !== undefined) return await browser.tabs.get(this.forcedTabId);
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
        else this.onEvent(event);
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
  }

  private readonly handleActivated = (activeInfo?: Browser.tabs.OnActivatedInfo): void => {
    if (this.forcedTabId !== undefined) return;
    // A panel lives in one window (a Firefox sidebar, a Chrome or Edge side panel): a tab activated
    // in another window changes nothing here.
    if (activeInfo && this.windowId !== undefined && activeInfo.windowId !== this.windowId) return;
    void this.refresh();
  };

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
    if (this.state.kind === 'ready' && url !== undefined && this.isFragmentOnly(url)) {
      if (changeInfo.status === 'complete') this.tabUrl = url;
      return;
    }
    // `complete` covers reloads and navigations, including the EUR-Lex WAF interstitial reloading itself.
    if (changeInfo.status === 'complete') void this.refresh();
    else if (changeInfo.status === 'loading' && this.state.kind === 'ready') this.publish({ kind: 'loading' });
  };

  /** True when `url` is the page read last time with another fragment only: not a reload, not another page. */
  private isFragmentOnly(url: string): boolean {
    const previous = this.tabUrl;
    if (previous === undefined || url === previous) return false;
    return withoutFragment(url) === withoutFragment(previous);
  }
}

/**
 * True on the Firefox build. `import.meta.env.FIREFOX` is a boolean in the build but the string "true"
 * or "false" under Vitest, where "false" would be truthy: compare explicitly.
 */
function isFirefoxBuild(): boolean {
  const flag: unknown = import.meta.env.FIREFOX;
  return flag === true || flag === 'true';
}

function withoutFragment(url: string): string {
  return url.split('#', 1)[0] ?? '';
}

function readForcedTabId(): number | undefined {
  if (typeof location === 'undefined') return undefined;
  const value = new URLSearchParams(location.search).get('tabId');
  const tabId = value === null ? Number.NaN : Number(value);
  return Number.isInteger(tabId) && tabId >= 0 ? tabId : undefined;
}
