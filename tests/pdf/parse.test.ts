import { describe, expect, it } from 'vitest';
import { exportFileName, toCsv } from '@/core/export';
import { findGlossaryTerms } from '@/core/glossary';
import { findOutlineNode, type OutlineNode, type RegDocument } from '@/core/model';
import { buildRefGraph } from '@/core/refs';
import { parsePdfContent } from '@/pdf/parse';
import type { PdfContent, PdfTextItem } from '@/pdf/types';
import { fakePage, loadPdfFixture } from './load';

const CSSF = { url: 'https://www.cssf.lu/wp-content/uploads/file.pdf#page=3', source: 'cssf' } as const;
const EN = loadPdfFixture('circular-cssf-24-847-en');
const FR = loadPdfFixture('circular-cssf-24-847-fr');
const PARTS = loadPdfFixture('circular-cssf-12-552-en');

function parse(content: PdfContent): RegDocument {
  const outcome = parsePdfContent(content, CSSF);
  if (!outcome.ok) throw new Error(outcome.reason);
  return outcome.document;
}

function flat(nodes: readonly OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((node) => [node, ...flat(node.children)]);
}

const points = (document: RegDocument) => document.articles.filter((unit) => unit.kind === 'paragraph');
const allText = (document: RegDocument): string =>
  [...document.articles, ...document.annexes].map((unit) => unit.text).join('\n');
const oneToTwentyEight = Array.from({ length: 28 }, (_, index) => String(index + 1));

