import { beforeEach, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import messages from '@@/public/_locales/en/messages.json';

type Messages = Record<string, { message: string; placeholders?: Record<string, { content: string }> } | undefined>;

/** Minimal stand-in for browser.i18n.getMessage: English catalogue, `$1`-style and named placeholders. */
export function fakeGetMessage(key: string, substitutions?: string | string[]): string {
  const entry = (messages as Messages)[key];
  if (!entry) return '';
  const subs = substitutions === undefined ? [] : Array.isArray(substitutions) ? substitutions : [substitutions];
  let text = entry.message;
  for (const [name, placeholder] of Object.entries(entry.placeholders ?? {})) {
    text = text.replace(new RegExp(`\\$${name}\\$`, 'gi'), placeholder.content);
  }
  return text.replace(/\$(\d)/g, (_, index: string) => subs[Number(index) - 1] ?? '');
}

beforeEach(() => {
  fakeBrowser.reset();
  // fakeBrowser.i18n.getMessage throws "not implemented": serve the English catalogue instead.
  vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation(fakeGetMessage as typeof fakeBrowser.i18n.getMessage);
});
