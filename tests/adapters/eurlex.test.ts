import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERF_TEST, describeMeasurement, expectWithin, measure } from '../helpers/perf';
import {
  EURLEX_SHORT_TITLES,
  baseCelex,
  celexFromEli,
  celexFromUrl,
  docTypeFromCelex,
  eurlexAdapter,
  parseCelex,
  shortTitleForCelex,
  tidyLines,
} from '@/adapters/eurlex';
import { findOutlineNode, type OutlineKind, type OutlineNode, type RegDocument } from '@/core/model';

const FIXTURES = resolve(__dirname, '../fixtures/eurlex');

/** Subset of expected-counts.json (ground truth computed with jsdom when the fixtures were fetched). */
interface Expected {
  documentLanguage: string | null;
  mainTitleParts: string[];
  articles: number;
  firstArticle: { num: string; heading?: string } | null;
  lastArticle: { num: string; heading?: string } | null;
  numberedParagraphs: number;
  articlesWithoutNumberedParagraphs: number;
  recitals: number;
  titles: number;
  chapters: number;
  sections: number;
  annexes: number;
  titleIds: string[];
  chapterIds: string[];
  sectionIds: string[];
  divisionsWithoutTitle: string[];
  annexHeadings: string[];
  articlesPerParentDivision?: Record<string, number>;
}

const manifest = JSON.parse(readFileSync(resolve(FIXTURES, 'manifest.json'), 'utf8')) as {
  file: string;
  url: string;
}[];
const expectedCounts = (
  JSON.parse(readFileSync(resolve(FIXTURES, 'expected-counts.json'), 'utf8')) as { fixtures: Record<string, Expected> }
).fixtures;

const DORA_FULL = 'dora-32022r2554-en-full-page.html';
const DORA_EN = 'dora-32022r2554-en-standalone.html';
const DORA_FR = 'dora-32022r2554-fr-standalone.html';
const NIS2 = 'nis2-32022l2555-en-standalone.html';
const GDPR_OJ = 'gdpr-32016r0679-en-standalone.html';
const GDPR_CONSOLIDATED = 'gdpr-02016r0679-20160504-en-consolidated-full-page.html';
const MIFID2 = 'mifid2-02014l0065-20260606-en-consolidated-standalone.html';
const RTS = 'dora-rts-32024r1774-en-standalone.html';
const EMD2 = 'emd2-32009l0110-en-standalone.html';
const EMD2_RAW = 'emd2-32009l0110-en-standalone-raw-server-html.html';
const LEGACY = 'sfd-31998l0026-en-standalone-legacy-format.html';
const BILINGUAL = 'dora-amending-directive-32022l2556-en-fr-bilingual.html';

/** Every fixture that carries structured legal text. */
const LEGAL_TEXTS = [
  DORA_FULL,
  DORA_EN,
  DORA_FR,
  NIS2,
  GDPR_OJ,
  GDPR_CONSOLIDATED,
  MIFID2,
  RTS,
  EMD2,
  EMD2_RAW,
  LEGACY,
];

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function fixtureUrl(name: string): string {
  const url = manifest.find((entry) => entry.file === name)?.url;
  if (!url) throw new Error(`${name} is missing from manifest.json`);
  return url;
}

interface Loaded {
  dom: Document;
  doc: RegDocument;
  sink: Map<string, Element>;
}

const cache = new Map<string, Loaded>();

/** Parses a fixture once, at its real URL, with a sink. */
function load(name: string): Loaded {
  let loaded = cache.get(name);
  if (!loaded) {
    const dom = parseHtml(readFileSync(resolve(FIXTURES, name), 'utf8'));
    const sink = new Map<string, Element>();
    loaded = { dom, sink, doc: eurlexAdapter.parseDocument(dom, { url: fixtureUrl(name), sink }) };
    cache.set(name, loaded);
  }
  return loaded;
}

function expected(name: string): Expected {
  const entry = expectedCounts[name];
  if (!entry) throw new Error(`${name} is missing from expected-counts.json`);
  return entry;
}

