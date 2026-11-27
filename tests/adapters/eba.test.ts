import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERF_TEST, describeMeasurement, expectWithin, measure } from '../helpers/perf';
import { celexFromUrl, ebaAdapter, parseIsrbLabel, productDocType } from '@/adapters/eba';
import type { ElementSink } from '@/adapters/types';
import type { OutlineNode, RegDocument } from '@/core/model';
import expectedCounts from '@@/tests/fixtures/eba/expected-counts.json';
import manifest from '@@/tests/fixtures/eba/manifest.json';

const FIXTURES = resolve(__dirname, '../fixtures');
const expected = expectedCounts.fixtures;

const RTS = 'rts-ict-risk-management-framework-en.html';
const GUIDELINES = 'guidelines-ict-security-risk-management-en.html';
const CONSOLIDATED = 'guidelines-ict-security-risk-management-consolidated-en.html';
const DORA_TOC = 'isrb-dora-toc-en.html';
const CRR_TOC = 'isrb-crr-toc-en.html';
const DORA_ARTICLE = 'isrb-dora-article-15-en.html';
const CRR_ARTICLE = 'isrb-crr-article-26-en.html';
const QA = 'qna-2024-7178-dora-en.html';
const ISRB_HOME = 'isrb-home-listing-en.html';
const TOPIC = 'topic-operational-resilience-listing-en.html';

// The adapter never modifies the DOM (asserted below), so one parsed document per fixture is enough.
const documents = new Map<string, Document>();

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function load(name: string): Document {
  let dom = documents.get(name);
  if (!dom) {
    dom = parseHtml(readFileSync(resolve(FIXTURES, 'eba', name), 'utf8'));
    documents.set(name, dom);
  }
  return dom;
}

function urlOf(name: string): string {
  const entry = manifest.find((item) => item.file === name);
  if (!entry) throw new Error(`fixture ${name} is not in manifest.json`);
  return entry.url;
}

function parse(name: string, sink?: ElementSink): RegDocument {
  return ebaAdapter.parseDocument(load(name), { url: urlOf(name), ...(sink ? { sink } : {}) });
}

