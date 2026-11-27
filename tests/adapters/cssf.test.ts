// @vitest-environment jsdom
// happy-dom 20, and still 21.0.4, drops everything that follows the inline <svg><style> of the site header (no <main>,
// no <h1> in the tree), so these real pages are parsed with jsdom, which builds the tree Chrome builds.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERF_TEST, describeMeasurement, expectWithin, measure } from '../helpers/perf';
import {
  cssfAdapter,
  cssfDocTypeFromCategory,
  cssfFlagLanguage,
  isCssfDocumentUrl,
  parseCssfReference,
} from '@/adapters/cssf';
import type { ElementSink } from '@/adapters/types';
import type { Article, RegDocument } from '@/core/model';

const FIXTURES = resolve(__dirname, '../fixtures/cssf');

interface ExpectedLink {
  href: string;
  lang: string;
  kind: string;
  titleAttr: string;
}

/** Shape of tests/fixtures/cssf/expected.json, the machine-readable ground truth of NOTES.md. */
interface Expected {
  htmlLang: string;
  h1: string;
  articles: number;
  recitals: number;
  chapters: number;
  annexesAsHtml: number;
  category?: string;
  subtitle?: string;
  publishedText?: string;
  updatedText?: string | null;
  freeTextBlocks?: string[];
  mainLinks?: ExpectedLink[];
  mainLinkCount?: number;
  mainPdfCount?: number;
  relatedDocumentCount?: number;
  firstRelated?: string | null;
  lastRelated?: string | null;
  keywords?: string[];
  themes?: string[];
  entities?: string[];
}

interface ManifestEntry {
  file: string;
  url: string;
  bytes: number;
}

const expectedByFile = JSON.parse(readFileSync(resolve(FIXTURES, 'expected.json'), 'utf8')) as Record<string, Expected>;
const manifest = JSON.parse(readFileSync(resolve(FIXTURES, 'manifest.json'), 'utf8')) as ManifestEntry[];

const LINK_ONLY = 'cssf-regulation-26-02-link-only-en.html';
const DOCUMENT_FIXTURES = [
  'circular-cssf-20-750-en.html',
  'circular-cssf-20-750-fr.html',
  'circular-cssf-22-806-en.html',
  'cssf-regulation-12-02-en.html',
  'cssf-regulation-12-02-fr.html',
  LINK_ONLY,
  'eu-regulation-2022-2554-dora-en.html',
  'annex-to-circular-cssf-22-822-en.html',
];
const LISTING = 'regulatory-framework-listing-en.html';
const TOPIC = 'topic-ict-cyber-risk-dora-en.html';
const NOT_FOUND = 'document-url-404-not-found-en.html';

