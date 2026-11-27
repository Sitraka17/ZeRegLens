import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERF_TEST, describeMeasurement, expectWithin, measure } from '../helpers/perf';
import { bisAdapter, paragraphBlocks, pointLabel, readSidebar, renderLines } from '@/adapters/bis';
import type { ElementSink } from '@/adapters/types';
import type { Article, OutlineNode, RegDocument } from '@/core/model';

/** Counts and excerpts asserted here are the machine-computed ground truth of tests/fixtures/bis/NOTES.md. */
const FIXTURES = resolve(__dirname, '../fixtures');
const MANIFEST = JSON.parse(readFileSync(resolve(FIXTURES, 'bis/manifest.json'), 'utf8')) as {
  file: string;
  url: string;
}[];

const PUBLICATIONS = [
  'bcbs239-publication-page',
  'bcbs-d516-operational-resilience-publication-page',
  'bcbs-d559-bcbs239-progress-report-publication-page',
  'bcbs230-core-principles-consolidated-publication-page',
  'cpmi-d101-pfmi-publication-page',
] as const;
const FRAMEWORK = [
  'basel-framework-ope-10-chapter',
  'basel-framework-ope-25-chapter',
  'basel-framework-ope-25-chapter-rendered',
  'basel-framework-cap-10-chapter',
  'basel-framework-ope-standard-all-chapters',
] as const;
const LISTING = 'basel-framework-ope-standard-listing';

function load(name: string): { dom: Document; url: string } {
  const entry = MANIFEST.find((item) => item.file === `${name}.html`);
  if (!entry) throw new Error(`Fixture ${name} is not in the manifest`);
  const html = readFileSync(resolve(FIXTURES, 'bis', entry.file), 'utf8');
  return { dom: new DOMParser().parseFromString(html, 'text/html'), url: entry.url };
}

function parse(name: string, sink?: ElementSink): RegDocument {
  const { dom, url } = load(name);
  return bisAdapter.parseDocument(dom, { url, ...(sink ? { sink } : {}) });
}

function html(body: string, bodyClass = ''): Document {
  return new DOMParser().parseFromString(
    `<!doctype html><html lang="en"><head><title>Test</title></head><body class="${bodyClass}">${body}</body></html>`,
    'text/html',
  );
}

function unit(doc: RegDocument, id: string): Article {
  const found = doc.articles.find((article) => article.id === id);
  if (!found) throw new Error(`No unit ${id}`);
  return found;
}

