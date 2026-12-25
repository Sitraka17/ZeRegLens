/**
 * Ranges and self citations, from the detector to what the panel and the exports print.
 *
 * `buildRefGraph` counts a range ("Articles 5 to 14") for every unit in between on its incoming side. The
 * outgoing side, as `unitReferences` prints it, must cover exactly the same units: no unit cited by a range
 * may be dropped, the end of a range must not be listed twice, and a unit never cites itself.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eurlexAdapter } from '@/adapters/eurlex';
import { toCsv, unitReferences, type ExportReference } from '@/core/export';
import { emptyDocument, type Article, type OutlineNode, type RefGraph, type RegDocument } from '@/core/model';
import { buildRefGraph, referenceTargets, type DetectedReference } from '@/core/refs';

const FIXTURES = resolve(import.meta.dirname, '../fixtures/eurlex');

function unit(number: string, text = '', extra: Partial<Article> = {}): Article {
  return {
    id: `art-${number}`,
    kind: 'article',
    number,
    label: `Article ${number}`,
    path: [],
    paragraphs: [],
    text,
    ...extra,
  };
}

function chapter(number: string, from: number, to: number): OutlineNode {
  const articleIds: string[] = [];
  for (let n = from; n <= to; n++) articleIds.push(`art-${n}`);
  return { id: `cpt-${number}`, kind: 'chapter', label: `CHAPTER ${number}`, number, children: [], articleIds };
}

/** Twenty articles in three chapters, five recitals, three annexes; `texts` gives the text of some articles. */
function sample(language: string, texts: Record<number, string>): RegDocument {
  const articles: Article[] = [];
  for (let n = 1; n <= 20; n++) articles.push(unit(String(n), texts[n] ?? ''));
  const annexWord = language === 'fr' ? 'ANNEXE' : 'ANNEX';
  return emptyDocument({
    source: 'eurlex',
    url: 'https://eur-lex.europa.eu/eli/reg/2099/1/oj',
    id: '32099R0001',
    title: 'Regulation (EU) 2099/1 on testing',
    celex: '32099R0001',
    language,
    pageKind: 'legal-text',
    articles,
    outline: [chapter('I', 1, 4), chapter('II', 5, 12), chapter('III', 13, 20)],
    recitals: ['1', '2', '3', '4', '5'].map((number) => ({ id: `rct-${number}`, number, text: '' })),
    annexes: ['I', 'II', 'III'].map((number) => ({
      id: `anx-${number}`,
      number,
      label: `${annexWord} ${number}`,
      text: '',
    })),
  });
}

const labels = (references: ExportReference[]): string[] => references.map((reference) => reference.label);

/** What the incoming side of the graph says a unit cites: every target whose citing units include it. */
function citedBy(graph: RefGraph, unitId: string): Set<string> {
  const cited = new Set<string>();
  for (const [target, sources] of Object.entries(graph.incoming)) if (sources.includes(unitId)) cited.add(target);
  return cited;
}

/**
 * What the printed references of a unit cover. A range reference covers what the reference that opened it
 * stands for in the graph; any other internal reference covers its target.
 */
function covered(document: RegDocument, graph: RefGraph, unitId: string): Set<string> {
  const ids = new Set<string>();
  const outgoing: readonly DetectedReference[] = graph.outgoing[unitId] ?? [];
  for (const reference of unitReferences({ document, graph }, unitId)) {
    if (reference.scope !== 'internal' || reference.targetId === null) continue;
    const opening = outgoing.find((candidate) => {
      if (candidate.rangeTo === undefined) return false;
      return referenceTargets(candidate, document, unitId).some((id) => id === reference.targetId);
    });
    const span = opening === undefined ? [reference.targetId] : referenceTargets(opening, document, unitId);
    const isRange = / (?:to|à|bis) /.test(reference.label);
    for (const id of isRange ? span : [reference.targetId]) if (id !== unitId) ids.add(id);
  }
  return ids;
}

function expectOutgoingMatchesIncoming(document: RegDocument, graph: RefGraph): void {
  for (const article of document.articles) {
    expect([...covered(document, graph, article.id)].sort(), article.id).toEqual(
      [...citedBy(graph, article.id)].sort(),
    );
  }
}

