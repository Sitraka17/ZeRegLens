/**
 * Messaging protocol between the three contexts of the extension.
 *
 *   content script  -> background : PageStatusMessage (enables the toolbar icon and the panel for the tab)
 *   side panel      -> content    : GetDocumentRequest (one-shot, returns the parsed RegDocument)
 *   side panel     <-> content    : long-lived port PANEL_PORT. While it is open the page carries
 *                                   cross-reference links; when it closes the content script removes
 *                                   everything it injected.
 *
 * All payloads are plain JSON. Nothing here ever leaves the browser.
 */
import type { PageKind, RegDocument, SourceId } from './model';

export const PANEL_PORT = 'reglens-panel';

export interface PageStatusMessage {
  type: 'reglens:page-status';
  source: SourceId;
  pageKind: PageKind;
}

export interface GetDocumentRequest {
  type: 'reglens:get-document';
}

export type GetDocumentResponse =
  { ok: true; document: RegDocument } | { ok: false; reason: 'unsupported' | 'error'; detail?: string };

export type RuntimeMessage = PageStatusMessage | GetDocumentRequest;

/** Side panel to content script, over the port. */
export type PanelToContent = { type: 'scroll-to'; targetId: string } | { type: 'set-page-links'; enabled: boolean };

/** Content script to side panel, over the port. */
export type ContentToPanel =
  | { type: 'visible-unit'; unitId: string | null }
  | { type: 'reference-clicked'; fromUnitId: string | null; targetId: string }
  | { type: 'document-changed' };

export function isRuntimeMessage(value: unknown): value is RuntimeMessage {
  if (typeof value !== 'object' || value === null) return false;
  const type = (value as { type?: unknown }).type;
  return type === 'reglens:page-status' || type === 'reglens:get-document';
}