function flatten(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

function linesOf(article: Article): string[] {
  return article.text.split('\n').filter((line) => line !== '');
}

/** Length as the notes measured it: labels generated from CSS counters removed, white space collapsed. */
function groundTruthLength(article: Article): number {
  return article.text.replace(/^\((?:\d+|[a-h])\) /gm, '').replace(/\s+/g, ' ').length;
}

/** Points per level: "(1)" generated, "(a)" generated, "(i)" typed by hand in the source. */
function pointCounts(article: Article): [number, number, number] {
  const lines = linesOf(article);
  return [
    lines.filter((line) => /^\(\d+\) /.test(line)).length,
    lines.filter((line) => /^\([a-h]\) /.test(line)).length,
    lines.filter((line) => /^\((?:i{1,3}|iv|vi{0,3}|ix|x)\) /.test(line)).length,
  ];
}

describe('bisAdapter.matches', () => {
  it('declares the canonical host only', () => {
    expect(bisAdapter.id).toBe('bis');
    expect(bisAdapter.hosts).toEqual(['www.bis.org']);
    // The Basel Framework is server-rendered: nothing to wait for.
    expect(bisAdapter.clientRendered).toBeFalsy();
  });

  it.each([
    'https://www.bis.org/publications/201301-guidelines-principles-effective-risk-data-aggregation-and-risk-reporting',
    'https://www.bis.org/publications/202103-guidelines-principles-operational-resilience',
    // CPMI slugs have no YYYYMM prefix.
    'https://www.bis.org/publications/principles-financial-market-infrastructures',
    'https://www.bis.org/publications/principles-financial-market-infrastructures/',
    'https://www.bis.org/committees/bcbs/basel-framework/standard/ope/10/inforce/2023-01-01/published/2024-07-05',
    'https://www.bis.org/committees/bcbs/basel-framework/standard/ope/25/inforce/2023-01-01/published/2024-07-05#25.14',
    'https://www.bis.org/committees/bcbs/basel-framework/standard/ope?allChapters=true',
    // Same path as the all-chapters view: accepted, the DOM then says "listing".
    'https://www.bis.org/committees/bcbs/basel-framework/standard/ope',
  ])('accepts %s', (url) => {
    expect(bisAdapter.matches(new URL(url))).toBe(true);
  });

  it.each([
    // PDFs
    'https://www.bis.org/publications/201301-guidelines-principles-effective-risk-data-aggregation-and-risk-reporting.pdf',
    'https://www.bis.org/committees/bcbs/basel-framework/81448/chapter.pdf',
    'https://www.bis.org/committees/bcbs/basel-framework/OPE/standard-no-footnotes.pdf',
    'https://www.bis.org/committees/bcbs/basel-framework/standard/ope/10/chapter.PDF',
    // Listings, section pages, press releases
    'https://www.bis.org/',
    'https://www.bis.org/publications',
    'https://www.bis.org/publications/research/working-papers',
    'https://www.bis.org/committees/bcbs/publications',
    'https://www.bis.org/committees/bcbs/basel-framework',
    'https://www.bis.org/committees/bcbs/basel-framework/standard/',
    'https://www.bis.org/committees/bcbs/basel-framework/timeline?standard=OPE&chapter=10',
    'https://www.bis.org/media-releases/20120416-new-standards-financial-market-infrastructures-issued-cpss-iosco',
    // Legacy URLs redirect before any content script runs.
    'https://www.bis.org/publ/bcbs239.htm',
    'https://www.bis.org/basel_framework/chapter/OPE/10.htm',
    // Other hosts
    'https://bis.org/publications/principles-financial-market-infrastructures',
    'https://www.bis.org.example.com/publications/principles-financial-market-infrastructures',
    'https://www.eba.europa.eu/publications/principles-financial-market-infrastructures',
    'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
  ])('rejects %s', (url) => {
    expect(bisAdapter.matches(new URL(url))).toBe(false);
  });
});

describe('publication landing pages', () => {
  it('parses BCBS 239 (priority document)', () => {
    const { url } = load('bcbs239-publication-page');
    const doc = parse('bcbs239-publication-page');
    expect(doc).toMatchObject({
      schemaVersion: 1,
      source: 'bis',
      id: url,
      url,
      title: 'Principles for effective risk data aggregation and risk reporting',
      shortTitle: 'BCBS 239',
      language: 'en',
      pageKind: 'landing',
      docType: 'standard',
      notices: ['landing-page'],
      outline: [],
      recitals: [],
      annexes: [],
      rootArticleIds: ['sec-intro'],
    });
    expect(doc.attachments).toEqual([
      {
        title: 'PDF (28 Pages)',
        url: 'https://www.bis.org/publications/201301-guidelines-principles-effective-risk-data-aggregation-and-risk-reporting.pdf',
        type: 'pdf',
      },
    ]);

    // The principles are only in the PDF: the abstract is the single unit of the page.
    expect(doc.articles).toHaveLength(1);
    const abstract = unit(doc, 'sec-intro');
    expect(abstract).toMatchObject({ kind: 'section', title: 'Summary', path: [] });
    expect(abstract.paragraphs).toHaveLength(3);
    expect(abstract.text.startsWith('The financial crisis that began in 2007 revealed that many b')).toBe(true);
    expect(abstract.paragraphs[2]?.text).toContain('issued for consultation in June 2012');
  });

  it.each([
    {
      name: 'bcbs-d516-operational-resilience-publication-page',
      title: 'Principles for operational resilience',
      docType: 'standard',
      shortTitle: undefined,
      units: 1,
      lines: 1,
      start: 'With this document, the Basel Committee seeks to promote a p',
      pdf: 'https://www.bis.org/publications/202103-guidelines-principles-operational-resilience.pdf',
      pdfTitle: 'PDF (12 Pages)',
      attachments: 1,
    },
    {
      // Ends with the very title of BCBS 239, but it is a progress report: no short title, not a standard.
      name: 'bcbs-d559-bcbs239-progress-report-publication-page',
      title: 'Progress in adopting the Principles for effective risk data aggregation and risk reporting',
      docType: 'publication',
      shortTitle: undefined,
      units: 1,
      lines: 4,
      start: '',
      pdf: 'https://www.bis.org/publications/202311-implementation-reports-progress-adopting-principles-effective-risk-data-aggregation-and-risk-reporting.pdf',
      pdfTitle: 'PDF (21 Pages)',
      attachments: 1,
    },
    {
      // 9 `p` (one of them empty) and a 3-item `ul`: 8 + 3 lines.
      name: 'bcbs230-core-principles-consolidated-publication-page',
      title: 'Core principles for effective banking supervision',
      docType: 'standard',
      shortTitle: 'BCP',
      units: 1,
      lines: 11,
      start: 'Note: This standard has been integrated into the consolidate',
      pdf: 'https://www.bis.org/publications/201209-standards-core-principles-effective-banking-supervision.pdf',
      pdfTitle: 'PDF (85 Pages)',
      attachments: 1,
    },
    {
      // 3 `h3` sections holding the 7 `p` of the abstract; main PDF plus the 4 additional files.
      name: 'cpmi-d101-pfmi-publication-page',
      title: 'Principles for financial market infrastructures',
      docType: 'standard',
      shortTitle: 'PFMI',
      units: 3,
      lines: 7,
      start: 'The Principles for financial market infrastructures (PFMI) contain new and more demanding',
      pdf: 'https://www.bis.org/publications/principles-financial-market-infrastructures.pdf',
      pdfTitle: 'PDF (188 Pages)',
      attachments: 5,
    },
  ])('parses $name', (expected) => {
    const doc = parse(expected.name);
    expect(doc.pageKind).toBe('landing');
    expect(doc.notices).toEqual(['landing-page']);
    expect(doc.language).toBe('en');
    expect(doc.title).toBe(expected.title);
    expect(doc.docType).toBe(expected.docType);
    expect(doc.shortTitle).toBe(expected.shortTitle);
    expect(doc.articles).toHaveLength(expected.units);
    expect(doc.articles.reduce((sum, article) => sum + article.paragraphs.length, 0)).toBe(expected.lines);
    expect(doc.articles[0]?.text.startsWith(expected.start)).toBe(true);
    expect(doc.rootArticleIds).toEqual(doc.articles.map((article) => article.id));
    expect(doc.outline).toEqual([]);
    expect(doc.recitals).toEqual([]);
    expect(doc.annexes).toEqual([]);
    expect(doc.attachments).toHaveLength(expected.attachments);
    expect(doc.attachments[0]).toEqual({ title: expected.pdfTitle, url: expected.pdf, type: 'pdf' });
  });

  it('turns the headings of the PFMI abstract into sections and keeps the comment letters out', () => {
    const doc = parse('cpmi-d101-pfmi-publication-page');
    expect(doc.articles.map((article) => [article.id, article.title, article.paragraphs.length])).toEqual([
      ['sec-1', 'Final version of the Principles for financial market infrastructures', 4],
      ['sec-2', 'Assessment methodology and disclosure framework', 1],
      ['sec-3', 'Other documents', 2],
    ]);
    // 35 PDF anchors in the article: 2 for the main document, 4 additional files, 29 comment letters.
    expect(doc.attachments.slice(1)).toEqual([
      { title: 'Cover note', url: 'https://www.bis.org/publications/cpmi-paper/d101d.pdf', type: 'pdf' },
      { title: 'Summary note', url: 'https://www.bis.org/publications/cpmi-paper/d101e.pdf', type: 'pdf' },
      {
        title: 'Assessment methodology for the principles for FMIs and the responsibilities of authorities',
        url: 'https://www.bis.org/publications/cpmi-paper/d101b.pdf',
        type: 'pdf',
      },
      {
        title: 'Disclosure framework for financial market infrastructures',
        url: 'https://www.bis.org/publications/cpmi-paper/d101c.pdf',
        type: 'pdf',
      },
    ]);
    expect(doc.attachments.some((attachment) => attachment.url.includes('apcsdg'))).toBe(false);
  });

  it('reads the metadata sidebar', () => {
    const bcbs239 = readSidebar(load('bcbs239-publication-page').dom);
    expect([...bcbs239.keys()]).toEqual(['type', 'series', 'date published', 'status', 'sources', 'topics']);
    expect(bcbs239.get('series')).toEqual(['Guidelines']);
    expect(bcbs239.get('date published')).toEqual(['09 January 2013']);
    expect(bcbs239.get('status')).toEqual(['Current']);
    expect(bcbs239.get('sources')).toEqual(['BCBS']);
    expect(bcbs239.get('topics')).toEqual(['Operational risk', 'Governance', 'Macroprudential / systemic importance']);

    const pfmi = readSidebar(load('cpmi-d101-pfmi-publication-page').dom);
    expect([...pfmi.keys()]).toEqual(['type', 'series', 'date published', 'sources']);
    expect(pfmi.get('series')).toEqual(['CPMI Papers 101']);
    expect(readSidebar(load('bcbs230-core-principles-consolidated-publication-page').dom).get('status')).toEqual([
      'Consolidated',
    ]);
    expect(readSidebar(load(LISTING).dom).size).toBe(0);
  });

  it('does not call the consultative version BCBS 239', () => {
    const dom = html(
      '<article about="/publications/x"><h1 class="hero-publication__heading">Principles for effective risk data aggregation and risk reporting</h1></article>',
      'node-type--publication',
    );
    const consultation = bisAdapter.parseDocument(dom, {
      url: 'https://www.bis.org/publications/201206-consultation-principles-effective-risk-data-aggregation-and-risk-reporting',
    });
    expect(consultation.pageKind).toBe('landing');
    expect(consultation.shortTitle).toBeUndefined();
    expect(consultation.docType).toBe('publication');
    expect(consultation.articles).toEqual([]);

    // Same page under the final slug: recognised from the URL as well as from the title.
    const final = bisAdapter.parseDocument(html('<h1 class="hero-publication__heading">Edited title</h1>'), {
      url: 'https://www.bis.org/publications/201301-guidelines-principles-effective-risk-data-aggregation-and-risk-reporting',
    });
    expect(final).toMatchObject({ pageKind: 'landing', shortTitle: 'BCBS 239', docType: 'standard' });
  });
});

describe('Basel Framework chapters', () => {
  it.each([
    {
      name: 'basel-framework-ope-10-chapter',
      title: 'OPE10 Definitions and application',
      shortTitle: 'OPE10',
      units: 6,
      headings: 3,
      first: '10.1',
      last: '10.6',
      firstHeading: ['Definition of operational risk', 'bf-header-85424'],
      lastHeading: ['Application of the standardised approach within a banking group', 'bf-header-85429'],
      node: '81448',
      withPoints: ['10.3'],
    },
    {
      name: 'basel-framework-ope-25-chapter',
      title: 'OPE25 Standardised approach',
      shortTitle: 'OPE25',
      units: 35,
      headings: 9,
      first: '25.1',
      last: '25.35',
      firstHeading: ['Introduction', 'bf-header-85433'],
      lastHeading: ['Disclosure', 'bf-header-85475'],
      node: '81449',
      withPoints: ['25.1', '25.26', '25.27'],
    },
    {
      name: 'basel-framework-cap-10-chapter',
      title: 'CAP10 Definition of eligible capital',
      shortTitle: 'CAP10',
      units: 26,
      headings: 6,
      first: '10.1',
      last: '10.26',
      firstHeading: ['Components of capital', 'bf-header-89540'],
      lastHeading: [
        'Minority interest (ie non-controlling interest) and other capital issued out of consolidated subsidiaries that is held by third parties',
        'bf-header-89564',
      ],
      node: '81572',
      withPoints: [
        ...['10.1', '10.6', '10.8', '10.9', '10.11', '10.12'],
        ...['10.14', '10.16', '10.20', '10.21', '10.23', '10.25'],
      ],
    },
  ])('parses $name', (expected) => {
    const doc = parse(expected.name);
    expect(doc).toMatchObject({
      source: 'bis',
      pageKind: 'legal-text',
      docType: 'standard',
      language: 'en',
      title: expected.title,
      shortTitle: expected.shortTitle,
      notices: [],
      recitals: [],
      annexes: [],
      rootArticleIds: [],
    });
    expect(doc.url).toBe(load(expected.name).url);

    expect(doc.articles).toHaveLength(expected.units);
    expect(doc.articles.every((article) => article.kind === 'paragraph' && article.title === undefined)).toBe(true);
    expect(doc.articles.every((article) => article.id === `par-${article.number}`)).toBe(true);
    expect(doc.articles.every((article) => article.label === article.number && article.anchor === article.number)).toBe(
      true,
    );
    expect(doc.articles.every((article) => article.text.length > 0)).toBe(true);
    expect(doc.articles[0]?.number).toBe(expected.first);
    expect(doc.articles.at(-1)?.number).toBe(expected.last);

    // Flat, unnumbered h4 sections.
    expect(doc.outline).toHaveLength(expected.headings);
    expect(doc.outline.map((node) => node.id)).toEqual(doc.outline.map((_, index) => `hdg-${index + 1}`));
    expect(doc.outline.every((node) => node.kind === 'heading' && node.children.length === 0)).toBe(true);
    expect([doc.outline[0]?.label, doc.outline[0]?.anchor]).toEqual(expected.firstHeading);
    expect([doc.outline.at(-1)?.label, doc.outline.at(-1)?.anchor]).toEqual(expected.lastHeading);
    expect(doc.outline.flatMap((node) => node.articleIds)).toEqual(doc.articles.map((article) => article.id));

    expect(doc.attachments).toEqual([
      {
        title: 'PDF',
        url: `https://www.bis.org/committees/bcbs/basel-framework/${expected.node}/chapter.pdf`,
        type: 'pdf',
      },
      {
        title: 'PDF (no FAQ)',
        url: `https://www.bis.org/committees/bcbs/basel-framework/${expected.node}/chapter-no-footnotes.pdf`,
        type: 'pdf',
      },
    ]);

    // Paragraphs with a top-level `ol`: the "(1)" label is generated, it is not in the DOM.
    const withPoints = doc.articles.filter((article) => linesOf(article).some((line) => line.startsWith('(1) ')));
    expect(withPoints.map((article) => article.number)).toEqual(expected.withPoints);
  });

  it('builds OPE10 units with their path, anchor and clean text', () => {
    const doc = parse('basel-framework-ope-10-chapter');
    expect(doc.outline.map((node) => node.articleIds)).toEqual([
      ['par-10.1'],
      ['par-10.2', 'par-10.3'],
      ['par-10.4', 'par-10.5', 'par-10.6'],
    ]);

    const first = unit(doc, 'par-10.1');
    expect(first).toMatchObject({ kind: 'paragraph', number: '10.1', label: '10.1', anchor: '10.1', path: ['hdg-1'] });
    // Footnote call "1" sat between "legal risk," and "but excludes".
    expect(first.text).toBe(
      'Operational risk is defined as the risk of loss resulting from inadequate or failed internal processes, ' +
        'people and systems or from external events. This definition includes legal risk, but excludes strategic ' +
        'and reputational risk.',
    );
    expect(first.text).toHaveLength(230);
    expect(first.text).not.toContain('punitive damages');

    const last = unit(doc, 'par-10.6');
    expect(last.path).toEqual(['hdg-3']);
    expect(last.text).toHaveLength(368);
    expect(last.text.startsWith('In case a subsidiary of a bank belonging to bucket 2 or higher does not meet')).toBe(
      true,
    );
  });

  it('labels the points of OPE10.3 and keeps them with their introduction', () => {
    const points = unit(parse('basel-framework-ope-10-chapter'), 'par-10.3');
    expect(points.paragraphs).toHaveLength(1);
    const lines = linesOf(points);
    expect(lines).toHaveLength(12);
    expect(lines[0]).toBe('The following profit and loss items do not contribute to any of the items of the BI:');
    expect(lines[1]).toBe('(1) Income and expenses from insurance or reinsurance businesses.');
    expect(lines[11]).toBe('(11) Corporate income tax (tax based on profits including current tax and deferred).');
    expect(pointCounts(points)).toEqual([11, 0, 0]);
    expect(groundTruthLength(points)).toBe(1401);
  });

  it('renders content tables row by row', () => {
    const ope10 = unit(parse('basel-framework-ope-10-chapter'), 'par-10.2');
    expect(ope10.paragraphs).toHaveLength(2);
    expect(ope10.paragraphs[0]?.text).toBe('Table 1 defines the components of the Business Indicator (BI).');
    expect(ope10.paragraphs[1]?.text.split('\n').slice(0, 2)).toEqual([
      'Business Indicator definitions | Table 1',
      'BI component | Income statement or balance sheet items | Description | Typical sub-items',
    ]);

    const ope25 = parse('basel-framework-ope-25-chapter');
    const coefficients = unit(ope25, 'par-25.7').paragraphs[1]?.text.split('\n') ?? [];
    // 6 `tr` in the source, the last one an empty zero-height spacer.
    expect(coefficients).toEqual([
      'BI ranges and marginal coefficients | Table 1',
      'Bucket | BI range (in \u20acbn) | BI marginal coefficients (\u03b1i)',
      '1 | \u22641 | 12%',
      '2 | 1 < BI \u226430 | 15%',
      '3 | > 30 | 18%',
    ]);
    // Table 2: 23 `tr`, again with a trailing spacer made of non-breaking spaces.
    const eventTypes = unit(ope25, 'par-25.17').paragraphs.at(-1)?.text.split('\n') ?? [];
    expect(eventTypes).toHaveLength(22);
    expect(eventTypes[0]).toBe('Detailed loss event type classification | Table 2');
    // Items stacked in separate `p` of one cell stay apart.
    expect(eventTypes[21]).toBe('Vendors and suppliers | Outsourcing; Vendor disputes');
  });

  it('keeps footnotes, FAQs and their markers out of OPE25, and flags formulas', () => {
    const doc = parse('basel-framework-ope-25-chapter');
    expect(
      unit(doc, 'par-25.1').text.startsWith(
        'The standardised approach methodology is based on the following components:\n(1) the Business Indicator (BI) which is a financial-statement-based proxy',
      ),
    ).toBe(true);
    expect(pointCounts(unit(doc, 'par-25.1'))).toEqual([3, 0, 0]);
    expect(pointCounts(unit(doc, 'par-25.26'))).toEqual([5, 0, 0]);
    expect(groundTruthLength(unit(doc, 'par-25.1'))).toBe(443);
    expect(groundTruthLength(unit(doc, 'par-25.26'))).toBe(1411);

    // 25.10 carries footnote 3 inside a sentence and FAQ1 after it.
    const transition = unit(doc, 'par-25.10');
    expect(transition.text).toContain('to calculate the LC. Banks that do not have five years');
    expect(transition.text).toContain('outlined in OPE25.14 to OPE25.34.');
    expect(transition.text).not.toContain('This treatment is not expected to apply');
    expect(transition.text).not.toContain('Should average annual operational risk losses');
    expect(transition.text.endsWith("representative of the bank's operational risk exposure.")).toBe(true);

    // Formulas are SVG images without alt text.
    expect(unit(doc, 'par-25.2').text.endsWith('12.5 times ORC.\n[formula]')).toBe(true);
    expect(linesOf(unit(doc, 'par-25.5')).slice(1)).toEqual(['[formula]', '[formula]', '[formula]']);
    expect(
      doc.articles.filter((article) => article.text.includes('[formula]')).map((article) => article.number),
    ).toEqual(['25.2', '25.4', '25.5', '25.8']);

    const last = unit(doc, 'par-25.35');
    expect(last.path).toEqual(['hdg-9']);
    expect(last.text).toHaveLength(614);
    expect(last.text.startsWith('All banks with a BI greater than \u20ac1bn, or which use internal loss data')).toBe(
      true,
    );
  });

  it('gives the same document before and after the scripts of the site ran', () => {
    const rendered = load('basel-framework-ope-25-chapter-rendered').dom;
    // Proof that this is the post-JS state: the banner exists and citations lost their title attribute.
    expect(rendered.getElementById('betaBannerFull')).not.toBeNull();
    expect(rendered.querySelectorAll('.chapters-content a.footnote-link[title]')).toHaveLength(0);
    expect(
      load('basel-framework-ope-25-chapter').dom.querySelectorAll('.chapters-content a.footnote-link[title]'),
    ).toHaveLength(21);

    expect(parse('basel-framework-ope-25-chapter-rendered')).toEqual(parse('basel-framework-ope-25-chapter'));
  });

  it('handles the three levels of points of CAP10', () => {
    const doc = parse('basel-framework-cap-10-chapter');
    expect(pointCounts(unit(doc, 'par-10.1'))).toEqual([3, 0, 0]);
    expect(groundTruthLength(unit(doc, 'par-10.1'))).toBe(296);
    expect(linesOf(unit(doc, 'par-10.1'))[1]).toBe('(1) Common Equity Tier 1 (going-concern capital)');

    const at1 = unit(doc, 'par-10.11');
    expect(at1.path).toEqual(['hdg-4']);
    expect(
      at1.text.startsWith('The following criteria must be met or exceeded for an instrument issued by the bank to be '),
    ).toBe(true);
    expect(pointCounts(at1)).toEqual([16, 12, 9]);
    const lines = linesOf(at1);
    const call = lines.indexOf(
      '(5) May be callable at the initiative of the issuer only after a minimum of five years:',
    );
    expect(lines.slice(call + 1, call + 4)).toEqual([
      '(a) To exercise a call option a bank must receive prior supervisory approval; and',
      '(b) A bank must not do anything which creates an expectation that the call will be exercised; and',
      '(c) Banks must not exercise a call unless:',
    ]);
    // Literal "(i)" label of the source, footnote call 6 removed before " or".
    expect(lines[call + 4]).toBe(
      '(i) They replace the called instrument with capital of the same or better quality and the replacement of ' +
        'this capital is done at conditions which are sustainable for the income capacity of the bank; or',
    );
    expect(lines[call + 6]?.startsWith('(d) The use of tax event and regulatory event calls')).toBe(true);
    // The literal labels are part of the source text, so they count in the ground truth.
    expect(groundTruthLength(at1)).toBe(6697);

    expect(pointCounts(unit(doc, 'par-10.16'))).toEqual([10, 9, 6]);
    expect(groundTruthLength(unit(doc, 'par-10.16'))).toBe(4814);

    const last = unit(doc, 'par-10.26');
    expect(last.path).toEqual(['hdg-6']);
    expect(last.text).toHaveLength(974);
    expect(
      last.text.startsWith(
        'Where capital has been issued to third parties out of an SPV, none of this capital can be ',
      ),
    ).toBe(true);
  });
});

describe('Basel Framework all-chapters view', () => {
  const name = 'basel-framework-ope-standard-all-chapters';

  it('nests the headings of each chapter under a chapter node', () => {
    const doc = parse(name);
    expect(doc).toMatchObject({
      pageKind: 'legal-text',
      docType: 'standard',
      language: 'en',
      title: 'OPE Calculation of RWA for operational risk',
      shortTitle: 'OPE',
      url: 'https://www.bis.org/committees/bcbs/basel-framework/standard/ope?allChapters=true',
      notices: [],
      rootArticleIds: [],
    });
    expect(doc.articles).toHaveLength(41);
    expect(doc.articles[0]?.id).toBe('par-10.1');
    expect(doc.articles.at(-1)?.id).toBe('par-25.35');

    expect(doc.outline.map((node) => [node.id, node.kind, node.label, node.number, node.title, node.anchor])).toEqual([
      ['cpt-10', 'chapter', 'OPE10', '10', 'Definitions and application', 'node-81448'],
      ['cpt-25', 'chapter', 'OPE25', '25', 'Standardised approach', 'node-81449'],
    ]);
    expect(doc.outline.map((node) => node.children.length)).toEqual([3, 9]);
    expect(doc.outline.map((node) => node.articleIds)).toEqual([[], []]);
    expect(doc.outline[1]?.children.map((node) => node.id)).toEqual(
      Array.from({ length: 9 }, (_, index) => `cpt-25.hdg-${index + 1}`),
    );
    expect(doc.outline[0]?.children[0]).toMatchObject({
      id: 'cpt-10.hdg-1',
      kind: 'heading',
      label: 'Definition of operational risk',
      anchor: 'bf-header-85424',
      articleIds: ['par-10.1'],
    });
    expect(doc.outline[1]?.children.at(-1)).toMatchObject({ label: 'Disclosure', articleIds: ['par-25.35'] });
    expect(unit(doc, 'par-10.4').path).toEqual(['cpt-10', 'cpt-10.hdg-3']);
    expect(unit(doc, 'par-25.35').path).toEqual(['cpt-25', 'cpt-25.hdg-9']);

    expect(doc.attachments.map((attachment) => attachment.url)).toEqual([
      'https://www.bis.org/committees/bcbs/basel-framework/OPE/standard.pdf',
      'https://www.bis.org/committees/bcbs/basel-framework/OPE/standard-no-footnotes.pdf',
    ]);
  });

  it('reads every paragraph exactly as the chapter pages do', () => {
    const texts = (doc: RegDocument): [string, string][] => doc.articles.map((article) => [article.id, article.text]);
    expect(texts(parse(name))).toEqual([
      ...texts(parse('basel-framework-ope-10-chapter')),
      ...texts(parse('basel-framework-ope-25-chapter')),
    ]);
  });
});

describe('listings, PDFs and pages that are not documents', () => {
  it('reports the chapter listing of a standard as a listing', () => {
    const doc = parse(LISTING);
    expect(doc).toMatchObject({
      pageKind: 'listing',
      language: 'en',
      title: 'OPE Calculation of RWA for operational risk',
      articles: [],
      outline: [],
      rootArticleIds: [],
      notices: [],
    });
    // The id-less `.framework-paragraph` wrapper of this page is not a unit.
    expect(load(LISTING).dom.querySelectorAll('.framework-paragraph')).toHaveLength(1);
  });

  it('reports section pages as listings', () => {
    const dom = html('<h1>Research &amp; publications</h1><p>Latest papers</p>', 'node-type--page path-node');
    const doc = bisAdapter.parseDocument(dom, { url: 'https://www.bis.org/publications/research' });
    expect(doc).toMatchObject({ pageKind: 'listing', title: 'Test', articles: [] });
  });

  it('reports PDFs without reading them', () => {
    const doc = bisAdapter.parseDocument(html(''), {
      url: 'https://www.bis.org/publications/principles-financial-market-infrastructures.pdf',
    });
    expect(doc).toMatchObject({ pageKind: 'pdf', articles: [], attachments: [] });
  });

  it('returns an unknown document for a framework page whose units are not recognised', () => {
    const dom = html(
      '<div class="chapters-content"><div class="framework-paragraph" id="x"><span>?</span></div></div>',
      'node-type--baselframework',
    );
    const doc = bisAdapter.parseDocument(dom, {
      url: 'https://www.bis.org/committees/bcbs/basel-framework/standard/x/1',
    });
    expect(doc).toMatchObject({ pageKind: 'unknown', articles: [], notices: ['partial'] });
  });

  it('never throws: empty document, page of another site, broken DOM', () => {
    const empty = bisAdapter.parseDocument(new DOMParser().parseFromString('', 'text/html'), {
      url: 'https://www.bis.org/publications/nothing',
    });
    expect(empty).toMatchObject({ source: 'bis', pageKind: 'unknown', articles: [], attachments: [], title: '' });

    const cssf = new DOMParser().parseFromString(
      readFileSync(resolve(FIXTURES, 'cssf/circular-cssf-20-750-en.html'), 'utf8'),
      'text/html',
    );
    const foreign = bisAdapter.parseDocument(cssf, { url: 'https://www.cssf.lu/en/Document/circular-cssf-20-750/' });
    expect(foreign).toMatchObject({ source: 'bis', pageKind: 'unknown', articles: [], outline: [], attachments: [] });

    const broken = bisAdapter.parseDocument({} as Document, { url: 'https://www.bis.org/publications/broken' });
    expect(broken).toMatchObject({ pageKind: 'unknown', url: 'https://www.bis.org/publications/broken', articles: [] });
    expect(() => bisAdapter.parseDocument({} as Document)).not.toThrow();
  });
});

describe('sink, DOM integrity and text hygiene', () => {
  it.each([...PUBLICATIONS, ...FRAMEWORK])('registers the element of every unit and outline node of %s', (name) => {
    const sink: ElementSink = new Map();
    const doc = parse(name, sink);
    const ids = [...doc.articles.map((article) => article.id), ...flatten(doc.outline).map((node) => node.id)];
    expect(ids.length).toBeGreaterThan(0);
    expect([...sink.keys()].sort()).toEqual([...ids].sort());
    // The registered element is the one carrying the native anchor, so scrolling and deep links agree.
    for (const item of [...doc.articles, ...flatten(doc.outline)]) {
      if (item.anchor) expect(sink.get(item.id)?.getAttribute('id')).toBe(item.anchor);
    }
  });

  it('registers numbered paragraphs under the unit id (the numbered paragraph is the unit on bis.org)', () => {
    const sink: ElementSink = new Map();
    parse('basel-framework-ope-25-chapter', sink);
    const element = sink.get('par-25.14');
    expect(element?.getAttribute('id')).toBe('25.14');
    expect(element?.classList.contains('framework-paragraph')).toBe(true);
    expect(sink.get('hdg-1')?.querySelector('h4')?.textContent).toBe('Introduction');
    // Points "(1)", "(a)" are not numbered paragraphs: no `.p<n>` keys are invented for them.
    expect([...sink.keys()].filter((key) => key.includes('.p'))).toEqual([]);

    const abstract: ElementSink = new Map();
    parse('bcbs239-publication-page', abstract);
    expect(abstract.get('sec-intro')?.classList.contains('text__component')).toBe(true);

    const listing: ElementSink = new Map();
    parse(LISTING, listing);
    expect(listing.size).toBe(0);
  });

  it.each(['basel-framework-ope-10-chapter', 'bcbs239-publication-page'])('does not modify the DOM of %s', (name) => {
    const { dom, url } = load(name);
    const before = dom.documentElement.outerHTML;
    bisAdapter.parseDocument(dom, { url, sink: new Map() });
    expect(dom.documentElement.outerHTML).toBe(before);
  });

  it.each([...PUBLICATIONS, ...FRAMEWORK, LISTING])('produces clean text and unique ids for %s', (name) => {
    const doc = parse(name);
    const ids = [...doc.articles.map((article) => article.id), ...flatten(doc.outline).map((node) => node.id)];
    expect(new Set(ids).size).toBe(ids.length);

    // Every unit is listed exactly once in the outline (or at the root), under the node its path ends with.
    const listed = [...doc.rootArticleIds, ...flatten(doc.outline).flatMap((node) => node.articleIds)];
    expect([...listed].sort()).toEqual(doc.articles.map((article) => article.id).sort());
    for (const article of doc.articles) {
      const parent = flatten(doc.outline).find((node) => node.id === article.path.at(-1));
      expect((parent ? parent.articleIds : doc.rootArticleIds).includes(article.id)).toBe(true);
    }

    const strings = [
      doc.title,
      ...doc.attachments.map((attachment) => attachment.title),
      ...flatten(doc.outline).flatMap((node) => [node.label, node.title ?? '']),
      ...doc.articles.flatMap((article) => [article.label, article.title ?? '', article.text]),
    ];
    for (const value of strings) {
      expect(value).not.toMatch(/[\u00a0\u2000-\u200b\u202f\t]/);
      expect(value).not.toMatch(/ {2}/);
      expect(value).not.toMatch(/^\s|\s$/);
      expect(value).not.toContain('undefined');
      // Footnote and FAQ machinery: markers, separators left alone, summaries of the collapsed blocks.
      expect(value).not.toMatch(/FAQ\d/);
      expect(value).not.toMatch(/\d+ (?:Footnotes?|FAQs?)\b/);
      expect(value).not.toMatch(/ [,;.]/);
    }
    for (const article of doc.articles) {
      expect(article.paragraphs.every((paragraph) => paragraph.text !== '')).toBe(true);
      expect(article.text).toBe(article.paragraphs.map((paragraph) => paragraph.text).join('\n\n'));
    }
  });

  // About five times the serial median on a developer machine (see tests/helpers/perf.ts).
  const LARGEST_BUDGET_MS = 75;

  it(`parses the largest fixture in under ${LARGEST_BUDGET_MS} ms`, PERF_TEST, () => {
    // basel-framework-cap-10-chapter is the largest file (443 kB). Fresh DOM each time: happy-dom caches queries.
    const timing = measure(
      5,
      () => load('basel-framework-cap-10-chapter'),
      ({ dom, url }) => bisAdapter.parseDocument(dom, { url, sink: new Map() }),
    );
    console.info(describeMeasurement('bis: basel-framework-cap-10-chapter', timing));
    expectWithin(timing.median, LARGEST_BUDGET_MS, 'basel-framework-cap-10-chapter');
  });
});

describe('pure helpers', () => {
  it('generates the labels that the theme draws with CSS counters', () => {
    expect([1, 2, 11].map((index) => pointLabel(0, index))).toEqual(['(1)', '(2)', '(11)']);
    expect([1, 2, 26, 27].map((index) => pointLabel(1, index))).toEqual(['(a)', '(b)', '(z)', '(aa)']);
    expect([1, 4, 9, 14].map((index) => pointLabel(2, index))).toEqual(['(i)', '(iv)', '(ix)', '(xiv)']);
    expect(pointLabel(3, 3)).toBe('(iii)');
  });

  it('labels three levels of nested lists, the variant that the fixtures do not contain', () => {
    const dom = html(
      '<div id="b"><p>Intro:</p><ol><li><span>one</span><ol><li>alpha<ol><li>roman one</li><li>roman two</li></ol></li>' +
        '<li>beta</li></ol></li><li><ol><li>opens with a list</li></ol></li><li>three<ul><li>bullet</li></ul></li></ol></div>',
    );
    expect(renderLines(dom.getElementById('b')!)).toEqual([
      'Intro:',
      '(1) one',
      '(a) alpha',
      '(i) roman one',
      '(ii) roman two',
      '(b) beta',
      '(2) (a) opens with a list',
      '(3) three',
      '- bullet',
    ]);
  });

  it('splits a paragraph body into blocks and drops the footnote machinery', () => {
    const dom = html(
      '<div id="b"><p><span>First sentence,</span><span class="footnote__citations-wrapper"><sup><a class="footnote-link" href="#footnote-1">1</a></sup></span> <span> continued.</span><br>Second&nbsp;line.</p>' +
        '<ol><li>point</li></ol>' +
        '<div><div>(i)</div><div><p>typed by hand</p></div></div>' +
        '<div> <p><span class="bcbsformula"><img class="bcbsformula" src="/f.svg"></span></p> </div>' +
        '<p><img src="/decor.png">Another block with <img alt="alpha" src="/a.svg"> inside.</p>' +
        '<div><table class="bcbstable"><caption>Table 9</caption><tbody><tr><td><p>Bucket</p></td><td></td><td><p>Range</p><ul><li>a</li></ul></td></tr></tbody></table></div>' +
        '<span class="footnote__citations-wrapper"><sup><a class="footnote-link footnote-link--faq">FAQ1</a></sup><span class="footnote__citation-separator">, </span></span>' +
        '<details class="footnote-details-list"><summary>1 Footnote, 1 FAQ</summary><table class="footnote-list"><tbody><tr><td>1</td><td><p>Footnote text</p></td></tr></tbody></table></details></div>',
    );
    const body = dom.getElementById('b')!;
    const before = body.innerHTML;
    expect(paragraphBlocks(body)).toEqual([
      ['First sentence, continued.', 'Second line.', '(1) point', '(i) typed by hand', '[formula]'],
      ['Another block with alpha inside.'],
      ['Table 9', 'Bucket | Range; - a'],
    ]);
    expect(body.innerHTML).toBe(before);
  });
});