function flatten(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

function idsOfKind(doc: RegDocument, kind: OutlineKind): string[] {
  return flatten(doc.outline)
    .filter((node) => node.kind === kind)
    .map((node) => node.id);
}

function numberedParagraphs(doc: RegDocument): number {
  return doc.articles.reduce(
    (sum, unit) => sum + unit.paragraphs.filter((item) => item.number !== undefined).length,
    0,
  );
}

/** ELI id of the page to the id convention of the model: "tis_II.cpt_I.sct_3" gives "tis-II.cpt-I.sct-3". */
function nodeId(eliId: string): string {
  return eliId.replace(/_/g, '-');
}

function article(doc: RegDocument, id: string): RegDocument['articles'][number] {
  const unit = doc.articles.find((item) => item.id === id);
  if (!unit) throw new Error(`${id} not found`);
  return unit;
}

describe('eurlexAdapter.matches', () => {
  it.each([
    'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2554',
    'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32022R2554&qid=1700000000000',
    'https://eur-lex.europa.eu/legal-content/fr/TXT/?uri=celex:32022R2554',
    'https://eur-lex.europa.eu/legal-content/EN/ALL/?uri=CELEX:32014L0065',
    'https://eur-lex.europa.eu/legal-content/EN/AUTO/?uri=CELEX:02022R2554-20221227',
    'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554',
    'https://eur-lex.europa.eu/legal-content/EN-FR/TXT/?uri=CELEX:32022L2556',
    'https://eur-lex.europa.eu/legal-content/EN-FR-DE/TXT/?uri=CELEX:32022L2556',
    'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
    'https://eur-lex.europa.eu/eli/reg/2022/2554/oj/fra',
    'https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng',
    'https://eur-lex.europa.eu/eli/dir/2014/65/2026-06-06/eng',
  ])('accepts %s', (url) => {
    expect(eurlexAdapter.matches(new URL(url))).toBe(true);
  });

  it.each([
    // PDF versions
    'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32022R2554',
    'https://eur-lex.europa.eu/eli/reg/2022/2554/oj/eng/pdf',
    // listings and site pages
    'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=OJ:L:2022:333:TOC',
    'https://eur-lex.europa.eu/homepage.html',
    'https://eur-lex.europa.eu/search.html?scope=EURLEX&text=dora',
    'https://eur-lex.europa.eu/oj/direct-access.html',
    'https://eur-lex.europa.eu/browse/directories/legislation.html',
    'https://eur-lex.europa.eu/content/help.html',
    // tabs that never carry the text
    'https://eur-lex.europa.eu/legal-content/EN/HIS/?uri=CELEX:32022R2554',
    'https://eur-lex.europa.eu/legal-content/EN/NIM/?uri=CELEX:32022L2555',
    'https://eur-lex.europa.eu/legal-content/EN/LSU/?uri=CELEX:32022R2554',
    // other hosts
    'https://www.cssf.lu/en/Document/circular-cssf-20-750/',
    'https://www.eba.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2554',
    'https://eur-lex.europa.eu.example.org/legal-content/EN/TXT/?uri=CELEX:32022R2554',
  ])('rejects %s', (url) => {
    expect(eurlexAdapter.matches(new URL(url))).toBe(false);
  });

  it('declares the single host it serves', () => {
    expect(eurlexAdapter.id).toBe('eurlex');
    expect(eurlexAdapter.hosts).toEqual(['eur-lex.europa.eu']);
  });
});

describe('identifiers', () => {
  it('splits CELEX numbers', () => {
    expect(parseCelex('32022R2554')).toEqual({
      celex: '32022R2554',
      sector: '3',
      year: '2022',
      type: 'R',
      number: '2554',
    });
    expect(parseCelex('celex:02014l0065-20260606')).toMatchObject({
      celex: '02014L0065-20260606',
      sector: '0',
      date: '20260606',
    });
    expect(parseCelex('32014L0065R(01)')).toMatchObject({ type: 'L', corrigendum: 'R(01)' });
    expect(parseCelex('OJ:L:2022:333:TOC')).toBeUndefined();
    expect(parseCelex(null)).toBeUndefined();
  });

  it('reads the CELEX from the uri parameter, percent-encoded or not, in any case', () => {
    expect(celexFromUrl(new URL('https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2554'))).toBe(
      '32022R2554',
    );
    expect(
      celexFromUrl(new URL('https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32022R2554&from=EN')),
    ).toBe('32022R2554');
    expect(celexFromUrl(new URL('https://eur-lex.europa.eu/legal-content/EN/AUTO/?uri=celex:32016l1034'))).toBe(
      '32016L1034',
    );
    expect(
      celexFromUrl(new URL('https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=OJ:L:2022:333:TOC')),
    ).toBeUndefined();
    expect(celexFromUrl(new URL('https://eur-lex.europa.eu/eli/reg/2022/2554/oj'))).toBeUndefined();
  });

  it('rebuilds the CELEX from an ELI path', () => {
    expect(celexFromEli('/eli/reg/2022/2554/oj')).toBe('32022R2554');
    expect(celexFromEli('/eli/reg/2022/2554/oj/fra')).toBe('32022R2554');
    expect(celexFromEli('/eli/reg_del/2024/1774/oj/eng')).toBe('32024R1774');
    expect(celexFromEli('/eli/dir/2014/65/oj')).toBe('32014L0065');
    expect(celexFromEli('/eli/dir/2014/65/2026-06-06/eng')).toBe('02014L0065-20260606');
    expect(celexFromEli('/eli/dec_impl/2018/1993/oj')).toBe('32018D1993');
    expect(celexFromEli('/legal-content/EN/TXT/')).toBeUndefined();
  });

  it('maps consolidated versions and corrigenda to the basic act', () => {
    expect(baseCelex('02014L0065-20260606')).toBe('32014L0065');
    expect(baseCelex('32014L0065R(01)')).toBe('32014L0065');
    expect(baseCelex('32022R2554')).toBe('32022R2554');
    expect(shortTitleForCelex('02014L0065-20260606')).toBe('MiFID II');
    expect(shortTitleForCelex('31998L0026')).toBeUndefined();
  });

  it('derives the document type from the CELEX type letter', () => {
    expect(docTypeFromCelex('32022R2554')).toBe('regulation');
    expect(docTypeFromCelex('02014L0065-20260606')).toBe('directive');
    expect(docTypeFromCelex('32018D1993')).toBe('decision');
    expect(docTypeFromCelex('32003H0361')).toBe('other');
    expect(docTypeFromCelex('62019CJ0311')).toBe('other');
    expect(docTypeFromCelex('not a celex')).toBeUndefined();
  });

  it('knows the acts a compliance officer reads every week', () => {
    expect(EURLEX_SHORT_TITLES).toMatchObject({
      '32022R2554': 'DORA',
      '32022L2555': 'NIS2',
      '32016R0679': 'GDPR',
      '32014L0065': 'MiFID II',
      '32014R0600': 'MiFIR',
      '32013R0575': 'CRR',
      '32013L0036': 'CRD IV',
      '32023R1114': 'MiCA',
      '32024R1689': 'AI Act',
      '32015L2366': 'PSD2',
      '32024R1774': 'DORA RTS on ICT risk management',
    });
    expect(Object.keys(EURLEX_SHORT_TITLES)).toHaveLength(19);
    for (const celex of Object.keys(EURLEX_SHORT_TITLES)) expect(parseCelex(celex)?.sector).toBe('3');
  });
});

describe('tidyLines', () => {
  it('joins a label alone on its line with the text that follows, quoted labels included', () => {
    expect(
      tidyLines(['(a)', 'first point;', '\u2018(c)', 'quoted point;\u2019', '\u00ab a)', 'point cit\u00e9;']),
    ).toEqual(['(a) first point;', '\u2018(c) quoted point;\u2019', '\u00ab a) point cit\u00e9;']);
    expect(tidyLines(['(xxviia)', 'long roman numeral', '\u2014', 'dash item'])).toEqual([
      '(xxviia) long roman numeral',
      '\u2014 dash item',
    ]);
  });

  it('removes amendment markers, deleted runs, emptied parentheses and spaces left before punctuation', () => {
    expect(tidyLines(['Before \u25baM3 \u00a0 3 March 2020 \u00a0\u25c4  the Commission shall'])).toEqual([
      'Before 3 March 2020 the Commission shall',
    ]);
    expect(
      tidyLines(['Until \u25baM3 3 January 2021 \u25c4 :', '\u25bcM6 \u2014\u2014\u2014\u2014\u2014', '\u25bcB']),
    ).toEqual(['Until 3 January 2021:']);
    expect(tidyLines(['Regulation (EU) No 909/2014 ( ) ; and', 'of the Council \ue000, which'])).toEqual([
      'Regulation (EU) No 909/2014; and',
      'of the Council, which',
    ]);
  });
});

describe('ground truth of every legal text fixture', () => {
  it.each(LEGAL_TEXTS)('%s: counts, first and last article, title, language', (name) => {
    const { doc } = load(name);
    const truth = expected(name);

    expect(doc.pageKind).toBe('legal-text');
    expect(doc.source).toBe('eurlex');
    expect(doc.articles).toHaveLength(truth.articles);
    expect(numberedParagraphs(doc)).toBe(truth.numberedParagraphs);
    expect(doc.recitals).toHaveLength(truth.recitals);
    expect(doc.annexes).toHaveLength(truth.annexes);
    expect(idsOfKind(doc, 'part')).toHaveLength(0);
    expect(idsOfKind(doc, 'title')).toHaveLength(truth.titles);
    expect(idsOfKind(doc, 'chapter')).toHaveLength(truth.chapters);
    expect(idsOfKind(doc, 'section')).toHaveLength(truth.sections);
    expect(doc.language).toBe(truth.documentLanguage?.toLowerCase());

    const first = doc.articles[0];
    const last = doc.articles[doc.articles.length - 1];
    expect(first?.label).toBe(truth.firstArticle?.num);
    expect(first?.title).toBe(truth.firstArticle?.heading);
    expect(last?.label).toBe(truth.lastArticle?.num);
    expect(last?.title).toBe(truth.lastArticle?.heading);

    // The title is made of every part but the "(Text with EEA relevance)" one.
    const parts = truth.mainTitleParts.filter((part) => !/\bEEA\b|\bEEE\b/.test(part));
    expect(parts.length).toBeGreaterThanOrEqual(3);
    expect(doc.title).toBe(parts.join(' '));
    expect(doc.title).not.toMatch(/EEA relevance|pour l\u2019EEE/);
  });

  // The legacy fixture has no ELI ids: its divisions are asserted in its own describe block.
  it.each(LEGAL_TEXTS.filter((name) => name !== LEGACY))(
    '%s: division ids, titles and article distribution',
    (name) => {
      const { doc } = load(name);
      const truth = expected(name);

      expect(idsOfKind(doc, 'title')).toEqual(truth.titleIds.map(nodeId));
      expect(idsOfKind(doc, 'chapter')).toEqual(truth.chapterIds.map(nodeId));
      expect(idsOfKind(doc, 'section')).toEqual(truth.sectionIds.map(nodeId));
      expect(doc.articles.filter((unit) => unit.paragraphs.every((item) => item.number === undefined))).toHaveLength(
        truth.articlesWithoutNumberedParagraphs,
      );

      const untitled = flatten(doc.outline)
        .filter((node) => node.kind !== 'heading' && node.title === undefined)
        .map((node) => node.id);
      expect(untitled).toEqual(truth.divisionsWithoutTitle.map(nodeId));

      for (const [eliId, count] of Object.entries(truth.articlesPerParentDivision ?? {})) {
        // Articles that sit directly under the enacting terms follow a bare heading in consolidated MiFID II.
        const id = eliId === 'enc_1' ? 'hdg-1' : nodeId(eliId);
        expect(findOutlineNode(doc.outline, id)?.articleIds, id).toHaveLength(count);
      }
    },
  );

  it.each(LEGAL_TEXTS)('%s: outline and units are consistent', (name) => {
    const { doc } = load(name);
    const nodes = flatten(doc.outline);

    const ids = [...doc.articles, ...doc.recitals, ...doc.annexes, ...nodes].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const unit of doc.articles) {
      expect(unit.id).toBe(`art-${unit.number.toLowerCase()}`);
      expect(unit.kind).toBe('article');
      expect(unit.text).toBe(unit.paragraphs.map((item) => item.text).join('\n\n'));
      expect(unit.paragraphs.length).toBeGreaterThan(0);
      const parent = unit.path[unit.path.length - 1];
      const siblings = parent ? findOutlineNode(doc.outline, parent)?.articleIds : doc.rootArticleIds;
      expect(siblings, unit.id).toContain(unit.id);
      // A path lists the ancestors from the root: each id extends the previous one.
      unit.path.forEach((id, index) => {
        if (index > 0) expect(id.startsWith(`${unit.path[index - 1] ?? ''}.`)).toBe(true);
      });
    }
    const listed = [...doc.rootArticleIds, ...nodes.flatMap((node) => node.articleIds)];
    expect(listed.sort()).toEqual(doc.articles.map((unit) => unit.id).sort());
  });

  it.each(LEGAL_TEXTS)('%s: text hygiene', (name) => {
    const { doc } = load(name);
    const nodes = flatten(doc.outline);
    const texts = [
      doc.title,
      ...doc.articles.flatMap((unit) => [unit.label, unit.title ?? '', unit.text]),
      ...doc.recitals.map((recital) => recital.text),
      ...doc.annexes.flatMap((annex) => [annex.label, annex.title ?? '', annex.text]),
      ...nodes.flatMap((node) => [node.label, node.title ?? '']),
    ];
    // NBSP and exotic spaces, tabs, double spaces, amendment arrows, the private use stand-in.
    const dirty = /[\u00a0\u2000-\u200b\u202f\t\u25ba\u25bc\u25c4\ue000]| {2}|undefined|\(\s*\)|\u2014{3}/;
    // A label that stayed alone on its line: "(a)", "1.", a quoted "(c)".
    const orphanLabel = /^[\u2018\u00ab]?\s?\(?[0-9a-z]{1,4}[.)]$/m;
    for (const text of texts) {
      expect(text).not.toMatch(dirty);
      expect(text).not.toMatch(orphanLabel);
      expect(text).toBe(text.trim());
      expect(text).not.toMatch(/\n[ \t]|[ \t]\n|\n{3}/);
    }
    for (const unit of doc.articles) {
      expect(unit.text, unit.id).not.toBe('');
      for (const item of unit.paragraphs) {
        expect(item.text, unit.id).not.toBe('');
        // The number lives in `number`, not in front of the text.
        if (item.number !== undefined) expect(item.text.startsWith(`${item.number}. `)).toBe(false);
      }
    }
    for (const recital of doc.recitals) expect(recital.text).not.toMatch(/^\(\d+\)/);
  });

  it.each(LEGAL_TEXTS)('%s: the sink holds the element of every unit', (name) => {
    const { doc, sink, dom } = load(name);
    const ids = [...doc.articles, ...doc.recitals, ...doc.annexes, ...flatten(doc.outline)].map((item) => item.id);
    for (const id of ids) expect(sink.get(id)?.ownerDocument, id).toBe(dom);

    const paragraphKeys = [...sink.keys()].filter((key) => /\.p[0-9a-z]+$/.test(key));
    expect(paragraphKeys).toHaveLength(numberedParagraphs(doc));
    expect(sink.size).toBe(ids.length + paragraphKeys.length);
  });
});

