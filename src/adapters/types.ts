import type { RegDocument, SourceId } from '../core/model';

/**
 * Receives the DOM element behind each parsed item, keyed by the item id
 * (unit "art-5", paragraph "art-5.p2", recital "rct-12", annex "anx-I", outline node "cpt-II").
 * The content script passes a Map so it can scroll to targets and inject cross-reference links.
 * Tests and exporters omit it: the returned RegDocument never holds DOM nodes.
 */
export type ElementSink = Map<string, Element>;

export interface ParseContext {
  /**
   * URL of the page. Defaults to `dom.location.href`. Tests pass it explicitly because a fixture
   * parsed with DOMParser has no location.
   */
  url?: string;
  sink?: ElementSink;
}

export interface SiteAdapter {
  readonly id: SourceId;
  /** Exact host names served by this adapter. Must be a subset of SUPPORTED_HOSTS. */
  readonly hosts: readonly string[];
  /**
   * True when the legal text is injected client-side after load.
   * The content script then parses again when the main container changes.
   */
  readonly clientRendered?: boolean;
  /** True when this adapter handles the URL. Must be cheap and must not touch the DOM. */
  matches(url: URL): boolean;
  /**
   * Parses the page into a RegDocument, from the DOM only (no network, no AI).
   * Must never throw on unexpected markup: return what could be recognised,
   * with `pageKind: 'unknown'` or `'listing'` when the page is not a document.
   * Must never modify the DOM it is given.
   */
  parseDocument(dom: Document, context?: ParseContext): RegDocument;
}
