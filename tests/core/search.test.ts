import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERF_FACTOR, PERF_TEST, describeMeasurement, expectWithin, measure } from '../helpers/perf';
import { loadPdfFixture } from '../pdf/load';
import { bisAdapter } from '@/adapters/bis';
import { eurlexAdapter } from '@/adapters/eurlex';
import type { SiteAdapter } from '@/adapters/types';
import { emptyDocument, type Article, type OutlineNode, type RegDocument } from '@/core/model';
import { SEARCH_LIMIT, buildSearchIndex, search, type SearchIndex, type TextRange } from '@/core/search';
import { parsePdfContent } from '@/pdf/parse';

const FIXTURES = resolve(__dirname, '../fixtures');

function parseFixture(adapter: SiteAdapter, folder: string, file: string): RegDocument {
  const manifest = JSON.parse(readFileSync(resolve(FIXTURES, folder, 'manifest.json'), 'utf8')) as {
    file: string;
    url: string;
  }[];
  const url = manifest.find((entry) => entry.file === file)?.url;
  if (!url) throw new Error(`${file} is missing from manifest.json`);
  const html = readFileSync(resolve(FIXTURES, folder, file), 'utf8');
  return adapter.parseDocument(new DOMParser().parseFromString(html, 'text/html'), { url });
}

function parsePdf(name: string): RegDocument {
  const url = 'https://www.cssf.lu/wp-content/uploads/file.pdf';
  const outcome = parsePdfContent(loadPdfFixture(name), { url, source: 'cssf' });
  if (!outcome.ok) throw new Error(outcome.reason);
  return outcome.document;
}

const DORA_EN = parseFixture(eurlexAdapter, 'eurlex', 'dora-32022r2554-en-standalone.html');
const DORA_FR = parseFixture(eurlexAdapter, 'eurlex', 'dora-32022r2554-fr-standalone.html');
const NIS2 = parseFixture(eurlexAdapter, 'eurlex', 'nis2-32022l2555-en-standalone.html');
/** The fixture of the repository with the longest text: 362 000 characters. */
const MIFID2 = parseFixture(eurlexAdapter, 'eurlex', 'mifid2-02014l0065-20260606-en-consolidated-standalone.html');
const BASEL = parseFixture(bisAdapter, 'bis', 'basel-framework-ope-standard-all-chapters.html');
const PDF_EN = parsePdf('circular-cssf-24-847-en');
const PDF_FR = parsePdf('circular-cssf-24-847-fr');

const en = buildSearchIndex(DORA_EN);
const fr = buildSearchIndex(DORA_FR);
const nis2 = buildSearchIndex(NIS2);
const mifid2 = buildSearchIndex(MIFID2);
const basel = buildSearchIndex(BASEL);
const pdfEn = buildSearchIndex(PDF_EN);
const pdfFr = buildSearchIndex(PDF_FR);

const ids = (index: SearchIndex, query: string): string[] =>
  search(index, query, { limit: 1000 }).results.map((result) => result.id);
const first = (index: SearchIndex, query: string) => search(index, query).results[0];
const cut = (text: string, ranges: readonly TextRange[]): string[] =>
  ranges.map(({ start, end }) => text.slice(start, end));
/** The highlighted parts of the excerpt of the first result. */
const marked = (index: SearchIndex, query: string): string[] => {
  const excerpt = first(index, query)?.excerpt;
  return excerpt ? cut(excerpt.text, excerpt.ranges) : [];
};

/** An act with one article per text, numbered from 1. */
function act(texts: readonly string[], init: Partial<RegDocument> = {}): SearchIndex {
  const articles = texts.map((text, at): Article => {
    const number = String(at + 1);
    const paragraphs = text.split('\n\n').map((part) => ({ text: part }));
    return { id: `art-${number}`, kind: 'article', number, label: `Article ${number}`, path: [], paragraphs, text };
  });
  const url = 'https://eur-lex.europa.eu/act';
  return buildSearchIndex(emptyDocument({ source: 'eurlex', url, pageKind: 'legal-text', articles, ...init }));
}