describe('referenceTargets', () => {
  const document = sample('en', {});

  it('expands a range of articles, recitals, annexes and chapters like the graph does', () => {
    const ref = (fields: Partial<DetectedReference>): DetectedReference => ({
      raw: '',
      start: 0,
      end: 0,
      kind: 'article',
      scope: 'internal',
      ...fields,
    });
    expect(referenceTargets(ref({ article: '5', rangeTo: '8', targetId: 'art-5' }), document)).toEqual([
      'art-5',
      'art-6',
      'art-7',
      'art-8',
    ]);
    expect(referenceTargets(ref({ kind: 'recital', number: '2', rangeTo: '4', targetId: 'rct-2' }), document)).toEqual([
      'rct-2',
      'rct-3',
      'rct-4',
    ]);
    expect(referenceTargets(ref({ kind: 'annex', number: 'I', rangeTo: 'III', targetId: 'anx-I' }), document)).toEqual([
      'anx-I',
      'anx-II',
      'anx-III',
    ]);
    expect(
      referenceTargets(ref({ kind: 'chapter', number: 'II', rangeTo: 'III', targetId: 'cpt-II' }), document),
    ).toEqual(['cpt-II', 'cpt-III']);
  });

  it('gives the target alone for a plain reference, the start alone when the end is missing, nothing unresolved', () => {
    const plain: DetectedReference = { raw: 'Article 7', start: 0, end: 9, kind: 'article', scope: 'internal' };
    expect(referenceTargets({ ...plain, article: '7', targetId: 'art-7' }, document)).toEqual(['art-7']);
    expect(referenceTargets({ ...plain, article: '18', rangeTo: '99', targetId: 'art-18' }, document)).toEqual([
      'art-18',
    ]);
    expect(referenceTargets({ ...plain, article: '0', rangeTo: '3' }, document)).toEqual([]);
  });
});

