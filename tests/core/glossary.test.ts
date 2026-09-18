import { describe, expect, it, beforeEach } from 'vitest';
import { findGlossaryTerms, allGlossaryEntries, getGlossaryEntry, resetGlossaryCache } from '@/core/glossary';

beforeEach(() => {
  resetGlossaryCache();
});

describe('findGlossaryTerms', () => {
  it('finds an acronym (case sensitive)', () => {
    const matches = findGlossaryTerms('The ICT risk management framework shall be documented.', 'en');
    const ids = matches.map((m) => m.id);
    // "ICT risk management" is a longer match than "ICT" alone, so only the longer one appears
    expect(ids).toContain('ict-risk-management');
  });

  it('finds a standalone acronym', () => {
    const matches = findGlossaryTerms('The ICT systems shall be maintained.', 'en');
    expect(matches.find((m) => m.id === 'ict')).toBeDefined();
  });

  it('does not match a lowercase acronym', () => {
    const matches = findGlossaryTerms('Some ict reference in lowercase.', 'en');
    expect(matches.find((m) => m.id === 'ict')).toBeUndefined();
  });

  it('matches a full term case-insensitively', () => {
    const matches = findGlossaryTerms('The processing of Personal Data shall comply.', 'en');
    const ids = matches.map((m) => m.id);
    expect(ids).toContain('personal-data');
    expect(ids).toContain('processing');
  });

  it('returns longest match first when terms overlap', () => {
    const text = 'The ICT third-party service provider must comply.';
    const matches = findGlossaryTerms(text, 'en');
    expect(matches[0]!.id).toBe('ict-third-party');
    const ict = matches.find((m) => m.id === 'ict');
    expect(ict).toBeUndefined();
  });

  it('reports each term at most once', () => {
    const text = 'The DORA regulation. See also DORA Article 3.';
    const matches = findGlossaryTerms(text, 'en');
    const doraMatches = matches.filter((m) => m.id === 'dora');
    expect(doraMatches).toHaveLength(1);
  });

  it('works in French', () => {
    const matches = findGlossaryTerms("Le traitement des données à caractère personnel est encadré.", 'fr');
    const ids = matches.map((m) => m.id);
    expect(ids).toContain('personal-data');
    expect(ids).toContain('processing');
  });

  it('matches aliases', () => {
    const matches = findGlossaryTerms('The EBA issued new guidelines.', 'en');
    expect(matches.find((m) => m.id === 'eba')).toBeDefined();
  });

  it('returns matches sorted by position', () => {
    const text = 'The GDPR and DORA apply to financial entities.';
    const matches = findGlossaryTerms(text, 'en');
    for (let i = 1; i < matches.length; i++) {
      expect(matches[i]!.start).toBeGreaterThanOrEqual(matches[i - 1]!.start);
    }
  });

  it('returns empty for text with no glossary terms', () => {
    expect(findGlossaryTerms('Hello world.', 'en')).toHaveLength(0);
  });

  it('respects word boundaries', () => {
    const matches = findGlossaryTerms('reprocessing data is important', 'en');
    expect(matches.find((m) => m.id === 'processing')).toBeUndefined();
  });
});

describe('allGlossaryEntries', () => {
  it('returns all entries in English', () => {
    const entries = allGlossaryEntries('en');
    expect(entries.length).toBeGreaterThan(50);
    const dora = entries.find((e) => e.id === 'dora');
    expect(dora?.term).toBe('DORA');
    expect(dora?.definition).toContain('2022/2554');
  });

  it('returns all entries in French', () => {
    const entries = allGlossaryEntries('fr');
    expect(entries.length).toBeGreaterThan(50);
    const gdpr = entries.find((e) => e.id === 'gdpr');
    expect(gdpr?.term).toBe('RGPD');
  });
});

describe('getGlossaryEntry', () => {
  it('returns a single entry by id', () => {
    const entry = getGlossaryEntry('ict', 'en');
    expect(entry).toBeDefined();
    expect(entry?.term).toBe('ICT');
    expect(entry?.source).toContain('DORA');
  });

  it('returns undefined for an unknown id', () => {
    expect(getGlossaryEntry('nonexistent', 'en')).toBeUndefined();
  });
});