describe('Circular CSSF 24/847, English and French', () => {
  const en = parse(EN);
  const fr = parse(FR);

  it('identifies the document from its cover', () => {
    expect(en).toMatchObject({
      title: 'Circular CSSF 24/847 ICT-related incident reporting framework',
      shortTitle: 'CSSF 24/847',
      language: 'en',
      docType: 'circular',
      pageKind: 'legal-text',
      url: 'https://www.cssf.lu/wp-content/uploads/file.pdf',
      notices: [],
    });
    expect(fr).toMatchObject({ shortTitle: 'CSSF 24/847', language: 'fr', docType: 'circular' });
  });

  it('finds the same 28 points in both languages, without a gap', () => {
    expect(points(en).map((unit) => unit.number)).toEqual(oneToTwentyEight);
    expect(points(fr).map((unit) => unit.number)).toEqual(oneToTwentyEight);
    expect(points(en)[14]).toMatchObject({ id: 'pt-15', label: 'Point 15', page: 10 });
  });

  it('builds the same outline in both languages, with the printed titles', () => {
    const shape = (document: RegDocument) => flat(document.outline).map((node) => [node.id, node.articleIds]);
    expect(shape(fr)).toEqual(shape(en));
    expect(flat(en.outline).map((node) => `${node.label}: ${node.title ?? ''}`)).toEqual([
      'Chapter 1: Definitions and scope of application',
      'Section 1.1: Definitions',
      'Section 1.2: Scope of application',
      'Chapter 2: General requirements',
      'Section 2.1: Incidents to be notified',
      'Section 2.2: ICT-related incident classification',
      'Section 2.3: Major ICT-related incident notification',
      expect.stringMatching(/^Chapter 3: Specific requirements/),
      expect.stringMatching(/^Section 3.1: /),
      expect.stringMatching(/^Section 3.2: /),
      'Chapter 4: Date of application',
    ]);
  });

  it('gives every unit a path, a page and a position', () => {
    for (const document of [en, fr]) {
      for (const unit of document.articles) {
        for (const id of unit.path) expect(findOutlineNode(document.outline, id)).toBeDefined();
        expect(unit.page).toBe(document.pdf?.positions[unit.id]?.page);
      }
      const pages = document.articles.map((unit) => unit.page ?? 0);
      expect(pages).toEqual([...pages].sort((a, b) => a - b));
      for (const item of [...flat(document.outline), ...document.annexes]) {
        expect(document.pdf?.positions[item.id]).toBeDefined();
      }
    }
  });

  it('says where each paragraph is printed, and where a text goes on over the page', () => {
    const letters = (text: string) => text.replace(/\s+/g, '');
    for (const [document, content] of [
      [en, EN],
      [fr, FR],
    ] as const) {
      const passages = document.pdf?.passages ?? {};
      for (const { id, text } of [...document.articles, ...document.annexes]) {
        const own = passages[id] ?? [];
        // A heading above its first line is where the entry starts; the text comes on the same page or later.
        expect(own[0], id).toMatchObject({ start: 0 });
        expect(own[0]?.page, id).toBeGreaterThanOrEqual(document.pdf?.positions[id]?.page ?? 0);
        // Every paragraph, plus the lines that open another page.
        let paragraph = 0;
        for (const { length } of text.split('\n\n')) {
          expect(own.map(({ start }) => start)).toContain(paragraph);
          paragraph += length + 2;
        }
        own.forEach(({ start, page, top }, index) => {
          const before = own[index - 1];
          if (before) {
            expect(start).toBeGreaterThan(before.start);
            expect(page * 10_000 - top).toBeGreaterThan(before.page * 10_000 - before.top);
          }
          // The word at this offset is on this page.
          const items = content.pages.find(({ number }) => number === page)?.items ?? [];
          const printed = letters(items.map((item) => item.text).join(''));
          const word = /[\p{L}\p{N}]+/u.exec(text.slice(start))?.[0] ?? '';
          expect(printed, `${id} at ${start}`).toContain(word);
        });
      }
    }
    expect(en.pdf?.passages?.['pt-13']?.map(({ page }) => page)).toEqual([9, 10]);
  });

  it('leaves out running lines, page numbers, contents pages and footnotes, and counts the footnotes', () => {
    expect(allText(en)).not.toMatch(/CIRCULAR CSSF 24\/847|\b\d{1,2}\/24\b|TABLE OF CONTENTS|\.{4}/);
    expect(allText(fr)).not.toMatch(/CIRCULAIRE CSSF 24\/847|TABLE DES MATI\u00c8RES|\.{4}/);
    expect(en.pdf?.footnotes).toBeGreaterThan(5);
    expect(fr.pdf?.footnotes).toBe(en.pdf?.footnotes);
    // The calls go with the notes, even when they sit too high to be on the line.
    expect(points(en)[0]?.text).toContain('listed as essential service in Article 2 of CSSF Regulation');
  });

  it('keeps the annex apart although it has no bookmark', () => {
    expect(en.annexes[0]).toMatchObject({ id: 'anx-I', number: 'I', label: 'Annex I' });
    expect(fr.annexes[0]).toMatchObject({ id: 'anx-I', number: 'I', label: 'Annexe I' });
    expect(points(en).at(-1)?.text).not.toContain('Explanatory notes');
  });

  it('finds the same points and annex without the bookmarks', () => {
    for (const content of [EN, FR]) {
      const document = parse({ ...content, bookmarks: [] });
      expect(points(document).map((unit) => unit.number)).toEqual(oneToTwentyEight);
      expect(flat(document.outline)).toHaveLength(11);
      expect(document.annexes).toHaveLength(1);
    }
  });

  it('feeds the existing cross-references, glossary and exports', () => {
    const graph = buildRefGraph(en);
    expect(Object.values(graph.outgoing).flat()).toContainEqual(
      expect.objectContaining({ kind: 'section', number: '2.2', targetId: 'cpt-2.sct-2-2' }),
    );
    expect(findGlossaryTerms(allText(en), 'en').length).toBeGreaterThan(0);
    const csv = toCsv({ document: en, graph, locale: 'en', exportedAt: '2026-12-24' });
    expect(csv).toContain('Point 15');
    expect(csv).toContain('Chapter 2');
  });
});