function toDom(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function load(name: string): { dom: Document; url: string; expected: Expected } {
  const entry = manifest.find((item) => item.file === name);
  const expected = expectedByFile[name];
  if (!entry || !expected) throw new Error(`Unknown fixture ${name}`);
  return { dom: toDom(readFileSync(resolve(FIXTURES, name), 'utf8')), url: entry.url, expected };
}

function parse(name: string, sink?: ElementSink): RegDocument {
  const { dom, url } = load(name);
  return cssfAdapter.parseDocument(dom, { url, ...(sink ? { sink } : {}) });
}

/** The unit whose scroll target matches the selector ("h2.entities-title"), if the page has that block. */
function unitAt(doc: RegDocument, sink: ElementSink, selector: string): Article | undefined {
  return doc.articles.find((unit) => sink.get(unit.id)?.matches(selector));
}

function texts(unit: Article | undefined): string[] {
  return (unit?.paragraphs ?? []).map((paragraph) => paragraph.text);
}

/** Tooltips of expected.json keep the NBSP of the source ("14&nbsp;December"): the adapter normalises it. */
function spaces(value: string): string {
  return value.replace(/\s+/g, ' ');
}

/** Every string a reader or an exporter can see. */
function visibleStrings(doc: RegDocument): string[] {
  return [
    doc.title,
    doc.shortTitle ?? '',
    ...doc.attachments.map((attachment) => attachment.title),
    ...doc.articles.flatMap((unit) => [unit.label, unit.title ?? '', ...texts(unit)]),
  ];
}

describe('cssfAdapter.matches', () => {
  it('declares the single canonical host', () => {
    expect(cssfAdapter.id).toBe('cssf');
    expect(cssfAdapter.hosts).toEqual(['www.cssf.lu']);
  });

  it.each([
    'https://www.cssf.lu/en/Document/circular-cssf-20-750/',
    'https://www.cssf.lu/fr/Document/circulaire-cssf-20-750/',
    'https://www.cssf.lu/de/Document/rundschreiben/',
    'https://www.cssf.lu/en/document/circular-cssf-20-750',
    'https://www.cssf.lu/en/Document/circular-cssf-20-750/#content',
    'https://www.cssf.lu/en/regulatory-framework/',
    'https://www.cssf.lu/en/regulatory-framework/page/3/',
    'https://www.cssf.lu/fr/cadre-reglementaire/',
    'https://www.cssf.lu/en/search/dora?content_keyword=2820',
    'https://www.cssf.lu/en/ict-and-cyber-risk-for-dora-entities/',
    'https://www.cssf.lu/en/',
    'https://www.cssf.lu/wp-content/uploads/cssf20_750eng.pdf',
  ])('accepts %s', (href) => {
    expect(cssfAdapter.matches(new URL(href))).toBe(true);
  });

  it.each([
    'https://cssf.lu/en/Document/circular-cssf-20-750/',
    'https://edesk.apps.cssf.lu/edesk-dashboard/homepage?lng=en',
    'https://www.cssf.lu.example.org/en/Document/circular-cssf-20-750/',
    'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2554',
    'https://www.eba.europa.eu/en/Document/circular-cssf-20-750/',
    'https://www.cssf.lu/wp-content/uploads/Form_notification.docx',
    'https://www.cssf.lu/wp-content/themes/cssf/dist/styles/main.css',
    'https://www.cssf.lu/wp-json/wp/v2/document',
    'https://www.cssf.lu/english/',
  ])('rejects %s', (href) => {
    expect(cssfAdapter.matches(new URL(href))).toBe(false);
  });

  it('tells the document URL shape apart from the rest of the site', () => {
    expect(isCssfDocumentUrl(new URL('https://www.cssf.lu/en/Document/circular-cssf-20-750/'))).toBe(true);
    expect(isCssfDocumentUrl(new URL('https://www.cssf.lu/FR/document/circulaire-cssf-20-750'))).toBe(true);
    expect(isCssfDocumentUrl(new URL('https://www.cssf.lu/en/Document/a/b/'))).toBe(false);
    expect(isCssfDocumentUrl(new URL('https://www.cssf.lu/en/regulatory-framework/'))).toBe(false);
    expect(isCssfDocumentUrl(new URL('https://www.eba.europa.eu/en/Document/x/'))).toBe(false);
  });
});

describe('document landing pages: ground truth of expected.json', () => {
  it.each(DOCUMENT_FIXTURES)('%s', (name) => {
    const { expected, url } = load(name);
    const sink: ElementSink = new Map();
    const doc = parse(name, sink);

    expect(doc.source).toBe('cssf');
    expect(doc.url).toBe(url);
    expect(doc.id).toBe(url);
    expect(doc.pageKind).toBe('landing');
    expect(doc.notices).toEqual(['landing-page']);
    expect(doc.title).toBe(expected.h1);
    expect(doc.language).toBe(expected.htmlLang.slice(0, 2).toLowerCase());

    // No legal text in HTML on this site: nothing but heading sections, no numbered paragraph.
    expect(doc.articles.filter((unit) => unit.kind === 'article')).toHaveLength(expected.articles);
    expect(doc.recitals).toHaveLength(expected.recitals);
    expect(doc.outline).toHaveLength(expected.chapters);
    expect(doc.annexes).toHaveLength(expected.annexesAsHtml);
    expect(doc.articles.every((unit) => unit.kind === 'section')).toBe(true);
    expect(doc.articles.flatMap((unit) => unit.paragraphs).filter((paragraph) => paragraph.number)).toHaveLength(0);

    // Attachments are the language versions of the document itself, never the related documents.
    const mainLinks = expected.mainLinks ?? [];
    expect(doc.attachments).toHaveLength(expected.mainLinkCount ?? -1);
    expect(doc.attachments.filter((attachment) => attachment.type === 'pdf')).toHaveLength(expected.mainPdfCount ?? -1);
    expect(doc.attachments.map((attachment) => attachment.url)).toEqual(
      mainLinks.map((link) => new URL(link.href, 'https://www.cssf.lu').href),
    );
    expect(doc.attachments.map((attachment) => attachment.language)).toEqual(mainLinks.map((link) => link.lang));
    expect(doc.attachments.map((attachment) => attachment.type)).toEqual(
      mainLinks.map((link) => (link.kind === 'pdf' ? 'pdf' : 'other')),
    );
    doc.attachments.forEach((attachment, index) => {
      expect(attachment.title).not.toBe('');
      expect(spaces(mainLinks[index]?.titleAttr ?? '').startsWith(`${attachment.title} - `)).toBe(true);
    });

    // Introduction: dates, subtitle and free text, under the category printed above the title.
    const intro = doc.articles[0];
    expect(intro?.id).toBe('sec-intro');
    expect(intro?.title).toBe(expected.category);
    expect(sink.get('sec-intro')?.matches('h1.single-news__title')).toBe(true);
    const introLines = texts(intro);
    expect(introLines[0]).toBe(expected.publishedText);
    if (expected.updatedText) expect(introLines[1]).toBe(expected.updatedText);
    const introFlat = introLines.join(' ');
    expect(introFlat).toContain(expected.subtitle ?? 'missing');
    for (const block of expected.freeTextBlocks ?? []) {
      expect(introFlat).toContain(block.replace(/^p: /, ''));
    }

    // Metadata blocks, one line per item.
    const keywords = expected.keywords ?? [];
    const themes = expected.themes ?? [];
    const entities = expected.entities ?? [];
    expect(texts(unitAt(doc, sink, 'footer.content-footer > h3'))).toEqual(keywords);
    expect(texts(unitAt(doc, sink, 'h2.themes-title'))).toEqual(themes);
    expect(texts(unitAt(doc, sink, 'h2.entities-title'))).toEqual(entities);

    // Related documents, one paragraph per document.
    const relatedCount = expected.relatedDocumentCount ?? -1;
    const related = texts(unitAt(doc, sink, '.related-documents-container h2'));
    expect(related).toHaveLength(relatedCount);
    if (relatedCount > 0) {
      expect(related[0]?.startsWith(expected.firstRelated ?? 'missing')).toBe(true);
      expect(related.at(-1)?.startsWith(expected.lastRelated ?? 'missing')).toBe(true);
    }

    const blocks = [keywords, themes, entities].filter((list) => list.length > 0).length;
    expect(doc.articles).toHaveLength(1 + blocks + (relatedCount > 0 ? 1 : 0));
  });
});

describe('CSSF circulars', () => {
  it('reads Circular CSSF 20/750 (EN)', () => {
    const doc = parse('circular-cssf-20-750-en.html');
    expect(doc.docType).toBe('circular');
    expect(doc.shortTitle).toBe('CSSF 20/750');
    expect(doc.celex).toBeUndefined();
    expect(doc.rootArticleIds).toEqual(['sec-intro', 'sec-1', 'sec-2', 'sec-3']);

    const first = doc.articles[0];
    expect(first).toMatchObject({ id: 'sec-intro', label: '\u00a7', number: '0', title: 'CSSF circular', path: [] });
    expect(first?.paragraphs[2]?.text).toBe(
      'Requirements regarding information and communication technology (ICT) and security risk management',
    );
    expect(first?.paragraphs.at(-1)?.text).toBe(
      'Questions and comments regarding the \u201cPSP ICT Assessment\u201d form: pspictassessment@cssf.lu',
    );

    expect(doc.articles.map((unit) => unit.title)).toEqual([
      'CSSF circular',
      'Keywords',
      'Relevant for',
      'Related documents',
    ]);
    const last = doc.articles.at(-1);
    expect(last).toMatchObject({ id: 'sec-3', label: '\u00a7 3', number: '3', title: 'Related documents' });
    expect(last?.paragraphs[0]?.text).toBe(
      'Circular CSSF 26/915: on the applicability of the Digital Operational Resilience Act (DORA) ' +
        'to third-country branches in Luxembourg (27 August 2026)',
    );
    expect(last?.paragraphs[1]?.text.endsWith('(9 April 2025 - Updated on 27 August 2026)')).toBe(true);

    expect(doc.attachments[1]).toEqual({
      title: 'Circular CSSF 20/750 (as amended by Circulars CSSF 22/828, 25/881 and 26/915)',
      url: 'https://www.cssf.lu/wp-content/uploads/cssf20_750eng.pdf',
      type: 'pdf',
      language: 'en',
    });
  });

  it('reads the French page as a French document with the very same files', () => {
    const french = parse('circular-cssf-20-750-fr.html');
    const english = parse('circular-cssf-20-750-en.html');
    expect(french.language).toBe('fr');
    expect(french.docType).toBe('circular');
    expect(french.shortTitle).toBe('CSSF 20/750');
    expect(french.articles.map((unit) => unit.title)).toEqual([
      'Circulaire CSSF',
      'Mots cl\u00e9s',
      'Pertinent pour',
      'Documents connexes',
    ]);
    expect(french.articles[0]?.paragraphs[0]?.text).toBe('Publi\u00e9 le 25 ao\u00fbt 2020');
    // The page language says nothing about the file language: FR first, EN second, on both pages.
    expect(french.attachments).toEqual(english.attachments);
    expect(french.attachments.map((attachment) => attachment.language)).toEqual(['fr', 'en']);
  });

  it('keeps Word forms and the FAQ of Circular CSSF 22/806 out of the attachments', () => {
    const doc = parse('circular-cssf-22-806-en.html');
    expect(doc.shortTitle).toBe('CSSF 22/806');
    expect(doc.attachments.map((attachment) => attachment.url)).toEqual([
      'https://www.cssf.lu/wp-content/uploads/cssf22_806.pdf',
      'https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf',
    ]);
    const related = texts(doc.articles.at(-1));
    expect(related).toHaveLength(11);
    // The only related document without an excerpt.
    expect(related[3]).toBe(
      'Notification template for outsourcing a critical or important business process (BPO) (1 July 2022)',
    );
    expect(related[6]).toBe(
      'Circular IML 98/143 (as amended by Circulars CSSF 04/155, 12/552 and 22/806): Internal control ' +
        '(1 April 1998 - Updated on 30 June 2022)',
    );
    expect(texts(doc.articles[0]).at(-1)).toBe('Link to the communiqu\u00e9 of 1 July 2022');
  });

  it('files an annex page under its parent circular', () => {
    const doc = parse('annex-to-circular-cssf-22-822-en.html');
    expect(doc.docType).toBe('circular');
    expect(doc.shortTitle).toBe('CSSF 22/822');
    expect(doc.articles[0]?.title).toBe('Annex to a CSSF circular');
    expect(doc.articles.map((unit) => unit.id)).toEqual(['sec-intro', 'sec-1', 'sec-2']);
    expect(doc.articles.at(-1)?.paragraphs[0]?.text.startsWith('Circular CSSF 22/822: FATF statements')).toBe(true);
    expect(doc.attachments.map((attachment) => attachment.title)).toEqual([
      'Annexe \u00e0 la circulaire CSSF 22/822',
      'Annex to Circular CSSF 22/822',
    ]);
  });
});

describe('CSSF and EU regulations', () => {
  it('reads CSSF Regulation No 12-02 in both languages', () => {
    const english = parse('cssf-regulation-12-02-en.html');
    expect(english.docType).toBe('regulation');
    expect(english.shortTitle).toBe('CSSF Regulation No 12-02');
    // "Main topic:" is printed with a colon.
    expect(english.articles.map((unit) => unit.title)).toEqual([
      'CSSF regulation',
      'Keywords',
      'Main topic',
      'Relevant for',
      'Related documents',
    ]);
    expect(english.articles.at(-1)?.id).toBe('sec-4');
    expect(english.articles[0]?.text).toBe(
      'Published on 14 December 2012\n\nUpdated on 26 August 2020\n\n' +
        'of 14 December 2012 on the fight against money laundering and terrorist financing',
    );

    const french = parse('cssf-regulation-12-02-fr.html');
    expect(french.language).toBe('fr');
    expect(french.docType).toBe('regulation');
    expect(french.shortTitle).toBe('R\u00e8glement CSSF N\u00b0 12-02');
    // Each language is its own WordPress post, with its own dates.
    expect(french.articles[0]?.paragraphs[1]?.text).toBe('Mis \u00e0 jour le 24 ao\u00fbt 2020');
  });

  it('reports a Legilux link as the only version of a regulation without PDF', () => {
    const doc = parse(LINK_ONLY);
    expect(doc.docType).toBe('regulation');
    expect(doc.shortTitle).toBe('CSSF Regulation No 26-02');
    // English landing page for a text that only exists in French.
    expect(doc.language).toBe('en');
    expect(doc.attachments).toEqual([
      {
        title: 'R\u00e8glement CSSF N\u00b0 26-02 du 30 juin 2026',
        url: 'https://data.legilux.public.lu/eli/etat/leg/rcsf/2026/06/30/a311/jo',
        type: 'other',
        language: 'fr',
      },
    ]);
    expect(doc.articles.map((unit) => unit.title)).toEqual(['CSSF regulation', 'Keywords', 'Relevant for']);
  });

  it('points the DORA page at EUR-Lex', () => {
    const doc = parse('eu-regulation-2022-2554-dora-en.html');
    expect(doc.docType).toBe('regulation');
    expect(doc.shortTitle).toBe('Regulation (EU) 2022/2554');
    expect(doc.celex).toBe('32022R2554');
    expect(doc.attachments.map(({ url, type, language }) => ({ url, type, language }))).toEqual([
      { url: 'https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32022R2554', type: 'other', language: 'fr' },
      { url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2554', type: 'other', language: 'en' },
    ]);
    expect(texts(doc.articles[2])).toEqual(['ICT and cyber risk \u2013 for DORA entities']);
    expect(doc.articles.at(-1)?.paragraphs.at(-1)?.text).toBe(
      'Regulation (EC) No 1060/2009 of the European Parliament and of the Council of 16 September 2009: ' +
        'on credit rating agencies (Text with EEA relevance) (16 September 2009)',
    );
  });
});

describe('pages that are not documents', () => {
  it('refuses the regulatory framework library', () => {
    const sink: ElementSink = new Map();
    const doc = parse(LISTING, sink);
    expect(doc.pageKind).toBe('listing');
    expect(doc.title).toBe('Regulatory framework');
    expect(doc.language).toBe('en');
    expect(doc.articles).toHaveLength(0);
    expect(doc.rootArticleIds).toHaveLength(0);
    expect(doc.attachments).toHaveLength(0);
    expect(doc.notices).toHaveLength(0);
    expect(doc.docType).toBeUndefined();
    expect(sink.size).toBe(0);
  });

  it('treats the DORA topic page as a list of documents', () => {
    const doc = parse(TOPIC);
    expect(doc.pageKind).toBe('listing');
    expect(doc.title).toBe(load(TOPIC).expected.h1);
    expect(doc.articles).toHaveLength(0);
    expect(doc.attachments).toHaveLength(0);
  });

  it('does not trust a document URL served as a themed 404', () => {
    const { url } = load(NOT_FOUND);
    expect(cssfAdapter.matches(new URL(url))).toBe(true);
    const doc = parse(NOT_FOUND);
    expect(doc.pageKind).toBe('unknown');
    expect(doc.title).toBe('404 Error: Page Not Found');
    expect(doc.articles).toHaveLength(0);
    expect(doc.attachments).toHaveLength(0);
    expect(doc.notices).toHaveLength(0);
  });

  it('classifies by URL when the body classes are missing', () => {
    const page = '<html lang="fr-FR"><body><main><h1 class="main-title">Recherche</h1></main></body></html>';
    const search = cssfAdapter.parseDocument(toDom(page), { url: 'https://www.cssf.lu/fr/search/dora/' });
    expect(search).toMatchObject({ pageKind: 'listing', language: 'fr', title: 'Recherche' });
    const news = cssfAdapter.parseDocument(toDom(page), { url: 'https://www.cssf.lu/fr/2024/12/communique/' });
    expect(news.pageKind).toBe('unknown');
  });

  it('reports a PDF shown by the browser', () => {
    const doc = cssfAdapter.parseDocument(toDom('<html><body><embed type="application/pdf"></body></html>'), {
      url: 'https://www.cssf.lu/wp-content/uploads/cssf20_750eng.pdf',
    });
    expect(doc.pageKind).toBe('pdf');
    expect(doc.title).toBe('cssf20_750eng.pdf');
    expect(doc.articles).toHaveLength(0);
  });
});

describe('robustness', () => {
  it('survives an empty document', () => {
    const doc = cssfAdapter.parseDocument(toDom(''));
    expect(doc.pageKind).toBe('unknown');
    expect(doc.source).toBe('cssf');
    expect(doc.articles).toHaveLength(0);
  });

  it('survives a page from another site', () => {
    const html = readFileSync(resolve(FIXTURES, '../eba/isrb-dora-article-15-en.html'), 'utf8');
    const url = 'https://www.eba.europa.eu/regulation-and-policy/single-rulebook/interactive-single-rulebook/16176';
    const doc = cssfAdapter.parseDocument(toDom(html), { url });
    expect(doc.pageKind).toBe('unknown');
    expect(doc.url).toBe(url);
    expect(doc.articles).toHaveLength(0);
    expect(doc.attachments).toHaveLength(0);
  });

  it('never throws and leaves the sink alone when the DOM misbehaves', () => {
    const broken = {
      contentType: 'text/html',
      title: '',
      documentElement: { getAttribute: () => null },
      querySelector: () => {
        throw new Error('boom');
      },
    } as unknown as Document;
    const sink: ElementSink = new Map();
    const url = 'https://www.cssf.lu/en/Document/circular-cssf-20-750/';
    const doc = cssfAdapter.parseDocument(broken, { url, sink });
    expect(doc).toMatchObject({ pageKind: 'unknown', source: 'cssf', url, articles: [] });
    expect(sink.size).toBe(0);
  });

  it('degrades on a document page with unexpected markup', () => {
    const dom = toDom(
      '<html lang="en-GB"><body class="single single-document"><main><div class="page-content">' +
        '<div class="content-section">' +
        '<div class="main-category"> FAQ </div>' +
        '<h1 class="single-news__title">CSSF FAQ \u2013 Circular CSSF 22/806 on outsourcing arrangements</h1>' +
        '<h2>Scope</h2><p>See the <a href="/wp-content/uploads/guide.pdf">user guide</a>.</p>' +
        '<div class="single-document-links related-elements-container"><div class="related-element file">' +
        '<div class="related-element-lang"><svg><path fill="#ffce00" d="M0 0"></path></svg></div>' +
        '<a class="doc-link-title" hreflang="de" href="/wp-content/uploads/faq_de.pdf"></a>' +
        '<a class="doc-link-title" href="/wp-content/uploads/faq_2.pdf" title="FAQ part 2"></a>' +
        '<a class="doc-link-title" href="mailto:direction@cssf.lu"></a>' +
        '</div></div></div></div></main></body></html>',
    );
    const sink: ElementSink = new Map();
    const doc = cssfAdapter.parseDocument(dom, { url: 'https://www.cssf.lu/en/Document/faq-22-806/', sink });
    expect(doc.pageKind).toBe('landing');
    // A FAQ quotes the number of the circular without being the circular.
    expect(doc.docType).toBe('other');
    expect(doc.shortTitle).toBeUndefined();
    expect(doc.attachments).toEqual([
      {
        title: 'CSSF FAQ \u2013 Circular CSSF 22/806 on outsourcing arrangements',
        url: 'https://www.cssf.lu/wp-content/uploads/faq_de.pdf',
        type: 'pdf',
        language: 'de',
      },
      { title: 'FAQ part 2', url: 'https://www.cssf.lu/wp-content/uploads/faq_2.pdf', type: 'pdf' },
      { title: 'user guide', url: 'https://www.cssf.lu/wp-content/uploads/guide.pdf', type: 'pdf' },
    ]);
    expect(doc.articles.map((unit) => [unit.id, unit.title, unit.text])).toEqual([
      ['sec-1', 'Scope', 'See the user guide.'],
    ]);
    expect(sink.get('sec-1')?.tagName).toBe('H2');
  });
});

describe('sink, DOM safety and text hygiene', () => {
  it.each(DOCUMENT_FIXTURES)('registers a scroll target for every unit of %s', (name) => {
    const { dom, url } = load(name);
    const sink: ElementSink = new Map();
    const doc = cssfAdapter.parseDocument(dom, { url, sink });
    const main = dom.querySelector('main');
    for (const unit of doc.articles) {
      const element = sink.get(unit.id);
      expect(element, unit.id).toBeDefined();
      expect(main?.contains(element ?? null), unit.id).toBe(true);
    }
    // Nothing is numbered on this site: no paragraph keys, no outline nodes, only unit ids.
    expect(new Set(sink.keys())).toEqual(new Set(doc.articles.map((unit) => unit.id)));
    // The sink is optional and changes nothing in the result.
    expect(cssfAdapter.parseDocument(dom, { url })).toEqual(doc);
  });

  it.each([LINK_ONLY, NOT_FOUND])('does not modify the DOM of %s', (name) => {
    const { dom, url } = load(name);
    const before = dom.documentElement.outerHTML;
    cssfAdapter.parseDocument(dom, { url, sink: new Map() });
    expect(dom.documentElement.outerHTML).toBe(before);
  });

  it.each(DOCUMENT_FIXTURES)('produces clean text and unique, stable ids for %s', (name) => {
    const doc = parse(name);
    for (const value of visibleStrings(doc)) {
      expect(value).not.toMatch(/\u00a0/);
      expect(value).not.toMatch(/ {2}/);
      expect(value).not.toMatch(/^\s|\s$/);
      expect(value).not.toContain('undefined');
      // Share buttons and resource buttons stay out of the text.
      expect(value).not.toMatch(/Email this|Share this on|Envoyer par email|Partager sur/);
      expect(value).not.toMatch(/^(?:PDF|DOCX) \(|^(?:Link|Lien)$/);
    }
    for (const unit of doc.articles) {
      expect(unit.paragraphs.length).toBeGreaterThan(0);
      expect(unit.text).toBe(unit.paragraphs.map((paragraph) => paragraph.text).join('\n\n'));
      expect(unit.path).toEqual([]);
      // No native ids on document pages (NOTES.md, section 4): never invent an anchor.
      expect(unit.anchor).toBeUndefined();
    }
    const ids = doc.articles.map((unit) => unit.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(doc.rootArticleIds).toEqual(ids);
    expect(ids.every((id) => /^sec-(?:intro|\d+)$/.test(id))).toBe(true);
    // Same page, same result, and the result is plain JSON.
    expect(parse(name)).toEqual(doc);
    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc);
  });
});

describe('pure helpers', () => {
  it.each([
    ['Circular CSSF 20/750 (as amended by Circulars CSSF 22/828, 25/881 and 26/915)', 'CSSF 20/750', 'circular'],
    ['Circulaire CSSF 20/750 (telle que modifi\u00e9e par les circulaires CSSF 22/828)', 'CSSF 20/750', 'circular'],
    ['Circular IML 98/143 (as amended by Circulars CSSF 04/155, 12/552 and 22/806)', 'IML 98/143', 'circular'],
    ['Circular CSSF-CPDI 26/51', 'CSSF-CPDI 26/51', 'circular'],
    ['Annex to Circular CSSF 22/822', 'CSSF 22/822', 'circular'],
    ['CSSF Regulation No 12-02 (consolidated version)', 'CSSF Regulation No 12-02', 'regulation'],
    [
      'R\u00e8glement CSSF N\u00b0\u00a012-02 (version consolid\u00e9e)',
      'R\u00e8glement CSSF N\u00b0 12-02',
      'regulation',
    ],
    ['Regulation (EU) No 909/2014 of the European Parliament', 'Regulation (EU) No 909/2014', 'regulation'],
    ['Regulation (EC) No 1060/2009 of the European Parliament', 'Regulation (EC) No 1060/2009', 'regulation'],
    ['Commission Delegated Regulation (EU) 2024/1772 of 13 March 2024', 'Regulation (EU) 2024/1772', 'regulation'],
    [
      'R\u00e8glement d\u00e9l\u00e9gu\u00e9 (UE) 2024/1772',
      'R\u00e8glement d\u00e9l\u00e9gu\u00e9 (UE) 2024/1772',
      'regulation',
    ],
    ['Directive (EU) 2022/2556 of the European Parliament', 'Directive (EU) 2022/2556', 'directive'],
    ['Circular CSSF 13/556 on the entry into force of CSSF Regulation No 12-02', 'CSSF 13/556', 'circular'],
  ])('reads the reference of "%s"', (title, shortTitle, docType) => {
    expect(parseCssfReference(title)).toEqual({ shortTitle, docType });
  });

  it('finds no reference in unnumbered titles', () => {
    expect(parseCssfReference('Commitment Letter - IFM confirmation of AML/CFT compliance')).toBeUndefined();
    expect(parseCssfReference('Part 3 (Article 32 of Directive 2019/2034) (2025)')).toBeUndefined();
    expect(parseCssfReference('')).toBeUndefined();
  });

  it.each([
    ['CSSF circular', 'circular'],
    ['Circulaire CSSF', 'circular'],
    ['Annex to a CSSF circular', 'circular'],
    ['CSSF regulation', 'regulation'],
    ['R\u00e8glement CSSF', 'regulation'],
    ['EU regulation', 'regulation'],
    ['Supervisory disclosure document', 'other'],
  ])('maps the category "%s" to %s', (category, docType) => {
    expect(cssfDocTypeFromCategory(category)).toBe(docType);
  });

  it('has no opinion without a category', () => {
    expect(cssfDocTypeFromCategory('')).toBeUndefined();
  });

  it('reads the language of a resource from its flag, and does not guess', () => {
    const flags = toDom(
      '<div id="uk"><svg><defs><clipPath id="flag-uk-a-6aacf8879bd2d"><path d="M0 0"></path></clipPath></defs></svg></div>' +
        '<div id="fr"><svg><path fill="#fff" d="M0 0"></path><path fill="#00267F" d="M0 0"></path>' +
        '<path fill="#f31830" d="M0 0"></path></svg></div>' +
        '<div id="other"><svg><path fill="#ffce00" d="M0 0"></path><path fill="#d00" d="M0 0"></path></svg></div>' +
        '<div id="empty"></div>',
    );
    expect(cssfFlagLanguage(flags.getElementById('uk'))).toBe('en');
    expect(cssfFlagLanguage(flags.getElementById('fr'))).toBe('fr');
    expect(cssfFlagLanguage(flags.getElementById('other'))).toBeUndefined();
    expect(cssfFlagLanguage(flags.getElementById('empty'))).toBeUndefined();
    expect(cssfFlagLanguage(null)).toBeUndefined();
  });
});

describe('performance', () => {
  // About five times the serial median on a developer machine (see tests/helpers/perf.ts).
  const LARGEST_BUDGET_MS = 100;
  const INFLATED_BUDGET_MS = 250;

  it(`parses the largest fixture in under ${LARGEST_BUDGET_MS} ms`, PERF_TEST, () => {
    const largest = [...manifest].sort((a, b) => b.bytes - a.bytes)[0];
    expect(largest?.file).toBe(TOPIC);
    const timing = measure(
      5,
      () => load(TOPIC),
      ({ dom, url }) => cssfAdapter.parseDocument(dom, { url, sink: new Map() }),
    );
    console.info(describeMeasurement(`cssf: ${TOPIC}`, timing));
    expectWithin(timing.median, LARGEST_BUDGET_MS, TOPIC);
  });

  it(`parses a 1 MB document page in under ${INFLATED_BUDGET_MS} ms`, PERF_TEST, () => {
    // A document page inflated to about 1 MB by repeating its 11 related documents.
    const html = readFileSync(resolve(FIXTURES, 'circular-cssf-22-806-en.html'), 'utf8');
    const item = '<li class="related-document ">';
    const from = html.indexOf(item);
    const to = html.indexOf('</ul>', html.lastIndexOf(item));
    const inflated = html.slice(0, from) + html.slice(from, to).repeat(10) + html.slice(to);
    expect(inflated.length).toBeGreaterThan(1_000_000);
    let doc: RegDocument | undefined;
    const timing = measure(
      3,
      () => toDom(inflated),
      (dom) => {
        doc = cssfAdapter.parseDocument(dom, { url: 'https://www.cssf.lu/en/Document/circular-cssf-22-806/' });
      },
    );
    console.info(describeMeasurement('cssf: 1 MB document page', timing));
    expect(doc?.articles.at(-1)?.paragraphs).toHaveLength(110);
    expectWithin(timing.median, INFLATED_BUDGET_MS, '1 MB document page');
  });
});