describe('DORA (OJ format, English)', () => {
  it('identifies the act', () => {
    const { doc } = load(DORA_EN);
    expect(doc).toMatchObject({
      id: '32022R2554',
      celex: '32022R2554',
      docType: 'regulation',
      shortTitle: 'DORA',
      language: 'en',
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554',
      notices: [],
    });
    expect(doc.consolidated).toBeUndefined();
    expect(
      doc.title.startsWith(
        'REGULATION (EU) 2022/2554 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL of 14 December 2022',
      ),
    ).toBe(true);
  });

  it('gives Article 1 its label, heading, path, native anchors and paragraphs', () => {
    const unit = article(load(DORA_EN).doc, 'art-1');
    expect(unit).toMatchObject({
      number: '1',
      label: 'Article 1',
      title: 'Subject matter',
      path: ['cpt-I'],
      anchor: 'art_1',
    });
    expect(unit.paragraphs.map((item) => item.number)).toEqual(['1', '2', '3']);
    expect(unit.paragraphs.map((item) => item.anchor)).toEqual(['001.001', '001.002', '001.003']);

    const lines = unit.paragraphs[0]?.text.split('\n') ?? [];
    expect(lines[0]).toMatch(/^In order to achieve a high common level of digital operational resilience/);
    // 4 points, the first one holding 6 sub-points, each on its own line with its label.
    expect(lines).toHaveLength(11);
    expect(lines[1]).toBe('(a) requirements applicable to financial entities in relation to:');
    expect(lines[2]).toBe('(i) information and communication technology (ICT) risk management;');
    expect(lines.filter((line) => /^\([a-d]\) /.test(line))).toHaveLength(4);
  });

  it('keeps the 65 definitions of Article 3 in one unnumbered paragraph, footnote calls removed', () => {
    const unit = article(load(DORA_EN).doc, 'art-3');
    expect(unit.title).toBe('Definitions');
    expect(unit.paragraphs).toHaveLength(1);
    expect(unit.paragraphs[0]?.number).toBeUndefined();
    expect(unit.paragraphs[0]?.anchor).toBeUndefined();

    const lines = unit.text.split('\n');
    expect(lines[0]).toBe('For the purposes of this Regulation, the following definitions shall apply:');
    const points = lines.filter((line) => /^\(\d+\) /.test(line));
    expect(points).toHaveLength(65);
    expect(points[0]).toMatch(
      /^\(1\) \u2018digital operational resilience\u2019 means the ability of a financial entity/,
    );
    expect(points[64]).toMatch(/^\(65\) /);
    // Footnote 32 is called at the end of definition 31, footnote 31 in the middle of definition 30.
    expect(points[30]).toMatch(/of the European Parliament and of the Council;$/);
    expect(points[29]).toContain('of the European Parliament and of the Council, Article 2(1), point');
  });

  it('parses the 10 paragraphs of Article 28 with their subparagraphs', () => {
    const unit = article(load(DORA_EN).doc, 'art-28');
    expect(unit).toMatchObject({ title: 'General principles', path: ['cpt-V', 'cpt-V.sct-I'] });
    expect(unit.paragraphs.map((item) => item.number)).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    expect(unit.paragraphs[9]?.anchor).toBe('028.010');
    // Paragraph 3: 5 subparagraphs and no point. Paragraph 1: 1 subparagraph, points (a) and (b), (b) holding (i) and (ii).
    expect(unit.paragraphs[2]?.text.split('\n')).toHaveLength(5);
    expect(unit.paragraphs[0]?.text.split('\n').map((line) => line.slice(0, 4))).toEqual([
      'Fina',
      '(a) ',
      '(b) ',
      '(i) ',
      '(ii)',
    ]);
    expect(unit.paragraphs[0]?.text).toMatch(
      /^Financial entities shall manage ICT third-party risk as an integral component/,
    );
  });

  it('never counts quoted paragraphs of amending articles as units, and drops quoted footnotes', () => {
    const { doc, sink } = load(DORA_EN);
    const unit = article(doc, 'art-62');
    expect(unit.paragraphs).toHaveLength(1);
    expect(unit.paragraphs[0]?.number).toBeUndefined();
    expect([...sink.keys()].filter((key) => key.startsWith('art-62.'))).toEqual([]);

    const lines = unit.text.split('\n');
    expect(lines[0]).toBe('Regulation (EU) No 600/2014 is amended as follows:');
    expect(lines[3]).toMatch(/^\u20184\. An APA shall comply with the requirements/);
    expect(lines[3]).toMatch(/of the European Parliament and of the Council\.$/);
    expect(lines).toContain(
      '\u2018(c) the concrete organisational requirements laid down in paragraphs 3 and 5.\u2019;',
    );
    expect(unit.text).not.toContain('(*4)');
    expect(unit.text).not.toContain('OJ L 333');
  });

  it('builds the outline from the ELI ids, sections without title included', () => {
    const { doc } = load(DORA_EN);
    expect(doc.rootArticleIds).toEqual([]);
    expect(doc.outline.map((node) => node.label)).toEqual([
      'CHAPTER I',
      'CHAPTER II',
      'CHAPTER III',
      'CHAPTER IV',
      'CHAPTER V',
      'CHAPTER VI',
      'CHAPTER VII',
      'CHAPTER VIII',
      'CHAPTER IX',
    ]);
    expect(findOutlineNode(doc.outline, 'cpt-II')).toMatchObject({
      kind: 'chapter',
      number: 'II',
      title: 'ICT risk management',
      anchor: 'cpt_II',
      articleIds: [],
    });
    const section = findOutlineNode(doc.outline, 'cpt-II.sct-I');
    expect(section).toMatchObject({
      kind: 'section',
      label: 'Section I',
      number: 'I',
      anchor: 'cpt_II.sct_I',
      articleIds: ['art-5'],
    });
    expect(section?.title).toBeUndefined();
    expect(findOutlineNode(doc.outline, 'cpt-V.sct-II')?.title).toBe(
      'Oversight Framework of critical ICT third-party service providers',
    );
    expect(article(doc, 'art-5').path).toEqual(['cpt-II', 'cpt-II.sct-I']);
  });

  it('numbers recitals without parentheses and cleans their text', () => {
    const { doc } = load(DORA_EN);
    expect(doc.recitals[0]).toMatchObject({ id: 'rct-1', number: '1', anchor: 'rct_1' });
    expect(doc.recitals[0]?.text).toMatch(/^In the digital age, information and communication techno/);
    expect(doc.recitals[105]).toMatchObject({ id: 'rct-106', number: '106' });
    expect(doc.recitals[105]?.text).toMatch(/^The European Data Protection Supervisor was consulted/);
    // Recital 106 calls footnotes 29 and 30, the second one right before the final comma.
    expect(doc.recitals[105]?.text).toMatch(/of the Council and delivered an opinion on 10 May 2021,$/);
  });

  it('registers native elements in the sink', () => {
    const { sink } = load(DORA_EN);
    expect(sink.get('art-5')?.id).toBe('art_5');
    expect(sink.get('art-5.p2')?.id).toBe('005.002');
    expect(sink.get('rct-12')?.id).toBe('rct_12');
    expect(sink.get('cpt-II.sct-I')?.id).toBe('cpt_II.sct_I');
  });

  it('builds the PDF link of the standalone view, which has none in its DOM', () => {
    expect(load(DORA_EN).doc.attachments).toEqual([
      {
        title: 'PDF EN',
        url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32022R2554',
        type: 'pdf',
        language: 'en',
      },
    ]);
  });
});