describe("DORA's register of information", () => {
  it('is found in Article 28 and recitals 65 and 100, although no title contains the word', () => {
    expect(DORA_EN.articles.filter((unit) => /register/i.test(unit.title ?? ''))).toEqual([]);
    const { results, total } = search(en, 'register of information');
    expect(total).toBe(3);
    expect(
      results.map(({ id, kind, label, title, match, matches }) => [id, kind, label, title, match, matches]),
    ).toEqual([
      ['art-28', 'article', 'Article 28', 'General principles', 'phrase', 3],
      ['rct-65', 'recital', 'Recital 65', undefined, 'phrase', 1],
      ['rct-100', 'recital', 'Recital 100', undefined, 'phrase', 1],
    ]);
    for (const { excerpt } of results) {
      expect(cut(excerpt?.text ?? '', excerpt?.ranges ?? [])).toEqual(['register of information']);
    }
    expect(results[0]).not.toHaveProperty('page');
  });

  it('is found with the word alone, and while it is typed', () => {
    for (const query of ['register', 'regist', 'Register of', 'register of inf', 'REGISTER OF INFORMATION ']) {
      expect(ids(en, query), query).toEqual(expect.arrayContaining(['art-28', 'rct-65', 'rct-100']));
    }
    expect(ids(en, 'register')).toEqual(['art-28', 'rct-65', 'rct-100']);
  });

  it('is found in the plural that a reader types', () => {
    for (const query of ['registers of information', 'Registers', '"registers of information"']) {
      expect(ids(en, query), query).toEqual(['art-28', 'rct-65', 'rct-100']);
    }
    expect(marked(en, 'registers of information')).toEqual(['register of information']);
    expect(ids(fr, "registres d'informations").slice(0, 3)).toEqual(['art-28', 'rct-65', 'rct-100']);
  });

  it('opens at the paragraph that is quoted', () => {
    const { results } = search(en, 'register of information');
    expect(results.map(({ paragraph }) => paragraph)).toEqual(['3', undefined, undefined]);
  });

  it.each([
    ['straight apostrophe', "registre d'informations"],
    ['curly apostrophe', 'registre d\u2019informations'],
    ['modifier letter apostrophe', 'registre d\u02bcinformations'],
    ['capitals', 'REGISTRE D\u2019INFORMATIONS'],
    ['no-break space', "registre\u00a0d'informations"],
    ['quotes', "\u00ab\u00a0registre d'informations\u00a0\u00bb"],
  ])('is found in French: %s', (_, query) => {
    const { results } = search(fr, query);
    expect(results.slice(0, 3).map(({ id, label, match }) => [id, label, match])).toEqual([
      ['art-28', 'Article 28', 'phrase'],
      ['rct-65', 'Consid\u00e9rant 65', 'phrase'],
      ['rct-100', 'Consid\u00e9rant 100', 'phrase'],
    ]);
    expect(marked(fr, query)).toEqual(['registre d\u2019informations']);
  });
});

