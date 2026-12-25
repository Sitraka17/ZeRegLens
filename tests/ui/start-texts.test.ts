/**
 * The texts of the start screen and of the welcome page (src/ui/start-texts.ts). The addresses were opened or
 * resolved by hand (see the comment there); these tests check that the extension reads them, on the saved page
 * when tests/fixtures has it.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import de from '@@/public/_locales/de/messages.json';
import fr from '@@/public/_locales/fr/messages.json';
import { findAdapter } from '@/adapters';
import { actCelex } from '@/core/act-links';
import { isSupportedUrl, looksLikePdfUrl } from '@/core/urls';
import { startTexts } from '@/ui/start-texts';

const LANGUAGES = ['en', 'fr', 'de'] as const;
const FIXTURES = resolve(__dirname, '../fixtures');

/** The saved copy of an address, when there is one. */
function savedPage(url: string): string | undefined {
  for (const site of readdirSync(FIXTURES)) {
    const folder = resolve(FIXTURES, site);
    const manifest = resolve(folder, 'manifest.json');
    if (!existsSync(manifest)) continue;
    const text = readFileSync(manifest, 'utf8');
    const file = readdirSync(folder).find((name) => {
      const at = text.indexOf(`"${name}"`);
      if (!name.endsWith('.html') || at < 0) return false;
      const entry = text.slice(text.lastIndexOf('{', at), text.indexOf('}', at));
      return entry.includes(`"${url}"`);
    });
    if (file) return readFileSync(resolve(folder, file), 'utf8');
  }
  return undefined;
}

describe.each(LANGUAGES)('texts to start with (%s)', (language) => {
  const texts = () => startTexts(language);

  it('are 6 to 8 different pages, named and described', () => {
    expect(texts().length).toBeGreaterThanOrEqual(6);
    expect(texts().length).toBeLessThanOrEqual(8);
    expect(new Set(texts().map((text) => text.url)).size).toBe(texts().length);
    expect(new Set(texts().map((text) => text.name)).size).toBe(texts().length);
    for (const text of texts()) {
      expect(text.about, text.name).not.toMatch(/^start/);
      expect(text.name).not.toMatch(/^start/);
    }
  });

  it('are pages of supported sites that an adapter reads, in the language announced', () => {
    for (const { url, name, language: own } of texts()) {
      expect(isSupportedUrl(url), name).toBe(true);
      expect(looksLikePdfUrl(url), name).toBe(false);
      expect(findAdapter(url), name).toBeDefined();
      if (name.startsWith('EBA')) expect(own).toBe('en');
      else expect(url.toLowerCase(), name).toContain(`/${own}/`);
    }
  });

  it('are in the language of the interface when the publisher has it', () => {
    const others = texts().filter((text) => text.language !== language);
    // The CSSF publishes in English and French, the EBA page exists in English only.
    const expected = { en: [], fr: ['EBA'], de: ['CSSF', 'CSSF', 'EBA'] }[language];
    expect(others.map((text) => text.publisher)).toEqual(expected);
    for (const text of others) expect(text.language).toBe('en');
  });

  it('give a document with entries on the saved pages', () => {
    let read = 0;
    for (const { url, name } of texts()) {
      const html = savedPage(url);
      if (html === undefined) continue;
      const page = new DOMParser().parseFromString(html, 'text/html');
      const document = findAdapter(url)?.parseDocument(page, { url });
      expect(document?.articles.length, name).toBeGreaterThan(0);
      read++;
    }
    expect(read).toBeGreaterThanOrEqual({ en: 4, fr: 2, de: 2 }[language]);
  });
});

describe('names of the texts', () => {
  it('open the act that the reference parser knows under the same name', () => {
    const acts = startTexts('en').filter((text) => text.publisher === 'EUR-Lex');
    const celexOf = (url: string) => new URL(url).searchParams.get('uri')?.replace('CELEX:', '');
    expect(acts.map((text) => [text.name, celexOf(text.url)])).toEqual([
      ['DORA', actCelex('DORA')],
      ['NIS 2', actCelex('NIS 2')],
      ['AI Act', '32024R1689'],
      ['GDPR', actCelex('GDPR')],
    ]);
  });

  it('follow the usage of each language', () => {
    for (const [catalogue, names] of [
      [fr, ['DORA', 'NIS 2', 'Règlement IA', 'RGPD']],
      [de, ['DORA', 'NIS-2', 'KI-Verordnung', 'DSGVO']],
    ] as const) {
      const messages = catalogue as Record<string, { message: string } | undefined>;
      vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => messages[key]?.message ?? '');
      expect(
        startTexts('fr')
          .slice(0, 4)
          .map((text) => text.name),
      ).toEqual(names);
    }
  });
});
