import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, beforeEach } from 'vitest';
import { eurlexAdapter } from '@/adapters/eurlex';
import {
  findGlossaryTerms,
  allGlossaryEntries,
  getGlossaryEntry,
  glossaryLanguage,
  keyTermsByUnit,
  resetGlossaryCache,
} from '@/core/glossary';
import { emptyDocument, type Article, type RegDocument } from '@/core/model';

const FIXTURES = resolve(import.meta.dirname, '../fixtures/eurlex');

function article(number: string, text: string): Article {
  return { id: `art-${number}`, kind: 'article', number, label: `Article ${number}`, path: [], paragraphs: [], text };
}

let doraFr: RegDocument | undefined;

/** DORA in French as EUR-Lex prints it: typographic apostrophes (U+2019) only, parsed by the real adapter. */
function loadDoraFr(): RegDocument {
  if (doraFr) return doraFr;
  const html = readFileSync(resolve(FIXTURES, 'dora-32022r2554-fr-standalone.html'), 'utf8');
  const dom = new DOMParser().parseFromString(html, 'text/html');
  doraFr = eurlexAdapter.parseDocument(dom, {
    url: 'https://eur-lex.europa.eu/legal-content/FR/TXT/HTML/?uri=CELEX:32022R2554',
  });
  return doraFr;
}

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
    const matches = findGlossaryTerms('Le traitement des données à caractère personnel est encadré.', 'fr');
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

describe('French elision and apostrophes', () => {
  const ids = (text: string): string[] => findGlossaryTerms(text, 'fr').map((m) => m.id);

  it.each([
    ['notifient l\u2019autorité compétente', 'competent-authority'],
    ['d\u2019un prestataire tiers de services TIC', 'ict-third-party'],
    ['une entreprise d\u2019investissement', 'mifid2-investment-firm'],
  ])('finds the term after or inside a typographic apostrophe: %s', (text, id) => {
    expect(ids(text)).toContain(id);
  });

  it('treats the ASCII apostrophe, U+2019 and U+02BC alike, before a term and inside it', () => {
    for (const apostrophe of ["'", '\u2019', '\u02bc']) {
      const text = `l${apostrophe}autorité compétente et l${apostrophe}entreprise d${apostrophe}investissement`;
      expect(ids(text), JSON.stringify(apostrophe)).toEqual(['competent-authority', 'mifid2-investment-firm']);
    }
  });

  it('reports the offsets of the text as printed, typographic apostrophe included', () => {
    const text = 'Les entreprises soumises à l\u2019article 2 et toute entreprise d\u2019investissement.';
    const match = findGlossaryTerms(text, 'fr').find((m) => m.id === 'mifid2-investment-firm');
    expect(match).toBeDefined();
    expect(text.slice(match?.start, match?.end)).toBe('entreprise d\u2019investissement');
    expect(match?.term).toBe("entreprise d'investissement");
  });

  it('still needs a boundary: a letter before the apostrophe does not make one inside a word', () => {
    expect(ids('la surexternalisation')).not.toContain('outsourcing');
    expect(ids('l\u2019externalisation')).toContain('outsourcing');
  });

  it('finds outsourcing and investment firm in Article 3 of DORA in French (real text)', () => {
    const definitions = loadDoraFr().articles.find((unit) => unit.id === 'art-3');
    expect(definitions?.text).toContain('\u2019');
    const found = findGlossaryTerms(definitions?.text ?? '', 'fr').map((m) => m.id);
    expect(found).toContain('outsourcing');
    expect(found).toContain('mifid2-investment-firm');
  });

  it('finds the same terms in every article of DORA in French as in the same text with ASCII apostrophes', () => {
    const document = loadDoraFr();
    expect(document.articles).toHaveLength(64);
    let total = 0;
    for (const unit of document.articles) {
      const printed = findGlossaryTerms(unit.text, 'fr').map((m) => m.id);
      const ascii = findGlossaryTerms(unit.text.replaceAll('\u2019', "'"), 'fr').map((m) => m.id);
      expect(printed, unit.id).toEqual(ascii);
      total += printed.length;
    }
    // Measured on 2026-11-27: 407 term and article pairs, against 348 before U+2019 was understood.
    expect(total).toBeGreaterThan(400);
  });
});

describe('glossaryLanguage', () => {
  it.each([
    ['fr', 'fr'],
    ['fr-LU', 'fr'],
    ['FR', 'fr'],
    ['de', 'de'],
    ['de-LU', 'de'],
    ['en', 'en'],
    ['it', 'en'],
    ['', 'en'],
  ] as const)('maps the document language %j to the glossary language %j', (language, expected) => {
    expect(glossaryLanguage(language)).toBe(expected);
  });
});

describe('keyTermsByUnit', () => {
  it('lists the glossary terms of every unit, in order of first occurrence, keyed by unit id', () => {
    const document = emptyDocument({
      source: 'eurlex',
      url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
      language: 'en',
      articles: [
        article('1', 'Personal data of the ICT third-party service provider.'),
        article('2', 'Hello world.'),
        article('3', 'The ICT risk management framework and the DORA register.'),
      ],
    });
    expect(keyTermsByUnit(document)).toEqual({
      'art-1': ['personal data', 'ICT third-party service provider'],
      'art-2': [],
      'art-3': ['ICT risk management framework', 'DORA'],
    });
  });

  it('uses the French forms for a French document, and the canonical term of each entry', () => {
    const document = emptyDocument({
      source: 'eurlex',
      url: 'https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32022R2554',
      language: 'fr',
      articles: [article('5', 'Les autorités compétentes et l\u2019entreprise d\u2019investissement.')],
    });
    expect(keyTermsByUnit(document)).toEqual({
      'art-5': ['autorité compétente', "entreprise d'investissement"],
    });
  });

  it('lets the caller force the glossary language', () => {
    const document = emptyDocument({
      source: 'eurlex',
      url: 'https://eur-lex.europa.eu/x',
      language: 'fr',
      articles: [article('1', 'The ICT systems.')],
    });
    expect(keyTermsByUnit(document, 'en')).toEqual({ 'art-1': ['ICT'] });
  });

  it('falls back to the English forms for a German document (no German entries yet)', () => {
    const document = emptyDocument({
      source: 'eurlex',
      url: 'https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX:32022R2554',
      language: 'de',
      articles: [article('1', 'Die DORA gilt.')],
    });
    expect(keyTermsByUnit(document)).toEqual({ 'art-1': ['DORA'] });
  });

  it('returns an empty record for a document without units', () => {
    expect(keyTermsByUnit(emptyDocument({ source: 'cssf', url: 'https://www.cssf.lu/x.pdf' }))).toEqual({});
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
