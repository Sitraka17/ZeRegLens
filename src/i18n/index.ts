import { browser } from 'wxt/browser';

/**
 * Union of every key of public/_locales/en/messages.json.
 * WXT generates it in .wxt/types/i18n.d.ts, so a typo in a key is a compile error.
 */
export type MessageKey = Parameters<typeof browser.i18n.getMessage>[0];

/** Translated message. The browser picks French or German when its UI locale is one of them, English otherwise. */
export function t(key: MessageKey, substitutions?: string | string[]): string {
  return browser.i18n.getMessage(key, substitutions) || key;
}

export type UiLanguage = 'de' | 'fr' | 'en';

/** Two-letter UI language actually in use: "de", "fr" or "en". */
export function uiLanguage(): UiLanguage {
  const lang = browser.i18n.getUILanguage().toLowerCase();
  if (lang.startsWith('de')) return 'de';
  if (lang.startsWith('fr')) return 'fr';
  return 'en';
}