describe('references', () => {
  it.each([
    ['28', 'art-28'],
    ['5', 'art-5'],
    ['art. 28', 'art-28'],
    ['art.28', 'art-28'],
    ['Article 28', 'art-28'],
    ['ARTICLE\u00a028', 'art-28'],
    ['article n\u00b0 28', 'art-28'],
    ['Artikel 28', 'art-28'],
    ['recital 65', 'rct-65'],
    ['consid\u00e9rant 65', 'rct-65'],
    ['Erw\u00e4gungsgrund 65', 'rct-65'],
    ['(65)', 'rct-65'],
    ['chapter V', 'cpt-V'],
    ['chapitre 5', 'cpt-V'],
    ['Chapter V, Section II', 'cpt-V.sct-II'],
  ])('%s puts %s first in DORA', (query, id) => {
    expect(first(en, query)).toMatchObject({ id, match: 'reference' });
  });

  it.each([
    ['article premier', 'art-1', fr],
    ['art. 1er', 'art-1', fr],
    ['annexe I', 'anx-I', nis2],
    ['ANNEX II', 'anx-II', nis2],
    ['annex 3', 'anx-III', nis2],
    ['article 16a', 'art-16a', mifid2],
    ['title II chapter II section 1', 'tis-II.cpt-II.sct-1', mifid2],
    ['25.3', 'par-25.3', basel],
    ['OPE25.3', 'par-25.3', basel],
    ['chapter 25', 'cpt-25', basel],
    ['point 12', 'pt-12', pdfEn],
    ['12', 'pt-12', pdfEn],
    ['section 2.1', 'cpt-2.sct-2-1', pdfEn],
    ['annexe I', 'anx-I', pdfFr],
  ])('%s puts %s first in other texts', (query, id, index) => {
    expect(first(index, query)).toMatchObject({ id, match: 'reference' });
  });

  it.each(['article 28(3)', '28(3)', 'art. 28.3', 'Article 28, paragraph 3', 'article 28 \u00a7 3', 'Art. 28 Abs. 3'])(
    '%s leads to the paragraph',
    (query) => {
      const { results } = search(en, query);
      expect(results[0]).toMatchObject({ id: 'art-28', paragraph: '3', match: 'reference' });
      expect(results[0]?.excerpt?.text).toMatch(/^As part of their ICT risk management framework, financial entities/);
      expect(results.filter(({ match }) => match === 'reference')).toHaveLength(1);
    },
  );

  it('finds a numbered heading that is not called a section', () => {
    const node = { id: 'hdg-4-3', kind: 'heading', number: '4.3', label: 'Sub-chapter 4.3', title: 'Process' } as const;
    const index = act(['As set out in sub-chapter 4.3.'], { outline: [{ ...node, children: [], articleIds: [] }] });
    for (const query of ['4.3', 'sub-chapter 4.3', 'section 4.3']) {
      expect(first(index, query), query).toMatchObject({ id: 'hdg-4-3', match: 'reference' });
    }
    expect(search(index, 'sub-chapter 4.3').results[1]).toMatchObject({ id: 'art-1', match: 'phrase', matches: 1 });
  });

  it('does not invent a paragraph', () => {
    expect(first(en, 'article 28(99)')).toMatchObject({ id: 'art-28', match: 'reference' });
    expect(first(en, 'article 28(99)')).not.toHaveProperty('paragraph');
  });

  it('lists what cites the unit after it', () => {
    const { results } = search(en, 'article 28');
    expect(results.slice(0, 4).map(({ id, match }) => [id, match])).toEqual([
      ['art-28', 'reference'],
      ['art-29', 'phrase'],
      ['art-31', 'phrase'],
      ['art-42', 'phrase'],
    ]);
    const cited = search(en, 'Article 28(3)').results[1];
    expect(cited?.id).toBe('art-31');
    expect(cut(cited?.excerpt?.text ?? '', cited?.excerpt?.ranges ?? [])).toEqual(['Article 28(3)']);
  });

  it.each([
    ['article 28 DORA', en],
    ['DORA article 28', en],
    ['art. 28 of the DORA Regulation', en],
    ['article 28 of Regulation (EU) 2022/2554', en],
    ['article 28 du r\u00e8glement DORA', fr],
    ['article 28 DORA ', fr],
  ])('leaves out the name of the act being read: %s', (query, index) => {
    const found = search(index, query);
    expect(found.results[0]).toMatchObject({ id: 'art-28', match: 'reference' });
    expect(found).toEqual(search(index, 'article 28'));
  });

  it('knows the act by its short name, its number and its other names, in a consolidated version too', () => {
    expect(first(en, '28(3) DORA')).toMatchObject({ id: 'art-28', paragraph: '3', match: 'reference' });
    for (const query of ['article 21 NIS2', 'article 21 NIS 2', 'article 21 of NIS-2']) {
      expect(first(nis2, query), query).toMatchObject({ id: 'art-21', match: 'reference' });
    }
    for (const query of ['article 16 MiFID II', 'article 16 of Directive 2014/65/EU']) {
      expect(first(mifid2, query), query).toMatchObject({ id: 'art-16', match: 'reference' });
    }
    expect(first(pdfEn, 'point 12 of circular CSSF 24/847')).toMatchObject({ id: 'pt-12', match: 'reference' });
  });

  it('keeps the name of another act, and a name without a reference', () => {
    for (const query of ['article 28 GDPR', 'article 28 NIS2', 'article 28 DORA RTS', 'article 999 DORA', 'DORA']) {
      expect(
        search(en, query).results.filter(({ match }) => match === 'reference'),
        query,
      ).toEqual([]);
    }
    const index = act(['The DORA register.', 'The register.'], { shortTitle: 'DORA' });
    expect(ids(index, 'register DORA')).toEqual(['art-1']);
  });

  it('puts the article before the recital with the same number', () => {
    expect(ids(en, '28').slice(0, 2)).toEqual(['art-28', 'rct-28']);
  });

  it('does not take other queries for references', () => {
    for (const query of ['article 107', '2022/2554', '30 days', 'article', 'title of the act']) {
      expect(
        search(en, query).results.filter(({ match }) => match === 'reference'),
        query,
      ).toEqual([]);
    }
  });

  it('reads the number of an annex whole', () => {
    // "Annex I" also begins "Annex II" and "Annex III".
    const phrases = search(nis2, 'annex I', { limit: 100 }).results.filter(({ match }) => match === 'phrase');
    expect(phrases.length).toBeGreaterThan(0);
    for (const { excerpt } of phrases) {
      for (const text of cut(excerpt?.text ?? '', excerpt?.ranges ?? [])) expect(text).toMatch(/^annex(es)? i$/i);
    }
  });
});

