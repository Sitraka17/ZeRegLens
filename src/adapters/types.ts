import type { RegDocument, SourceId } from '../core/model';

/**
 * Receives the DOM element behind each parsed item (unit, recital, annex, outline node).
 * The content script passes a Map so it can scroll to targets and inject cross-reference links.
 * Tests and exporters omit it: the returned RegDocument never holds DOM nodes.
 */
export type ElementSink = Map<string, Element>;

export interface SiteAdapter {
  readonly id: SourceId;
  /** Host names served by this adapter, without "www.": used for the manifest and for matching. */
  readonly hosts: readonly string[];
  /** True when this adapter handles the URL. Must be cheap and must not touch the DOM. */
  matches(url: URL): boolean;
  /**
   * Parses the page into a RegDocument, from the DOM only (no network, no AI).
   * Must never throw on unexpected markup: return what could be recognised,
   * with `pageKind: 'unknown'` when nothing could.
   */
  parseDocument(dom: Document, sink?: ElementSink): RegDocument;
  /**
   * True when the legal text is injected client-side after load.
   * The content script then re-parses when the main container changes.
   */
  readonly clientRendered?: boolean;
}
