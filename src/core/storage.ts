/**
 * Thin typed layer over `browser.storage.local`.
 * `storage.sync` is never used: settings hold an API key and must not travel through a sync service.
 *
 * Only trusted contexts use this module: the side panel, the settings page and the background. The
 * content script never imports it, and the background restricts storage.local to trusted contexts
 * where the browser supports it (restrictStorageToTrustedContexts).
 */
import { browser } from 'wxt/browser';
import { DISCLOSURE_KEY, DISCLOSURE_VERSION, isDisclosureAccepted, type DisclosureState } from './consent';
import { SETTINGS_KEY, normalizeSettings, type Settings } from './settings';

export async function loadSettings(): Promise<Settings> {
  const stored = await browser.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await browser.storage.local.set({ [SETTINGS_KEY]: normalizeSettings(settings) });
}

export async function loadDisclosureAccepted(): Promise<boolean> {
  const stored = await browser.storage.local.get(DISCLOSURE_KEY);
  return isDisclosureAccepted(stored[DISCLOSURE_KEY]);
}

export async function acceptDisclosure(now: Date = new Date()): Promise<void> {
  const state: DisclosureState = { version: DISCLOSURE_VERSION, acceptedAt: now.toISOString() };
  await browser.storage.local.set({ [DISCLOSURE_KEY]: state });
}

/** Calls back whenever the settings or the disclosure change, in any context. Returns the unsubscribe function. */
export function watchStorage(
  onChange: (change: { settings?: Settings; disclosureAccepted?: boolean }) => void,
): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string): void => {
    if (area !== 'local') return;
    const change: { settings?: Settings; disclosureAccepted?: boolean } = {};
    const settingsChange = changes[SETTINGS_KEY];
    const disclosureChange = changes[DISCLOSURE_KEY];
    if (settingsChange) change.settings = normalizeSettings(settingsChange.newValue);
    if (disclosureChange) change.disclosureAccepted = isDisclosureAccepted(disclosureChange.newValue);
    if (change.settings !== undefined || change.disclosureAccepted !== undefined) onChange(change);
  };
  browser.storage.onChanged.addListener(listener);
  return () => {
    browser.storage.onChanged.removeListener(listener);
  };
}

/** The one storage method that is not on every browser's StorageArea. */
interface AccessLevelArea {
  setAccessLevel?: (options: { accessLevel: 'TRUSTED_CONTEXTS' }) => Promise<void> | void;
}

/**
 * Restricts storage.local to trusted contexts: extension pages and the service worker, not content
 * scripts running inside web pages. Chrome and Edge accept it on `local` from version 140, the
 * minimum the manifest declares; where the method is missing or rejects (Firefox), nothing changes,
 * and the content script still reads no storage.
 * Resolves true when the restriction was applied. Called by the background on install, on startup and
 * each time the service worker starts, because the browser may reset it.
 */
export async function restrictStorageToTrustedContexts(): Promise<boolean> {
  const local = browser.storage.local as unknown as AccessLevelArea;
  if (typeof local.setAccessLevel !== 'function') return false;
  try {
    await local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    return true;
  } catch {
    return false;
  }
}
