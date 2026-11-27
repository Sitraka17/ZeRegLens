/**
 * First-run disclosure.
 *
 * Store policies (Chrome Web Store disclosure requirements, August 2026) ask for a prominent in-product
 * notice and an explicit agreement before any user data is handled, even when everything stays on the
 * device. Until the user agrees, the content script does not read the page. The side panel reads the
 * stored state and sends it with each document request (GetDocumentRequest.disclosureAccepted): the
 * content script reads no storage, and anything but an explicit `true` keeps it idle.
 *
 * Bump DISCLOSURE_VERSION whenever the data practices described in the notice change:
 * every user is then asked again.
 */
export const DISCLOSURE_KEY = 'disclosure';
export const DISCLOSURE_VERSION = 1;

export interface DisclosureState {
  version: number;
  /** ISO 8601 timestamp. */
  acceptedAt: string;
}

export function isDisclosureAccepted(stored: unknown): boolean {
  if (typeof stored !== 'object' || stored === null) return false;
  const state = stored as Partial<DisclosureState>;
  return state.version === DISCLOSURE_VERSION && typeof state.acceptedAt === 'string';
}