describe('unitReferences on detected references', () => {
  const english = sample('en', {
    1:
      'As explained in recitals 1 to 3, Chapter II and Articles 5 to 14 apply, and so do Annexes I to III. ' +
      'Paragraph 2 of this Article and Article 1(2) complete it.',
    10: 'Articles 8 to 12 apply to this Article.',
    15: 'Articles 15 to 17 apply.',
    16: 'Articles 18 to 99 apply.',
    17: 'Articles 10 to 14 of Directive 2013/36/EU and Article 3 of Regulation (EU) 2016/679 apply. Article 9 too.',
    18: 'Chapters II to III and recital 4 apply.',
  });
  const graph = buildRefGraph(english);

  it('prints a range once, as a range, and never the unit itself', () => {
    expect(labels(unitReferences({ document: english, graph }, 'art-1'))).toEqual([
      'Recitals 1 to 3',
      'Chapter II',
      'Articles 5 to 14',
      'Annexes I to III',
    ]);
  });

  it('points a range at its first unit, so the panel can scroll to it', () => {
    const references = unitReferences({ document: english, graph }, 'art-1');
    expect(references.map((reference) => reference.targetId)).toEqual(['rct-1', 'cpt-II', 'art-5', 'anx-I']);
    expect(references.every((reference) => reference.scope === 'internal' && reference.externalAct === null)).toBe(
      true,
    );
  });

  it('keeps a range that covers the citing unit, and moves its target past it when the range starts there', () => {
    expect(unitReferences({ document: english, graph }, 'art-10')).toEqual([
      { label: 'Articles 8 to 12', scope: 'internal', targetId: 'art-8', externalAct: null, externalActUrl: null },
    ]);
    expect(unitReferences({ document: english, graph }, 'art-15')).toEqual([
      { label: 'Articles 15 to 17', scope: 'internal', targetId: 'art-16', externalAct: null, externalActUrl: null },
    ]);
  });

  it('prints only the start of a range whose end is not in the document, as the graph counts it', () => {
    expect(labels(unitReferences({ document: english, graph }, 'art-16'))).toEqual(['Article 18']);
    expect(graph.incoming['art-18']).toEqual(['art-16']);
  });

  it('keeps the act of external references, ranges included, after the internal ones', () => {
    expect(unitReferences({ document: english, graph }, 'art-17')).toEqual([
      { label: 'Article 9', scope: 'internal', targetId: 'art-9', externalAct: null, externalActUrl: null },
      {
        label: 'Articles 10 to 14 of Directive 2013/36/EU',
        scope: 'external',
        targetId: null,
        externalAct: 'Directive 2013/36/EU',
        externalActUrl: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32013L0036#art_10',
      },
      {
        label: 'Article 3 of Regulation (EU) 2016/679',
        scope: 'external',
        targetId: null,
        externalAct: 'Regulation (EU) 2016/679',
        externalActUrl: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679#art_3',
      },
    ]);
    // An external range is not a range of this document.
    expect(graph.incoming['art-12']).not.toContain('art-17');
  });

  it('prints a range of chapters and a recital', () => {
    expect(labels(unitReferences({ document: english, graph }, 'art-18'))).toEqual(['Recital 4', 'Chapters II to III']);
  });

  it('covers exactly what the incoming side of the graph counts, for every unit', () => {
    expectOutgoingMatchesIncoming(english, graph);
  });

  it('writes the range in the CSV references cell', () => {
    const csv = toCsv({ document: english, graph, unitIds: ['art-1'], locale: 'en' }, { bom: false });
    expect(csv).toContain('"Recitals 1 to 3; Chapter II; Articles 5 to 14; Annexes I to III"');
  });

  it('writes French ranges with "à" and the French words', () => {
    const french = sample('fr', {
      1: 'Les considérants 1 à 3, les articles 5 à 14 et les annexes I à III s’appliquent.',
      2: 'Les articles 28 à 30 de la directive 2013/36/UE et les articles 10 à 14 des règlements (UE) no 1093/2010.',
    });
    const frenchGraph = buildRefGraph(french);
    expect(labels(unitReferences({ document: french, graph: frenchGraph }, 'art-1'))).toEqual([
      'Considérants 1 à 3',
      'Articles 5 à 14',
      'Annexes I à III',
    ]);
    expect(labels(unitReferences({ document: french, graph: frenchGraph }, 'art-2'))).toEqual([
      'Articles 28 à 30 de la directive 2013/36/UE',
      'Articles 10 à 14 des règlements (UE) no 1093/2010',
    ]);
    expectOutgoingMatchesIncoming(french, frenchGraph);
  });

  it('writes German ranges with "bis" (German text is not scanned yet: the graph is given)', () => {
    const german = sample('de', {});
    const range: DetectedReference[] = [
      {
        raw: 'Artikel 5',
        start: 0,
        end: 9,
        kind: 'article',
        article: '5',
        rangeTo: '14',
        scope: 'internal',
        targetId: 'art-5',
      },
      { raw: '14', start: 13, end: 15, kind: 'article', article: '14', scope: 'internal', targetId: 'art-14' },
      {
        raw: 'Anhänge I',
        start: 20,
        end: 29,
        kind: 'annex',
        number: 'I',
        rangeTo: 'II',
        scope: 'internal',
        targetId: 'anx-I',
      },
      { raw: 'II', start: 33, end: 35, kind: 'annex', number: 'II', scope: 'internal', targetId: 'anx-II' },
      {
        raw: 'Artikel 10',
        start: 40,
        end: 50,
        kind: 'article',
        article: '10',
        rangeTo: '12',
        scope: 'external',
        externalAct: 'Richtlinie 2013/36/EU',
      },
      {
        raw: '12',
        start: 54,
        end: 56,
        kind: 'article',
        article: '12',
        scope: 'external',
        externalAct: 'Richtlinie 2013/36/EU',
      },
    ];
    const germanGraph: RefGraph = { outgoing: { 'art-1': range }, incoming: {} };
    expect(labels(unitReferences({ document: german, graph: germanGraph }, 'art-1'))).toEqual([
      'Artikel 5 bis 14',
      'Anhänge I bis II',
      'Artikel 10 bis 12 der Richtlinie 2013/36/EU',
    ]);
  });

  it('prints a resolved range as a range even when its closing reference is not right after it', () => {
    const document = sample('en', {});
    const graphWithGap: RefGraph = {
      outgoing: {
        'art-1': [
          {
            raw: 'Articles 5',
            start: 0,
            end: 10,
            kind: 'article',
            article: '5',
            rangeTo: '7',
            scope: 'internal',
            targetId: 'art-5',
          } as DetectedReference,
          { raw: 'Annex II', start: 20, end: 28, kind: 'annex', number: 'II', scope: 'internal', targetId: 'anx-II' },
        ],
      },
      incoming: {},
    };
    expect(labels(unitReferences({ document, graph: graphWithGap }, 'art-1'))).toEqual(['Articles 5 to 7', 'Annex II']);
  });
});