describe('Circular CSSF 12/552: numbering that restarts', () => {
  it('names the part in the id of the points', () => {
    const document = parse(PARTS);
    const ids = points(document).map((unit) => unit.id);
    expect(ids.slice(0, 2)).toEqual(['prt-I.pt-1', 'prt-II.pt-1']);
    expect(new Set(document.articles.map((unit) => unit.id)).size).toBe(document.articles.length);
    expect(points(document)[1]).toMatchObject({ number: '1', label: 'Point 1', page: 12 });
  });

  it('drops contents pages whose entries take two lines, tagged or not', () => {
    const withoutRole = (item: PdfTextItem): PdfTextItem => ({ ...item, role: undefined });
    const untagged = {
      ...PARTS,
      pages: PARTS.pages.map((page) => ({ ...page, items: page.items.map(withoutRole) })),
    };
    for (const content of [PARTS, untagged]) {
      expect(allText(parse(content))).not.toMatch(/Internal audit charter|Know-your-\s?structure/);
    }
  });
});

describe('cases made by hand', () => {
  const filler = 'The institution shall keep a complete record of the arrangements in place.';

  it('joins a cut word, keeps a real hyphen and splits paragraphs', () => {
    const document = parse({
      bookmarks: [],
      pages: [
        fakePage(1, [
          { text: '1. The regulation applies to every In-', gap: 20 },
          'Scope Entity named in the regu-',
          'lation, and to each sub-',
          'contractor.',
          { text: 'A second paragraph of the same point.', gap: 20 },
          { text: '2. Second point.', gap: 20 },
          { text: '3. Third point.', gap: 20 },
        ]),
      ],
    });
    expect(document.articles[0]?.paragraphs.map((paragraph) => paragraph.text)).toEqual([
      'The regulation applies to every In-Scope Entity named in the regulation, and to each sub-contractor.',
      'A second paragraph of the same point.',
    ]);
    expect(document.articles[0]?.text).toBe(
      document.articles[0]?.paragraphs.map((paragraph) => paragraph.text).join('\n\n'),
    );
  });

  it('does not take a list numbered inside a point for the next points', () => {
    const document = parse({
      bookmarks: [],
      pages: [
        fakePage(1, [
          { text: '1. First point.', gap: 20 },
          { text: '2. Second point, with a list:', gap: 20 },
          { text: '1. an item', x: 80 },
          { text: '2. another item', x: 80 },
          { text: '3. Third point.', gap: 20 },
          { text: '4. Fourth point.', gap: 20 },
        ]),
      ],
    });
    expect(points(document).map((unit) => unit.number)).toEqual(['1', '2', '3', '4']);
    expect(document.articles[1]?.text).toContain('2. another item');
  });

  it('finds the points of a file with another margin on even pages', () => {
    const page = (number: number) =>
      fakePage(
        number,
        [0, 1, 2].map((at) => ({
          text: `${(number - 1) * 3 + at + 1}. ${filler}`,
          gap: 20,
          x: number % 2 === 0 ? 57 : 77,
        })),
      );
    const document = parse({ bookmarks: [], pages: [page(1), page(2), page(3), page(4)] });
    expect(points(document).map((unit) => Number(unit.number))).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  });

  it('tells the reader when a point number is missing', () => {
    const lines = ['1. One.', '2. Two.', '4. Four.', '5. Five.'].map((text) => ({ text, gap: 20 }));
    expect(parse({ bookmarks: [], pages: [fakePage(1, lines)] }).notices).toEqual(['partial']);
  });

  it('turns a file with headings only into sections', () => {
    const document = parse({
      bookmarks: [],
      pages: [
        fakePage(1, [{ text: 'Report on supervision', size: 20 }, { text: filler, gap: 40 }, filler]),
        fakePage(2, [
          { text: '1. Purpose', size: 14 },
          { text: filler, gap: 24 },
          { text: '2. Scope', size: 14, gap: 40 },
          { text: filler, gap: 24 },
        ]),
      ],
    });
    expect(document.articles.map((unit) => [unit.id, unit.kind, unit.label, unit.title, unit.page])).toEqual([
      ['sec-intro', 'section', '\u00a7', 'Report on supervision', 1],
      ['sec-1', 'section', '1', 'Purpose', 2],
      ['sec-2', 'section', '2', 'Scope', 2],
    ]);
    expect(document.rootArticleIds).toEqual(['sec-intro', 'sec-1', 'sec-2']);
  });

  it('keeps a heading with nothing under it, such as a repealed chapter', () => {
    const heading = (text: string) => ({ text, size: 14, gap: 30 });
    const outlineOf = (lines: Parameters<typeof fakePage>[1]) =>
      parse({ bookmarks: [], pages: [fakePage(1, [{ text: 'Circular CSSF 00/00', size: 20 }]), fakePage(2, lines)] });
    const sections = outlineOf([
      heading('Chapter A. Repealed'),
      heading('Chapter B. Scope'),
      { text: filler, gap: 24 },
      filler,
    ]);
    expect(sections.articles.map((unit) => unit.text)).toEqual(['Repealed', `${filler} ${filler}`]);
    const numbered = [1, 2, 3].map((number) => ({ text: `${number}. ${filler}`, gap: 24 }));
    const mixed = outlineOf([heading('Chapter A. Repealed'), heading('Chapter B. Scope'), ...numbered]);
    expect(mixed.outline.map((node) => [node.id, node.articleIds.length])).toEqual([
      ['cpt-A', 0],
      ['cpt-B', 3],
    ]);
  });

  it('reads an act printed article by article, with its recitals', () => {
    const article = (number: number, title: string) => [
      { text: `Article ${number}`, gap: 30, x: 280 },
      { text: title, gap: 16, x: 250, font: 'bold' },
      { text: `1. ${filler}`, gap: 24 },
      { text: `2. ${filler}`, gap: 24 },
    ];
    const outcome = parsePdfContent(
      {
        bookmarks: [],
        pages: [
          fakePage(1, ['REGULATION (EU) 2022/2554', ...[1, 2, 3].map((n) => ({ text: `(${n}) ${filler}`, gap: 24 }))]),
          fakePage(2, [...article(1, 'Subject matter'), ...article(2, 'Scope'), ...article(3, 'Definitions')]),
        ],
      },
      { url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32022R2554', source: 'eurlex' },
    );
    if (!outcome.ok) throw new Error(outcome.reason);
    const { document } = outcome;
    expect(document).toMatchObject({ id: '32022R2554', celex: '32022R2554', docType: 'regulation' });
    expect(document.recitals.map((recital) => recital.id)).toEqual(['rct-1', 'rct-2', 'rct-3']);
    expect(document.articles.filter((unit) => unit.kind === 'article')).toHaveLength(3);
    expect(document.articles.at(-1)).toMatchObject({ id: 'art-3', label: 'Article 3', title: 'Definitions', page: 2 });
    expect(document.articles.at(-1)?.paragraphs.map((paragraph) => paragraph.number)).toEqual(['1', '2']);
  });

  const titles = (document: RegDocument) =>
    [...flat(document.outline), ...document.articles].map((item) => `${item.label} ${item.title ?? ''}`.trim());
  const sized = (text: string, size: number, gap = 30) => ({ text, size, gap });

  it('ignores the bookmarks left on the lines of the contents (Basel Committee files)', () => {
    const parts = ['I. Introduction', 'II. Definition', 'III. Governance'];
    const bookmarks = [
      ...parts.map((title, at) => ({ title: `${title} ${at + 1}`, depth: 1, page: 2, top: 700 - at * 20 })),
      ...parts.map((title, at) => ({ title, depth: 1, page: at + 3, top: 760 })),
    ];
    const footer = (number: string) => ({ text: `Principles for resilience ${number}`, size: 7, y: 40 });
    const document = parse({
      bookmarks,
      pages: [
        fakePage(1, [sized('Principles for resilience', 20)]),
        fakePage(2, ['Contents', ...parts.map((title, at) => `${title}${'.'.repeat(40)}${at + 1}`), footer('iii')]),
        ...parts.map((title, at) => fakePage(at + 3, [sized(title, 14), filler, filler, footer(String(at + 1))])),
      ],
    });
    expect(document.articles.map((unit) => [unit.label, unit.title, unit.page])).toEqual([
      ['I', 'Introduction', 3],
      ['II', 'Definition', 4],
      ['III', 'Governance', 5],
    ]);
  });

  it('drops a list of contents without a title, in a file without bookmarks (EBA final reports)', () => {
    const parts = ['1. Executive summary', '2. Background', '3. Guidelines', '4.1 Impact assessment'];
    const document = parse({
      bookmarks: [],
      pages: [
        fakePage(1, [sized('Final report', 20)]),
        fakePage(
          2,
          parts.map((title, at) => ({ text: `${title} ${at + 4}`, gap: 20 })),
        ),
        ...parts.map((title, at) => fakePage(at + 3, [sized(title, 14), { text: filler, gap: 24 }, filler])),
      ],
    });
    expect(document.articles.map((unit) => unit.title)).toEqual([
      'Executive summary',
      'Background',
      'Guidelines',
      'Impact assessment',
    ]);
    expect(allText(document)).not.toMatch(/summary 4|assessment 7/);
  });

  it('takes a heading on two lines whole when the bookmark names it, even with wide spacing', () => {
    const page = [
      { text: 'Section 4.1.3. Arrangements relating to internal control', size: 10.6, font: 'bold', gap: 30 },
      { text: 'functions', size: 10.6, font: 'bold', gap: 18.1, x: 150 },
      ...[1, 2, 3].map((number) => ({ text: `${number}. ${filler}`, gap: 24 })),
      { text: 'Section 4.1.4. Policy', size: 10.6, font: 'bold', gap: 30 },
      { text: `4. ${filler}`, gap: 24 },
    ];
    const bookmark = (title: string, top: number) => ({ title, depth: 1, page: 1, top });
    const document = parse({
      bookmarks: [
        bookmark('Section 4.1.3. Arrangements relating to internal control functions', 750),
        bookmark('Section 4.1.4. Policy', 640),
      ],
      pages: [fakePage(1, page)],
    });
    expect(titles(document)).toEqual([
      'Section 4.1.3 Arrangements relating to internal control functions',
      'Section 4.1.4 Policy',
      ...['Point 1', 'Point 2', 'Point 3', 'Point 4'],
    ]);
  });

  it('does not take the copy of the title on the second page for a heading', () => {
    const document = parse({
      bookmarks: [],
      pages: [
        fakePage(1, [sized('Circulaire CSSF 20/750', 20), sized('Exigences en matière de gestion des risques', 16)]),
        fakePage(2, [
          sized('Circulaire CSSF 20/750', 14),
          'telle que modifiée par les circulaires CSSF 22/828 et CSSF 25/881',
          sized('Exigences en matière de gestion', 12),
          sized('des risques', 12, 15),
          { text: filler, gap: 40 },
          sized('Chapitre 1. Définitions', 12),
          ...[1, 2, 3].map((number) => ({ text: `${number}. ${filler}`, gap: 24 })),
        ]),
      ],
    });
    expect(titles(document).filter((title) => title.includes('Exigences'))).toEqual([]);
    expect(document.outline.map((node) => node.label)).toEqual(['Chapitre 1']);
  });

  it('removes the brackets left by a footnote number, and only those', () => {
    const page = fakePage(1, [
      { text: '1. Financial entities (', gap: 20 },
      { text: '2. The function f() is quoted.', gap: 20 },
      { text: '3. Third point.', gap: 20 },
    ]);
    const [first] = page.items;
    const right = first!.x + first!.width;
    page.items.push(
      { ...first!, text: '51', x: right, y: first!.y + 3, width: 5, size: 5 },
      { ...first!, text: ') should keep a register.', x: right + 5, width: 120 },
    );
    const document = parse({ bookmarks: [], pages: [page] });
    expect(document.articles[0]?.text).toBe('Financial entities should keep a register.');
    expect(document.articles[1]?.text).toBe('The function f() is quoted.');
  });

  describe('acts of the Official Journal', () => {
    const address = 'https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:';
    const parseAct = (content: PdfContent, celex = '32022R2554'): RegDocument => {
      const outcome = parsePdfContent(content, { url: address + celex, source: 'eurlex' });
      if (!outcome.ok) throw new Error(outcome.reason);
      return outcome.document;
    };
    const article = (number: number) => [
      { text: `Article ${number}`, gap: 30, x: 280 },
      { text: `Title ${number}`, gap: 16, x: 250, font: 'bold' },
      { text: filler, gap: 24 },
    ];
    const division = (text: string) => ({ text, gap: 30, x: 280 });

    it('finds the chapters and sections printed alone on their line, with the title under them', () => {
      const document = parseAct({
        bookmarks: [],
        pages: [
          fakePage(1, [
            { text: 'REGULATION (EU) 2022/2554 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL', font: 'bold' },
            { text: 'of 14 December 2022', font: 'bold' },
            { text: 'on digital operational resilience', font: 'bold' },
            { text: filler, gap: 30 },
            ...[division('CHAPTER I'), division('General provisions'), ...article(1)],
            ...[division('CHAPTER II'), division('ICT risk'), division('management'), division('Section I')],
            ...article(2),
          ]),
          fakePage(2, [division('Section II'), division('Testing'), ...article(3), 'as referred to in', 'Chapter II']),
        ],
      });
      expect(flat(document.outline).map((node) => [node.id, node.title, node.articleIds])).toEqual([
        ['cpt-I', 'General provisions', ['art-1']],
        ['cpt-II', 'ICT risk management', []],
        ['cpt-II.sct-I', undefined, ['art-2']],
        ['cpt-II.sct-II', 'Testing', ['art-3']],
      ]);
      expect(document).toMatchObject({
        ...{ shortTitle: 'DORA', celex: '32022R2554', docType: 'regulation', notices: [] },
        title:
          'REGULATION (EU) 2022/2554 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL of 14 December 2022 on digital operational resilience',
      });
      expect(exportFileName(document, 'json')).toBe('zereglens-dora-32022R2554.json');
    });

    it('warns when articles are missing or no title can be read, and names the act by its CELEX number', () => {
      const old = parseAct(
        { bookmarks: [], pages: [fakePage(1, [filler, ...article(1), ...article(3), ...article(4)])] },
        '31977L0780',
      );
      expect(old).toMatchObject({ title: 'CELEX 31977L0780', docType: 'directive', notices: ['partial'] });
      const heading = { text: 'Directive 2013/36/EU', font: 'bold' };
      const gap = parseAct({ bookmarks: [], pages: [fakePage(1, [heading, ...[1, 2, 4].flatMap(article)])] });
      expect(gap.notices).toEqual(['partial']);
      const whole = parseAct({ bookmarks: [], pages: [fakePage(1, [heading, ...[1, 2, 3].flatMap(article)])] });
      expect(whole.notices).toEqual([]);
    });
  });

  it('returns a reason, not an empty document, when there is no text', () => {
    const scan = { bookmarks: [], pages: [fakePage(1, ['12']), fakePage(2, []), fakePage(3, [filler])] };
    expect(parsePdfContent(scan, CSSF)).toEqual({ ok: false, reason: 'no-text-layer' });
    expect(parsePdfContent({ bookmarks: [], pages: [] }, CSSF)).toEqual({ ok: false, reason: 'no-text-layer' });
  });
});
