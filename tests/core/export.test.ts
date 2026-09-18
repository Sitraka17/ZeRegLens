import { describe, expect, it } from 'vitest';
import {
  EXPORT_SCHEMA_VERSION,
  anchorUrl,
  buildJson,
  buildRows,
  columnHeaders,
  exportFileName,
  neutralizeFormula,
  selectUnits,
  toCsv,
  toJson,
  toMarkdown,
  toTsv,
  unitReferences,
  type ExportInput,
  type ExportJson,
} from '@/core/export';
import {
  emptyDocument,
  type Annex,
  type Article,
  type OutlineNode,
  type RefGraph,
  type Reference,
  type RegDocument,
} from '@/core/model';

const DORA_URL = 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj';
const BOM = '\ufeff';

function unit(number: string, title?: string, extra: Partial<Article> = {}): Article {
  return {
    id: `art-${number}`,
    kind: 'article',
    number,
    label: `Article ${number}`,
    title,
    path: [],
    paragraphs: [],
    text: '',
    anchor: `art_${number}`,
    ...extra,
  };
}

function dora(articles: Article[], extra: Partial<RegDocument> = {}): RegDocument {
  return emptyDocument({
    source: 'eurlex',
    url: DORA_URL,
    id: '32022R2554',
    title: 'Regulation (EU) 2022/2554 on digital operational resilience for the financial sector',
    shortTitle: 'DORA',
    celex: '32022R2554',
    language: 'en',
    pageKind: 'legal-text',
    articles,
    ...extra,
  });
}

function ref(raw: string, fields: Partial<Reference>): Reference {
  return { raw, start: 0, end: raw.length, kind: 'article', scope: 'internal', ...fields };
}

function graphOf(outgoing: Record<string, Reference[]>): RefGraph {
  return { outgoing, incoming: {} };
}

/** Splits a CSV made of unquoted or simply quoted cells; enough for the assertions below. */
function records(csv: string): string[] {
  return csv.replace(BOM, '').split('\r\n').slice(0, -1);
}

/** Independent RFC 4180 reader, written from the grammar of the RFC and not from the encoder. */
function parseCsv(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const character = text.charAt(index);
    if (quoted) {
      if (character !== '"') cell += character;
      else if (text.charAt(index + 1) === '"') {
        cell += '"';
        index += 1;
      } else quoted = false;
    } else if (character === '"' && cell === '') quoted = true;
    else if (character === separator) {
      row.push(cell);
      cell = '';
    } else if (character === '\r' && text.charAt(index + 1) === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      index += 1;
    } else cell += character;
  }
  return rows;
}

describe('columnHeaders', () => {
  it('returns the seven French headers, exactly', () => {
    expect(columnHeaders('fr')).toEqual([
      'document',
      'article',
      'titre',
      'résumé',
      'termes clés',
      'renvois',
      'url_ancre',
    ]);
  });

  it('returns the seven English headers', () => {
    expect(columnHeaders('en')).toEqual([
      'document',
      'article',
      'title',
      'summary',
      'key_terms',
      'references',
      'anchor_url',
    ]);
  });
});

describe('buildRows', () => {
  const document = dora([unit('1', 'Subject matter'), unit('2', 'Scope'), unit('3', 'Definitions')]);

  it('exports the whole document when no selection is given, or an empty one', () => {
    expect(buildRows({ document, locale: 'en' }).map((row) => row.article)).toEqual([
      'Article 1',
      'Article 2',
      'Article 3',
    ]);
    expect(buildRows({ document, unitIds: [], locale: 'en' })).toHaveLength(3);
  });

  it('keeps document order whatever the order of the selection, and ignores unknown or repeated ids', () => {
    const rows = buildRows({ document, unitIds: ['art-3', 'art-99', 'art-1', 'art-3'], locale: 'en' });
    expect(rows.map((row) => row.article)).toEqual(['Article 1', 'Article 3']);
    expect(selectUnits({ document, unitIds: ['art-2'] }).map((item) => item.id)).toEqual(['art-2']);
  });

  it('fills every column', () => {
    const rows = buildRows({
      document,
      unitIds: ['art-2'],
      summaries: { 'art-2': ['Applies to financial entities.', '- Excludes small insurance intermediaries.', '  '] },
      keyTerms: { 'art-2': ['financial entity', ' ICT third-party service provider ', 'financial entity', ''] },
      graph: graphOf({ 'art-2': [ref('Article 3', { article: '3', targetId: 'art-3' })] }),
      locale: 'fr',
    });
    expect(rows).toEqual([
      {
        document: 'DORA (32022R2554)',
        article: 'Article 2',
        title: 'Scope',
        summary: '• Applies to financial entities.\n• Excludes small insurance intermediaries.',
        keyTerms: 'financial entity; ICT third-party service provider',
        references: 'Article 3',
        anchorUrl: `${DORA_URL}#art_2`,
      },
    ]);
  });

  it('names the document by its title when there is no short title, and by its URL as a last resort', () => {
    const titled = emptyDocument({ source: 'cssf', url: 'https://www.cssf.lu/en/Document/circular-cssf-20-750/' });
    titled.title = 'Circular CSSF 20/750';
    titled.articles = [unit('1')];
    expect(buildRows({ document: titled, locale: 'en' })[0]?.document).toBe('Circular CSSF 20/750');

    const bare = emptyDocument({ source: 'cssf', url: 'https://www.cssf.lu/en/Document/x/', articles: [unit('1')] });
    expect(buildRows({ document: bare, locale: 'en' })[0]?.document).toBe('https://www.cssf.lu/en/Document/x/');
  });

  it('leaves the optional cells empty rather than undefined', () => {
    const [row] = buildRows({ document: dora([unit('7')]), locale: 'en' });
    expect(row).toEqual({
      document: 'DORA (32022R2554)',
      article: 'Article 7',
      title: '',
      summary: '',
      keyTerms: '',
      references: '',
      anchorUrl: `${DORA_URL}#art_7`,
    });
  });
});

