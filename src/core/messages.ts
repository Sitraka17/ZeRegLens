/**
 * Messaging protocol between the side panel and the content script.
 *
 *   side panel  -> content : GetDocumentRequest (one-shot, returns the parsed RegDocument)
 *   side panel <-> content : long-lived port PANEL_PORT. While it is open the page carries
 *                            cross-reference links; when it closes the content script removes
 *                            everything it injected.
 *
 * The background needs no message: it enables the toolbar button from `tabs.onUpdated`.
 * All payloads are plain JSON. Nothing here ever leaves the browser.
 */
import type { RegDocument } from './model';

export const PANEL_PORT = 'reglens-panel';

export interface GetDocumentRequest {
  type: 'reglens:get-document';
}

export type GetDocumentFailure =
  /** The first-run disclosure has not been accepted: the page has not been read. */
  | 'consent-required'
  /** No adapter for this URL. */
  | 'unsupported'
  | 'error';

export type GetDocumentResponse =
  { ok: true; document: RegDocument } | { ok: false; reason: GetDocumentFailure; detail?: string };

/** Side panel to content script, over the port. */
export type PanelToContent =
  { type: 'scroll-to'; targetId: string; paragraph?: string } | { type: 'set-page-links'; enabled: boolean };

/** Content script to side panel, over the port. */
export type ContentToPanel =
  | { type: 'visible-unit'; unitId: string | null }
  | { type: 'reference-clicked'; fromUnitId: string | null; targetId: string }
  | { type: 'document-changed' };

export function isGetDocumentRequest(value: unknown): value is GetDocumentRequest {
  return typeof value === 'object' && value !== null && (value as { type?: unknown }).type === 'reglens:get-document';
}