function flatten(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

function depth(nodes: OutlineNode[]): number {
  return nodes.length === 0 ? 0 : 1 + Math.max(...nodes.map((node) => depth(node.children)));
}

function countKind(doc: RegDocument, kind: OutlineNode['kind']): number {
  return flatten(doc.outline).filter((node) => node.kind === kind).length;
}

function unit(doc: RegDocument, id: string): RegDocument['articles'][number] {
  const found = doc.articles.find((article) => article.id === id);
  if (!found) throw new Error(`unit ${id} not found`);
  return found;
}

function numberedParagraphs(doc: RegDocument): number {
  return doc.articles.flatMap((article) => article.paragraphs).filter((paragraph) => paragraph.number !== undefined)
    .length;
}

describe('ebaAdapter.matches', () => {
  it.each([
    ...manifest.map((entry) => entry.url),
    'https://www.eba.europa.eu/legacy/regulation-and-policy/regulatory-activities/operational-resilience/esas-joint-committee',
    'https://www.eba.europa.eu/activities/single-rulebook/regulatory-activities/internal-governance/guidelines-ict-and-security-risk-management?version=2019#activity-versions',
    'https://www.eba.europa.eu/regulation-and-policy/single-rulebook/interactive-single-rulebook/search',
    'https://www.eba.europa.eu/single-rule-book-qa',
    'https://www.eba.europa.eu/sites/default/files/2024-01/bf5a2976-1a48-44f3-b5a7-56acd23ba55c/JC%202023%2086%20-%20Final%20report.pdf',
    'https://www.eba.europa.eu/sites/default/documents/files/document_library/About%20Us/report.PDF',
  ])('accepts %s', (url) => {
    expect(ebaAdapter.matches(new URL(url))).toBe(true);
  });

  it.each([
    'https://www.eba.europa.eu/',
    'https://www.eba.europa.eu/about-us',
    'https://www.eba.europa.eu/publications-and-media/press-releases/esas-publish-first-set-rules-under-dora-ict-and-third-party',
    'https://www.eba.europa.eu/activities/single-rulebook/regulatory-activities',
    'https://www.eba.europa.eu/sites/default/files/2025-05/ff2258d4/compliance-table.xlsx',
    // The bare host answers without redirect, but it is not in SUPPORTED_HOSTS: no permission, no adapter.
    'https://eba.europa.eu/regulation-and-policy/operational-resilience',
    'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32024R1774',
    'https://www.eba.europa.eu.example.org/regulation-and-policy/operational-resilience',
    'https://www.cssf.lu/en/Document/circular-cssf-20-750/',
  ])('rejects %s', (url) => {
    expect(ebaAdapter.matches(new URL(url))).toBe(false);
  });

  it('declares the canonical host only', () => {
    expect(ebaAdapter.id).toBe('eba');
    expect(ebaAdapter.hosts).toEqual(['www.eba.europa.eu']);
  });
});

describe('pure helpers', () => {
  it.each([
    ['CHAPTER II: ICT risk management', 'chapter', 'II', 'CHAPTER II', 'ICT risk management'],
    ['PART SEVEN A: REPORTING REQUIREMENTS', 'part', 'SEVENA', 'PART SEVEN A', 'REPORTING REQUIREMENTS'],
    ['TITLE IIA: IMPLEMENTATION OF RULES', 'title', 'IIA', 'TITLE IIA', 'IMPLEMENTATION OF RULES'],
    ['Section: I', 'section', 'I', 'Section I', undefined],
    ['Section: 2', 'section', '2', 'Section 2', undefined],
    ['Section I: Section I', 'section', 'I', 'Section I', undefined],
    [
      'Sub-Section - 1: Exposures covered by guarantees',
      'subsection',
      '-1',
      'Sub-Section - 1',
      'Exposures covered by guarantees',
    ],
    ['Sub-Section 3a: Deductions', 'subsection', '3a', 'Sub-Section 3a', 'Deductions'],
    ['Article 519 e: Operational risk', 'article', '519e', 'Article 519 e', 'Operational risk'],
    ['  Article 16A:\n Simplified framework ', 'article', '16a', 'Article 16A', 'Simplified framework'],
    ['ANNEX IV: Correlation table', 'annex', 'IV', 'ANNEX IV', 'Correlation table'],
    ['Section', 'section', '', 'Section', undefined],
    ['CHAPTER 2', 'chapter', '2', 'CHAPTER 2', undefined],
  ])('reads the ISRB label %j', (raw, kind, number, label, title) => {
    expect(parseIsrbLabel(raw)).toEqual({ kind, number, label, ...(title ? { title } : {}) });
  });

  it('keeps an unknown label whole and survives empty input', () => {
    expect(parseIsrbLabel('Preamble: something')).toEqual({ number: '', label: 'Preamble: something' });
    expect(parseIsrbLabel(null)).toEqual({ number: '', label: '' });
  });

  it('extracts CELEX numbers from EUR-Lex URLs only', () => {
    expect(celexFromUrl('https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32024R1774')).toBe('32024R1774');
    expect(celexFromUrl('https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A02013R0575-20260626#art_26')).toBe(
      '02013R0575-20260626',
    );
    expect(celexFromUrl('https://eur-lex.europa.eu/eli/reg/2022/2554/oj')).toBeUndefined();
    expect(celexFromUrl('https://example.org/?uri=CELEX%3A32024R1774')).toBeUndefined();
    expect(celexFromUrl('not a url')).toBeUndefined();
  });

  it('tells technical standards from guidelines', () => {
    expect(productDocType('Regulatory Technical Standards on ICT risk management framework')).toBe(
      'technical-standard',
    );
    expect(productDocType('Joint Technical Standards on major incident reporting')).toBe('technical-standard');
    expect(productDocType('ITS on supervisory reporting')).toBe('technical-standard');
    expect(productDocType('Guidelines on ICT and security risk management')).toBe('guidelines');
    // The pronoun "its" is not the acronym ITS.
    expect(productDocType('Guidelines on the institution and its branches')).toBe('guidelines');
    expect(productDocType('Opinion on the perimeter of credit institutions')).toBeUndefined();
  });
});

describe('regulatory product pages (landing)', () => {
  it('parses the RTS page: metadata, heading units, PDF and EUR-Lex attachments', () => {
    const truth = expected[RTS];
    const doc = parse(RTS);
    expect(doc).toMatchObject({
      source: 'eba',
      id: urlOf(RTS),
      url: urlOf(RTS),
      title: truth.h1,
      language: truth.language,
      pageKind: 'landing',
      docType: 'technical-standard',
      celex: '32024R1774',
      notices: ['landing-page'],
      outline: [],
      recitals: [],
      annexes: [],
    });
    expect(doc.consolidated).toBeUndefined();

    // No legal text on this domain: heading sections only, never articles or numbered paragraphs.
    expect(doc.articles.map((article) => article.id)).toEqual(['sec-intro', 'sec-1', 'sec-2', 'sec-3', 'sec-4']);
    expect(doc.articles.every((article) => article.kind === 'section')).toBe(true);
    expect(doc.rootArticleIds).toEqual(doc.articles.map((article) => article.id));
    expect(numberedParagraphs(doc)).toBe(0);

    const intro = unit(doc, 'sec-intro');
    expect(intro.title).toBe('Summary');
    expect(intro.paragraphs).toHaveLength(1 + truth.summaryParagraphs);
    expect(intro.paragraphs[0]?.text).toBe(`Status: ${truth.topStatus}`);
    expect(intro.paragraphs[1]?.text.startsWith('The Regulatory Technical Standards on ICT risk management')).toBe(
      true,
    );
    expect(intro.paragraphs[1]?.text.endsWith('financial sectors.')).toBe(true);

    // The phase box prints "Compliance deadline:" with an empty value: left out.
    const phase = unit(doc, 'sec-1');
    expect(phase.title).toBe(truth.phaseTitle);
    expect(phase.paragraphs.map((paragraph) => paragraph.text)).toEqual([
      'Status: In force',
      'Application date: 15/07/2024',
    ]);
    expect(phase.text).toBe('Status: In force\n\nApplication date: 15/07/2024');

    expect(unit(doc, 'sec-2').title).toBe('Documents');
    expect(unit(doc, 'sec-2').paragraphs.map((paragraph) => paragraph.text)).toEqual([
      `${truth.documentCardTitles[0]} (1.74 MB - PDF)`,
    ]);
    expect(unit(doc, 'sec-3').title).toBe('Links');
    const last = doc.articles.at(-1);
    expect(last?.title).toBe('Press release');
    expect(last?.paragraphs[1]?.text).toBe('17 January 2024');

    const pdfs = doc.attachments.filter((attachment) => attachment.type === 'pdf');
    expect(pdfs).toHaveLength(truth.pdfLinks);
    expect(pdfs[0]?.title).toBe(truth.documentCardTitles[0]);
    expect(pdfs[0]?.url.startsWith('https://www.eba.europa.eu/sites/default/files/2024-01/')).toBe(true);
    expect(pdfs[0]?.language).toBeUndefined();
    expect(doc.attachments.filter((attachment) => attachment.type === 'other')).toEqual([
      {
        title: 'Regulatory Technical Standards published in the Official Journal',
        url: truth.eurlexLinks[0],
        type: 'other',
        language: 'en',
      },
    ]);
  });

  it('parses the Guidelines page: two cards, 23 translations with their language codes, one XLSX', () => {
    const truth = expected[GUIDELINES];
    const doc = parse(GUIDELINES);
    expect(doc).toMatchObject({
      title: truth.h1,
      language: 'en',
      pageKind: 'landing',
      docType: 'guidelines',
      notices: ['landing-page'],
    });
    expect(doc.celex).toBeUndefined();

    const pdfs = doc.attachments.filter((attachment) => attachment.type === 'pdf');
    const others = doc.attachments.filter((attachment) => attachment.type === 'other');
    expect(pdfs).toHaveLength(truth.pdfLinks);
    expect(others).toHaveLength(truth.nonPdfFileLinks.length + truth.eurlexLinks.length);
    expect(doc.attachments).toHaveLength(truth.documentItemsTotal);
    expect(new Set(doc.attachments.map((attachment) => attachment.url)).size).toBe(truth.documentItemsTotal);

    // The `--pdf` class modifier is also on the XLSX card: the type comes from the href.
    expect(others[0]?.title).toBe(truth.documentCardTitles[1]);
    expect(others[0]?.url.endsWith('.xlsx')).toBe(true);

    expect(pdfs[0]).toMatchObject({ title: truth.documentCardTitles[0], language: 'en' });
    const translations = pdfs.slice(1);
    expect(translations).toHaveLength(truth.translationItems);
    expect(translations.map((attachment) => attachment.language).join(',')).toBe(truth.translationLangCodes);
    expect(translations.every((attachment) => attachment.title.startsWith(`${truth.documentCardTitles[0]} (`))).toBe(
      true,
    );
    expect(translations[0]?.url.endsWith('_BG.pdf')).toBe(true);

    expect(doc.articles.map((article) => article.title)).toEqual([
      'Summary',
      truth.phaseTitle,
      'Documents',
      'Press release',
    ]);
    expect(unit(doc, 'sec-1').paragraphs.map((paragraph) => paragraph.text)).toEqual(
      truth.phaseMeta.map((item) => item.text),
    );
    // One line per card; the collapsed translations are attachments, not text.
    expect(unit(doc, 'sec-2').paragraphs.map((paragraph) => paragraph.text)).toEqual([
      `${truth.documentCardTitles[0]} (395.98 KB - PDF)`,
      `${truth.documentCardTitles[1]} (51.24 KB - Excel Spreadsheet) Last update 15 July 2025`,
    ]);
    // The legacy "well" of related links belongs to the summary.
    expect(unit(doc, 'sec-intro').text).toContain('Guidelines on security measures for operational and security risks');
    expect(numberedParagraphs(doc)).toBe(0);
  });

  it('parses the consolidated phase of the same node: no phase heading, one PDF, query string kept', () => {
    const truth = expected[CONSOLIDATED];
    const doc = parse(CONSOLIDATED);
    expect(doc.url).toBe(urlOf(CONSOLIDATED));
    expect(doc.url.endsWith('?phase=consolidated')).toBe(true);
    expect(doc).toMatchObject({ title: truth.h1, pageKind: 'landing', docType: 'guidelines' });
    expect(doc.articles.map((article) => article.id)).toEqual(['sec-intro']);
    expect(doc.articles[0]?.text).toContain('It is meant purely as a documentation tool');
    expect(doc.attachments).toEqual([
      expect.objectContaining({ title: truth.documentCardTitles[0], type: 'pdf' }) as unknown,
    ]);
    expect(doc.attachments).toHaveLength(truth.pdfLinks);
  });

  it('leaves navigation and chrome out of the text', () => {
    for (const name of [RTS, GUIDELINES, CONSOLIDATED]) {
      const text = parse(name)
        .articles.map((article) => `${article.title ?? ''}\n${article.text}`)
        .join('\n');
      for (const label of [
        'Download',
        'Other languages',
        'Previous versions',
        'Current version',
        'Summary of document history',
        'Press contacts',
        'Consolidated Document',
      ]) {
        expect(text, `${name}: ${label}`).not.toContain(label);
      }
    }
  });
});

describe('Interactive Single Rulebook, table of contents', () => {
  it('rebuilds the DORA outline with the ground-truth counts', () => {
    const truth = expected[DORA_TOC];
    const sink: ElementSink = new Map();
    const doc = parse(DORA_TOC, sink);
    expect(doc).toMatchObject({
      title: truth.h1,
      shortTitle: 'DORA',
      language: 'en',
      pageKind: 'landing',
      docType: 'regulation',
      notices: ['landing-page'],
      recitals: [],
      attachments: [],
      rootArticleIds: [],
    });
    expect(countKind(doc, 'part')).toBe(truth.parts);
    expect(countKind(doc, 'title')).toBe(truth.titles);
    expect(countKind(doc, 'chapter')).toBe(truth.chapters);
    expect(countKind(doc, 'section')).toBe(truth.sections);
    expect(countKind(doc, 'subsection')).toBe(truth.subSections);
    expect(doc.articles).toHaveLength(truth.articles);
    expect(doc.annexes).toHaveLength(truth.annexes);
    expect(doc.outline.length + doc.annexes.length).toBe(truth.topLevelItems);
    // maxDepth counts the article level too.
    expect(depth(doc.outline) + 1).toBe(truth.maxDepth);
    expect(sink.size).toBe(truth.treeItems);

    const first = doc.outline[0];
    expect(`${first?.label ?? ''}: ${first?.title ?? ''}`).toBe(truth.firstChapterLabel);
    expect(first).toMatchObject({ id: 'cpt-I', kind: 'chapter', number: 'I' });
    expect(first?.articleIds).toEqual(['art-1', 'art-2', 'art-3', 'art-4']);

    const firstArticle = doc.articles[0];
    const lastArticle = doc.articles.at(-1);
    expect(`${firstArticle?.label ?? ''}: ${firstArticle?.title ?? ''}`).toBe(truth.firstArticle);
    expect(`${lastArticle?.label ?? ''}: ${lastArticle?.title ?? ''}`).toBe(truth.lastArticle);
    expect(firstArticle).toMatchObject({ id: 'art-1', kind: 'article', number: '1', path: ['cpt-I'] });
    expect(lastArticle).toMatchObject({ id: 'art-64', number: '64', path: ['cpt-IX', 'cpt-IX.sct-II'] });

    // Dirty labels of the source: "Section: I", "Section: 2", "Section I: Section I".
    expect(flatten(doc.outline).map((node) => node.id)).toEqual([
      'cpt-I',
      'cpt-II',
      'cpt-II.sct-I',
      'cpt-II.sct-2',
      'cpt-III',
      'cpt-IV',
      'cpt-V',
      'cpt-V.sct-I',
      'cpt-V.sct-II',
      'cpt-VI',
      'cpt-VII',
      'cpt-VIII',
      'cpt-IX',
      'cpt-IX.sct-I',
      'cpt-IX.sct-II',
    ]);
    expect(flatten(doc.outline).find((node) => node.id === 'cpt-IX.sct-I')?.title).toBeUndefined();
    expect(unit(doc, 'art-15')).toMatchObject({
      label: 'Article 15',
      title: 'Further harmonisation of ICT risk management tools, methods, processes and policies',
      path: ['cpt-II', 'cpt-II.sct-2'],
    });
    // Same distribution as the Official Journal text: 4, 1, 11, 7, 4, 3, 14, 1, 11, 1, 1, 6.
    expect(
      flatten(doc.outline)
        .map((node) => node.articleIds.length)
        .filter((count) => count > 0),
    ).toEqual([4, 1, 11, 7, 4, 3, 14, 1, 11, 1, 1, 6]);

    // The article bodies are not on this site.
    expect(doc.articles.every((article) => article.text === '' && article.paragraphs.length === 0)).toBe(true);
    expect(sink.get('art-15')?.textContent).toContain('Article 15: Further harmonisation');
    expect(sink.get('cpt-II')?.textContent.trim()).toBe('CHAPTER II: ICT risk management');
  });

  it('rebuilds the six levels of the CRR outline, letter-suffixed articles and annexes included', () => {
    const truth = expected[CRR_TOC];
    const sink: ElementSink = new Map();
    const doc = parse(CRR_TOC, sink);
    expect(doc).toMatchObject({ title: truth.h1, shortTitle: 'CRR', pageKind: 'landing', docType: 'regulation' });
    expect(countKind(doc, 'part')).toBe(truth.parts);
    expect(countKind(doc, 'title')).toBe(truth.titles);
    expect(countKind(doc, 'chapter')).toBe(truth.chapters);
    expect(countKind(doc, 'section')).toBe(truth.sections);
    expect(countKind(doc, 'subsection')).toBe(truth.subSections);
    expect(countKind(doc, 'heading')).toBe(truth.otherLabels.length);
    expect(doc.articles).toHaveLength(truth.articles);
    expect(doc.annexes).toHaveLength(truth.annexes);
    expect(doc.recitals).toHaveLength(0);
    expect(doc.outline.length + doc.annexes.length).toBe(truth.topLevelItems);
    expect(depth(doc.outline) + 1).toBe(truth.maxDepth);
    expect(sink.size).toBe(truth.treeItems);
    expect(doc.notices).toEqual(['landing-page']);

    expect(doc.articles.every((article) => article.kind === 'article' && /^art-\d+[a-z]*$/.test(article.id))).toBe(
      true,
    );
    expect(doc.articles.filter((article) => /[a-z]$/.test(article.number))).toHaveLength(
      truth.articlesWithLetterSuffix,
    );
    // "Article 519 e" in the source: printed label kept, machine number normalised.
    expect(unit(doc, 'art-519e')).toMatchObject({ number: '519e', label: 'Article 519 e', title: 'Operational risk' });

    const first = doc.outline[0];
    expect(`${first?.label ?? ''}: ${first?.title ?? ''}`).toBe(truth.firstChapterLabel);
    expect(first?.id).toBe('prt-ONE');
    const firstArticle = doc.articles[0];
    const lastArticle = doc.articles.at(-1);
    expect(`${firstArticle?.label ?? ''}: ${firstArticle?.title ?? ''}`).toBe(truth.firstArticle);
    expect(`${lastArticle?.label ?? ''}: ${lastArticle?.title ?? ''}`).toBe(truth.lastArticle);
    expect(lastArticle).toMatchObject({ id: 'art-521', path: ['prt-ELEVEN'] });

    expect(unit(doc, 'art-26')).toMatchObject({
      title: 'Common Equity Tier 1 items',
      path: ['prt-TWO', 'prt-TWO.tis-I', 'prt-TWO.tis-I.cpt-2', 'prt-TWO.tis-I.cpt-2.sct-1'],
    });
    const ids = flatten(doc.outline).map((node) => node.id);
    expect(ids).toContain('prt-SEVENA');
    expect(ids).toContain('prt-TEN.tis-IIA');
    expect(ids).toContain('prt-TWO.tis-I.cpt-5a');
    expect(ids).toContain('prt-TWO.tis-I.cpt-2.sct-3.sub-1');
    // "Sub-Section - 1" was inserted before "Sub-Section 1": two distinct ids.
    expect(ids).toContain('prt-THREE.tis-II.cpt-3.sct-4.sub--1');
    expect(ids).toContain('prt-THREE.tis-II.cpt-3.sct-4.sub-1');
    expect(ids.every((id) => !/\s|_\d+$/.test(id))).toBe(true);

    expect(doc.annexes.map((annex) => [annex.id, annex.number, annex.label, annex.title, annex.text])).toEqual([
      ['anx-I', 'I', 'ANNEX I', 'Classification of off-balance-sheet items', ''],
      ['anx-II', 'II', 'ANNEX II', 'Types of derivatives', ''],
      ['anx-III', 'III', 'ANNEX III', 'Items subject to supplementary reporting of liquid assets', ''],
      ['anx-IV', 'IV', 'ANNEX IV', 'Correlation table', ''],
    ]);
    expect(sink.get('anx-IV')?.textContent).toContain('ANNEX IV: Correlation table');
  });

  // About five times the serial median on a developer machine (see tests/helpers/perf.ts).
  const LARGEST_BUDGET_MS = 100;

  it(`parses the largest fixture in under ${LARGEST_BUDGET_MS} ms`, PERF_TEST, () => {
    // A fresh DOM for every run (not the shared one from load()): happy-dom caches queries.
    const html = readFileSync(resolve(FIXTURES, 'eba', CRR_TOC), 'utf8');
    const url = urlOf(CRR_TOC);
    const timing = measure(
      5,
      () => parseHtml(html),
      (dom) => ebaAdapter.parseDocument(dom, { url, sink: new Map() }),
    );
    console.info(describeMeasurement(`eba: ${CRR_TOC}`, timing));
    expectWithin(timing.median, LARGEST_BUDGET_MS, CRR_TOC);
  });
});

describe('Interactive Single Rulebook, article pages', () => {
  it('parses DORA Article 15: act from the breadcrumb, heading, EUR-Lex hand-off, related content', () => {
    const truth = expected[DORA_ARTICLE];
    const doc = parse(DORA_ARTICLE);
    expect(doc).toMatchObject({
      // The h1 only says "Article 15": the act is the third breadcrumb level.
      title: truth.breadcrumb[2],
      shortTitle: 'DORA',
      language: 'en',
      pageKind: 'landing',
      docType: 'regulation',
      celex: '02022R2554-20221227',
      notices: ['landing-page'],
      recitals: [],
      annexes: [],
    });
    expect(doc.id).toBe(urlOf(DORA_ARTICLE));
    expect(doc.consolidated).toBeUndefined();
    expect(doc.attachments).toEqual([{ title: 'EUR-Lex', url: truth.eurlexSource, type: 'other', language: 'en' }]);

    // Breadcrumb levels between the act and the article, truncated by the site ("Section" has no number).
    expect(flatten(doc.outline).map((node) => node.label)).toEqual(truth.breadcrumb.slice(3, -1));
    expect(flatten(doc.outline).map((node) => node.id)).toEqual(['cpt-II', 'cpt-II.sct']);
    expect(flatten(doc.outline).at(-1)?.articleIds).toEqual(['art-15']);

    expect(doc.articles.map((article) => article.id)).toEqual(['art-15', 'sec-1', 'sec-2']);
    const article = unit(doc, 'art-15');
    expect(article).toMatchObject({
      kind: 'article',
      number: '15',
      label: truth.articleNumber,
      title: truth.description,
      path: ['cpt-II', 'cpt-II.sct'],
    });
    // The body of the article is not in the page: only where to find it.
    expect(article.text).toBe(`Source: EUR-Lex ${truth.eurlexSource}`);
    expect(numberedParagraphs(doc)).toBe(truth.legalTextParagraphs);

    const related = doc.articles.slice(1);
    expect(related.map((section) => section.title)).toEqual(truth.relatedGroups.map((group) => group.label));
    expect(related.map((section) => section.anchor)).toEqual(truth.anchorIds);
    expect(doc.rootArticleIds).toEqual(['sec-1', 'sec-2']);
    expect(unit(doc, 'sec-1').text).toBe(
      'Paragraph 4: Regulatory Technical Standards on ICT risk management framework and on simplified ICT risk management framework',
    );
    expect(unit(doc, 'sec-2').text).toBe(
      'Paragraph All: 2024_7178 Elaboration on the meaning of a separated and dedicated network for ICT asset administration',
    );
  });

  it('parses CRR Article 26: four breadcrumb levels, 17 Q&A links, a related group without links', () => {
    const truth = expected[CRR_ARTICLE];
    const doc = parse(CRR_ARTICLE);
    expect(doc).toMatchObject({
      title: truth.breadcrumb[2],
      shortTitle: 'CRR',
      pageKind: 'landing',
      docType: 'regulation',
      celex: '02013R0575-20260626',
    });
    expect(doc.attachments.map((attachment) => attachment.url)).toEqual([truth.eurlexSource]);
    expect(flatten(doc.outline).map((node) => node.label)).toEqual(truth.breadcrumb.slice(3, -1));

    const article = unit(doc, 'art-26');
    expect(article).toMatchObject({
      label: truth.h1,
      title: truth.description,
      path: ['prt-TWO', 'prt-TWO.tis-I', 'prt-TWO.tis-I.cpt-2', 'prt-TWO.tis-I.cpt-2.sct-1'],
    });
    // meta[name=description] leaks a stub of the legal text: it must not be passed off as the article.
    expect(doc.articles.map((item) => item.text).join('\n')).not.toContain('items of institutions consist');
    expect(numberedParagraphs(doc)).toBe(truth.legalTextParagraphs);

    const related = doc.articles.slice(1);
    expect(related.map((section) => section.title)).toEqual(truth.relatedGroups.map((group) => group.label));
    expect(related.map((section) => section.anchor)).toEqual(truth.anchorIds);
    const questions = unit(doc, 'sec-1').paragraphs.map((paragraph) => paragraph.text);
    expect(questions).toHaveLength(truth.qaLinks);
    expect(questions.filter((text) => text.startsWith('Paragraph 2: '))).toHaveLength(16);
    expect(questions.at(-1)?.startsWith('Paragraph 3: 2020_5129 Need of prior permission')).toBe(true);
    expect(questions[0]).toBe(
      'Paragraph 2: 2013_208 Inclusion of year-end profit in Common Equity Tier1 Capital as of the end of first quarter of the following year.',
    );
    // A group can name a paragraph and list nothing.
    expect(unit(doc, 'sec-2').paragraphs).toEqual([{ text: 'Paragraph 4' }]);
  });

  it('falls back to the h1 when the breadcrumb is missing, and reads an annex page as an annex', () => {
    const page = (heading: string): Document =>
      parseHtml(
        '<html lang="en"><body><main><div id="block-eba-theme-content">' +
          '<article class="node node--type-isrb node--view-mode-full">' +
          `<header class="node__header"><h1 class="page-title"><span>${heading}</span></h1></header>` +
          '<div class="node__content"><dl class="metadata metadata--large">' +
          '<dt class="metadata__term">Description</dt><dd class="metadata__definition">' +
          '<div class="field field--name-isrb-description">Types of derivatives</div></dd>' +
          '</dl></div></article></div></main></body></html>',
      );
    const url = 'https://www.eba.europa.eu/regulation-and-policy/single-rulebook/interactive-single-rulebook/1';
    const annex = ebaAdapter.parseDocument(page('ANNEX II'), { url });
    expect(annex.title).toBe('ANNEX II');
    expect(annex.articles).toEqual([]);
    expect(annex.annexes).toEqual([
      { id: 'anx-II', number: 'II', label: 'ANNEX II', title: 'Types of derivatives', text: '' },
    ]);

    const odd = ebaAdapter.parseDocument(page('Something else'), { url });
    expect(odd.articles.map((article) => [article.id, article.title])).toEqual([['sec-1', 'Types of derivatives']]);
    expect(odd.notices).toEqual(['landing-page', 'partial']);
  });
});

describe('Single Rulebook Q&A', () => {
  it('parses the question, its background, the final answer and the metadata', () => {
    const truth = expected[QA];
    const doc = parse(QA);
    expect(doc).toMatchObject({
      // No h1 on this page type.
      title: `${truth.questionId} ${truth.subjectMatter}`,
      shortTitle: `Q&A ${truth.questionId}`,
      language: 'en',
      pageKind: 'legal-text',
      docType: 'other',
      notices: [],
      outline: [],
      attachments: [],
    });
    expect(doc.celex).toBeUndefined();

    expect(doc.articles.map((article) => [article.id, article.title])).toEqual([
      ['sec-intro', 'Q&A details'],
      ['sec-1', 'Question'],
      ['sec-2', 'Background on the question'],
      ['sec-3', 'Final answer'],
      ['sec-4', 'Disclaimer'],
    ]);
    expect(doc.rootArticleIds).toEqual(doc.articles.map((article) => article.id));
    expect(unit(doc, 'sec-1').paragraphs).toHaveLength(truth.questionParagraphs);
    expect(unit(doc, 'sec-2').paragraphs).toHaveLength(truth.backgroundParagraphs);
    expect(unit(doc, 'sec-3').paragraphs).toHaveLength(truth.finalAnswerParagraphs);
    expect(numberedParagraphs(doc)).toBe(0);

    // The three prose terms are units, every other term is a line of the details.
    const details = unit(doc, 'sec-intro').paragraphs.map((paragraph) => paragraph.text);
    expect(details).toHaveLength(truth.metadataTerms.length - 3);
    expect(details).toEqual(
      expect.arrayContaining([
        `Question ID: ${truth.questionId}`,
        'Legal act: Regulation (EU) No 2022/2554 (DORA Reg)',
        'Topic: ICT third-party risk management',
        `Article: ${truth.legalArticle}`,
        `Paragraph: ${truth.legalParagraph}`,
        `Subparagraph: ${truth.legalSubparagraph}`,
        'Submission date: 19/08/2024',
        'Final publishing date: 25/07/2025',
        `Status: ${truth.status}`,
      ]),
    );

    const question = unit(doc, 'sec-1').text;
    expect(question.startsWith('In the "RTS on ICT Risk Management Framework')).toBe(true);
    // A `br` keeps both lines in the same paragraph.
    expect(question).toContain('(article 13, paragraph 1, sub (c)).\nA separate and dedicated network could be');
    const answer = unit(doc, 'sec-3');
    expect(answer.paragraphs[0]?.text.startsWith('DORA regulation and the corresponding technical standards')).toBe(
      true,
    );
    expect(answer.paragraphs[2]?.text.endsWith('Article 8(2)(b), and Recital 10.')).toBe(true);
    expect(answer.text).toBe(answer.paragraphs.map((paragraph) => paragraph.text).join('\n\n'));
    expect(unit(doc, 'sec-4').text.startsWith('The Q&A refers to the provisions in force')).toBe(true);
  });

  it('places the details on their first term, so that the panel can follow the page to the answer', () => {
    const sink: ElementSink = new Map();
    parse(QA, sink);
    const intro = sink.get('sec-intro');
    expect(intro?.tagName).toBe('DT');
    expect(intro?.textContent.trim()).toBe('Question ID');
    // The units after it are not inside it: the first unit in view can be the question or the answer.
    for (const id of ['sec-1', 'sec-2', 'sec-3', 'sec-4'])
      expect(intro?.contains(sink.get(id) ?? null), id).toBe(false);
    expect(sink.get('sec-3')?.textContent.trim()).toBe('Final answer');
  });
});

describe('listing pages', () => {
  it.each([ISRB_HOME, TOPIC] as const)('%s is a listing without units', (name) => {
    const sink: ElementSink = new Map();
    const doc = parse(name, sink);
    expect(doc.pageKind).toBe('listing');
    expect(doc.title).toBe(expected[name].h1);
    expect(doc.language).toBe('en');
    expect(doc.articles).toEqual([]);
    expect(doc.outline).toEqual([]);
    expect(doc.annexes).toEqual([]);
    expect(doc.attachments).toEqual([]);
    expect(doc.notices).toEqual([]);
    expect(sink.size).toBe(0);
  });
});

describe('robustness', () => {
  const url = 'https://www.eba.europa.eu/regulation-and-policy/operational-resilience';

  it('returns an unknown document for an empty page', () => {
    const doc = ebaAdapter.parseDocument(parseHtml(''), { url });
    expect(doc).toMatchObject({ source: 'eba', url, id: url, pageKind: 'unknown', title: '', articles: [] });
  });

  it('does not throw on pages of another site', () => {
    const inline = parseHtml(
      '<html lang="fr"><head><title>Circulaire CSSF 20/750</title></head><body><main>' +
        '<article class="single-document"><h1>Circulaire CSSF 20/750</h1><p>Texte.</p>' +
        '<a href="/wp-content/uploads/cssf20_750.pdf">PDF</a></article></main></body></html>',
    );
    const doc = ebaAdapter.parseDocument(inline, { url: 'https://www.cssf.lu/fr/Document/circulaire-cssf-20-750/' });
    expect(doc).toMatchObject({ pageKind: 'unknown', language: 'fr', articles: [], attachments: [] });

    const cssf = parseHtml(readFileSync(resolve(FIXTURES, 'cssf/circular-cssf-20-750-en.html'), 'utf8'));
    const foreign = ebaAdapter.parseDocument(cssf, { url: 'https://www.cssf.lu/en/Document/circular-cssf-20-750/' });
    expect(foreign.pageKind).toBe('unknown');
    expect(foreign.articles).toEqual([]);
  });

  it('never throws, even on something that is not a document', () => {
    const doc = ebaAdapter.parseDocument({} as Document);
    expect(doc).toMatchObject({ source: 'eba', pageKind: 'unknown', articles: [] });
  });

  it('reports a PDF tab as such', () => {
    const pdf =
      'https://www.eba.europa.eu/sites/default/files/2024-01/bf5a2976/JC%202023%2086%20-%20Final%20report.pdf';
    const doc = ebaAdapter.parseDocument(parseHtml(''), { url: `${pdf}#page=3` });
    expect(doc).toMatchObject({ pageKind: 'pdf', url: pdf, title: 'JC 2023 86 - Final report.pdf', articles: [] });
  });

  it('guesses nothing on a node type that was not scouted', () => {
    const dom = parseHtml(
      '<html lang="en"><body><main><div id="block-eba-theme-content">' +
        '<article class="node node--type-news node--view-mode-full"><header class="node__header">' +
        '<h1 class="page-title"><span>Some press release</span></h1></header><h2>Heading</h2><p>Body.</p>' +
        '</article></div></main></body></html>',
    );
    const doc = ebaAdapter.parseDocument(dom, { url });
    expect(doc).toMatchObject({ pageKind: 'unknown', title: 'Some press release', articles: [] });
  });

  it('falls back to the tab title, without the site suffix, when there is no h1', () => {
    const dom = parseHtml(
      '<html lang="en"><head><title>Search | European Banking Authority</title></head><body><main>' +
        '<div id="block-eba-theme-content"><div class="views-row"></div></div></main></body></html>',
    );
    expect(ebaAdapter.parseDocument(dom, { url })).toMatchObject({ pageKind: 'listing', title: 'Search' });
  });

  const isrbPage = (heading: string, tree: string): Document =>
    parseHtml(
      '<html lang="en"><body><main><div id="block-eba-theme-content">' +
        '<article class="node node--type-isrb node--view-mode-full"><header class="node__header">' +
        `<h1 class="page-title"><span>${heading}</span></h1></header></article></div>` +
        `<div id="block-isrb-tree"><div class="view-content">${tree}</div></div></main></body></html>`,
    );
  const treeItem = (label: string, children = ''): string =>
    '<li><div class="views-field views-field-isrb-tree-item"><span class="field-content">' +
    `<div class="isrb-tree-item"><div class="contextual-region"> ${label} </div></div></span></div>` +
    `${children ? `<ul>${children}</ul>` : ''}</li>`;

  it('keeps the labels it cannot classify in a table of contents, and says the result is partial', () => {
    const tree =
      treeItem('Preliminary provisions', treeItem('Article 1: Scope') + treeItem('Article 1: Scope, again')) +
      treeItem('ANNEX: Forms') +
      treeItem('Glossary');
    const sink: ElementSink = new Map();
    const doc = ebaAdapter.parseDocument(isrbPage('Some Payment Directive (XYZ2)', `<ul>${tree}</ul>`), { url, sink });
    expect(doc).toMatchObject({
      pageKind: 'landing',
      docType: 'directive',
      shortTitle: 'XYZ2',
      notices: ['landing-page', 'partial'],
    });
    expect(doc.outline).toEqual([
      {
        id: 'hdg-1',
        kind: 'heading',
        label: 'Preliminary provisions',
        children: [],
        // A duplicated article number must not produce a duplicated id.
        articleIds: ['art-1', 'art-1_2'],
      },
    ]);
    expect(doc.annexes).toEqual([{ id: 'anx', number: '', label: 'ANNEX', title: 'Forms', text: '' }]);
    expect(doc.articles.map((article) => [article.id, article.title, article.path])).toEqual([
      ['art-1', 'Scope', ['hdg-1']],
      ['art-1_2', 'Scope, again', ['hdg-1']],
      ['sec-2', 'Glossary', []],
    ]);
    expect(doc.rootArticleIds).toEqual(['sec-2']);
    expect([...sink.keys()].sort()).toEqual(['anx', 'art-1', 'art-1_2', 'hdg-1', 'sec-2']);
  });

  it('stays unknown when an ISRB tree or a Q&A holds nothing to read', () => {
    expect(ebaAdapter.parseDocument(isrbPage('Empty act', ''), { url })).toMatchObject({
      pageKind: 'unknown',
      title: 'Empty act',
      notices: [],
      articles: [],
    });
    const qa = parseHtml(
      '<html lang="en"><body><main><div id="block-eba-theme-content">' +
        '<article class="node node--type-qa node--view-mode-full"><dl class="metadata">' +
        '<dt>Question ID</dt><dd>2030_1</dd></dl><div class="alert"><h3>Disclaimer</h3><p>Text.</p></div>' +
        '</article></div></main></body></html>',
    );
    expect(ebaAdapter.parseDocument(qa, { url })).toMatchObject({ pageKind: 'unknown', articles: [], notices: [] });
  });
});

describe('invariants on every fixture', () => {
  const names = manifest.map((entry) => entry.file);

  it.each(names)('%s: the DOM is left untouched', (name) => {
    const dom = load(name);
    const before = dom.documentElement.outerHTML;
    ebaAdapter.parseDocument(dom, { url: urlOf(name), sink: new Map() });
    expect(dom.documentElement.outerHTML).toBe(before);
  });

  it.each(names)('%s: ids are unique and the structure is consistent', (name) => {
    const doc = parse(name);
    const nodes = flatten(doc.outline);
    const ids = [
      ...doc.articles.map((article) => article.id),
      ...doc.recitals.map((recital) => recital.id),
      ...doc.annexes.map((annex) => annex.id),
      ...nodes.map((node) => node.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);

    const byId = new Map(nodes.map((node) => [node.id, node]));
    for (const article of doc.articles) {
      const parent = article.path.at(-1);
      const siblings = parent === undefined ? doc.rootArticleIds : byId.get(parent)?.articleIds;
      expect(siblings, article.id).toContain(article.id);
      // Each path step is the previous one plus one dotted segment.
      article.path.forEach((step, index) => {
        expect(step.startsWith(index === 0 ? '' : `${article.path[index - 1] ?? ''}.`)).toBe(true);
      });
      expect(article.text).toBe(article.paragraphs.map((paragraph) => paragraph.text).join('\n\n'));
    }
    const listed = [...doc.rootArticleIds, ...nodes.flatMap((node) => node.articleIds)];
    expect([...listed].sort()).toEqual(doc.articles.map((article) => article.id).sort());
    expect(doc.schemaVersion).toBe(1);
    expect(doc.source).toBe('eba');
    expect(doc.url).toBe(urlOf(name));
  });

  it.each(names)('%s: the sink holds an attached element for every unit, annex and outline node', (name) => {
    const sink: ElementSink = new Map();
    const doc = parse(name, sink);
    const ids = [
      ...doc.articles.map((article) => article.id),
      ...doc.annexes.map((annex) => annex.id),
      ...flatten(doc.outline).map((node) => node.id),
    ];
    for (const id of ids) {
      const element = sink.get(id);
      expect(element, id).toBeDefined();
      expect(element?.nodeType, id).toBe(1);
      expect(element?.isConnected, id).toBe(true);
    }
    expect([...sink.keys()].sort()).toEqual([...ids].sort());
    // The site never numbers paragraphs, so there is no `<unit>.p<n>` key to register.
    expect(numberedParagraphs(doc)).toBe(0);
  });

  it.each(names)('%s: text is clean', (name) => {
    const doc = parse(name);
    const strings = [
      doc.title,
      doc.shortTitle ?? '',
      ...doc.articles.flatMap((article) => [
        article.label,
        article.number,
        article.title ?? '',
        article.text,
        ...article.paragraphs.map((paragraph) => paragraph.text),
      ]),
      ...doc.annexes.flatMap((annex) => [annex.label, annex.title ?? '', annex.text]),
      ...flatten(doc.outline).flatMap((node) => [node.label, node.number ?? '', node.title ?? '']),
      ...doc.attachments.map((attachment) => attachment.title),
    ];
    for (const value of strings) {
      expect(value).not.toMatch(/[\u00a0\u2007\u202f\u200b]/);
      expect(value).not.toMatch(/ {2}|\t|\n{3}/);
      expect(value).not.toContain('undefined');
      expect(value).not.toContain('[object');
      // Footnote calls: superscript digits or a bracketed number glued to a word.
      expect(value).not.toMatch(/[\u00b9\u00b2\u00b3\u2070-\u2079]|\w\[\d+\]/);
      expect(value).toBe(value.trim());
    }
    for (const attachment of doc.attachments) {
      expect(attachment.url).toMatch(/^https:\/\/(www\.eba\.europa\.eu|eur-lex\.europa\.eu)\//);
      expect(attachment.title).not.toBe('');
      expect(attachment.title).not.toMatch(/^download$/i);
    }
    // Anchors are native ids only: they must exist in the page.
    for (const article of doc.articles) {
      if (article.anchor !== undefined)
        expect(load(name).getElementById(article.anchor), article.anchor).not.toBeNull();
    }
  });
});