describe('ranges of guideline units', () => {
  it('expands "paragraphs 25 to 27" when the units are numbered paragraphs', () => {
    const paragraphs: Article[] = ['24', '25', '26', '27', '28'].map((number) => ({
      id: `par-${number}`,
      kind: 'paragraph',
      number,
      label: `Paragraph ${number}`,
      path: [],
      paragraphs: [],
      text: number === '28' ? 'Institutions should apply paragraphs 25 to 27.' : '',
    }));
    const document = emptyDocument({
      source: 'eba',
      url: 'https://www.eba.europa.eu/guidelines',
      language: 'en',
      pageKind: 'legal-text',
      articles: paragraphs,
    });
    const graph = buildRefGraph(document);
    expect(graph.incoming['par-26']).toEqual(['par-28']);
    expect(unitReferences({ document, graph }, 'par-28')).toEqual([
      { label: 'Paragraphs 25 to 27', scope: 'internal', targetId: 'par-25', externalAct: null, externalActUrl: null },
    ]);
    expectOutgoingMatchesIncoming(document, graph);
  });

  it('expands "sections 3 to 5" when the units are sections', () => {
    const sections: Article[] = ['2', '3', '4', '5', '6'].map((number) => ({
      id: `sec-${number}`,
      kind: 'section',
      number,
      label: `Section ${number}`,
      path: [],
      paragraphs: [],
      text: number === '6' ? 'The requirements of sections 3 to 5 apply.' : '',
    }));
    const document = emptyDocument({
      source: 'bis',
      url: 'https://www.bis.org/standard',
      language: 'en',
      pageKind: 'legal-text',
      articles: sections,
    });
    const graph = buildRefGraph(document);
    expect(graph.incoming['sec-4']).toEqual(['sec-6']);
    expect(labels(unitReferences({ document, graph }, 'sec-6'))).toEqual(['Sections 3 to 5']);
    expectOutgoingMatchesIncoming(document, graph);
  });

  it('keeps a relative range of paragraphs inside an article out of the list (it points at the article itself)', () => {
    const document = sample('en', { 3: 'Paragraphs 1 to 4 shall apply.' });
    const graph = buildRefGraph(document);
    expect(unitReferences({ document, graph }, 'art-3')).toEqual([]);
  });
});

