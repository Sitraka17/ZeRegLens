/**
 * Thin typed layer over `browser.storage.local`, and over `browser.storage.session` for the sections of the
 * panel. `storage.sync` is never used: settings hold an API key and must not travel through a sync service.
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

const WELCOME_KEY = 'welcomeShown';

/**
 * True for the first call after an installation, false for every later one: the welcome page opens once, even if a
 * browser reports the installation again. Uninstalling the extension empties the storage, so the mark goes with it.
 */
export async function claimWelcomePage(): Promise<boolean> {
  try {
    if ((await browser.storage.local.get(WELCOME_KEY))[WELCOME_KEY] === true) return false;
    await browser.storage.local.set({ [WELCOME_KEY]: true });
  } catch {
    // Storage out of order: the browser says that this is an installation, and that is enough.
  }
  return true;
}

/** Collapsible parts of the panel, whatever the document. */
export const SECTION_NAMES = ['summary', 'glossary', 'references', 'recitals', 'annexes'] as const;
export type SectionName = (typeof SECTION_NAMES)[number];
/** The sections the reader opened (true) or closed (false). A section that is not named has its default state. */
export type SectionStates = Partial<Record<SectionName, boolean>>;

const SECTIONS_KEY = 'panelSections';

/**
 * What the reader opened and closed since the browser started. It is in storage.session, which the browser
 * keeps in memory, gives to extension pages only, and empties when it closes: Chrome and Edge give each tab
 * a panel of its own, so the panel cannot remember it alone.
 */
export async function loadSections(): Promise<SectionStates> {
  const stored: unknown = (await browser.storage.session.get(SECTIONS_KEY))[SECTIONS_KEY];
  if (typeof stored !== 'object' || stored === null) return {};
  const states: SectionStates = {};
  for (const name of SECTION_NAMES) {
    const open: unknown = (stored as Record<string, unknown>)[name];
    if (typeof open === 'boolean') states[name] = open;
  }
  return states;
}

export async function saveSection(name: SectionName, open: boolean): Promise<void> {
  await browser.storage.session.set({ [SECTIONS_KEY]: { ...(await loadSections()), [name]: open } });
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