describe('words', () => {
  it('needs every word, anywhere in the unit', () => {
    const index = act(['The register is kept.', 'The outsourcing register is kept.', 'Outsourcing only.']);
    expect(ids(index, 'register outsourcing')).toEqual(['art-2']);
    expect(ids(index, 'register outsourcing cloud')).toEqual([]);
  });

  it('takes quoted words as a phrase', () => {
    const index = act(['Risk of ICT failure.', 'ICT risk, and the rest.', 'The ICT-risk function.']);
    expect(ids(index, 'ict risk')).toEqual(['art-2', 'art-3', 'art-1']);
    expect(ids(index, '"ict risk"')).toEqual(['art-2', 'art-3']);
    expect(ids(index, '\u201cict risk\u201d function')).toEqual(['art-3']);
    expect(ids(index, '"ict risk')).toEqual(['art-2', 'art-3']);
  });

  it('does not run a phrase from one paragraph into the next', () => {
    const index = act(['Management of ICT\n\nrisk is needed.', 'Management of ICT\nrisk is needed.']);
    expect(ids(index, '"ict risk"')).toEqual(['art-2']);
  });

  it('finds plurals and longer forms, and nothing by guess', () => {
    const index = act(['Two registers.', 'Registration.', 'All financial entities.', 'Des fonds nationaux.']);
    expect(ids(index, 'register')).toEqual(['art-1']);
    expect(ids(index, 'regist')).toEqual(['art-1', 'art-2']);
    expect(ids(index, 'financial entity')).toEqual(['art-3']);
    expect(marked(index, 'financial entity')).toEqual(['financial entities']);
    expect(ids(index, 'national')).toEqual(['art-4']);
    for (const query of ['gister', 'registre', 'rgister', 'entitys']) expect(ids(index, query), query).toEqual([]);
  });

  it('finds the singular of a plural, as a whole word', () => {
    const index = act([
      'The provider, a financial entity, had a loss in the process.',
      'Le prestataire national.',
      'Eine wesentliche Dienstleistung der Einrichtung.',
      'He acted. Actors.',
    ]);
    for (const query of ['providers', 'entities', 'losses', 'processes', 'financial entities']) {
      expect(ids(index, query), query).toEqual(['art-1']);
    }
    expect(ids(index, 'prestataires nationaux')).toEqual(['art-2']);
    expect(ids(index, 'wesentliche Dienstleistungen')).toEqual(['art-3']);
    expect(marked(index, 'Einrichtungen')).toEqual(['Einrichtung']);
    // "acts" is "act" and nothing longer. Neither a double s nor a short word is a plural.
    for (const query of ['acts', 'actss', 'hes']) expect(ids(index, query), query).toEqual([]);
    expect(ids(act(['A register.', 'Two registers.', 'Registered.']), 'registers')).toEqual(['art-1', 'art-2']);
    // The plural of a word cut at the end of a line.
    expect(marked(act(['The sub-\ncontractor.']), 'subcontractors')).toEqual(['sub- contractor']);
  });

  it('matches numbers whole', () => {
    const index = act([
      'See 280 and 2022/2854.',
      'Within 28 days.',
      'Article 2(1), or 4.2.1.',
      'Section 2.1.4 applies.',
    ]);
    expect(ids(index, '28 days')).toEqual(['art-2']);
    expect(search(index, '28').results.map(({ id }) => id)).toEqual(['art-2']);
    expect(ids(index, '2.1')).toEqual(['art-4']);
    expect(ids(index, '2022/2854')).toEqual(['art-1']);
  });

  it('ignores accents, ligatures and case, and highlights the letters as printed', () => {
    const index = act(['La mise en \u0153uvre.', 'Une entite\u0301 regle\u0301mente\u0301e.', 'Le R\u00c8GLEMENT.']);
    expect(marked(index, 'OEUVRE')).toEqual(['\u0153uvre']);
    expect(marked(index, 'oeuv')).toEqual(['\u0153uv']);
    expect(marked(index, 'entit\u00e9')).toEqual(['entite\u0301']);
    expect(marked(index, 'reglem')).toEqual(['regle\u0301m']);
    expect(ids(index, 'r\u00e8glement')).toEqual(['art-2', 'art-3']);
  });

  it('reads \u00df as ss on both sides, and marks the whole word', () => {
    const index = act(['Eine lange Stra\u00dfe.', 'Eine Strasse.']);
    for (const query of ['strasse', 'Stra\u00dfe', 'STRASSE']) {
      expect(ids(index, query), query).toEqual(['art-1', 'art-2']);
      expect(marked(index, query), query).toEqual(['Stra\u00dfe']);
    }
  });

  it('marks an accent with the letter that it follows', () => {
    expect(marked(act(['Die ma\u0308nnliche Form.']), 'mann')).toEqual(['ma\u0308nn']);
    expect(marked(act(['Une anne\u0301e.']), 'anne')).toEqual(['anne\u0301']);
  });

  it('tolerates a word cut at the end of a line', () => {
    const index = act([
      'The infor-\nmation is kept.',
      'The infor\u00admation is kept.',
      'The infor\u00ad\nmation is kept.',
      'Une notification imm\u00e9-diate.',
      'The third-\nparty provider.',
      'Articles 24-7.',
    ]);
    expect(ids(index, 'information')).toEqual(['art-1', 'art-2', 'art-3']);
    expect(ids(index, 'informat')).toEqual(['art-1', 'art-2', 'art-3']);
    expect(marked(index, 'information')).toEqual(['infor- mation']);
    expect(ids(index, 'imm\u00e9diate')).toEqual(['art-4']);
    for (const query of ['third party', 'third-party', 'thirdparty', '"third party"']) {
      expect(ids(index, query), query).toEqual(['art-5']);
    }
    // Digits on both sides of the hyphen are two numbers.
    expect(ids(index, '247')).toEqual([]);
  });

  it('finds a word whether it is typed with a hyphen or not', () => {
    const index = act(['The subcontracting chain.', 'The sub-contracting chain.']);
    for (const query of ['subcontracting', 'sub-contracting', 'sub-contracting chain']) {
      expect(ids(index, query), query).toEqual(['art-1', 'art-2']);
    }
  });

  it('does not count or highlight the small words of a query on their own', () => {
    const index = act(['The register of the group holds the information of the year.']);
    expect(first(index, 'register of information')).toMatchObject({ match: 'text', matches: 2 });
    expect(marked(index, 'register of information')).toEqual(['register', 'information']);
    expect(marked(index, 'of')).toEqual(['of', 'of']);
  });

  it('does not require the French article typed before a word', () => {
    const index = act([
      'Aux autorit\u00e9s.',
      'L\u2019autorit\u00e9 comp\u00e9tente.',
      'Une autorit\u00e9 comp\u00e9tente.',
    ]);
    expect(ids(index, "l'autorit\u00e9")).toEqual(['art-1', 'art-2', 'art-3']);
    expect(ids(index, 'l\u2019autorit\u00e9 comp\u00e9tente')).toEqual(['art-2', 'art-3']);
  });
});