describe('DORA, real text', () => {
  const load = (language: 'en' | 'fr'): RegDocument => {
    const html = readFileSync(resolve(FIXTURES, `dora-32022r2554-${language}-standalone.html`), 'utf8');
    const dom = new DOMParser().parseFromString(html, 'text/html');
    return eurlexAdapter.parseDocument(dom, {
      url: `https://eur-lex.europa.eu/legal-content/${language.toUpperCase()}/TXT/HTML/?uri=CELEX:32022R2554`,
    });
  };
  const documents = { en: load('en'), fr: load('fr') };
  const graphs = { en: buildRefGraph(documents.en), fr: buildRefGraph(documents.fr) };

  it('prints "Articles 5 to 15" in Article 16 and "Articles 47 to 54" in Article 49', () => {
    const en = (id: string) => labels(unitReferences({ document: documents.en, graph: graphs.en }, id));
    const fr = (id: string) => labels(unitReferences({ document: documents.fr, graph: graphs.fr }, id));
    expect(en('art-16')).toContain('Articles 5 to 15');
    expect(fr('art-16')).toContain('Articles 5 à 15');
    expect(en('art-49')).toContain('Articles 47 to 54');
    expect(fr('art-49')).toContain('Articles 47 à 54');
  });

  it('keeps the act of the external range of the ESA founding regulations', () => {
    const references = unitReferences({ document: documents.en, graph: graphs.en }, 'art-15');
    const range = references.find((reference) => reference.label.startsWith('Articles 10 to 14'));
    expect(range).toEqual({
      label: 'Articles 10 to 14 of Regulations (EU) No 1093/2010, (EU) No 1094/2010 and (EU) No 1095/2010',
      scope: 'external',
      targetId: null,
      externalAct: 'Regulations (EU) No 1093/2010, (EU) No 1094/2010 and (EU) No 1095/2010',
      // Three acts: one address would leave two of them out.
      externalActUrl: null,
    });
    const french = unitReferences({ document: documents.fr, graph: graphs.fr }, 'art-15');
    expect(labels(french)).toContain(
      'Articles 10 à 14 des règlements (UE) nº 1093/2010, (UE) nº 1094/2010 et (UE) nº 1095/2010',
    );
  });

  it('never lists a unit as citing itself', () => {
    for (const language of ['en', 'fr'] as const) {
      for (const article of documents[language].articles) {
        const references = unitReferences({ document: documents[language], graph: graphs[language] }, article.id);
        expect(
          references.some((reference) => reference.targetId === article.id),
          article.id,
        ).toBe(false);
      }
    }
  });

  it('covers exactly what the incoming side of the graph counts, in both languages', () => {
    expectOutgoingMatchesIncoming(documents.en, graphs.en);
    expectOutgoingMatchesIncoming(documents.fr, graphs.fr);
  });
});

describe('ranges of points and paragraphs inside one unit', () => {
  it('prints "points (a) to (d)" as one reference, not its two ends', () => {
    const document = sample('en', { 3: 'Article 2(1), points (a) to (d), shall apply to the entities in Article 5.' });
    const graph = buildRefGraph(document);
    expect(unitReferences({ document, graph }, 'art-3')).toEqual([
      {
        label: 'Article 2(1), points (a) to (d)',
        scope: 'internal',
        targetId: 'art-2',
        externalAct: null,
        externalActUrl: null,
      },
      { label: 'Article 5', scope: 'internal', targetId: 'art-5', externalAct: null, externalActUrl: null },
    ]);
    expect(toCsv({ document, graph, unitIds: ['art-3'], locale: 'en' })).toContain(
      'Article 2(1), points (a) to (d); Article 5',
    );
  });

  it('prints the French form, and a range of paragraphs', () => {
    const document = sample('fr', { 3: 'L’article 2, paragraphe 1, points a) à d), s’applique.' });
    const graph = buildRefGraph(document);
    expect(labels(unitReferences({ document, graph }, 'art-3'))).toEqual(['Article 2(1), points a) à d)']);

    const english = sample('en', { 4: 'Paragraphs 1 to 3 of Article 7 shall apply.' });
    expect(labels(unitReferences({ document: english, graph: buildRefGraph(english) }, 'art-4'))).toEqual([
      'Article 7, paragraphs 1 to 3',
    ]);
  });

  it('keeps the act of an external range of points', () => {
    const document = sample('en', { 3: 'Article 2(5), points (4) to (23), of Directive 2013/36/EU applies.' });
    const references = unitReferences({ document, graph: buildRefGraph(document) }, 'art-3');
    expect(references).toEqual([
      {
        label: 'Article 2(5), points (4) to (23) of Directive 2013/36/EU',
        scope: 'external',
        targetId: null,
        externalAct: 'Directive 2013/36/EU',
        externalActUrl: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32013L0036#art_2',
      },
    ]);
  });

  it('leaves a range of points of the citing unit out, like any self citation', () => {
    const document = sample('en', { 3: 'Article 3(1), points (a) to (c), apply.' });
    expect(unitReferences({ document, graph: buildRefGraph(document) }, 'art-3')).toEqual([]);
  });

  it('prints the point ranges of DORA Articles 1, 2 and 26 as ranges (EN and FR)', () => {
    const html = (language: 'en' | 'fr') =>
      readFileSync(resolve(FIXTURES, `dora-32022r2554-${language}-standalone.html`), 'utf8');
    const parse = (language: 'en' | 'fr') =>
      eurlexAdapter.parseDocument(new DOMParser().parseFromString(html(language), 'text/html'), {
        url: `https://eur-lex.europa.eu/legal-content/${language.toUpperCase()}/TXT/HTML/?uri=CELEX:32022R2554`,
      });
    const en = parse('en');
    const graph = buildRefGraph(en);
    const of = (id: string) => labels(unitReferences({ document: en, graph }, id));
    expect(of('art-1')).toContain('Article 2(1), points (a) to (d)');
    expect(of('art-1')).not.toContain('Article 2(1)(d)');
    expect(of('art-26')).toContain('Article 27(1), points (a) to (e)');
    expect(of('art-26')).not.toContain('Article 27(1)(e)');
    expect(of('art-2').some((label) => label.startsWith('Article 2(5), points (4) to (23)'))).toBe(true);
    expectOutgoingMatchesIncoming(en, graph);

    const fr = parse('fr');
    const frGraph = buildRefGraph(fr);
    expect(labels(unitReferences({ document: fr, graph: frGraph }, 'art-1'))).toContain('Article 2(1), points a) à d)');
    expectOutgoingMatchesIncoming(fr, frGraph);
  });
});