describe('DORA full page versus standalone view', () => {
  it('yields the same units, texts, outline and identifiers', () => {
    const full = load(DORA_FULL).doc;
    const standalone = load(DORA_EN).doc;
    expect(full.articles).toEqual(standalone.articles);
    expect(full.recitals).toEqual(standalone.recitals);
    expect(full.outline).toEqual(standalone.outline);
    expect(full.title).toBe(standalone.title);
    expect(full).toMatchObject({ id: '32022R2554', docType: 'regulation', shortTitle: 'DORA', language: 'en' });
  });

  it('takes the PDF of the document language from the format table, not the 23 others', () => {
    expect(load(DORA_FULL).doc.attachments).toEqual([
      {
        title: 'PDF English',
        url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32022R2554',
        type: 'pdf',
        language: 'en',
      },
    ]);
  });

  it('falls back to the WT.z_docID meta when the URL carries no CELEX', () => {
    const { dom } = load(DORA_FULL);
    const doc = eurlexAdapter.parseDocument(dom, {
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=uriserv:OJ.L_.2022.333.01.0001.01.ENG',
    });
    expect(doc).toMatchObject({ id: '32022R2554', celex: '32022R2554', shortTitle: 'DORA', pageKind: 'legal-text' });
  });
});

describe('DORA in French', () => {
  it('reads numbers from the ids, never from localized words', () => {
    const { doc } = load(DORA_FR);
    const first = article(doc, 'art-1');
    expect(first).toMatchObject({ number: '1', label: 'Article premier', title: 'Objet', anchor: 'art_1' });
    expect(first.paragraphs[0]?.text.split('\n')[1]).toMatch(
      /^a\) les exigences applicables aux entit\u00e9s financi\u00e8res/,
    );
    expect(findOutlineNode(doc.outline, 'cpt-II')).toMatchObject({ label: 'CHAPITRE II', number: 'II' });
    expect(article(doc, 'art-62').text).toContain('\u00ab4. Un APA se conforme aux exigences');
  });

  it('reports the language of the document, not of the interface', () => {
    const { doc, dom } = load(DORA_FR);
    expect(doc.language).toBe('fr');
    expect(doc.title).toMatch(
      /^R\u00c8GLEMENT \(UE\) 2022\/2554 DU PARLEMENT EUROP\u00c9EN ET DU CONSEIL du 14 d\u00e9cembre 2022/,
    );
    expect(doc.attachments[0]?.url).toBe('https://eur-lex.europa.eu/legal-content/FR/TXT/PDF/?uri=CELEX:32022R2554');

    // Same text behind the French ELI: the CELEX is rebuilt from the path, the language read from the OJ header.
    const viaEli = eurlexAdapter.parseDocument(dom, { url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj/fra' });
    expect(viaEli).toMatchObject({ id: '32022R2554', language: 'fr', docType: 'regulation', shortTitle: 'DORA' });
    expect(viaEli.articles).toHaveLength(64);
  });

  it('has the same structure as the English version', () => {
    const french = load(DORA_FR).doc;
    const english = load(DORA_EN).doc;
    expect(french.articles.map((unit) => [unit.id, unit.path, unit.paragraphs.length])).toEqual(
      english.articles.map((unit) => [unit.id, unit.path, unit.paragraphs.length]),
    );
    expect(french.recitals.map((recital) => recital.id)).toEqual(english.recitals.map((recital) => recital.id));
  });
});

describe('NIS2 (OJ format with annexes)', () => {
  it('identifies the directive', () => {
    expect(load(NIS2).doc).toMatchObject({
      id: '32022L2555',
      docType: 'directive',
      shortTitle: 'NIS2',
      language: 'en',
    });
  });

  it('parses the three annexes that sit beside the main container', () => {
    const { doc, sink } = load(NIS2);
    expect(doc.annexes.map((annex) => [annex.id, annex.number, annex.label, annex.title, annex.anchor])).toEqual([
      ['anx-I', 'I', 'ANNEX I', 'SECTORS OF HIGH CRITICALITY', 'anx_I'],
      ['anx-II', 'II', 'ANNEX II', 'OTHER CRITICAL SECTORS', 'anx_II'],
      ['anx-III', 'III', 'ANNEX III', 'CORRELATION TABLE', 'anx_III'],
    ]);
    expect(expected(NIS2).annexHeadings).toEqual(doc.annexes.map((annex) => `${annex.label} / ${annex.title ?? ''}`));
    expect(sink.get('anx-II')?.id).toBe('anx_II');
  });

  it('flattens data tables to one line per row and leaves annex footnotes out', () => {
    const { doc } = load(NIS2);
    const sectors = doc.annexes[0]?.text.split('\n') ?? [];
    expect(sectors[0]).toBe('Sector | Subsector | Type of entity');
    expect(sectors[1]).toMatch(
      /^1\. Energy \| \(a\) Electricity \| \u2014 Electricity undertakings as defined in Article 2, point \(57\)/,
    );
    // The first entity type ends on a footnote call, and the 23 footnotes of the annex follow the table.
    expect(sectors[1]).toMatch(
      /of the European Parliament and of the Council, which carry out the function of \u2018supply\u2019/,
    );
    expect(doc.annexes[0]?.text).not.toMatch(/OJ L 158, 14\.6\.2019/);

    const correlation = doc.annexes[2]?.text.split('\n') ?? [];
    expect(correlation[0]).toBe('Directive (EU) 2016/1148 | This Directive');
    expect(correlation[1]).toBe('Article 1(1) | Article 1(1)');
    expect(correlation).toHaveLength(76);
  });

  it('parses Article 21 and the definitions of Article 6', () => {
    const { doc } = load(NIS2);
    const measures = article(doc, 'art-21');
    expect(measures).toMatchObject({ title: 'Cybersecurity risk-management measures', path: ['cpt-IV'] });
    expect(measures.paragraphs.map((item) => item.anchor)).toEqual([
      '021.001',
      '021.002',
      '021.003',
      '021.004',
      '021.005',
    ]);
    expect(measures.paragraphs[1]?.text.split('\n').filter((line) => /^\([a-j]\) /.test(line))).toHaveLength(10);
    expect(measures.paragraphs[1]?.text).toContain('(a) policies on risk analysis and information system security;');

    const definitions = article(doc, 'art-6').text.split('\n');
    expect(definitions.filter((line) => /^\(\d+\) /.test(line))).toHaveLength(41);
  });
});

describe('GDPR: OJ format versus consolidated format', () => {
  it('flags the consolidated version and maps it to the basic act', () => {
    const { doc } = load(GDPR_CONSOLIDATED);
    expect(doc).toMatchObject({
      id: '02016R0679-20160504',
      celex: '02016R0679-20160504',
      consolidated: true,
      notices: ['consolidated'],
      docType: 'regulation',
      shortTitle: 'GDPR',
      language: 'en',
    });
    expect(doc.recitals).toEqual([]);
    expect(doc.attachments).toEqual([
      {
        title: 'PDF English',
        url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:02016R0679-20160504',
        type: 'pdf',
        language: 'en',
      },
    ]);
    expect(load(GDPR_OJ).doc).toMatchObject({ id: '32016R0679', shortTitle: 'GDPR', notices: [] });
  });

  it('finds the same 99 articles, headings, paths and paragraph numbers in both formats', () => {
    const official = load(GDPR_OJ).doc;
    const consolidated = load(GDPR_CONSOLIDATED).doc;
    const shape = (doc: RegDocument): unknown[] =>
      doc.articles.map((unit) => [
        unit.id,
        unit.number,
        unit.label,
        unit.path,
        unit.paragraphs.map((item) => item.number),
      ]);
    expect(official.articles.map((unit) => unit.number)).toEqual(
      Array.from({ length: 99 }, (_, index) => String(index + 1)),
    );
    expect(shape(consolidated)).toEqual(shape(official));
    expect(consolidated.outline.map((node) => [node.id, node.label, node.title])).toEqual(
      official.outline.map((node) => [node.id, node.label, node.title]),
    );
    expect(article(official, 'art-40').path).toEqual(['cpt-IV', 'cpt-IV.sct-5']);
  });

  it('extracts the very same text from both markups, corrected passages aside', () => {
    const official = load(GDPR_OJ).doc;
    const consolidated = load(GDPR_CONSOLIDATED).doc;
    const identical = official.articles.filter((unit) => article(consolidated, unit.id).text === unit.text);
    // The corrigendum of 2018 touched 9 articles; the 90 others must not differ by a single character.
    expect(identical.length).toBeGreaterThanOrEqual(90);
    expect(article(consolidated, 'art-4').text).toBe(article(official, 'art-4').text);
    expect(
      article(consolidated, 'art-4')
        .text.split('\n')
        .filter((line) => /^\(\d+\) /.test(line)),
    ).toHaveLength(26);
  });

  it('attaches the subparagraphs that follow a consolidated paragraph to that paragraph', () => {
    const lawfulness = article(load(GDPR_CONSOLIDATED).doc, 'art-6');
    expect(lawfulness.paragraphs.map((item) => item.number)).toEqual(['1', '2', '3', '4']);
    expect(lawfulness.paragraphs[0]?.text.split('\n').pop()).toBe(
      'Point (f) of the first subparagraph shall not apply to processing carried out by public authorities in the performance of their tasks.',
    );
    // Consolidated paragraphs have no native id.
    expect(lawfulness.paragraphs.every((item) => item.anchor === undefined)).toBe(true);
    expect(lawfulness.anchor).toBe('art_6');
  });

  it('strips the inline corrigendum markers', () => {
    const dispute = article(load(GDPR_CONSOLIDATED).doc, 'art-65');
    expect(dispute.paragraphs[0]?.text.split('\n')[1]).toMatch(
      /^\(a\) where, in a case referred to in Article 60\(4\), a supervisory authority concerned has raised/,
    );
  });
});

describe('MiFID II consolidated (format B)', () => {
  it('identifies the consolidated version, from the URL or from the reference line', () => {
    const { doc, dom } = load(MIFID2);
    expect(doc).toMatchObject({
      id: '02014L0065-20260606',
      consolidated: true,
      notices: ['consolidated'],
      docType: 'directive',
      shortTitle: 'MiFID II',
      language: 'en',
    });
    expect(doc.title).toBe(
      'DIRECTIVE 2014/65/EU OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL of 15 May 2014 on markets in financial instruments and amending Directive 2002/92/EC and Directive 2011/61/EU (recast)',
    );
    expect(doc.attachments[0]?.url).toBe(
      'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:02014L0065-20260606',
    );

    const withoutUrl = eurlexAdapter.parseDocument(dom, {
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/',
    });
    expect(withoutUrl).toMatchObject({ celex: '02014L0065-20260606', consolidated: true, shortTitle: 'MiFID II' });
  });

  it('keeps the original numbering, with its letters and its gaps', () => {
    const { doc } = load(MIFID2);
    const ids = doc.articles.map((unit) => unit.id);
    expect(ids).toHaveLength(93);
    for (const id of ['art-16a', 'art-29a', 'art-51a', 'art-87a', 'art-89a', 'art-95a']) expect(ids).toContain(id);
    for (const id of ['art-50', 'art-59', 'art-66', 'art-91']) expect(ids).not.toContain(id);
    expect(ids[ids.length - 1]).toBe('art-97');
    expect(article(doc, 'art-16a')).toMatchObject({
      number: '16a',
      label: 'Article 16a',
      title: 'Exemptions from product governance requirements',
      path: ['tis-II', 'tis-II.cpt-I'],
      anchor: 'art_16a',
    });
    // The heading of Article 51a uses another paragraph class than the 92 others.
    expect(article(doc, 'art-51a').title).toBe('Specific conditions for the admission of shares to trading');
  });

  it('walks titles, chapters and sections, Title V being gone', () => {
    const { doc } = load(MIFID2);
    expect(doc.outline.map((node) => node.id)).toEqual([
      'tis-I',
      'tis-II',
      'tis-III',
      'tis-IV',
      'tis-VI',
      'tis-VII',
      'hdg-1',
    ]);
    expect(findOutlineNode(doc.outline, 'tis-I')).toMatchObject({
      kind: 'title',
      label: 'TITLE I',
      title: 'SCOPE AND DEFINITIONS',
    });
    expect(findOutlineNode(doc.outline, 'tis-II.cpt-II.sct-2')).toMatchObject({ kind: 'section', number: '2' });
    expect(findOutlineNode(doc.outline, 'tis-II.cpt-II.sct-2')?.articleIds).toHaveLength(8);
  });

  it('turns the bare "FINAL PROVISIONS" heading into an unnumbered division', () => {
    const { doc, sink } = load(MIFID2);
    const node = findOutlineNode(doc.outline, 'hdg-1');
    expect(node).toMatchObject({ kind: 'heading', label: 'FINAL PROVISIONS' });
    expect(node?.number).toBeUndefined();
    expect(node?.articleIds).toEqual(['art-90', 'art-92', 'art-93', 'art-94', 'art-95', 'art-95a', 'art-96', 'art-97']);
    expect(article(doc, 'art-97').path).toEqual(['hdg-1']);
    expect(doc.rootArticleIds).toEqual([]);
    expect(sink.get('hdg-1')?.textContent.trim()).toBe('FINAL PROVISIONS');
  });

  it('strips amendment markers, block and inline', () => {
    const { doc, sink } = load(MIFID2);
    const scope = article(doc, 'art-1');
    expect(scope.paragraphs.map((item) => item.number)).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(scope.paragraphs[0]?.text).toBe(
      'This Directive shall apply to investment firms, market operators, and third-country firms providing investment services or performing investment activities through the establishment of a branch in the Union.',
    );
    // Point (d) was deleted by M6: its marker and its run of dashes leave nothing behind.
    expect(scope.paragraphs[1]?.text.split('\n').map((line) => line.slice(0, 3))).toEqual([
      'Thi',
      '(a)',
      '(b)',
      '(c)',
      '(e)',
    ]);

    expect(article(doc, 'art-90').paragraphs[0]?.text.split('\n')[0]).toBe(
      'Before 3 March 2020 the Commission shall, after consulting ESMA, present a report to the European Parliament and the Council on:',
    );
    expect(article(doc, 'art-95').paragraphs[0]?.text.split('\n')[0]).toBe('Until 3 January 2021:');
    expect(sink.get('art-1.p2')?.querySelector('span.no-parag')?.textContent).toMatch(/^2\./);
  });

  it('removes footnote calls together with their parentheses', () => {
    const definitions = article(load(MIFID2).doc, 'art-4').text;
    expect(definitions).toContain('of Directive 2009/65/EC of the European Parliament and of the Council;');
    // Consolidated footnote calls are printed "( 4 )", spaces included.
    expect(definitions).not.toMatch(/\( \d+ \)/);
  });

  it('parses the annexes that sit inside the main container', () => {
    const { doc } = load(MIFID2);
    expect(expected(MIFID2).annexHeadings).toEqual(doc.annexes.map((annex) => `${annex.label} / ${annex.title ?? ''}`));
    expect(doc.annexes.map((annex) => [annex.id, annex.number, annex.anchor])).toEqual([
      ['anx-I', 'I', 'anx_I'],
      ['anx-II', 'II', 'anx_II'],
      ['anx-III', 'III', 'anx_III'],
      ['anx-IV', 'IV', 'anx_IV'],
    ]);
    const services = doc.annexes[0]?.text.split('\n') ?? [];
    expect(services.slice(0, 3)).toEqual([
      'SECTION A',
      'Investment services and activities',
      '(1) Reception and transmission of orders in relation to one or more financial instruments;',
    ]);
    expect(doc.annexes[3]?.text.split('\n')[0]).toBe(
      'Directive 2004/39/EC | Directive 2014/65/EU | Regulation (EU) No 600/2014',
    );
  });
});

describe('DORA RTS 2024/1774 (act-by-act Official Journal)', () => {
  it('handles the new OJ header and the three-level hierarchy', () => {
    const { doc } = load(RTS);
    expect(doc).toMatchObject({
      id: '32024R1774',
      docType: 'regulation',
      shortTitle: 'DORA RTS on ICT risk management',
      language: 'en',
    });
    expect(doc.title).toMatch(/^COMMISSION DELEGATED REGULATION \(EU\) 2024\/1774 of 13 March 2024 supplementing/);
    expect(article(doc, 'art-1')).toMatchObject({ title: 'Overall risk profile and complexity', path: ['tis-I'] });
    expect(article(doc, 'art-42').title).toBe('Entry into force');

    const section = findOutlineNode(doc.outline, 'tis-II.cpt-I.sct-3');
    expect(section).toMatchObject({ kind: 'section', number: '3', anchor: 'tis_II.cpt_I.sct_3' });
    const firstOfSection = section?.articleIds[0] ?? '';
    expect(article(doc, firstOfSection).path).toEqual(['tis-II', 'tis-II.cpt-I', 'tis-II.cpt-I.sct-3']);
  });
});

describe('EMD2 (small OJ fixture), rendered DOM and raw server HTML', () => {
  it('parses the raw response exactly like the rendered page', () => {
    // At document_end #docHtml does not exist yet: the text still sits directly under body.
    expect(load(EMD2_RAW).dom.getElementById('docHtml')).toBeNull();
    expect(load(EMD2).dom.getElementById('docHtml')).not.toBeNull();
    expect(load(EMD2_RAW).doc).toEqual(load(EMD2).doc);
  });

  it('ignores the table of contents injected beside the text', () => {
    const { doc, dom } = load(EMD2);
    expect(dom.querySelectorAll('#TOC a').length).toBeGreaterThan(24);
    expect(doc.articles).toHaveLength(24);
    expect(doc.outline.map((node) => [node.id, node.articleIds.length])).toEqual([
      ['tis-I', 2],
      ['tis-II', 7],
      ['tis-III', 4],
      ['tis-IV', 11],
    ]);
  });

  it('keeps definition points labelled "1." inside their unnumbered paragraph', () => {
    const definitions = article(load(EMD2).doc, 'art-2');
    expect(definitions.paragraphs).toHaveLength(1);
    expect(definitions.paragraphs[0]?.number).toBeUndefined();
    const lines = definitions.text.split('\n');
    expect(lines).toHaveLength(5);
    expect(lines[1]).toMatch(/^1\. \u2018electronic money institution\u2019 means a legal person/);
  });

  it('does not modify the DOM', () => {
    const dom = parseHtml(readFileSync(resolve(FIXTURES, EMD2), 'utf8'));
    const before = dom.documentElement.outerHTML;
    const doc = eurlexAdapter.parseDocument(dom, { url: fixtureUrl(EMD2), sink: new Map() });
    expect(doc.articles).toHaveLength(24);
    expect(dom.documentElement.outerHTML).toBe(before);
  });
});

describe('Settlement Finality Directive (legacy format C)', () => {
  it('groups flat siblings into 14 articles under 5 sections', () => {
    const { doc } = load(LEGACY);
    expect(doc).toMatchObject({ id: '31998L0026', docType: 'directive', language: 'en', notices: [] });
    expect(doc.shortTitle).toBeUndefined();
    expect(doc.articles.map((unit) => unit.id)).toEqual(Array.from({ length: 14 }, (_, index) => `art-${index + 1}`));
    expect(doc.outline.map((node) => [node.id, node.kind, node.label, node.title, node.articleIds.length])).toEqual([
      ['sct-I', 'section', 'SECTION I', 'SCOPE AND DEFINITIONS', 2],
      ['sct-II', 'section', 'SECTION II', 'NETTING AND TRANSFER ORDERS', 3],
      ['sct-III', 'section', 'SECTION III', 'PROVISIONS CONCERNING INSOLVENCY PROCEEDINGS', 3],
      [
        'sct-IV',
        'section',
        'SECTION IV',
        'INSULATION OF THE RIGHTS OF HOLDERS OF COLLATERAL SECURITY FROM THE EFFECTS OF THE INSOLVENCY OF THE PROVIDER',
        1,
      ],
      ['sct-V', 'section', 'SECTION V', 'FINAL PROVISIONS', 5],
    ]);
    expect(article(doc, 'art-9').path).toEqual(['sct-IV']);
  });

  it('has no native anchors and no article headings', () => {
    const { doc } = load(LEGACY);
    for (const unit of doc.articles) {
      expect(unit.anchor).toBeUndefined();
      expect(unit.title).toBeUndefined();
      expect(unit.paragraphs.every((item) => item.anchor === undefined)).toBe(true);
    }
    expect(doc.recitals.every((recital) => recital.anchor === undefined)).toBe(true);
    expect(flatten(doc.outline).every((node) => node.anchor === undefined)).toBe(true);
  });

  it('recognises numbered paragraphs by their printed number and keeps what follows with them', () => {
    const { doc, sink } = load(LEGACY);
    const rights = article(doc, 'art-9');
    expect(rights.paragraphs.map((item) => item.number)).toEqual(['1', '2']);
    expect(rights.paragraphs[0]?.text.split('\n')).toHaveLength(4);
    expect(rights.paragraphs[0]?.text).toMatch(/^The rights of:\n\u2014 a participant to collateral security/);
    expect(article(doc, 'art-14').text).toBe('This Directive is addressed to the Member States.');
    // The closing formula and the signatures are not part of Article 14.
    expect(doc.articles.some((unit) => unit.text.includes('Done at Brussels'))).toBe(false);
    expect(sink.get('art-9')?.textContent).toBe('Article 9');
    expect(sink.get('art-9.p2')?.textContent).toMatch(/^2\./);
  });

  it('finds the 23 recitals of the preamble', () => {
    const { doc } = load(LEGACY);
    expect(doc.recitals.map((recital) => recital.number)).toEqual(
      Array.from({ length: 23 }, (_, index) => String(index + 1)),
    );
    expect(doc.recitals[0]?.text).toMatch(/^Whereas the Lamfalussy report of 1990/);
    // Recital 1 has no footnote; the citations above it do, and they are not recitals.
    expect(doc.recitals[22]?.id).toBe('rct-23');
  });
});

describe('multilingual display (format D)', () => {
  it('reports the view instead of guessing a structure', () => {
    const { doc, sink } = load(BILINGUAL);
    expect(doc).toMatchObject({
      pageKind: 'unknown',
      notices: ['multilingual-view'],
      id: '32022L2556',
      celex: '32022L2556',
      docType: 'directive',
      shortTitle: 'DORA amending directive',
      language: 'en',
    });
    expect(doc.title).toBe(
      'DIRECTIVE (EU) 2022/2556 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL of 14 December 2022 amending Directives 2009/65/EC, 2009/138/EC, 2011/61/EU, 2013/36/EU, 2014/59/EU, 2014/65/EU, (EU) 2015/2366 and (EU) 2016/2341 as regards digital operational resilience for the financial sector',
    );
    expect(doc.articles).toEqual([]);
    expect(doc.recitals).toEqual([]);
    expect(doc.outline).toEqual([]);
    expect(sink.size).toBe(0);
    expect(doc.attachments.map((attachment) => [attachment.language, attachment.url])).toEqual([
      ['en', 'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32022L2556'],
      ['fr', 'https://eur-lex.europa.eu/legal-content/FR/TXT/PDF/?uri=CELEX:32022L2556'],
    ]);
  });
});

describe('markup seen on pages that are not kept as fixtures', () => {
  const wrap = (body: string): Document =>
    parseHtml(`<html><head><title>L_2014173EN.01034901.xml</title></head><body>${body}</body></html>`);

  it('never counts an article quoted inside an amending article (original MiFID II, Article 91)', () => {
    const dom = wrap(
      '<div class="eli-container"><div class="eli-subdivision" id="enc_1">' +
        '<div class="eli-subdivision" id="art_91"><p class="oj-ti-art">Article&nbsp;91</p>' +
        '<div class="eli-title" id="art_91.tit_1"><p class="oj-sti-art">Amendments to Directive 2002/92/EC</p></div>' +
        '<p class="oj-normal">Directive 2002/92/EC is amended as follows:</p>' +
        '<table><tbody><tr><td><p class="oj-normal">(1)</p></td><td><p class="oj-normal">the following Chapter is inserted:</p>' +
        '<div id="013A"><p class="oj-ti-art">\u2018Article&nbsp;13a</p><p class="oj-sti-art">Scope</p>' +
        '<div id="013A.001"><p class="oj-normal">1.&nbsp;&nbsp;&nbsp;This Chapter applies to insurance-based investment products.\u2019;</p></div></div>' +
        '</td></tr></tbody></table></div>' +
        '<div class="eli-subdivision" id="art_92"><p class="oj-ti-art">Article&nbsp;92</p>' +
        '<div id="092.001"><p class="oj-normal">1.&nbsp;&nbsp;&nbsp;First paragraph.</p></div>' +
        '<div id="092.002"><p class="oj-normal">2.&nbsp;&nbsp;&nbsp;Second paragraph.</p></div></div>' +
        '</div></div>',
    );
    const sink = new Map<string, Element>();
    const doc = eurlexAdapter.parseDocument(dom, {
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32014L0065',
      sink,
    });
    expect(doc.articles.map((unit) => unit.id)).toEqual(['art-91', 'art-92']);
    expect(doc.rootArticleIds).toEqual(['art-91', 'art-92']);
    expect(article(doc, 'art-91').paragraphs).toHaveLength(1);
    expect(article(doc, 'art-91').text.split('\n')).toEqual([
      'Directive 2002/92/EC is amended as follows:',
      '(1) the following Chapter is inserted:',
      '\u2018Article 13a',
      'Scope',
      '1. This Chapter applies to insurance-based investment products.\u2019;',
    ]);
    expect(article(doc, 'art-92').paragraphs.map((item) => [item.number, item.text, item.anchor])).toEqual([
      ['1', 'First paragraph.', '092.001'],
      ['2', 'Second paragraph.', '092.002'],
    ]);
    expect(article(doc, 'art-92').label).toBe('Article 92');
    expect(article(doc, 'art-92').title).toBeUndefined();
    expect([...sink.keys()]).toEqual(['art-91', 'art-92.p1', 'art-92.p2', 'art-92']);
  });

  it('gives a single annex printed without number the id "anx"', () => {
    const dom = wrap(
      '<div class="eli-container"><div class="eli-subdivision" id="enc_1"><div class="eli-subdivision" id="art_1">' +
        '<p class="oj-ti-art">Article&nbsp;1</p><p class="oj-normal">Sole provision.</p></div></div></div>' +
        '<hr class="oj-doc-sep"><div id="L_2014173EN.01048101"><div class="eli-container" id="anx_1">' +
        '<p class="oj-doc-ti">ANNEX</p><p class="oj-doc-ti">List of things</p><p class="oj-normal">First thing.</p>' +
        '<hr class="oj-note"><p class="oj-note"><a id="ntr1-X" href="#ntc1-X">(1)</a>&nbsp;OJ L 1, 1.1.2014, p. 1.</p></div></div>',
    );
    const doc = eurlexAdapter.parseDocument(dom, { url: 'https://eur-lex.europa.eu/eli/reg/2014/1/oj' });
    expect(doc.annexes).toEqual([
      { id: 'anx', number: '', label: 'ANNEX', title: 'List of things', text: 'First thing.', anchor: 'anx_1' },
    ]);
    expect(doc).toMatchObject({ pageKind: 'legal-text', celex: '32014R0001', language: 'en' });
  });
});

describe('pages that are not a legal text', () => {
  const SEARCH =
    '<html><head><title>Search results - EUR-Lex</title></head><body><div id="MainContent"><h1>Search results</h1>' +
    '<ul><li><a href="./legal-content/EN/TXT/?uri=CELEX:32022R2554">Regulation (EU) 2022/2554</a></li></ul></div></body></html>';

  it.each([
    'https://eur-lex.europa.eu/search.html?scope=EURLEX&text=dora&lang=en',
    'https://eur-lex.europa.eu/homepage.html',
    'https://eur-lex.europa.eu/oj/direct-access.html',
    'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=OJ:L:2022:333:TOC',
  ])('treats %s as a listing without units', (url) => {
    const sink = new Map<string, Element>();
    const doc = eurlexAdapter.parseDocument(parseHtml(SEARCH), { url, sink });
    expect(doc).toMatchObject({
      pageKind: 'listing',
      source: 'eurlex',
      title: 'Search results - EUR-Lex',
      notices: [],
    });
    expect([doc.articles, doc.recitals, doc.annexes, doc.outline, doc.attachments]).toEqual([[], [], [], [], []]);
    expect(sink.size).toBe(0);
  });

  it('returns "unknown" on the WAF challenge interstitial, without throwing', () => {
    const challenge =
      '<html><head><script>window.gokuProps = {};</script></head><body><div id="challenge-container"></div>' +
      '<noscript><h1>JavaScript is disabled</h1></noscript></body></html>';
    const doc = eurlexAdapter.parseDocument(parseHtml(challenge), {
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2554',
    });
    expect(doc).toMatchObject({ pageKind: 'unknown', id: '32022R2554', title: '', notices: [] });
    expect(doc.articles).toEqual([]);
    expect(doc.attachments).toEqual([]);
  });

  it('keeps no short title and no consolidated notice on the error page of a consolidated CELEX', () => {
    const error =
      '<html lang="en"><head><title>EUR-Lex - 02022R2554-20221227 - EN</title></head><body>' +
      '<div id="docHtml"><div class="alert alert-warning">The requested document does not exist.</div></div>' +
      '</body></html>';
    const doc = eurlexAdapter.parseDocument(parseHtml(error), {
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:02022R2554-20221227',
    });
    expect(doc).toMatchObject({ pageKind: 'unknown', title: '', notices: [] });
    expect(doc.shortTitle).toBeUndefined();
    expect(doc.consolidated).toBeUndefined();
    expect(doc.articles).toEqual([]);
  });

  it('reports a PDF as such', () => {
    const doc = eurlexAdapter.parseDocument(parseHtml('<html><body><embed type="application/pdf"></body></html>'), {
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32022R2554',
    });
    expect(doc).toMatchObject({ pageKind: 'pdf', id: '32022R2554', docType: 'regulation' });
    const viaEli = eurlexAdapter.parseDocument(parseHtml(''), {
      url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj/eng/pdf',
    });
    expect(viaEli).toMatchObject({ pageKind: 'pdf', id: '32022R2554' });
  });

  it('describes a full page without HTML text as a landing page with the PDF of the document language', () => {
    const page =
      '<html lang="en"><head><meta name="WT.z_docID" content="31985L0611"><title>Directive - 85/611 - EN - EUR-Lex</title></head><body>' +
      '<div id="PP1Contents"><div class="" lang="FR"><p id="title" class="title-bold">Directive 85/611/CEE du Conseil du 20 d\u00e9cembre 1985</p></div></div>' +
      '<ul class="PubFormatPDF"><li><a href="./../../../legal-content/EN/TXT/PDF/?uri=CELEX:31985L0611" id="format_language_table_PDF_EN" title="PDF English">EN</a></li>' +
      '<li><a href="./../../../legal-content/FR/TXT/PDF/?uri=CELEX:31985L0611" id="format_language_table_PDF_FR" title="PDF fran\u00e7ais">FR</a></li></ul>' +
      '</body></html>';
    const url = 'https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=uriserv:OJ.L_.1985.375.01.0003.01.FRA';
    const doc = eurlexAdapter.parseDocument(parseHtml(page), { url });
    expect(doc).toMatchObject({
      pageKind: 'landing',
      notices: ['landing-page'],
      id: '31985L0611',
      docType: 'directive',
      language: 'fr',
      title: 'Directive 85/611/CEE du Conseil du 20 d\u00e9cembre 1985',
    });
    expect(doc.articles).toEqual([]);
    expect(doc.attachments).toEqual([
      {
        title: 'PDF fran\u00e7ais',
        url: 'https://eur-lex.europa.eu/legal-content/FR/TXT/PDF/?uri=CELEX:31985L0611',
        type: 'pdf',
        language: 'fr',
      },
    ]);
    // The procedure tab shares the shell and the title block, never the text.
    const procedure = eurlexAdapter.parseDocument(parseHtml(page), {
      url: 'https://eur-lex.europa.eu/legal-content/FR/HIS/?uri=CELEX:31985L0611',
    });
    expect(procedure.pageKind).toBe('unknown');
  });

  it('flags a text whose structure it cannot recognise', () => {
    const notice =
      '<html><body><div class="eli-container"><div class="eli-main-title" id="tit_1"><p class="oj-doc-ti">COMMISSION NOTICE</p>' +
      '<p class="oj-doc-ti">on something</p></div><p class="oj-normal">Free text.</p></div></body></html>';
    const doc = eurlexAdapter.parseDocument(parseHtml(notice), {
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:52022XC1234',
    });
    expect(doc).toMatchObject({ pageKind: 'unknown', notices: ['partial'], title: 'COMMISSION NOTICE on something' });
  });

  it('does not throw on an empty document, a page from another site or a missing URL', () => {
    const empty = eurlexAdapter.parseDocument(parseHtml(''), {
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/',
    });
    expect(empty).toMatchObject({
      pageKind: 'unknown',
      articles: [],
      id: 'https://eur-lex.europa.eu/legal-content/EN/TXT/',
    });

    const other =
      '<html lang="en"><body><main><h1>Circular CSSF 20/750</h1><h2>Scope</h2><p>Some text.</p><a href="/doc.pdf">PDF</a></main></body></html>';
    const foreign = eurlexAdapter.parseDocument(parseHtml(other), {
      url: 'https://www.cssf.lu/en/Document/circular-cssf-20-750/',
    });
    expect(foreign).toMatchObject({ pageKind: 'unknown', source: 'eurlex', articles: [], attachments: [] });

    expect(() => eurlexAdapter.parseDocument(parseHtml(other))).not.toThrow();
    expect(() => eurlexAdapter.parseDocument(document.implementation.createHTMLDocument(''))).not.toThrow();
  });

  it('strips the fragment from the URL', () => {
    const doc = eurlexAdapter.parseDocument(parseHtml(''), {
      url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj#art_5',
    });
    expect(doc.url).toBe('https://eur-lex.europa.eu/eli/reg/2022/2554/oj');
  });
});

describe('performance', () => {
  // About five times the serial median on a developer machine (see tests/helpers/perf.ts).
  const LARGEST_BUDGET_MS = 500;

  it(`parses the largest fixture (1 MB) in under ${LARGEST_BUDGET_MS} ms`, PERF_TEST, () => {
    // A fresh DOM for every run (not the cached one from load()): happy-dom caches queries.
    const html = readFileSync(resolve(FIXTURES, MIFID2), 'utf8');
    const url = fixtureUrl(MIFID2);
    const timing = measure(
      3,
      () => parseHtml(html),
      (dom) => {
        expect(eurlexAdapter.parseDocument(dom, { url, sink: new Map() }).articles).toHaveLength(93);
      },
    );
    console.info(describeMeasurement(`eurlex: ${MIFID2}`, timing));
    expectWithin(timing.median, LARGEST_BUDGET_MS, MIFID2);
  });
});