describe('toCsv', () => {
  const document = dora([unit('1', 'Subject matter'), unit('2', 'Scope; "financial entities", and more')]);
  const input: ExportInput = {
    document,
    summaries: { 'art-2': ['First point', 'Second point'] },
    keyTerms: { 'art-2': ['ICT risk', 'resilience'] },
    locale: 'fr',
  };

  it('writes RFC 4180 with a BOM, CRLF records and semicolons for the French locale', () => {
    expect(toCsv(input)).toBe(
      `${BOM}document;article;titre;résumé;termes clés;renvois;url_ancre\r\n` +
        `DORA (32022R2554);Article 1;Subject matter;;;;${DORA_URL}#art_1\r\n` +
        'DORA (32022R2554);Article 2;"Scope; ""financial entities"", and more";' +
        `"• First point\n• Second point";"ICT risk; resilience";;${DORA_URL}#art_2\r\n`,
    );
  });

  it('uses commas for the English locale', () => {
    expect(toCsv({ ...input, locale: 'en' })).toBe(
      `${BOM}document,article,title,summary,key_terms,references,anchor_url\r\n` +
        `DORA (32022R2554),Article 1,Subject matter,,,,${DORA_URL}#art_1\r\n` +
        'DORA (32022R2554),Article 2,"Scope; ""financial entities"", and more",' +
        `"• First point\n• Second point","ICT risk; resilience",,${DORA_URL}#art_2\r\n`,
    );
  });

  it('lets the caller force the separator, and treats undefined as the default', () => {
    expect(records(toCsv(input, { separator: ',' }))[0]).toBe(
      'document,article,titre,résumé,termes clés,renvois,url_ancre',
    );
    expect(records(toCsv({ ...input, locale: 'en' }, { separator: ';' }))[0]).toBe(
      'document;article;title;summary;key_terms;references;anchor_url',
    );
    expect(records(toCsv(input, { separator: undefined }))[0]).toContain(';');
  });

  it('starts with a BOM by default and without one on request', () => {
    expect(toCsv(input).charCodeAt(0)).toBe(0xfeff);
    expect(toCsv(input, { bom: true }).charCodeAt(0)).toBe(0xfeff);
    const bare = toCsv(input, { bom: false });
    expect(bare.startsWith('document;article;')).toBe(true);
    expect(bare).not.toContain(BOM);
  });

  it('ends every record with CRLF and never emits a bare line break outside a quoted cell', () => {
    const csv = toCsv({ document, locale: 'en' });
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(records(csv)).toHaveLength(3);
    expect(csv.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  });

  it('quotes a cell that contains the separator', () => {
    const csv = toCsv({ document: dora([unit('1', 'Scope, definitions')]), locale: 'en' });
    expect(records(csv)[1]).toBe(`DORA (32022R2554),Article 1,"Scope, definitions",,,,${DORA_URL}#art_1`);
  });

  it('doubles the double quotes', () => {
    const csv = toCsv({ document: dora([unit('1', 'The "register" of information')]), locale: 'en' });
    expect(records(csv)[1]).toBe(`DORA (32022R2554),Article 1,"The ""register"" of information",,,,${DORA_URL}#art_1`);
  });

  it('keeps the line breaks of a summary inside one quoted cell', () => {
    const csv = toCsv({ document: dora([unit('1')]), summaries: { 'art-1': ['One', 'Two', 'Three'] }, locale: 'en' });
    expect(csv).toContain(',"• One\n• Two\n• Three",');
    // Header and one record: the two LF are inside the quotes, not record ends.
    expect(csv.split('\r\n')).toHaveLength(3);
  });

  it.each([',', ';'] as const)('round-trips hostile content through an RFC 4180 reader with "%s"', (separator) => {
    const hostile = emptyDocument({
      source: 'eurlex',
      url: 'https://example.org/a;b,"c"\r\nd\re\nf',
      articles: [
        unit('1', 'Scope; definitions, "terms" and ""more""'),
        unit('2', '"'),
        unit('3', 'ends with a quote"'),
        unit('4', ';,;'),
      ],
    });
    const hostileInput: ExportInput = {
      document: hostile,
      summaries: { 'art-1': ['One; two, "three"', 'Four'], 'art-3': ['"'] },
      keyTerms: { 'art-1': ['a;b', 'c,d', '"e"'] },
      locale: 'fr',
    };
    expect(parseCsv(toCsv(hostileInput, { separator, bom: false }), separator)).toEqual([
      columnHeaders('fr'),
      ...buildRows(hostileInput).map((row) => [
        row.document,
        row.article,
        row.title,
        row.summary,
        row.keyTerms,
        row.references,
        row.anchorUrl,
      ]),
    ]);
  });
});

describe('formula injection', () => {
  it.each(['=', '+', '-', '@', '\t', '\r'])('neutralises a cell whose first character is %j', (first) => {
    expect(neutralizeFormula(`${first}1+1`)).toBe(`'${first}1+1`);
  });

  it('also catches a sign hidden behind white space, and leaves ordinary text alone', () => {
    expect(neutralizeFormula('  =1+1')).toBe("'  =1+1");
    expect(neutralizeFormula('\n@SUM(A1)')).toBe("'\n@SUM(A1)");
    expect(neutralizeFormula('Article 28')).toBe('Article 28');
    expect(neutralizeFormula('a=b')).toBe('a=b');
    expect(neutralizeFormula('')).toBe('');
    expect(neutralizeFormula("'=1+1")).toBe("'=1+1");
  });

  it.each([
    ['=', "=cmd|' /C calc'!A0"],
    ['+', '+352 26 25 11'],
    ['-', '- ICT risk management framework'],
    ['@', '@SUM(A1:A9)'],
  ])('prefixes a quote in CSV and TSV when a title starts with %s', (_first, title) => {
    const input: ExportInput = { document: dora([unit('1', title)]), locale: 'en' };
    expect(records(toCsv(input))[1]).toBe(`DORA (32022R2554),Article 1,'${title},,,,${DORA_URL}#art_1`);
    expect(toTsv(input).split('\n')[1]).toBe(`DORA (32022R2554)\tArticle 1\t'${title}\t\t\t\t${DORA_URL}#art_1`);
  });

  it.each(['\t', '\r'])('neutralises a leading %j that reaches a cell through the page URL', (first) => {
    const document = emptyDocument({ source: 'eurlex', url: `${first}=1+1`, articles: [unit('1')] });
    const input: ExportInput = { document, locale: 'en' };
    // CSV keeps the character, quoted and defused.
    expect(records(toCsv(input))[1]).toBe(`"'${first}=1+1",Article 1,,,,,"'${first}=1+1#art_1"`);
    // TSV flattens it first, then defuses what is left.
    expect(toTsv(input).split('\n')[1]).toBe("'=1+1\tArticle 1\t\t\t\t\t'=1+1#art_1");
  });

  it('quotes after neutralising, so a payload with a separator stays in one cell', () => {
    const csv = toCsv({ document: dora([unit('1', '=HYPERLINK("https://evil.example","x"),1')]), locale: 'en' });
    expect(records(csv)[1]).toBe(
      `DORA (32022R2554),Article 1,"'=HYPERLINK(""https://evil.example"",""x""),1",,,,${DORA_URL}#art_1`,
    );
  });

  it('does not touch Markdown or JSON', () => {
    const input: ExportInput = { document: dora([unit('1', '=1+1')]), locale: 'en' };
    expect(toMarkdown(input)).toContain('## Article 1: =1+1\n');
    expect(buildJson(input).units[0]?.title).toBe('=1+1');
    expect(toJson(input)).not.toContain("'=1+1");
  });
});

describe('toTsv', () => {
  it('writes tab separated rows with LF, no BOM and no final line break', () => {
    const tsv = toTsv({
      document: dora([unit('1', 'Subject matter'), unit('2', 'Scope')]),
      keyTerms: { 'art-2': ['ICT risk', 'resilience'] },
      locale: 'fr',
    });
    expect(tsv).toBe(
      'document\tarticle\ttitre\trésumé\ttermes clés\trenvois\turl_ancre\n' +
        `DORA (32022R2554)\tArticle 1\tSubject matter\t\t\t\t${DORA_URL}#art_1\n` +
        `DORA (32022R2554)\tArticle 2\tScope\t\tICT risk; resilience\t\t${DORA_URL}#art_2`,
    );
    expect(tsv).not.toContain(BOM);
    expect(tsv).not.toContain('\r');
  });

  it('flattens line breaks and tabs inside a cell to a space', () => {
    const document = emptyDocument({ source: 'bis', url: 'https://www.bis.org/a\tb\r\nc', articles: [unit('1')] });
    const tsv = toTsv({ document, summaries: { 'art-1': ['One', 'Two'] }, locale: 'en' });
    const [header, row, ...rest] = tsv.split('\n');
    expect(header?.split('\t')).toHaveLength(7);
    expect(rest).toEqual([]);
    expect(row?.split('\t')).toEqual([
      'https://www.bis.org/a b c',
      'Article 1',
      '',
      '• One • Two',
      '',
      '',
      'https://www.bis.org/a b c#art_1',
    ]);
  });

  it('quotes a cell that starts with a double quote, which a paste would otherwise unwrap', () => {
    const tsv = toTsv({
      document: dora([
        unit('1', '"ICT risk" means any circumstance'),
        unit('2', '"=1+1"'),
        unit('3', 'The "register"'),
      ]),
      locale: 'en',
    });
    const titles = tsv
      .split('\n')
      .slice(1)
      .map((row) => row.split('\t')[2]);
    expect(titles).toEqual(['"""ICT risk"" means any circumstance"', '"""=1+1"""', 'The "register"']);
  });
});

describe('references', () => {
  const chapter: OutlineNode = {
    id: 'cpt-II',
    kind: 'chapter',
    label: 'CHAPTER II',
    title: 'ICT risk management',
    children: [
      { id: 'cpt-II.sct-I', kind: 'section', label: 'Section I', children: [], articleIds: ['art-5', 'art-6'] },
    ],
    articleIds: [],
  };
  const annexes: Annex[] = [
    { id: 'anx-I', number: 'I', label: 'ANNEX I', text: '' },
    { id: 'anx-II', number: 'II', label: 'ANNEX II', text: '' },
  ];
  const document = dora([unit('3'), unit('5'), unit('6'), unit('28'), unit('30')], {
    outline: [chapter],
    recitals: [{ id: 'rct-12', number: '12', text: '' }],
    annexes,
  });
  const graph = graphOf({
    'art-28': [
      ref('Annex I', { kind: 'annex', number: 'I', targetId: 'anx-I' }),
      ref('Article 30', { article: '30', targetId: 'art-30' }),
      ref('Article 4(1), point (1), of Regulation (EU) No 575/2013', {
        article: '4',
        paragraph: '1',
        scope: 'external',
        externalAct: 'Regulation (EU) No 575/2013',
      }),
      ref('Article 5(2)', { article: '5', paragraph: '2', targetId: 'art-5' }),
      ref('paragraph 1', { kind: 'paragraph', paragraph: '1', targetId: 'art-28' }),
      ref('Article 5(10)', { article: '5', paragraph: '10', targetId: 'art-5' }),
      ref('Article 5', { article: '5', targetId: 'art-5' }),
      ref('Article 5(2)', { article: '5', paragraph: '2', targetId: 'art-5' }),
      ref('Article 99', { article: '99' }),
      ref('Chapter II', { kind: 'chapter', number: 'II', targetId: 'cpt-II' }),
      ref('Section I', { kind: 'section', number: 'I', targetId: 'cpt-II.sct-I' }),
      ref('recital 12', { kind: 'recital', number: '12', targetId: 'rct-12' }),
      ref('point (a) of Article 3', { kind: 'point', article: '3', point: 'a', targetId: 'art-3' }),
      ref('Article 5(2)(b)', { article: '5', paragraph: '2', point: 'b', targetId: 'art-5' }),
      ref('Article 2 of Directive 2014/65/EU', {
        article: '2',
        scope: 'external',
        externalAct: 'Directive 2014/65/EU',
      }),
      ref('Article 92 of Regulation (EU) No 575/2013', {
        article: '92',
        scope: 'external',
        externalAct: 'Regulation (EU) No 575/2013',
      }),
      ref('Article 4(1) of Regulation (EU) No 575/2013', {
        article: '4',
        paragraph: '1',
        scope: 'external',
        externalAct: 'Regulation (EU) No 575/2013',
      }),
      ref('Article 7 of that Regulation', { article: '7', scope: 'external' }),
    ],
  });

  it('lists internal resolved references once, in document order, then the other acts', () => {
    const [row] = buildRows({ document, unitIds: ['art-28'], graph, locale: 'en' });
    expect(row?.references).toBe(
      [
        'Recital 12',
        'Article 3, point (a)',
        'Chapter II',
        'Section I',
        'Article 5',
        'Article 5(2)',
        'Article 5(2)(b)',
        'Article 5(10)',
        'Article 30',
        'Annex I',
        'Article 4(1) of Regulation (EU) No 575/2013',
        'Article 92 of Regulation (EU) No 575/2013',
        'Article 2 of Directive 2014/65/EU',
        'Article 7 (other act)',
      ].join('; '),
    );
  });

  it('leaves out self-references and internal references that did not resolve', () => {
    const labels = unitReferences({ document, graph }, 'art-28').map((reference) => reference.label);
    expect(labels).not.toContain('Article 28(1)');
    expect(labels.some((label) => label.includes('99'))).toBe(false);
  });

  it('exposes the structured form used by the JSON export', () => {
    const references = unitReferences({ document, graph }, 'art-28');
    expect(references[4]).toEqual({ label: 'Article 5', scope: 'internal', targetId: 'art-5', externalAct: null });
    expect(references[10]).toEqual({
      label: 'Article 4(1) of Regulation (EU) No 575/2013',
      scope: 'external',
      targetId: null,
      externalAct: 'Regulation (EU) No 575/2013',
    });
    expect(references.at(-1)).toEqual({
      label: 'Article 7 (other act)',
      scope: 'external',
      targetId: null,
      externalAct: null,
    });
  });

  it('returns nothing without a graph or for a unit that cites nothing', () => {
    expect(unitReferences({ document }, 'art-28')).toEqual([]);
    expect(unitReferences({ document, graph }, 'art-5')).toEqual([]);
  });

  it('writes French references with the right contraction of "de"', () => {
    const french = dora([unit('1'), unit('2')], {
      language: 'fr',
      annexes: [{ id: 'anx-I', number: 'I', label: 'ANNEXE I', text: '' }],
      recitals: [{ id: 'rct-3', number: '3', text: '' }],
    });
    const frenchGraph = graphOf({
      'art-1': [
        ref('article 4, paragraphe 1, du règlement (UE) n° 575/2013', {
          article: '4',
          paragraph: '1',
          scope: 'external',
          externalAct: 'règlement (UE) n°\u00a0575/2013',
        }),
        ref('article 2 de la directive 2014/65/UE', {
          article: '2',
          point: 'a',
          scope: 'external',
          externalAct: 'directive 2014/65/UE',
        }),
        ref("article 1er de l'accord EEE", { article: '1', scope: 'external', externalAct: 'accord EEE' }),
        ref('article 5 des orientations', {
          article: '5',
          scope: 'external',
          externalAct: 'orientations EBA/GL/2019/04',
        }),
        ref('article 3 du RTS', { article: '3', scope: 'external', externalAct: 'RTS 2024/1774' }),
        ref("l'annexe I", { kind: 'annex', number: 'I', targetId: 'anx-I' }),
        ref('considérant 3', { kind: 'recital', number: '3', targetId: 'rct-3' }),
        ref("l'article 2, point b)", { article: '2', point: 'b', targetId: 'art-2' }),
      ],
    });
    expect(
      unitReferences({ document: french, graph: frenchGraph }, 'art-1').map((reference) => reference.label),
    ).toEqual([
      'Considérant 3',
      'Article 2, point b)',
      'Annexe I',
      'Article 4(1) du règlement (UE) n° 575/2013',
      'Article 2, point a) de la directive 2014/65/UE',
      "Article 1 de l'accord EEE",
      'Article 5 des orientations EBA/GL/2019/04',
      'Article 3, RTS 2024/1774',
    ]);
  });

  it('formats German external references with "der"', () => {
    const german = dora([unit('1')], { language: 'de' });
    const germanGraph = graphOf({
      'art-1': [
        ref('Artikel 4 Absatz 1', { article: '4', scope: 'external', externalAct: 'Verordnung (EU) Nr. 575/2013' }),
      ],
    });
    expect(unitReferences({ document: german, graph: germanGraph }, 'art-1')[0]?.label).toBe(
      'Article 4 der Verordnung (EU) Nr. 575/2013',
    );
  });

  it('falls back to the printed text in a language the detector does not know', () => {
    const italian = dora([unit('1')], { language: 'it' });
    const italianGraph = graphOf({
      'art-1': [
        ref('Articolo 4 paragrafo 1', {
          article: '4',
          scope: 'external',
          externalAct: 'Regolamento (UE) n. 575/2013',
        }),
      ],
    });
    expect(unitReferences({ document: italian, graph: italianGraph }, 'art-1')[0]?.label).toBe(
      'Articolo 4 paragrafo 1, Regolamento (UE) n. 575/2013',
    );
  });
});

describe('anchorUrl', () => {
  it('uses the native anchor of the page when there is one', () => {
    const document = dora([]);
    expect(anchorUrl(document, unit('28', 'General principles'))).toBe(`${DORA_URL}#art_28`);
    expect(anchorUrl(document, unit('10', undefined, { anchor: '10.1' }))).toBe(`${DORA_URL}#10.1`);
    expect(anchorUrl(document, unit('10', undefined, { anchor: 'art 5(a)' }))).toBe(`${DORA_URL}#art%205%28a%29`);
  });

  it('replaces a fragment already present in the document URL', () => {
    const document = dora([], { url: `${DORA_URL}#document1` });
    expect(anchorUrl(document, unit('2'))).toBe(`${DORA_URL}#art_2`);
  });

  it('builds a Text Fragment from the label to the first five words of the title', () => {
    const document = emptyDocument({ source: 'bis', url: 'https://www.bis.org/publ/bcbs239.htm' });
    const principle: Article = {
      ...unit('4', 'Accuracy, integrity & risk-data completeness of all the reports'),
      kind: 'principle',
      label: 'Principle 4',
      anchor: undefined,
    };
    expect(anchorUrl(document, principle)).toBe(
      'https://www.bis.org/publ/bcbs239.htm#:~:text=Principle%204,Accuracy%2C%20integrity%20%26%20risk%2Ddata%20completeness',
    );
  });

  it('encodes parentheses and drops the punctuation that ends the last word', () => {
    const document = emptyDocument({ source: 'eba', url: 'https://www.eba.europa.eu/isrb/17736' });
    expect(anchorUrl(document, { label: 'Article 3', title: 'Definitions (general).' })).toBe(
      'https://www.eba.europa.eu/isrb/17736#:~:text=Article%203,Definitions%20%28general%29',
    );
  });

  it('falls back to the label alone, the title alone, then the bare URL', () => {
    const document = emptyDocument({ source: 'eurlex', url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=x' });
    const base = 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=x';
    expect(anchorUrl(document, { label: 'Article 1' })).toBe(`${base}#:~:text=Article%201`);
    expect(anchorUrl(document, { label: ' ', title: 'Sub-contracting' })).toBe(`${base}#:~:text=Sub%2Dcontracting`);
    expect(anchorUrl(document, { label: '', title: '' })).toBe(base);
  });

  it('never throws on malformed text', () => {
    const document = emptyDocument({ source: 'eurlex', url: 'https://eur-lex.europa.eu/x' });
    expect(anchorUrl(document, { label: 'Article 1\ud800' })).toBe('https://eur-lex.europa.eu/x#:~:text=Article%201');
  });
});

describe('exportFileName', () => {
  it('combines the short title and the CELEX number', () => {
    expect(exportFileName(dora([]), 'csv')).toBe('zereglens-dora-32022R2554.csv');
    expect(exportFileName(dora([]), 'md')).toBe('zereglens-dora-32022R2554.md');
    expect(exportFileName(dora([]), 'json')).toBe('zereglens-dora-32022R2554.json');
  });

  it('folds accents, removes slashes and spaces, and cuts a long title on a word', () => {
    const document = emptyDocument({ source: 'cssf', url: 'https://www.cssf.lu/fr/Document/circulaire-cssf-20-750/' });
    document.title = 'Circulaire CSSF 20/750 : mise en œuvre des exigences en matière de gestion des risques';
    expect(exportFileName(document, 'csv')).toBe('zereglens-circulaire-cssf-20-750-mise-en-oeuvre-des.csv');
  });

  it('sanitises an unusual CELEX number and survives a document without any name', () => {
    expect(exportFileName(dora([], { shortTitle: 'GDPR', celex: '32016R0679R(02)' }), 'md')).toBe(
      'zereglens-gdpr-32016R0679R-02.md',
    );
    const bare = emptyDocument({ source: 'eba', url: 'https://www.eba.europa.eu/x.pdf' });
    expect(exportFileName(bare, 'json')).toBe('zereglens-export.json');
  });

  it.each([
    'Règlement (UE) 2022/2554 \u00ab DORA \u00bb \\ résilience',
    '../../etc/passwd',
    'NIS 2: cyber\u00a0security?*|<>"',
    '\u65e5\u672c\u8a9e',
  ])('only ever returns safe ASCII characters for %j', (title) => {
    const document = emptyDocument({ source: 'eurlex', url: 'https://eur-lex.europa.eu/x' });
    document.title = title;
    expect(exportFileName(document, 'csv')).toMatch(/^zereglens(?:-[A-Za-z0-9]+)+\.csv$/);
  });
});

describe('toMarkdown', () => {
  const document = dora(
    [
      unit('5', 'Governance and organisation', {
        text:
          '1. Financial entities shall have in place an internal governance and control framework.\n\n' +
          '2. The management body shall:\n(a) bear the ultimate responsibility;\n- approve the *policy* [sic].',
      }),
      unit('28', 'General principles | third-party *risk*'),
      unit('30', 'Key contractual provisions'),
    ],
    { annexes: [{ id: 'anx-I', number: 'I', label: 'ANNEX I', text: '' }] },
  );
  const input: ExportInput = {
    document,
    summaries: {
      'art-28': [
        'Manage ICT third-party risk as part of the framework.',
        '- Keep a register of information.',
        '1. Report yearly to the competent authority.',
      ],
    },
    keyTerms: { 'art-28': ['ICT third-party service provider', 'critical or important function'] },
    graph: graphOf({
      'art-28': [
        ref('Article 30', { article: '30', targetId: 'art-30' }),
        ref('Article 5(2)', { article: '5', paragraph: '2', targetId: 'art-5' }),
        ref('Annex I', { kind: 'annex', number: 'I', targetId: 'anx-I' }),
        ref('Article 4(1) of Regulation (EU) No 575/2013', {
          article: '4',
          paragraph: '1',
          scope: 'external',
          externalAct: 'Regulation (EU) No 575/2013',
        }),
      ],
    }),
    locale: 'en',
  };

  it('writes the title, the metadata, one section per unit and the legal line', () => {
    expect(toMarkdown(input, { exportedAt: '2026-09-18' })).toBe(
      [
        '# DORA: Regulation (EU) 2022/2554 on digital operational resilience for the financial sector',
        '',
        `- **Source:** <${DORA_URL}>`,
        '- **Language:** en',
        '- **CELEX:** 32022R2554',
        '- **Exported:** 2026-09-18',
        '',
        '## Article 5: Governance and organisation',
        '',
        `**Link:** [Article 5](${DORA_URL}#art_5)`,
        '',
        '## Article 28: General principles \\| third-party \\*risk\\*',
        '',
        '**Summary**',
        '',
        '- Manage ICT third-party risk as part of the framework.',
        '- Keep a register of information.',
        '- 1\\. Report yearly to the competent authority.',
        '',
        '**Key terms:** ICT third-party service provider; critical or important function',
        '',
        '**References**',
        '',
        '- Article 5(2)',
        '- Article 30',
        '- Annex I',
        '- Article 4(1) of Regulation (EU) No 575/2013',
        '',
        `**Link:** [Article 28](${DORA_URL}#art_28)`,
        '',
        '## Article 30: Key contractual provisions',
        '',
        `**Link:** [Article 30](${DORA_URL}#art_30)`,
        '',
        '---',
        '',
        '_Summaries are generated automatically and do not constitute legal advice._',
        '',
      ].join('\n'),
    );
  });

  it('adds the full text on request, as a block quote that keeps the printed numbering', () => {
    expect(toMarkdown({ document, unitIds: ['art-5'], locale: 'en' }, { includeText: true })).toBe(
      [
        '# DORA: Regulation (EU) 2022/2554 on digital operational resilience for the financial sector',
        '',
        `- **Source:** <${DORA_URL}>`,
        '- **Language:** en',
        '- **CELEX:** 32022R2554',
        '',
        '## Article 5: Governance and organisation',
        '',
        `**Link:** [Article 5](${DORA_URL}#art_5)`,
        '',
        '**Text**',
        '',
        '> 1\\. Financial entities shall have in place an internal governance and control framework.',
        '>',
        '> 2\\. The management body shall:  ',
        '> (a) bear the ultimate responsibility;  ',
        '> \\- approve the \\*policy\\* \\[sic\\].',
        '',
      ].join('\n'),
    );
  });

  it('leaves the text out by default and the legal line out when no summary is exported', () => {
    const markdown = toMarkdown({ ...input, unitIds: ['art-5', 'art-30'] });
    expect(markdown).not.toContain('Financial entities shall');
    expect(markdown).not.toContain('legal advice');
    expect(markdown).not.toContain('---');
    expect(markdown).not.toContain('Exported');
  });

  it('writes the labels and the legal line in French', () => {
    const french = dora([unit('28', 'Principes généraux'), unit('30')], {
      language: 'fr',
      title: 'Règlement (UE) 2022/2554',
      shortTitle: undefined,
    });
    const markdown = toMarkdown(
      {
        document: french,
        unitIds: ['art-28'],
        summaries: { 'art-28': ['Gérer le risque lié aux prestataires tiers.'] },
        keyTerms: { 'art-28': ['prestataire tiers de services TIC'] },
        graph: graphOf({ 'art-28': [ref("l'article 30", { article: '30', targetId: 'art-30' })] }),
        locale: 'fr',
      },
      { exportedAt: '2026-09-18T08:30:00Z' },
    );
    expect(markdown).toBe(
      [
        '# Règlement (UE) 2022/2554',
        '',
        `- **Source :** <${DORA_URL}>`,
        '- **Langue :** fr',
        '- **CELEX :** 32022R2554',
        '- **Exporté le :** 2026-09-18T08:30:00Z',
        '',
        '## Article 28 : Principes généraux',
        '',
        '**Résumé**',
        '',
        '- Gérer le risque lié aux prestataires tiers.',
        '',
        '**Termes clés :** prestataire tiers de services TIC',
        '',
        '**Renvois**',
        '',
        '- Article 30',
        '',
        `**Lien :** [Article 28](${DORA_URL}#art_28)`,
        '',
        '---',
        '',
        '_Les résumés sont générés automatiquement et ne constituent pas un avis juridique._',
        '',
      ].join('\n'),
    );
  });

  it('escapes Markdown in headings, terms and link texts, and protects the link destination', () => {
    const tricky = emptyDocument({
      source: 'eurlex',
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679R(02)',
      title: 'Corrigendum to <Regulation> #679 [GDPR] & co &amp; `code`',
      articles: [unit('1', 'Scope_of_application ~ # | pipes', { anchor: undefined, label: '[Article] 1' })],
    });
    const markdown = toMarkdown({ document: tricky, keyTerms: { 'art-1': ['a|b', '*c*'] }, locale: 'en' });
    expect(markdown).toBe(
      [
        '# Corrigendum to \\<Regulation\\> \\#679 \\[GDPR\\] & co \\&amp; \\`code\\`',
        '',
        '- **Source:** <https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679R(02)>',
        '- **Language:** en',
        '',
        '## \\[Article\\] 1: Scope\\_of\\_application \\~ \\# \\| pipes',
        '',
        '**Key terms:** a\\|b; \\*c\\*',
        '',
        '**Link:** [\\[Article\\] 1](<https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32016R0679R(02)' +
          '#:~:text=%5BArticle%5D%201,Scope_of_application%20~%20%23%20%7C%20pipes>)',
        '',
      ].join('\n'),
    );
  });
});

describe('toJson', () => {
  const document = dora([unit('1', 'Subject matter', { text: 'This Regulation lays down requirements.' }), unit('2')]);
  const input: ExportInput = {
    document,
    summaries: { 'art-1': ['Sets the scope.'] },
    keyTerms: { 'art-1': ['digital operational resilience'] },
    graph: graphOf({ 'art-1': [ref('Article 2', { article: '2', targetId: 'art-2' })] }),
    locale: 'en',
  };

  it('is valid JSON with the documented shape', () => {
    const parsed = JSON.parse(toJson(input, { exportedAt: '2026-09-18T08:30:00Z' })) as ExportJson;
    expect(parsed).toEqual({
      schemaVersion: EXPORT_SCHEMA_VERSION,
      exportedAt: '2026-09-18T08:30:00Z',
      document: {
        id: '32022R2554',
        title: 'Regulation (EU) 2022/2554 on digital operational resilience for the financial sector',
        shortTitle: 'DORA',
        url: DORA_URL,
        language: 'en',
        celex: '32022R2554',
      },
      units: [
        {
          id: 'art-1',
          label: 'Article 1',
          title: 'Subject matter',
          number: '1',
          summary: ['Sets the scope.'],
          keyTerms: ['digital operational resilience'],
          references: [{ label: 'Article 2', scope: 'internal', targetId: 'art-2', externalAct: null }],
          anchorUrl: `${DORA_URL}#art_1`,
        },
        {
          id: 'art-2',
          label: 'Article 2',
          title: null,
          number: '2',
          summary: [],
          keyTerms: [],
          references: [],
          anchorUrl: `${DORA_URL}#art_2`,
        },
      ],
    });
  });

  it('writes the keys in a stable order', () => {
    const parsed = JSON.parse(toJson(input, { exportedAt: '2026-09-18', includeText: true })) as ExportJson;
    expect(Object.keys(parsed)).toEqual(['schemaVersion', 'exportedAt', 'document', 'units']);
    expect(Object.keys(parsed.document)).toEqual(['id', 'title', 'shortTitle', 'url', 'language', 'celex']);
    for (const item of parsed.units) {
      expect(Object.keys(item)).toEqual([
        'id',
        'label',
        'title',
        'number',
        'summary',
        'keyTerms',
        'references',
        'anchorUrl',
        'text',
      ]);
    }
    expect(parsed.units[0]?.text).toBe('This Regulation lays down requirements.');
  });

  it('is deterministic: same input, same bytes, whatever the order of the selection', () => {
    expect(toJson(input)).toBe(toJson(input));
    expect(toJson({ ...input, unitIds: ['art-2', 'art-1'] })).toBe(toJson({ ...input, unitIds: ['art-1', 'art-2'] }));
    expect(toJson(input)).not.toContain('exportedAt');
    expect(toJson(input)).not.toContain('"text"');
  });

  it('is pretty printed and ends with a line break', () => {
    const json = toJson({ document: dora([unit('1')]), locale: 'en' });
    expect(json.startsWith('{\n  "schemaVersion": 1,\n  "document": {\n    "id": "32022R2554",\n')).toBe(true);
    expect(json.endsWith('\n}\n')).toBe(true);
  });
});

describe('a document without units (PDF page)', () => {
  const pdf = emptyDocument({
    source: 'cssf',
    url: 'https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf',
    pageKind: 'pdf',
  });

  it('exports the header row only', () => {
    expect(buildRows({ document: pdf, locale: 'en' })).toEqual([]);
    expect(toCsv({ document: pdf, locale: 'fr' })).toBe(
      `${BOM}document;article;titre;résumé;termes clés;renvois;url_ancre\r\n`,
    );
    expect(toCsv({ document: pdf, locale: 'en' }, { bom: false })).toBe(
      'document,article,title,summary,key_terms,references,anchor_url\r\n',
    );
    expect(toTsv({ document: pdf, locale: 'en' })).toBe(
      'document\tarticle\ttitle\tsummary\tkey_terms\treferences\tanchor_url',
    );
  });

  it('exports a Markdown skeleton', () => {
    expect(toMarkdown({ document: pdf, locale: 'en' })).toBe(
      [
        '# Untitled document',
        '',
        '- **Source:** <https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf>',
        '- **Language:** en',
        '',
        '_No units to export._',
        '',
      ].join('\n'),
    );
    expect(toMarkdown({ document: pdf, locale: 'fr' }, { exportedAt: '2026-09-18' })).toBe(
      [
        '# Document sans titre',
        '',
        '- **Source :** <https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf>',
        '- **Langue :** en',
        '- **Exporté le :** 2026-09-18',
        '',
        '_Aucune unité à exporter._',
        '',
      ].join('\n'),
    );
  });

  it('exports a valid JSON with no units', () => {
    expect(toJson({ document: pdf, locale: 'en' })).toBe(
      [
        '{',
        '  "schemaVersion": 1,',
        '  "document": {',
        '    "id": "https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf",',
        '    "title": "",',
        '    "shortTitle": null,',
        '    "url": "https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf",',
        '    "language": "en",',
        '    "celex": null',
        '  },',
        '  "units": []',
        '}',
        '',
      ].join('\n'),
    );
  });

  it('behaves the same when the selection matches nothing', () => {
    const input: ExportInput = { document: dora([unit('1')]), unitIds: ['art-404'], locale: 'en' };
    expect(records(toCsv(input))).toEqual(['document,article,title,summary,key_terms,references,anchor_url']);
    expect(buildJson(input).units).toEqual([]);
    expect(toMarkdown(input)).toContain('_No units to export._');
  });
});
