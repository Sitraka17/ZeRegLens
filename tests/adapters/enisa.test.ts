import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PERF_TEST, describeMeasurement, expectWithin, measure } from '../helpers/perf';
import { enisaAdapter, isPseudoHeading } from '@/adapters/enisa';
import { SUPPORTED_HOSTS } from '@/adapters/hosts';
import type { ElementSink } from '@/adapters/types';
import type { RegDocument } from '@/core/model';
import manifest from '@@/tests/fixtures/enisa/manifest.json';

// happy-dom replaces the global URL class and resolves against its own location: stay with strings.
const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures');

const PUBLICATION_NIS2 = 'publication-nis2-technical-implementation-guidance.html';
const PUBLICATION_THREATS = 'publication-enisa-threat-landscape-2025.html';
const PUBLICATION_SME = 'publication-cybersecurity-guide-for-smes-multilingual.html';
const TOPIC_NIS2 = 'topic-nis-directive-2.html';
const TOPIC_CAMPAIGN = 'topic-nis2-awareness-campaign.html';
const TOPIC_TERM = 'topic-term-certification-and-standards.html';
const NEWS = 'news-supporting-nis2-implementation.html';
const LISTING = 'listing-publications.html';

const CONTENT_FIXTURES = [
  PUBLICATION_NIS2,
  PUBLICATION_THREATS,
  PUBLICATION_SME,
  TOPIC_NIS2,
  TOPIC_CAMPAIGN,
  TOPIC_TERM,
  NEWS,
];

function read(name: string, folder = 'enisa'): string {
  return readFileSync(resolve(FIXTURES, folder, name), 'utf8');
}

