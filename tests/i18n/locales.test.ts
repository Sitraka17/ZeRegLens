import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const LOCALES_DIR = resolve(__dirname, '../../public/_locales');
const EM_DASH = String.fromCharCode(0x2014);

interface MessageEntry {
  message: string;
  description?: string;
}
type Messages = Record<string, MessageEntry>;

function loadLocale(language: string): Messages {
  return JSON.parse(readFileSync(resolve(LOCALES_DIR, language, 'messages.json'), 'utf8')) as Messages;
}

function localeNames(): string[] {
  return readdirSync(LOCALES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

describe('locale files', () => {
  const locales = localeNames();
  const loaded = Object.fromEntries(locales.map((name) => [name, loadLocale(name)]));
  const enKeys = Object.keys(loaded.en ?? {}).sort();

  it('has at least EN and FR', () => {
    expect(locales).toContain('en');
    expect(locales).toContain('fr');
  });

  it.each(locales)('%s has the same keys as EN', (language) => {
    const keys = Object.keys(loaded[language] ?? {}).sort();
    expect(keys).toEqual(enKeys);
  });

  it.each(locales)('%s has no empty messages', (language) => {
    for (const [key, entry] of Object.entries(loaded[language] ?? {})) {
      expect(entry.message, `${language}/${key}`).not.toBe('');
    }
  });

  it.each(locales)('%s has a description on every key', (language) => {
    for (const [key, entry] of Object.entries(loaded[language] ?? {})) {
      expect(typeof entry.description, `${language}/${key}`).toBe('string');
      expect(entry.description, `${language}/${key}`).not.toBe('');
    }
  });

  it.each(locales)('%s uses the same $n placeholders as EN', (language) => {
    if (language === 'en') return;
    for (const [key, enEntry] of Object.entries(loaded.en ?? {})) {
      const enPlaceholders = (enEntry.message.match(/\$\d+/g) ?? []).sort();
      const otherEntry = loaded[language]?.[key];
      const otherPlaceholders = (otherEntry?.message.match(/\$\d+/g) ?? []).sort();
      expect(otherPlaceholders, `${language}/${key}`).toEqual(enPlaceholders);
    }
  });

  it('never uses the em dash', () => {
    for (const language of locales) {
      const raw = readFileSync(resolve(LOCALES_DIR, language, 'messages.json'), 'utf8');
      expect(raw, language).not.toContain(EM_DASH);
    }
  });
});
