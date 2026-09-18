/**
 * Everything the content script does on one page: parse on request, follow the reader, link the
 * cross-references while a side panel is connected, and leave no trace when it goes away.
 *
 * Nothing is read from the page before the user has accepted the first-run disclosure.
 */
import type { SiteAdapter } from '../adapters/types';
import type { ContentToPanel, GetDocumentResponse, PanelToContent } from '../core/messages';
import { emptyDocument, findOutlineNode, type RegDocument } from '../core/model';
import { scrollToElement, removeOverlays } from './highlight';
import { PageLinker, type LinkTarget } from './linker';
import { VisibleUnitTracker } from './tracker';

export interface PanelPort {
  postMessage(message: ContentToPanel): void;
}

export interface PageSessionDeps {
  adapter: SiteAdapter | undefined;
  dom: Document;
  isDisclosureAccepted(): Promise<boolean>;
  arePageLinksEnabled(): Promise<boolean>;
}

const REPARSE_DEBOUNCE_MS = 600;

export class PageSession {
  private regDocument: RegDocument | undefined;
  private sink = new Map<string, Element>();
  private linker: PageLinker | undefined;
  private tracker: VisibleUnitTracker | undefined;
  private mutationObserver: MutationObserver | undefined;
  private reparseTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly ports = new Set<PanelPort>();
  private linksWanted = true;

  constructor(private readonly deps: PageSessionDeps) {}

  /** Answers the side panel. Parses again on every request: the page may have changed since the last one. */
  async getDocument(): Promise<GetDocumentResponse> {
    const { adapter } = this.deps;
    if (!adapter) return { ok: false, reason: 'unsupported' };
    if (!(await this.deps.isDisclosureAccepted())) return { ok: false, reason: 'consent-required' };
    try {
      return { ok: true, document: this.parse() };
    } catch (error) {
      return { ok: false, reason: 'error', detail: error instanceof Error ? error.message : String(error) };
    }
  }

  async connect(port: PanelPort): Promise<void> {
    this.ports.add(port);
    if (!this.deps.adapter || !(await this.deps.isDisclosureAccepted())) return;
    if (!this.ports.has(port)) return; // disconnected while we were waiting
    this.linksWanted = await this.deps.arePageLinksEnabled();
    if (!this.regDocument) this.parse();
    this.activate();
  }

  disconnect(port: PanelPort): void {
    this.ports.delete(port);
    if (this.ports.size === 0) this.teardown();
  }

  handle(message: PanelToContent): void {
    if (message.type === 'scroll-to') {
      this.scrollTo({ targetId: message.targetId, ...(message.paragraph ? { paragraph: message.paragraph } : {}) });
    } else {
      this.linksWanted = message.enabled;
      if (message.enabled) this.injectLinks();
      else this.linker?.remove();
    }
  }

  /** Removes every trace from the page. Called when the last panel disconnects and when the extension is unloaded. */
  teardown(): void {
    this.linker?.remove();
    this.linker = undefined;
    this.tracker?.stop();
    this.tracker = undefined;
    this.mutationObserver?.disconnect();
    this.mutationObserver = undefined;
    if (this.reparseTimer !== undefined) clearTimeout(this.reparseTimer);
    this.reparseTimer = undefined;
    removeOverlays(this.deps.dom);
  }

  private parse(): RegDocument {
    const { adapter, dom } = this.deps;
    if (!adapter) return emptyDocument({ source: 'eurlex', url: dom.location.href });
    // Our own link hosts keep the text in place, but parsing a pristine page is simpler to reason about.
    const hadLinks = this.linker?.active ?? false;
    this.linker?.remove();
    const sink = new Map<string, Element>();
    const parsed = adapter.parseDocument(dom, { url: dom.location.href, sink });
    this.regDocument = parsed;
    this.sink = sink;
    this.linker = undefined;
    if (hadLinks || this.ports.size > 0) this.activate();
    return parsed;
  }

  /** Starts what only makes sense while a panel is listening. */
  private activate(): void {
    const regDocument = this.regDocument;
    if (!regDocument || this.ports.size === 0) return;

    this.tracker?.stop();
    const units = regDocument.articles.flatMap((unit) => {
      const element = this.sink.get(unit.id);
      return element ? [{ id: unit.id, element }] : [];
    });
    this.tracker = new VisibleUnitTracker(units, (unitId) => {
      this.broadcast({ type: 'visible-unit', unitId });
    });
    this.tracker.start();

    if (this.linksWanted) this.injectLinks();
    if (this.deps.adapter?.clientRendered && regDocument.articles.length === 0) this.watchForContent();
  }

  private injectLinks(): void {
    const regDocument = this.regDocument;
    if (!regDocument || this.ports.size === 0) return;
    this.linker ??= new PageLinker({
      document: regDocument,
      sink: this.sink,
      describeTarget: (targetId) => describeTarget(regDocument, targetId),
      onActivate: (fromUnitId, target) => {
        this.scrollTo(target);
        this.broadcast({ type: 'reference-clicked', fromUnitId, targetId: target.targetId });
      },
    });
    this.linker.inject();
  }

  private scrollTo(target: LinkTarget): void {
    const element =
      (target.paragraph ? this.sink.get(`${target.targetId}.p${target.paragraph}`) : undefined) ??
      this.sink.get(target.targetId);
    if (element?.isConnected) scrollToElement(element);
  }

  /** Sites that build the text client-side (Basel Framework): parse again once the content shows up. */
  private watchForContent(): void {
    if (this.mutationObserver) return;
    const { dom } = this.deps;
    this.mutationObserver = new MutationObserver(() => {
      if (this.reparseTimer !== undefined) clearTimeout(this.reparseTimer);
      this.reparseTimer = setTimeout(() => {
        this.reparseTimer = undefined;
        const before = this.regDocument?.articles.length ?? 0;
        const after = this.parse().articles.length;
        if (after > 0) {
          this.mutationObserver?.disconnect();
          this.mutationObserver = undefined;
        }
        if (after !== before) this.broadcast({ type: 'document-changed' });
      }, REPARSE_DEBOUNCE_MS);
    });
    this.mutationObserver.observe(dom.body, { childList: true, subtree: true });
  }

  private broadcast(message: ContentToPanel): void {
    for (const port of this.ports) {
      try {
        port.postMessage(message);
      } catch {
        this.ports.delete(port);
      }
    }
  }
}

/** "Article 30: Key contractual provisions", used as the tooltip of a cross-reference link. */
export function describeTarget(regDocument: RegDocument, targetId: string): string {
  const unit = regDocument.articles.find((candidate) => candidate.id === targetId);
  if (unit) return unit.title ? `${unit.label}: ${unit.title}` : unit.label;
  const annex = regDocument.annexes.find((candidate) => candidate.id === targetId);
  if (annex) return annex.title ? `${annex.label}: ${annex.title}` : annex.label;
  const recital = regDocument.recitals.find((candidate) => candidate.id === targetId);
  if (recital) return `(${recital.number})`;
  const node = findOutlineNode(regDocument.outline, targetId);
  if (node) return node.title ? `${node.label}: ${node.title}` : node.label;
  return targetId;
}