function toDom(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

/** A fixture with the URL it was fetched from (a DOMParser document has no location). */
function load(name: string): { dom: Document; url: string } {
  const entry = manifest.find((item) => item.file === name);
  if (!entry) throw new Error(`${name} is missing from the ENISA manifest`);
  return { dom: toDom(read(name)), url: entry.url };
}

function parseFixture(name: string, sink?: ElementSink): RegDocument {
  const { dom, url } = load(name);
  return enisaAdapter.parseDocument(dom, { url, ...(sink ? { sink } : {}) });
}

/** A minimal page in the ENISA news template, for the behaviours that no fixture shows. */
function newsPage(bodyHtml: string): Document {
  return toDom(
    '<!doctype html><html lang="en"><body class="path-node page-node-type-news">' +
      '<div id="block-enisaweb-page-title"><h1>Synthetic page</h1></div>' +
      '<div id="block-enisaweb-content"><article class="node-news-content">' +
      `<div class="news-content"><div class="body"><div class="field field--name-body">${bodyHtml}</div></div></div>` +
      '</article></div></body></html>',
  );
}

const SYNTHETIC_URL = 'https://www.enisa.europa.eu/news/synthetic-page';

/** Every string of the document that ends up in front of the reader. */
function allTexts(doc: RegDocument): string[] {
  return [
    doc.title,
    ...doc.articles.flatMap((unit) => [unit.label, unit.title ?? '', unit.text, ...unit.paragraphs.map((p) => p.text)]),
    ...doc.attachments.map((file) => file.title),
  ];
}

describe('enisaAdapter.matches', () => {
  it('declares a supported host', () => {
    expect(enisaAdapter.id).toBe('enisa');
    expect(enisaAdapter.hosts).toEqual(['www.enisa.europa.eu']);
    for (const host of enisaAdapter.hosts) expect(SUPPORTED_HOSTS).toContain(host);
  });

  it.each([
    ['publication', 'https://www.enisa.europa.eu/publications/nis2-technical-implementation-guidance'],
    ['publication at the root', 'https://www.enisa.europa.eu/enisa-nis360-2026'],
    [
      'topic node',
      'https://www.enisa.europa.eu/topics/state-of-cybersecurity-in-the-eu/cybersecurity-policies/nis-directive-2',
    ],
    ['topic term', 'https://www.enisa.europa.eu/topics/certification-and-standards'],
    ['news', 'https://www.enisa.europa.eu/news/supporting-nis2-implementation-through-actionable-guidance'],
    ['fragment', 'https://www.enisa.europa.eu/publications/enisa-threat-landscape-2025#main-content'],
    // Paths cannot tell a listing from a document: listings are accepted and answered as `listing`.
    ['listing', 'https://www.enisa.europa.eu/publications?f%5B0%5D=topics%3A528&page=2'],
    ['home', 'https://www.enisa.europa.eu/'],
    // A PDF opened in the tab is accepted so that the panel can say why there is nothing to read.
    ['pdf', 'https://www.enisa.europa.eu/sites/default/files/2026-01/ENISA%20Threat%20Landscape%202025_v1.2.pdf'],
  ])('accepts a %s URL', (_kind, url) => {
    expect(enisaAdapter.matches(new URL(url))).toBe(true);
  });

  it.each([
    ['spreadsheet', 'https://www.enisa.europa.eu/sites/default/files/2025-09/ENISA_Mapping_table_version_1.2.xlsx'],
    ['archive', 'https://www.enisa.europa.eu/sites/default/files/2024-11/ENISA_NIS2_What%20you%20need%20to%20know.zip'],
    ['image', 'https://www.enisa.europa.eu/sites/default/files/2025-06/Screenshot%202025-06-26%20114127.png'],
    ['plain http', 'http://www.enisa.europa.eu/publications/nis2-technical-implementation-guidance'],
    ['bare domain', 'https://enisa.europa.eu/publications'],
    ['certification portal', 'https://certification.enisa.europa.eu/browse-topic/becoming-cab_en'],
    ['vulnerability database', 'https://euvd.enisa.europa.eu/'],
    ['video host', 'https://videos.enisa.europa.eu/videos/embed/d8a12055-c314-4ceb-8732-b6f31225f55b'],
    ['look-alike host', 'https://www.enisa.europa.eu.example.org/publications/x'],
    ['EUR-Lex', 'https://eur-lex.europa.eu/eli/dir/2022/2555/oj'],
    ['EBA', 'https://www.eba.europa.eu/publications'],
  ])('rejects a %s URL', (_kind, url) => {
    expect(enisaAdapter.matches(new URL(url))).toBe(false);
  });
});

describe('publication landing pages', () => {
  it('parses the NIS2 technical implementation guidance', () => {
    const doc = parseFixture(PUBLICATION_NIS2);
    expect(doc).toMatchObject({
      source: 'enisa',
      id: 'https://www.enisa.europa.eu/publications/nis2-technical-implementation-guidance',
      url: 'https://www.enisa.europa.eu/publications/nis2-technical-implementation-guidance',
      title: 'NIS2 Technical Implementation Guidance',
      language: 'en',
      pageKind: 'landing',
      docType: 'publication',
      notices: ['landing-page'],
    });

    expect(doc.articles.map((unit) => [unit.id, unit.label, unit.title])).toEqual([
      ['sec-intro', '\u00a7', 'Abstract'],
      ['sec-1', '\u00a7 1', 'Additional materials'],
      ['sec-2', '\u00a7 2', 'Publication details'],
    ]);

    // Ground truth: 1 abstract paragraph of 504 characters.
    const abstract = doc.articles[0]!;
    expect(abstract.paragraphs).toHaveLength(1);
    expect(abstract.text).toHaveLength(504);
    expect(
      abstract.text.startsWith('This report provides technical guidance to support the implementation of the NIS'),
    ).toBe(true);
    expect(abstract.text).toContain('Commission Implementing Regulation (EU) 2024/2690 of 17 October 2024');

    // The bold-only paragraph of the body field is the heading of the second unit.
    expect(doc.articles[1]!.text).toBe('ENISA_Technical_Implementation_Guidance_Mapping_table_version_1.2');

    // Ground truth: publication date plus 4 metadata items, in page order.
    expect(doc.articles[2]!.paragraphs.map((p) => p.text)).toEqual([
      'Publication date: June 26, 2025',
      'Content written for: Private Sector',
      'Publication type: ENISA Reports',
      'Topics: Cybersecurity of Critical Sectors',
      'Language: EN',
    ]);
  });

  it('deduplicates the primary PDF (3 anchors, 1 file) and keeps the spreadsheet as a companion file', () => {
    const doc = parseFixture(PUBLICATION_NIS2);
    expect(doc.attachments).toEqual([
      {
        title: 'NIS2 Technical Implementation Guidance',
        url: 'https://www.enisa.europa.eu/sites/default/files/2025-06/ENISA_Technical_implementation_guidance_on_cybersecurity_risk_management_measures_version_1.0.pdf',
        type: 'pdf',
        language: 'en',
      },
      {
        title: 'ENISA_Technical_Implementation_Guidance_Mapping_table_version_1.2',
        url: 'https://www.enisa.europa.eu/sites/default/files/2025-09/ENISA_Technical_Implementation_Guidance_Mapping_table_version_1.2.xlsx',
        type: 'other',
      },
    ]);
  });

  it('parses the threat landscape: no body field, structured additional materials', () => {
    const doc = parseFixture(PUBLICATION_THREATS);
    expect(doc.title).toBe('ENISA Threat Landscape 2025');
    expect(doc.id).toBe('https://www.enisa.europa.eu/publications/enisa-threat-landscape-2025');
    expect(doc.docType).toBe('publication');
    expect(doc.articles.map((unit) => [unit.id, unit.title])).toEqual([
      ['sec-intro', 'Abstract'],
      ['sec-1', 'Additional materials'],
      ['sec-2', 'Publication details'],
    ]);

    // 2 abstract paragraphs in the DOM; the revision notice has a line break after its bold label.
    const abstract = doc.articles[0]!;
    expect(abstract.paragraphs).toHaveLength(3);
    expect(abstract.paragraphs[0]!.text.startsWith('Through a more threat-centric approach')).toBe(true);
    expect(abstract.paragraphs[1]!.text.startsWith('Revision Notice')).toBe(true);
    expect(abstract.paragraphs[2]!.text).toBe('This publication has been updated to edit some links.');

    const details = doc.articles[2]!.paragraphs.map((p) => p.text);
    expect(details[0]).toBe('Publication date: October 1, 2025');
    // Ground truth: the audience item has 2 values.
    expect(details[1]).toBe('Content written for: National / EU authorities, Private Sector');
    expect(details[3]).toBe('Topics: Cyber Threats');

    // Ground truth: 4 PDF anchors, 2 distinct files.
    expect(doc.attachments).toEqual([
      {
        title: 'ENISA Threat Landscape 2025',
        url: 'https://www.enisa.europa.eu/sites/default/files/2026-01/ENISA%20Threat%20Landscape%202025_v1.2.pdf',
        type: 'pdf',
        language: 'en',
      },
      {
        title: 'ENISA Threat Landscape 2025 Booklet.pdf',
        url: 'https://www.enisa.europa.eu/sites/default/files/2025-10/ENISA%20Threat%20Landscape%202025%20Booklet.pdf',
        type: 'pdf',
      },
    ]);
  });

  it('parses the multilingual SME guide: 24 language versions, empty legacy headings dropped', () => {
    const doc = parseFixture(PUBLICATION_SME);
    // The h1, not the Title Cased breadcrumb.
    expect(doc.title).toBe('Cybersecurity guide for SMEs - 12 steps to securing your business');
    expect(doc.id).toBe('https://www.enisa.europa.eu/publications/cybersecurity-guide-for-smes');
    // The HTML page is English whatever the languages of the PDFs.
    expect(doc.language).toBe('en');

    // "Translations" and "Video Trailer" have nothing under them, the last paragraph is a lone NBSP.
    expect(doc.articles.map((unit) => [unit.id, unit.title])).toEqual([
      ['sec-intro', 'Abstract'],
      ['sec-1', 'Publication details'],
    ]);
    const abstract = doc.articles[0]!;
    expect(abstract.paragraphs).toHaveLength(2);
    expect(abstract.paragraphs[0]!.text).toHaveLength(603);
    expect(abstract.paragraphs[1]!.text).toBe(
      'This guide is a companion publication to the more detailed ENISA Report - Cybersecurity for SMES - Challenges and Recommendations',
    );
    expect(doc.articles[1]!.paragraphs[0]!.text).toBe('Publication date: June 28, 2021');
    expect(doc.articles[1]!.paragraphs[4]!.text).toBe(
      'Language: BG, CS, DA, DE, EL, EN, ES, ET, FI, FR, GA, HR, HU, IT, LT, LV, MT, NL, PL, PT, RO, SK, SL, SV',
    );

    // Ground truth: 26 PDF anchors, 24 distinct files. The primary download comes first.
    expect(doc.attachments).toHaveLength(24);
    expect(doc.attachments.every((file) => file.type === 'pdf')).toBe(true);
    expect(doc.attachments.map((file) => file.language)).toEqual(
      'en bg cs da de el es et fi fr ga hr hu it lt lv mt nl pl pt ro sk sl sv'.split(' '),
    );
    expect(doc.attachments[0]).toEqual({
      title: 'Cybersecurity guide for SMEs - 12 steps to securing your business (EN)',
      url: 'https://www.enisa.europa.eu/sites/default/files/publications/ENISA%20Cybersecurity%20guide%20for%20SMEs-online-single_page.pdf',
      type: 'pdf',
      language: 'en',
    });
    expect(doc.attachments[1]!.url).toBe(
      'https://www.enisa.europa.eu/sites/default/files/all_files/ENISA%20Cybersecurity%20guide%20for%20SMEs_BG.pdf',
    );
    expect(doc.attachments[23]).toEqual({
      title: 'Cybersecurity guide for SMEs - 12 steps to securing your business (SV)',
      url: 'https://www.enisa.europa.eu/sites/default/files/all_files/ENISA%20Cybersecurity%20guide%20for%20SMEs_SV.pdf',
      type: 'pdf',
      language: 'sv',
    });
    // The relative legacy link of the body is a page, not a file.
    expect(doc.attachments.some((file) => file.url.includes('enisa-report-cybersecurity-for-smes'))).toBe(false);
  });

  it('gives the same result once the page scripts have run', () => {
    const { url } = load(PUBLICATION_NIS2);
    const rendered = read(PUBLICATION_NIS2)
      .replace('<html lang="en" dir="ltr" class="h-100">', '<html lang="en" dir="ltr" class="h-100 js">')
      // EU cookie consent kit: first child of the body.
      .replace(
        /(<body[^>]*>)/,
        '$1<div id="cookie-consent-banner" class="wt-cck--banner"><a href="#accept">Accept all cookies</a><a href="#refuse">Refuse</a></div>',
      )
      // AddToAny fills its empty anchors.
      .replace(
        '<a class="a2a_button_facebook"></a>',
        '<a class="a2a_button_facebook" href="/#facebook" rel="nofollow noopener"><span>Facebook</span></a>',
      );
    expect(rendered).toContain('cookie-consent-banner');
    expect(rendered).toContain('/#facebook');
    expect(enisaAdapter.parseDocument(toDom(rendered), { url })).toEqual(parseFixture(PUBLICATION_NIS2));
  });
});

describe('topic pages', () => {
  it('parses a topic node without headings into one overview unit', () => {
    const doc = parseFixture(TOPIC_NIS2);
    expect(doc).toMatchObject({
      id: 'https://www.enisa.europa.eu/topics/state-of-cybersecurity-in-the-eu/cybersecurity-policies/nis-directive-2',
      title: 'NIS Directive 2',
      language: 'en',
      pageKind: 'landing',
      docType: 'other',
      notices: ['landing-page'],
      attachments: [],
    });
    expect(doc.articles).toHaveLength(1);

    const overview = doc.articles[0]!;
    expect(overview).toMatchObject({
      id: 'sec-intro',
      kind: 'section',
      number: '0',
      label: '\u00a7',
      title: 'Overview',
      path: [],
    });
    // Ground truth: summary sentence + 5 non-empty paragraphs + 14 list items + a 2-line call-out.
    expect(overview.paragraphs).toHaveLength(22);
    expect(overview.paragraphs[0]!.text).toBe(
      'NIS 2 strengthens cybersecurity across the EU by setting higher standards for essential services.',
    );
    expect(
      overview.paragraphs[1]!.text.startsWith(
        'On 16 January 2023, the Directive (EU) 2022/2555 (known as NIS2) entered into fo',
      ),
    ).toBe(true);
    expect(overview.paragraphs[2]!.text).toBe('creating the necessary cyber crisis management structure (CyCLONe)');
    expect(overview.paragraphs[20]!.text).toBe('NIS2 all you need to know - ENISA information campaign');
    // "e.g&nbsp; DNS" in the source.
    expect(overview.text).toContain('cross-border services e.g DNS service providers');
    // The cover image only contributes a screen-reader label.
    expect(overview.paragraphs.some((p) => p.text === 'Image')).toBe(false);
  });

  it('parses the awareness campaign: card captions, one h3 section, a ZIP bundle', () => {
    const doc = parseFixture(TOPIC_CAMPAIGN);
    expect(doc.title).toBe('Network and Information Systems Directive 2 (NIS2)');
    expect(doc.id).toBe(
      'https://www.enisa.europa.eu/topics/awareness-and-cyber-hygiene/raising-awareness-campaigns/network-and-information-systems-directive-2-nis2',
    );
    expect(doc.articles.map((unit) => [unit.id, unit.label, unit.title])).toEqual([
      ['sec-intro', '\u00a7', 'Overview'],
      ['sec-1', '\u00a7 1', 'Download All Materials at Once'],
    ]);

    // Ground truth: summary + 3 paragraphs + 9 image cards, of which only the captions are text.
    const overview = doc.articles[0]!.paragraphs.map((p) => p.text);
    expect(overview).toHaveLength(13);
    expect(overview[0]).toBe('Understanding the NIS2 Directive: Strengthening Cybersecurity Across the EU');
    expect(overview[4]).toBe('Topic 1: What You Need to Know');
    expect(overview[12]).toBe('Topic 9: Implementing Act');
    expect(overview).not.toContain('Image');

    expect(doc.articles[1]!.paragraphs).toHaveLength(2);
    expect(doc.articles[1]!.text.startsWith('For your convenience,')).toBe(true);

    // The link text is "here": the file name is a better title. No PDF on this page.
    expect(doc.attachments).toEqual([
      {
        title: 'ENISA_NIS2_What you need to know.zip',
        url: 'https://www.enisa.europa.eu/sites/default/files/2024-11/ENISA_NIS2_What%20you%20need%20to%20know.zip',
        type: 'other',
      },
    ]);
  });

  it('parses a topic rendered as a taxonomy term (other body field, no canonical link)', () => {
    const doc = parseFixture(TOPIC_TERM);
    expect(doc.title).toBe('Certification and Standards');
    // No canonical link on term pages: the id is the page URL.
    expect(doc.id).toBe('https://www.enisa.europa.eu/topics/certification-and-standards');
    expect(doc.pageKind).toBe('landing');
    expect(doc.docType).toBe('other');
    expect(doc.attachments).toEqual([]);
    expect(doc.articles).toHaveLength(1);

    // Summary + 5 paragraphs (2 line breaks inside them) + 1 further-info link.
    const overview = doc.articles[0]!.paragraphs.map((p) => p.text);
    expect(overview).toHaveLength(9);
    expect(overview[0]).toBe(
      'Certification helps vendors and providers showcase the cybersecurity of their solutions.',
    );
    expect(overview[1]!.startsWith('Certification is a tool allowing product vendors')).toBe(true);
    expect(overview[8]).toBe('How to become auditors for certification');
  });
});

describe('news pages', () => {
  it('parses a press release, splitting the body at its bold-only paragraph', () => {
    const doc = parseFixture(NEWS);
    expect(doc).toMatchObject({
      id: 'https://www.enisa.europa.eu/news/supporting-nis2-implementation-through-actionable-guidance',
      title: 'Supporting NIS2 implementation through actionable guidance',
      language: 'en',
      pageKind: 'landing',
      docType: 'other',
      attachments: [],
    });
    expect(doc.articles.map((unit) => [unit.id, unit.label, unit.title])).toEqual([
      ['sec-intro', '\u00a7', 'News'],
      ['sec-1', '\u00a7 1', 'Linking NIS2 security measures to the European Cybersecurity Skills Framework'],
    ]);

    // Type and date line, lead (3 p elements in the broken markup, 1 with text), 5 paragraphs, 13 bullets, 1 quote.
    const intro = doc.articles[0]!.paragraphs.map((p) => p.text);
    expect(intro).toHaveLength(21);
    expect(intro[0]).toBe('Press Release Jun 26,2025');
    expect(intro[1]!.startsWith('The EU Agency for Cybersecurity (ENISA) publishes a technical guideline')).toBe(true);
    expect(intro[6]).toBe('Policy on the security of network and information systems');
    expect(intro[18]).toBe('Environmental and physical security');

    // 1 paragraph + the 8 further-info links.
    const last = doc.articles[1]!.paragraphs.map((p) => p.text);
    expect(last).toHaveLength(9);
    expect(last[8]).toBe('European Cybersecurity Skills Framework (ECSF) | ENISA');

    // The right column (contact, related topics, audience) is not reading content.
    const text = doc.articles.map((unit) => unit.text).join('\n');
    expect(text).not.toContain('For press questions');
    expect(text).not.toContain('Content written for');
  });
});

describe('pages that are not documents', () => {
  it('reports the publications listing as a listing, without units or attachments', () => {
    const sink: ElementSink = new Map();
    const doc = parseFixture(LISTING, sink);
    expect(doc).toMatchObject({
      pageKind: 'listing',
      title: 'Publications',
      language: 'en',
      id: 'https://www.enisa.europa.eu/publications',
      articles: [],
      rootArticleIds: [],
      outline: [],
      // The 3 featured cards link PDFs of other documents.
      attachments: [],
      notices: [],
    });
    expect(doc.docType).toBeUndefined();
    expect(sink.size).toBe(0);
  });

  it('keeps the query string of a filtered listing in the URL', () => {
    const url = 'https://www.enisa.europa.eu/publications?f%5B0%5D=topics%3A528&page=2#contentList';
    const doc = enisaAdapter.parseDocument(load(LISTING).dom, { url });
    expect(doc.pageKind).toBe('listing');
    expect(doc.url).toBe('https://www.enisa.europa.eu/publications?f%5B0%5D=topics%3A528&page=2');
  });

  it('reports the home page as a listing', () => {
    const dom = toDom('<html lang="en"><body class="path-frontpage"><h1>ENISA</h1></body></html>');
    expect(enisaAdapter.parseDocument(dom, { url: 'https://www.enisa.europa.eu/' }).pageKind).toBe('listing');
  });

  it('leaves basic pages alone', () => {
    const dom = toDom(
      '<html lang="en"><body class="path-node page-node-type-basic-page"><div id="block-enisaweb-page-title"><h1>About ENISA</h1></div>' +
        '<div id="block-enisaweb-content"><article><div class="field--name-body"><p>Text.</p></div></article></div></body></html>',
    );
    const doc = enisaAdapter.parseDocument(dom, { url: 'https://www.enisa.europa.eu/about-enisa/who-we-are' });
    expect(doc).toMatchObject({ pageKind: 'unknown', title: 'About ENISA', articles: [], attachments: [] });
  });

  it('reports a PDF opened in the tab', () => {
    const url = 'https://www.enisa.europa.eu/sites/default/files/2026-01/ENISA%20Threat%20Landscape%202025_v1.2.pdf';
    const doc = enisaAdapter.parseDocument(toDom(''), { url });
    expect(doc).toMatchObject({ pageKind: 'pdf', url, title: 'ENISA Threat Landscape 2025_v1.2.pdf', articles: [] });
  });

  it('does not throw on an empty document, with or without a URL', () => {
    for (const context of [undefined, {}, { url: 'https://www.enisa.europa.eu/publications/x' }]) {
      const doc = enisaAdapter.parseDocument(toDom(''), context);
      expect(doc).toMatchObject({ source: 'enisa', pageKind: 'unknown', title: '', articles: [], attachments: [] });
    }
  });

  it('does not throw on a document without a root element', () => {
    const xml = document.implementation.createDocument(null, null);
    const doc = enisaAdapter.parseDocument(xml, { url: 'https://www.enisa.europa.eu/publications/x' });
    expect(doc).toMatchObject({ pageKind: 'unknown', url: 'https://www.enisa.europa.eu/publications/x', articles: [] });
  });

  it('answers unknown, and leaves the sink alone, when the DOM cannot be read', () => {
    const broken = {
      contentType: 'text/html',
      getElementById: () => {
        throw new Error('detached frame');
      },
    } as unknown as Document;
    const sink: ElementSink = new Map();
    const doc = enisaAdapter.parseDocument(broken, { url: 'https://www.enisa.europa.eu/publications/x', sink });
    expect(doc.pageKind).toBe('unknown');
    expect(sink.size).toBe(0);
  });

  it('does not take a page from another site for an ENISA document', () => {
    const dom = toDom(read('circular-cssf-20-750-en.html', 'cssf'));
    const doc = enisaAdapter.parseDocument(dom, { url: 'https://www.cssf.lu/en/Document/circular-cssf-20-750/' });
    expect(doc).toMatchObject({ source: 'enisa', pageKind: 'unknown', articles: [], attachments: [], notices: [] });
  });
});

describe.each(CONTENT_FIXTURES)('contract on %s', (name) => {
  it('holds no legal structure: no article, recital, annex, chapter or numbered paragraph', () => {
    const doc = parseFixture(name);
    expect(doc.articles.length).toBeGreaterThan(0);
    expect(doc.articles.filter((unit) => unit.kind !== 'section')).toEqual([]);
    expect(doc.recitals).toEqual([]);
    expect(doc.annexes).toEqual([]);
    expect(doc.outline).toEqual([]);
    expect(doc.articles.flatMap((unit) => unit.paragraphs).filter((p) => p.number !== undefined)).toEqual([]);
    // Nothing in the content block has a native id worth linking to.
    expect(doc.articles.filter((unit) => unit.anchor !== undefined)).toEqual([]);
  });

  it('gives unique, well-formed ids, all listed at the root', () => {
    const doc = parseFixture(name);
    const ids = doc.articles.map((unit) => unit.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^sec-(?:intro|[1-9]\d*)$/);
    expect(doc.rootArticleIds).toEqual(ids);
    expect(doc.articles.every((unit) => unit.path.length === 0)).toBe(true);
    // Numbered units are contiguous: sec-1, sec-2...
    expect(ids.filter((id) => id !== 'sec-intro')).toEqual(
      ids.filter((id) => id !== 'sec-intro').map((_, index) => `sec-${index + 1}`),
    );
  });

  it('produces clean text', () => {
    const doc = parseFixture(name);
    for (const unit of doc.articles) {
      expect(unit.paragraphs.length).toBeGreaterThan(0);
      expect(unit.text).toBe(unit.paragraphs.map((p) => p.text).join('\n\n'));
    }
    for (const text of allTexts(doc)) {
      expect(text).toBe(text.trim());
      expect(text).not.toMatch(/[\u00a0\u2000-\u200b\u202f\u3000\t]/);
      expect(text).not.toMatch(/ {2}/);
      expect(text).not.toContain('undefined');
      // Footnote calls and superscript digits.
      expect(text).not.toMatch(/\[\d+\]|[\u00b9\u00b2\u00b3\u2070-\u2079]/);
      // Site chrome.
      expect(text).not.toMatch(/Back to |Share this page|Related content|Search related content/);
    }
    // A lone "Download" or "Image" line would be a button or a screen-reader label.
    const lines = doc.articles.flatMap((unit) => unit.paragraphs.map((p) => p.text));
    expect(lines.filter((line) => /^(?:Download|Image)$/.test(line))).toEqual([]);
  });

  it('registers one element per unit in the sink, inside the content block', () => {
    const { dom, url } = load(name);
    const sink: ElementSink = new Map();
    const doc = enisaAdapter.parseDocument(dom, { url, sink });
    const content = dom.getElementById('block-enisaweb-content')!;
    expect([...sink.keys()].sort()).toEqual(doc.articles.map((unit) => unit.id).sort());
    for (const unit of doc.articles) {
      const element = sink.get(unit.id)!;
      expect(content.contains(element)).toBe(true);
      // Headed units point at their heading.
      if (unit.id !== 'sec-intro') expect(element.textContent.replace(/\s+/g, ' ').trim()).toBe(unit.title);
    }
    // ENISA numbers no paragraph: there is no "<unit>.p<n>" key.
    expect([...sink.keys()].filter((key) => key.includes('.p'))).toEqual([]);
  });

  it('does not modify the DOM and is deterministic', () => {
    const { dom, url } = load(name);
    const before = dom.documentElement.outerHTML;
    const first = enisaAdapter.parseDocument(dom, { url, sink: new Map() });
    expect(dom.documentElement.outerHTML).toBe(before);
    expect(enisaAdapter.parseDocument(dom, { url })).toEqual(first);
    // Plain JSON: the document travels through extension messaging.
    expect(JSON.parse(JSON.stringify(first))).toEqual(first);
  });
});

describe('sink targets', () => {
  it('points the introduction at the abstract of a publication and at the summary of a topic', () => {
    const publication: ElementSink = new Map();
    parseFixture(PUBLICATION_NIS2, publication);
    expect(publication.get('sec-intro')!.classList.contains('field--name-field-description')).toBe(true);
    expect(publication.get('sec-1')!.tagName).toBe('P');
    expect(publication.get('sec-2')!.matches('h2.publication-detail')).toBe(true);

    const topic: ElementSink = new Map();
    parseFixture(TOPIC_CAMPAIGN, topic);
    expect(topic.get('sec-intro')!.classList.contains('quote-wrapper')).toBe(true);
    expect(topic.get('sec-1')!.tagName).toBe('H3');
  });
});

describe('markup that no fixture shows', () => {
  it('recognises a bold-only paragraph as a heading, and nothing else', () => {
    const dom = toDom(
      '<p id="a"><strong>Linking NIS2 security measures to the skills framework&nbsp;</strong></p>' +
        '<p id="b"><b>Additional materials</b></p>' +
        '<p id="c"><strong>Revision Notice:</strong><br>This publication has been updated.</p>' +
        '<p id="d"><strong>This guidance is not legally binding.</strong></p>' +
        '<p id="e"><em>Emphasis</em></p>' +
        '<p id="f">Plain text</p>' +
        '<p id="g"><strong></strong></p>' +
        '<div id="h"><strong>Not a paragraph</strong></div>',
    );
    const verdicts = 'abcdefgh'.split('').map((id) => isPseudoHeading(dom.getElementById(id)!));
    expect(verdicts).toEqual([true, true, false, false, false, false, false, false]);
  });

  it('trims hrefs, resolves them against the page and names files with a vague link text after the file', () => {
    const dom = newsPage(
      '<p>Read the <a href="/sites/default/files/2026-05/ENISA%20NIS360%202026.pdf ">Download</a> and the ' +
        '<a href="annex-table.xlsx">annex</a>, the <a href="../sites/default/files/2026-05/data.zip">data set</a>, ' +
        '<a href="https://eur-lex.europa.eu/eli/dir/2022/2555/oj">the Directive</a>, <a href="mailto:press@enisa.europa.eu">us</a>.</p>',
    );
    expect(enisaAdapter.parseDocument(dom, { url: SYNTHETIC_URL }).attachments).toEqual([
      {
        title: 'ENISA NIS360 2026.pdf',
        url: 'https://www.enisa.europa.eu/sites/default/files/2026-05/ENISA%20NIS360%202026.pdf',
        type: 'pdf',
      },
      { title: 'data set', url: 'https://www.enisa.europa.eu/sites/default/files/2026-05/data.zip', type: 'other' },
    ]);
  });

  it('keeps the text of a CKEditor accordion as plain paragraphs (markup never captured on the live site)', () => {
    const dom = newsPage(
      '<p>Introduction.</p><dl class="ckeditor-accordion"><dt>Who is in scope?</dt><dd><p>Essential entities.</p></dd>' +
        '<dt>When?</dt><dd><p>From 17 October 2024.</p></dd></dl>',
    );
    const doc = enisaAdapter.parseDocument(dom, { url: SYNTHETIC_URL });
    expect(doc.articles).toHaveLength(1);
    expect(doc.articles[0]!.paragraphs.map((p) => p.text)).toEqual([
      'Introduction.',
      'Who is in scope?',
      'Essential entities.',
      'When?',
      'From 17 October 2024.',
    ]);
  });

  it('flags a recognised page without any text as partial', () => {
    const doc = enisaAdapter.parseDocument(newsPage('<p>&nbsp;</p>'), { url: SYNTHETIC_URL });
    expect(doc).toMatchObject({ pageKind: 'landing', articles: [], notices: ['landing-page', 'partial'] });
  });

  it('keeps bold paragraphs as plain text when there are too many to be headings', () => {
    const body = Array.from(
      { length: 30 },
      (_, n) => `<p><strong>Point ${n + 1}</strong></p><p>Text ${n + 1}.</p>`,
    ).join('');
    const doc = enisaAdapter.parseDocument(newsPage(body), { url: SYNTHETIC_URL });
    expect(doc.articles).toHaveLength(1);
    expect(doc.articles[0]!.paragraphs).toHaveLength(60);
    expect(doc.articles[0]!.paragraphs[58]!.text).toBe('Point 30');
  });
});

describe('performance', () => {
  // About five times the serial median on a developer machine (see tests/helpers/perf.ts). The
  // fixtures parse in 1 to 2 ms, so their budget has a 25 ms floor against timer and GC noise.
  const LARGEST_BUDGET_MS = 25;
  const INFLATED_BUDGET_MS = 1000;

  it(`parses the largest fixtures in under ${LARGEST_BUDGET_MS} ms`, PERF_TEST, () => {
    // The listing is the largest file (78 kB), the press release the largest document (61 kB).
    for (const name of [LISTING, NEWS]) {
      const timing = measure(
        5,
        () => load(name),
        ({ dom, url }) => enisaAdapter.parseDocument(dom, { url, sink: new Map() }),
      );
      console.info(describeMeasurement(`enisa: ${name}`, timing));
      expectWithin(timing.median, LARGEST_BUDGET_MS, name);
    }
  });

  it.each([
    // Far too many bold paragraphs to be headings: the press release stays one unit.
    ['news', NEWS, '<ul class="further-info">', 'News'],
    ['publication', PUBLICATION_NIS2, '<p><strong>Additional materials</strong></p>', 'Publication details'],
  ])(`parses a 1 MB %s page in under ${INFLATED_BUDGET_MS} ms`, PERF_TEST, (_kind, name, marker, lastTitle) => {
    let filler = '';
    for (let n = 1; filler.length < 1_000_000; n++) {
      filler +=
        `<p><strong>Requirement ${n}</strong></p><p>Paragraph ${n} about <strong>Directive (EU) 2022/2555</strong> and its ` +
        `<a href="/topics/x">requirements</a>, repeated until the body field weighs one megabyte.</p>` +
        `<ul><li>first item ${n}</li><li>second item ${n}</li></ul>`;
    }
    const { url } = load(name);
    const source = read(name);
    expect(source).toContain(marker);
    const html = source.replace(marker, `${filler}${marker}`);
    expect(html.length).toBeGreaterThan(1_000_000);

    const dom = toDom(html);
    const doc = enisaAdapter.parseDocument(dom, { url });
    expect(doc.pageKind).toBe('landing');
    expect(doc.articles[0]!.paragraphs.length).toBeGreaterThan(10_000);
    // The blocks that follow the long body are still found.
    expect(doc.attachments).toEqual(parseFixture(name).attachments);
    expect(doc.articles.at(-1)!.title).toBe(lastTitle);

    const timing = measure(
      3,
      () => toDom(html),
      (fresh) => enisaAdapter.parseDocument(fresh, { url, sink: new Map() }),
    );
    console.info(describeMeasurement(`enisa: 1 MB ${name}`, timing));
    expectWithin(timing.median, INFLATED_BUDGET_MS, `1 MB ${name}`);
  });
});