describe('numbered points of a circular', () => {
  function point(id: string, number: string, text: string, part = 'prt-I'): Article {
    return { id, kind: 'paragraph', number, label: `Point ${number}`, path: [part], paragraphs: [{ text }], text };
  }
  /** Parts I and II both start at point 1, as in Circular CSSF 12/552. */
  function circular(text: string, language = 'en'): RegDocument {
    const part = (roman: string, last: number) =>
      Array.from({ length: last }, (_, i) =>
        point(`prt-${roman}.pt-${i + 1}`, String(i + 1), roman === 'II' && i === 0 ? text : 'Text.', `prt-${roman}`),
      );
    const articles = [...part('I', 12), ...part('II', 8)];
    return emptyDocument({
      source: 'cssf',
      url: 'https://www.cssf.lu/a.pdf',
      language,
      pageKind: 'legal-text',
      articles,
    });
  }
  const cited = (document: RegDocument) =>
    unitReferences({ document, graph: buildRefGraph(document) }, 'prt-II.pt-1').map((r) => [r.label, r.targetId]);

  it('links "point 5" to that point, not to the one being read', () => {
    expect(cited(circular('See point 5.'))).toEqual([['Point 5', 'prt-II.pt-5']]);
    expect(cited(circular('Voir le point 5.', 'fr'))).toEqual([['Point 5', 'prt-II.pt-5']]);
    expect(cited(circular('See paragraph 5.'))).toEqual([['Point 5', 'prt-II.pt-5']]);
    expect(cited(circular('See paragraph 5(a).'))).toEqual([['Point 5, point (a)', 'prt-II.pt-5']]);
  });

  it('looks in the Part being read first, then in the others', () => {
    expect(cited(circular('See point 11.'))).toEqual([['Point 11', 'prt-I.pt-11']]);
    expect(cited(circular('See point 50.'))).toEqual([]);
  });

  it('leaves "point (a)" inside the point being read, and "point 3 of Article 5" out', () => {
    expect(cited(circular('See point (a) and point 3 of Article 5.'))).toEqual([]);
  });

  it('counts a range of points for each of them', () => {
    const document = circular('See points 3 to 5.');
    expect(cited(document)).toEqual([['Points 3 to 5', 'prt-II.pt-3']]);
    const { incoming } = buildRefGraph(document);
    expect(Object.keys(incoming)).toEqual(['prt-II.pt-3', 'prt-II.pt-4', 'prt-II.pt-5']);
  });
});