describe('results', () => {
  it('sorts by reference, title, phrase, then the rest, each in the order of the outline', () => {
    const order = ['reference', 'title', 'phrase', 'text'];
    const position = new Map(
      [...DORA_EN.articles, ...DORA_EN.recitals, ...DORA_EN.annexes].map((item, at) => [item.id, at]),
    );
    for (const query of ['ICT risk management', 'third-party', 'general principles', 'major incidents', 'article 28']) {
      const { results } = search(en, query, { limit: 1000 });
      const ranks = results.map(({ match }) => order.indexOf(match));
      expect(ranks, query).toEqual([...ranks].sort((a, b) => a - b));
      for (const match of order) {
        const places = results
          .filter((result) => result.match === match && result.kind !== 'division')
          .map(({ id }) => position.get(id) ?? -1);
        expect(places, `${query}: ${match}`).toEqual([...places].sort((a, b) => a - b));
      }
    }
    expect(first(en, 'general principles')).toMatchObject({ id: 'art-28', match: 'title' });
    const { title = '', titleRanges = [] } = first(en, 'general principles') ?? {};
    expect(cut(title, titleRanges)).toEqual(['General principles']);
  });

  it('gives divisions a place of their own, before their units', () => {
    const { results } = search(en, 'Managing of ICT third-party risk');
    expect(results[0]).toMatchObject({ id: 'cpt-V', kind: 'division', label: 'CHAPTER V', match: 'title' });
    expect(results[0]).not.toHaveProperty('excerpt');
    const [heading] = search(basel, 'criteria on loss data').results;
    expect(cut(heading?.label ?? '', heading?.labelRanges ?? [])).toEqual(['criteria on loss data']);
  });

  it('lists a heading once when its text is a unit with the same heading', () => {
    const unit = { kind: 'section', number: '2', label: 'Section 2', title: 'Scope', path: ['sct-2'] } as const;
    const node = { id: 'sct-2', kind: 'section', number: '2', label: 'Section 2', title: 'Scope' } as const;
    const text = 'It applies to banks.';
    const index = act([], {
      articles: [{ ...unit, id: 'sec-2', path: [...unit.path], text, paragraphs: [{ text }] }],
      outline: [{ ...node, children: [], articleIds: ['sec-2'] }] satisfies OutlineNode[],
    });
    expect(ids(index, 'scope')).toEqual(['sec-2']);
    expect(ids(index, 'section 2')).toEqual(['sec-2']);
  });

  it('gives the page of a PDF, for units, divisions and annexes', () => {
    for (const { results } of [search(pdfEn, 'incident', { limit: 100 }), search(pdfEn, 'annex')]) {
      expect(results.length).toBeGreaterThan(0);
      for (const { id, page } of results) expect(page).toBe(PDF_EN.pdf?.positions[id]?.page);
    }
    expect(first(pdfEn, 'point 12')).toMatchObject({ kind: 'paragraph', label: 'Point 12', page: 9 });
    expect(first(pdfFr, 'incidents majeurs')).toMatchObject({ kind: 'division', match: 'title', page: 9 });
    expect(first(pdfEn, 'annex I')).toMatchObject({ kind: 'annex', label: 'Annex I', page: 13 });
  });

  it('keeps the total when the list is cut', () => {
    const all = search(en, 'ICT', { limit: 1000 });
    expect(all.total).toBeGreaterThan(SEARCH_LIMIT);
    expect(all.results).toHaveLength(all.total);
    const cutOff = search(en, 'ICT');
    expect(cutOff.total).toBe(all.total);
    expect(cutOff.results).toEqual(all.results.slice(0, SEARCH_LIMIT));
    expect(search(en, 'ICT', { limit: 3 }).results).toHaveLength(3);
  });

  it('answers nothing to a query shorter than two characters, unless it is a number', () => {
    for (const query of ['', ' ', 'a', ' i ', '\u00e9', '"', '""', "'", '\u00a7', '...', '-']) {
      expect(search(en, query), query).toEqual({ results: [], total: 0 });
    }
    expect(first(en, '5')?.id).toBe('art-5');
    expect(search(en, 'ab').total).toBeGreaterThan(0);
    expect(search(act([]), 'register')).toEqual({ results: [], total: 0 });
  });

  it('shows the place with the most words of the query, and whole words before longer ones', () => {
    const filler = 'Nothing to see in this sentence. '.repeat(10);
    const spread = act([`A register. ${filler}The outsourcing register. ${filler}Outsourcing.`]);
    expect(marked(spread, 'register outsourcing')).toEqual(['outsourcing', 'register']);
    const longer = act([`The activities. ${filler}The act.`]);
    expect(marked(longer, 'act')).toEqual(['act']);
    expect(first(longer, 'act')?.excerpt?.text).toMatch(/^\u2026.*The act\.$/);
  });

  it('gives excerpts of one line with exact ranges, in plain text', () => {
    const queries = [
      'ict',
      'risk management',
      'entity',
      'article 28(3)',
      'autorit\u00e9',
      '28',
      'of the',
      'third-party',
      'a b',
    ];
    for (const [index, document] of [
      [en, DORA_EN],
      [fr, DORA_FR],
      [mifid2, MIFID2],
      [pdfFr, PDF_FR],
    ] as const) {
      const texts = new Map(
        [...document.articles, ...document.recitals, ...document.annexes].map(({ id, text }) => [
          id,
          text.replace(/\s+/g, ' '),
        ]),
      );
      for (const query of queries) {
        for (const { id, label, labelRanges, title, titleRanges, excerpt } of search(index, query, { limit: 500 })
          .results) {
          const text = excerpt?.text ?? '';
          expect(text).not.toMatch(/[\n\t]| {2}/);
          expect(text.length).toBeLessThanOrEqual(182);
          // Word for word what the unit says.
          expect(texts.get(id) ?? '').toContain(text.replace(/^\u2026|\u2026$/g, ''));
          // The ellipsis is never glued to the punctuation before it.
          expect(text).not.toMatch(/[.!?,;:]\u2026$/);
          for (const [value, ranges] of [
            [label, labelRanges],
            [title ?? '', titleRanges],
            [text, excerpt?.ranges ?? []],
          ] as const) {
            let end = 0;
            for (const range of ranges) {
              expect(range.start).toBeGreaterThanOrEqual(end);
              expect(range.end).toBeGreaterThan(range.start);
              expect(range.end).toBeLessThanOrEqual(value.length);
              expect(value.slice(range.start, range.end)).toMatch(/^[\p{L}\p{N}].*[\p{L}\p{N}\p{M})]$|^[\p{L}\p{N}]$/u);
              end = range.end;
            }
          }
        }
      }
    }
  });

  it('starts an excerpt with its line, without an ellipsis, when the line starts near the match', () => {
    const filler = 'Nothing to see in this sentence. '.repeat(10);
    const index = act([`${filler.trim()}\n(b) the register of the entity; ${filler}`]);
    const excerpt = first(index, 'register')?.excerpt;
    expect(excerpt?.text).toMatch(/^\(b\) the register of the entity; Nothing to see .*[^.]\u2026$/);
    expect(excerpt?.ranges).toEqual([{ start: 8, end: 16 }]);
    // Too far from the match: from a word in the middle of the line.
    expect(first(act([`${filler}The register.`]), 'register')?.excerpt?.text).toMatch(/^\u2026\S.*The register\.$/);
  });

  it('opens an article at the numbered paragraph that is quoted, on any page', () => {
    for (const [index, document, queries] of [
      [en, DORA_EN, ['article 28', 'critical or important functions', 'subcontractors', 'register']],
      [mifid2, MIFID2, ['investment firm', 'best execution', 'article 16', 'tied agent']],
    ] as const) {
      const units = new Map(document.articles.map((unit) => [unit.id, unit]));
      let inside = 0;
      for (const query of queries) {
        for (const { id, match, paragraph, excerpt } of search(index, query, { limit: 500 }).results) {
          const paragraphs = units.get(id)?.paragraphs ?? [];
          if (match === 'title' || match === 'reference') expect(paragraph, `${query}: ${id}`).toBeUndefined();
          if (paragraph === undefined) continue;
          inside++;
          const own = paragraphs.find(({ number }) => number === paragraph)?.text.replace(/\s+/g, ' ');
          const [passage] = cut(excerpt?.text ?? '', excerpt?.ranges ?? []);
          expect(own, `${query}: ${id}`).toContain(passage);
        }
      }
      expect(inside).toBeGreaterThan(20);
    }
    // One text without numbers: there is nothing more precise than the article.
    expect(search(en, 'subcontractor').results.find(({ id }) => id === 'art-3')).not.toHaveProperty('paragraph');
  });

  it('gives the page where the passage is printed, which may not be the one where the point starts', () => {
    const letters = (text: string) =>
      text
        .normalize('NFKD')
        .replace(/[^\p{L}\p{N}]/gu, '')
        .toLowerCase();
    for (const [name, index, document, queries] of [
      ['circular-cssf-24-847-en', pdfEn, PDF_EN, ['information', 'incident', 'supervised entities', 'annex', 'Law of']],
      ['circular-cssf-24-847-fr', pdfFr, PDF_FR, ['information', 'incident', 'la CSSF', 'annexe', 'Loi du']],
    ] as const) {
      const { pages } = loadPdfFixture(name);
      const printed = new Map(
        pages.map(({ number, items }) => [number, letters(items.map(({ text }) => text).join(''))]),
      );
      let further = 0;
      for (const query of queries) {
        for (const { id, match, page, place, excerpt } of search(index, query, { limit: 500 }).results) {
          const start = document.pdf?.positions[id]?.page ?? 0;
          if (match === 'title' || match === 'reference') {
            expect([page, place], `${query}: ${id}`).toEqual([start, undefined]);
            continue;
          }
          const [passage = ''] = cut(excerpt?.text ?? '', excerpt?.ranges ?? []);
          expect(printed.get(page ?? 0), `${query}: ${id}, page ${page}`).toContain(letters(passage));
          expect(place?.page).toBe(page);
          if (page !== start) further++;
        }
      }
      expect(further, name).toBeGreaterThan(0);
    }
    // Point 26 starts at the bottom of page 11 and cites point 12 on page 12.
    expect(PDF_EN.pdf?.positions['pt-26']?.page).toBe(11);
    expect(search(pdfEn, 'point 12').results.find(({ id }) => id === 'pt-26')).toMatchObject({
      page: 12,
      place: { page: 12 },
    });
  });

  it('returns markup of the text as it is', () => {
    const index = act(['The <b>register</b> & the "rest".']);
    expect(first(index, 'register')?.excerpt?.text).toBe('The <b>register</b> & the "rest".');
    expect(marked(index, 'register')).toEqual(['register']);
  });

  it('leaves the document as it was', () => {
    const before = JSON.stringify(PDF_EN);
    search(buildSearchIndex(PDF_EN), 'incident');
    expect(JSON.stringify(PDF_EN)).toBe(before);
  });
});

describe('speed', () => {
  it('answers while typing on the longest fixture', PERF_TEST, () => {
    const queries = [
      'a investment',
      'the',
      'of the investment firm',
      '"investment firm"',
      'article 16',
      'in',
      'execution of orders',
    ];
    // A sentence copied from the text, about 1 000 characters.
    queries.push(MIFID2.articles[23]?.text.slice(0, 1000) ?? '');
    for (const query of queries) {
      const timing = measure(
        5,
        () => mifid2,
        (index) => search(index, query),
      );
      console.info(describeMeasurement(`search "${query.slice(0, 30)}"`, timing));
      // 50 ms on any machine, without the CI factor: this is what the reader feels between two keys.
      expectWithin(timing.median, 50 / PERF_FACTOR, query);
    }
  });

  it('builds the index of the longest fixture in a moment', PERF_TEST, () => {
    const timing = measure(5, () => MIFID2, buildSearchIndex);
    console.info(describeMeasurement('index', timing));
    expectWithin(timing.median, 250, 'index');
  });
});
