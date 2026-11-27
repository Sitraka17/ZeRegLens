/**
 * Messaging protocol between the side panel and the content script.
 *
 *   side panel  -> content : GetDocumentRequest (one-shot, returns the parsed RegDocument)
 *   side panel <-> content : long-lived port PANEL_PORT. While it is open the page carries
 *                            cross-reference links; when it closes the content script removes
 *                            everything it injected.
 *
 * The content script never reads extension storage, on any browser (on Chrome and Edge, storage.local
 * is also restricted to trusted contexts, see src/entrypoints/background.ts). What it needs from the
 * settings comes from the panel:
 *   - the first-run disclosure state, in every GetDocumentRequest;
 *   - the page links preference, as a `set-page-links` message sent right after the port opens.
 *
 * The background needs no message: it enables the toolbar button from `tabs.onUpdated`.
 * All payloads are plain JSON exchanged inside the browser, between the extension and its content script.
 */
import type { RegDocument } from './model';

export const PANEL_PORT = 'reglens-panel';

export interface GetDocumentRequest {
  type: 'reglens:get-document';
  /**
   * True when the side panel (a trusted context, which reads storage) knows that the first-run disclosure
   * was accepted. Missing or anything but `true` means not accepted: the page is not read (fail-closed).
   */
  disclosureAccepted?: boolean;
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
  if (typeof value !== 'object' || value === null) return false;
  const request = value as { type?: unknown; disclosureAccepted?: unknown };
  return (
    request.type === 'reglens:get-document' &&
    (request.disclosureAccepted === undefined || typeof request.disclosureAccepted === 'boolean')
  );
}

/** The disclosure flag of a request, fail-closed: only an explicit `true` counts. */
export function requestHasDisclosure(request: Pick<GetDocumentRequest, 'disclosureAccepted'> | undefined): boolean {
  return request?.disclosureAccepted === true;
}

/** Narrows a port message from the panel. Anything else is ignored by the content script. */
export function isPanelToContent(value: unknown): value is PanelToContent {
  if (typeof value !== 'object' || value === null) return false;
  const message = value as { type?: unknown; targetId?: unknown; paragraph?: unknown; enabled?: unknown };
  if (message.type === 'scroll-to') {
    return (
      typeof message.targetId === 'string' && (message.paragraph === undefined || typeof message.paragraph === 'string')
    );
  }
  return message.type === 'set-page-links' && typeof message.enabled === 'boolean';
}