describe('points of another act, in a circular (sentences of Circular CSSF 22/806)', () => {
  const unit = (number: number, text = 'Text.'): Article => {
    const label = `Point ${number}`;
    return {
      ...{ id: `pt-${number}`, kind: 'paragraph', number: String(number), label, path: ['cpt-2'], text },
      paragraphs: [{ text }],
    };
  };
  const chapter = (number: string) => {
    const label = `Chapter ${number}`;
    return { ...({ id: `cpt-${number}`, kind: 'chapter', number, label } as const), children: [], articleIds: [] };
  };
  function references(text: string, language: string) {
    const document = emptyDocument({
      ...{ source: 'cssf', url: 'https://www.cssf.lu/a.pdf', language, pageKind: 'legal-text' },
      outline: [chapter('2'), chapter('16')],
      articles: [unit(1, text), ...Array.from({ length: 12 }, (_, at) => unit(at + 2))],
      annexes: [{ id: 'anx', number: '', label: 'Annex', text: 'List of implemented Guidelines.' }],
    });
    return unitReferences({ document, graph: buildRefGraph(document) }, 'pt-1').map((r) => [r.label, r.targetId]);
  }

  it('reads "point 8 of Annex of the LPS" as a point of the law', () => {
    expect(
      references('Institutions that only provide the service in point 8 of Annex of the LPS are not included.', 'en'),
    ).toEqual([['point 8 of Annex of the LPS', null]]);
    expect(
      references(
        'Les établissements qui fournissent uniquement le service visé au point 8 de l’annexe de la LSP.',
        'fr',
      ),
    ).toEqual([['point 8 de l’annexe de la LSP', null]]);
  });

  it('gives both articles of a French enumeration to their law, each with its paragraph', () => {
    expect(
      references(
        'Conformément aux articles 36-2 et 37-1, paragraphe 5, de la LSF, et aux articles 11, paragraphe 4, et 24-7, ' +
          'paragraphe 4, de la LSP, le cas échéant.',
        'fr',
      ),
    ).toEqual([
      ['Article 36-2 de la LSF', null],
      ['Article 37-1(5) de la LSF', null],
      ['Article 11(4) de la LSP', null],
      ['Article 24-7(4) de la LSP', null],
    ]);
    expect(references('Voir les articles 11, paragraphe 4, et 24, paragraphe 5, de la LSP.', 'fr')).toEqual([
      ['Article 11(4) de la LSP', null],
      ['Article 24(5) de la LSP', null],
    ]);
  });

  it('reads an English enumeration where each article comes with its own law', () => {
    const text = 'In accordance with Articles 36-2 LFS, 37-1(5) LFS, 11(4) LPS and 24-7(4) LPS, where applicable.';
    expect(references(text, 'en').map(([label]) => label)).toEqual([
      'Article 36-2 of the LFS',
      'Article 37-1(5) of the LFS',
      'Article 11(4) of the LPS',
      'Article 24-7(4) of the LPS',
    ]);
    expect(references('Articles 5 LFS and 12 months later, point 4 applies.', 'en')).toEqual([
      ['Point 4', 'pt-4'],
      ['Article 5 of the LFS', null],
    ]);
  });

  it('keeps the full name of a Luxembourg law, which is not the directive', () => {
    expect(references('Companies under Chapter 16 of the UCITS Law and Article 61(1) BRRD Law.', 'en')).toEqual([
      ['Chapter 16 of the UCITS Law', null],
      ['Article 61(1) of the BRRD Law', null],
    ]);
    expect(references('En vertu du chapitre 16 de la Loi OPCVM et de l’article 66 de la Loi BRRD.', 'fr')).toEqual([
      ['Chapitre 16 de la Loi OPCVM', null],
      ['Article 66 de la Loi BRRD', null],
    ]);
    expect(references('Article 41(2a) LFS or Article 30(2a) LPS, where applicable.', 'en')).toEqual([
      ['Article 41(2a) of the LFS', null],
      ['Article 30(2a) of the LPS', null],
    ]);
    expect(references('Article 2 of the BRRD applies.', 'en')).toEqual([['Article 2 of BRRD', null]]);
  });

  it('reads the Part and the paragraph "2bis" printed before the law', () => {
    expect(references('In line with the requirements of Chapter 2 of Part IV of the LFS.', 'en')).toEqual([
      ['Chapter 2 of the LFS', null],
    ]);
    expect(references('Conformément à l’article 41, paragraphe 2bis, de la LSF.', 'fr')).toEqual([
      ['Article 41(2bis) de la LSF', null],
    ]);
  });

  it('links nothing to an abbreviation it does not know, and still links what belongs to the circular', () => {
    expect(references('See point 4 of the XYZ and Chapter 2 of the GHI Guidelines.', 'en').map(([, id]) => id)).toEqual(
      [null, null],
    );
    expect(references('See point 4, Chapter 2 and points 5 to 7 of this circular.', 'en').map(([, id]) => id)).toEqual([
      'pt-4',
      'pt-5',
      'cpt-2',
    ]);
    expect(references('Voir le point 4 et l’annexe.', 'fr').map(([, id]) => id)).toEqual(['pt-4', 'anx']);
  });
});

describe('sub-sections and sub-chapters of a circular', () => {
  const node = (id: string, kind: OutlineNode['kind'], label: string, number: string, children: OutlineNode[] = []) => {
    return { id, kind, label, number, children, articleIds: [] } satisfies OutlineNode;
  };
  function targets(text: string, language = 'en') {
    const document = emptyDocument({
      ...{ source: 'cssf', url: 'https://www.cssf.lu/a.pdf', language, pageKind: 'legal-text' },
      outline: [
        node('sct-1', 'section', 'Section 1', '1'),
        node('cpt-4', 'chapter', 'Chapter 4', '4', [
          node('cpt-4.hdg-4-3', 'heading', 'Sub-chapter 4.3', '4.3', [
            node('cpt-4.sct-4-3-2', 'section', 'Section 4.3.2', '4.3.2', [
              node('cpt-4.sbs-4-3-2-3', 'subsection', 'Sub-section 4.3.2.3', '4.3.2.3'),
            ]),
          ]),
        ]),
      ],
      articles: [
        { id: 'pt-1', kind: 'paragraph', number: '1', label: 'Point 1', path: [], paragraphs: [{ text }], text },
      ],
    });
    return (buildRefGraph(document).outgoing['pt-1'] ?? []).map((reference) => [reference.raw, reference.targetId]);
  }

  it('links "sub-section 4.3.2.3" and "sub-chapter 4.3", in English and French (Circular CSSF 22/806)', () => {
    expect(targets('See section 4.3.2 and sub-section 4.3.2.3, respectively.')).toEqual([
      ['section 4.3.2', 'cpt-4.sct-4-3-2'],
      ['sub-section 4.3.2.3', 'cpt-4.sbs-4-3-2-3'],
    ]);
    expect(targets('The principles set out in sub-chapter 4.3 apply.')).toEqual([['sub-chapter 4.3', 'cpt-4.hdg-4-3']]);
    expect(targets('Voir la sous-section 4.3.2.3 et le sous-chapitre 4.3.', 'fr')).toEqual([
      ['sous-section 4.3.2.3', 'cpt-4.sbs-4-3-2-3'],
      ['sous-chapitre 4.3', 'cpt-4.hdg-4-3'],
    ]);
  });

  it('finds a dotted section under the name it has in the outline', () => {
    expect(targets('In accordance with Section 4.3.2.3.')).toEqual([['Section 4.3.2.3', 'cpt-4.sbs-4-3-2-3']]);
  });

  it('never reads "Sub-section 1" of a regulation as Section 1', () => {
    expect(targets('In accordance with Sub-section 1.')).toEqual([]);
    expect(targets('Conformément à la sous-section 1.', 'fr')).toEqual([]);
  });

  it('keeps a sub-section of another act out', () => {
    expect(targets('See sub-section 4.3.2.3 of Circular CSSF 12/552.').map(([, id]) => id)).toEqual([undefined]);
  });
});
