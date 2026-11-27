import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERF_TEST, describeMeasurement, expectWithin, measure } from '../helpers/perf';
import {
  abblAdapter,
  detectTextLanguage,
  isSupportedPath,
  languageSuffixHint,
  predictHeadingAnchor,
} from '@/adapters/abbl';
import type { ElementSink } from '@/adapters/types';
import type { RegDocument } from '@/core/model';
import manifest from '@@/tests/fixtures/abbl/manifest.json';

const FIXTURES = join(import.meta.dirname, '../fixtures');

const PUBLICATIONS = [
  'publication-eu-dora-regulation.html',
  'publication-abbl-position-paper-aml-package.html',
  'publication-abbl-rse-factsheet-3-regulatory-context-fr.html',
];
const NEWS = [
  'news-one-year-into-dora.html',
  'news-one-year-into-dora-rendered.html',
  'news-circular-26-906-governance-framework.html',
  'news-cssf-circular-26-906-key-milestone.html',
];
const LISTINGS = ['listing-publications.html', 'listing-publications-rendered.html'];
const LARGEST = 'news-one-year-into-dora-rendered.html';

function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

/** Fixture as a fresh DOM, with the URL it was fetched from. */
function load(name: string): { dom: Document; url: string } {
  const entry = manifest.find((item) => item.file === name);
  if (!entry) throw new Error(`${name} is missing from manifest.json`);
  return { dom: parseHtml(readFileSync(join(FIXTURES, 'abbl', name), 'utf8')), url: entry.url };
}

function parse(name: string, sink?: ElementSink): RegDocument {
  const { dom, url } = load(name);
  return abblAdapter.parseDocument(dom, { url, ...(sink ? { sink } : {}) });
}

function page(body: string, bodyClass = ''): Document {
  return parseHtml(`<!doctype html><html lang="en-US"><body class="${bodyClass}">${body}</body></html>`);
}

describe('abblAdapter.matches', () => {
  it('declares the canonical host only, and no client-side rendering of documents', () => {
    expect(abblAdapter.id).toBe('abbl');
    expect(abblAdapter.hosts).toEqual(['www.abbl.lu']);
    expect(abblAdapter.clientRendered).toBeFalsy();
  });

  it.each([
    'https://www.abbl.lu/publications/eu-dora-regulation/',
    'https://www.abbl.lu/publications/eu-dora-regulation',
    'https://www.abbl.lu/publications/abbl-rse-factsheet-3-the-regulatory-context-fr/?utm_source=newsletter#top',
    'https://www.abbl.lu/one-year-into-dora-turning-compliance-into-resilience/',
    'https://www.abbl.lu/professionals/aml-cft-professional-conduct/',
    // Listings and the home page are handled so that the panel can say "this is a list".
    'https://www.abbl.lu/professionals/publications/',
    'https://www.abbl.lu/professionals/news/',
    'https://www.abbl.lu/consumers/publications/',
    'https://www.abbl.lu/',
    // A PDF displayed by the browser is reported as `pdf`.
    'https://www.abbl.lu/app/uploads/2025/01/annual-report.pdf',
  ])('accepts %s', (url) => {
    expect(abblAdapter.matches(new URL(url))).toBe(true);
  });

  it.each([
    // The documents themselves are served by other hosts, outside the host permissions.
    'https://office-membernet.abbl.lu/newDocRequest/67SO723J5SKNG9784D69M6H4JH8M63R9/20250905_EU_DORARegulation342.pdf',
    'https://membernet.abbl.lu/',
    // The bare domain redirects to www and is not a supported host.
    'https://abbl.lu/publications/eu-dora-regulation/',
    'http://www.abbl.lu/publications/eu-dora-regulation/',
    'https://www.abbl.lu.evil.example/publications/eu-dora-regulation/',
    'https://www.abbl.lu/publications/',
    'https://www.abbl.lu/publications/a/b/',
    'https://www.abbl.lu/hot-topics/ai-in-banking/',
    'https://www.abbl.lu/events/abbl-annual-conference/',
    'https://www.abbl.lu/topics/sustainable-finance/',
    'https://www.abbl.lu/people/jane-doe/',
    'https://www.abbl.lu/privacy-policy/',
    'https://www.abbl.lu/legal-notice/',
    'https://www.abbl.lu/cookie-policy/',
    'https://www.abbl.lu/sitemap_index.xml',
    'https://www.abbl.lu/wp-json/wp/v2/posts',
    'https://www.abbl.lu/app/themes/abbl/public/build/assets/app-qD-7lx_Q.js',
    'https://www.cssf.lu/en/Document/circular-cssf-22-806/',
    'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
  ])('rejects %s', (url) => {
    expect(abblAdapter.matches(new URL(url))).toBe(false);
  });

  it('accepts the URL of every document and listing fixture', () => {
    for (const entry of manifest) expect(abblAdapter.matches(new URL(entry.url)), entry.file).toBe(true);
  });

  it('classifies paths without looking at the host', () => {
    expect(isSupportedPath('/')).toBe(true);
    expect(isSupportedPath('/some-news-slug/')).toBe(true);
    expect(isSupportedPath('/Publications/Some-Slug/')).toBe(true);
    expect(isSupportedPath('/professionals/news/page/2/')).toBe(false);
    expect(isSupportedPath('/robots.txt')).toBe(false);
  });
});

describe('publication landing pages', () => {
  it('parses the public DORA publication', () => {
    const doc = parse('publication-eu-dora-regulation.html');
    expect(doc).toMatchObject({
      source: 'abbl',
      id: 'https://www.abbl.lu/publications/eu-dora-regulation/',
      url: 'https://www.abbl.lu/publications/eu-dora-regulation/',
      title: 'EU DORA Regulation',
      language: 'en',
      pageKind: 'landing',
      docType: 'publication',
      notices: ['landing-page'],
    });

    // The only HTML content is the executive summary: one section, one paragraph.
    expect(doc.articles).toHaveLength(1);
    const summary = doc.articles[0]!;
    expect(summary).toMatchObject({ id: 'sec-1', kind: 'section', number: '1', title: 'Executive summary', path: [] });
    expect(summary.paragraphs).toHaveLength(1);
    expect(summary.text).toHaveLength(387);
    expect(summary.text.startsWith('The EU Digital Operational Resilience Act (DORA) harmonises')).toBe(true);
    expect(summary.text.endsWith('l system stability and digital security.')).toBe(true);
    expect(summary.anchor).toBeUndefined();

    // One PDF: the 3 CTA links, the 12 slider cards and the 5 membernet links of the chrome are left out.
    expect(doc.attachments).toEqual([
      {
        title: 'EU DORA Regulation',
        url: 'https://office-membernet.abbl.lu/newDocRequest/67SO723J5SKNG9784D69M6H4JH8M63R9/20250905_EU_DORARegulation342.pdf',
        type: 'pdf',
      },
    ]);
  });

  it('flags a members only document on its PDF, without pretending the page is truncated', () => {
    const doc = parse('publication-abbl-position-paper-aml-package.html');
    expect(doc.title).toBe('ABBL Position Paper AML package');
    expect(doc.id).toBe('https://www.abbl.lu/publications/abbl-position-paper-aml-package/');
    expect(doc.notices).toEqual(['landing-page']);
    expect(doc.articles).toHaveLength(1);
    expect(doc.articles[0]!.text).toHaveLength(278);
    expect(doc.articles[0]!.text.startsWith('Published in November 2021, this ABBL position paper sets ou')).toBe(true);
    expect(doc.articles[0]!.text.endsWith('ligence, data retention and supervision.')).toBe(true);
    expect(doc.attachments).toEqual([
      {
        title: 'ABBL Position Paper AML package (Members only)',
        url: 'https://membernet.abbl.lu/newDocRequest/76MN7JR853Q753JK5FD4HCPE565MB77N/20211101_ABBL_PositionPaper_AMLpackage422.pdf',
        type: 'pdf',
      },
    ]);
  });

  it('reports the language of the document, not the en-US of the site chrome', () => {
    const { dom, url } = load('publication-abbl-rse-factsheet-3-regulatory-context-fr.html');
    expect(dom.documentElement.getAttribute('lang')).toBe('en-US');
    const doc = abblAdapter.parseDocument(dom, { url });
    expect(doc.title).toBe('ABBL RSE Factsheet 3-The regulatory context-FR');
    expect(doc.language).toBe('fr');
    expect(doc.articles).toHaveLength(1);
    expect(doc.articles[0]!.title).toBe('Executive summary');
    expect(doc.articles[0]!.text).toHaveLength(336);
    expect(
      doc.articles[0]!.text.startsWith(
        'La \u00ab Fiche RSE 3 \u2013 Contexte r\u00e9glementaire \u00bb publi\u00e9e par l\u2019AB',
      ),
    ).toBe(true);
    expect(doc.attachments).toHaveLength(1);
    expect(doc.attachments[0]).toMatchObject({
      url: 'https://membernet.abbl.lu/newDocRequest/J585JJ6SH7P759R762NFB8P67FM47B9C/20211227_ABBL_RSE_Factsheet_3TheregulatorycontextFR303.pdf',
      type: 'pdf',
      language: 'fr',
    });
  });

  it.each(PUBLICATIONS)('%s carries no legal structure and no slider content', (name) => {
    const doc = parse(name);
    expect(doc.outline).toEqual([]);
    expect(doc.recitals).toEqual([]);
    expect(doc.annexes).toEqual([]);
    expect(doc.articles.filter((unit) => unit.kind !== 'section')).toEqual([]);
    expect(doc.rootArticleIds).toEqual(['sec-1']);
    expect(doc.articles[0]!.text).not.toMatch(/More on this topic|Download PDF|Contact us|Published on/);
  });
});

describe('news articles', () => {
  it('parses the DORA article into a lead and one section per h2', () => {
    const doc = parse('news-one-year-into-dora.html');
    expect(doc).toMatchObject({
      id: 'https://www.abbl.lu/one-year-into-dora-turning-compliance-into-resilience/',
      title: 'One year into DORA: turning compliance into resilience',
      language: 'en',
      pageKind: 'landing',
      docType: 'other',
      notices: ['landing-page'],
      attachments: [],
    });

    expect(doc.articles.map((unit) => unit.id)).toEqual(['sec-intro', 'sec-1', 'sec-2', 'sec-3', 'sec-4', 'sec-5']);
    expect(doc.rootArticleIds).toEqual(doc.articles.map((unit) => unit.id));

    const intro = doc.articles[0]!;
    expect(intro).toMatchObject({ kind: 'section', number: '0', title: 'Introduction', path: [] });
    expect(intro.paragraphs).toHaveLength(1);
    expect(intro.text.startsWith('On 26 November 2025, the ABBL and ALFI, in partnership with the CSSF')).toBe(true);

    expect(doc.articles.slice(1).map((unit) => unit.title)).toEqual([
      'A sector moving from obligation to transformation',
      'Supervisory insights: from guidance to intensified supervision',
      'What to expect in 2026',
      'Resilience as a shared responsibility',
      // Highlight box flagged data-summary-ignore: absent from the site TOC, still real content.
      'The ABBL\u2019s continued commitment',
    ]);
    // p + li per block, from the notes: 4+3, 4+2, 1+4, 3+0, 4+0 (16 p and 9 li in total).
    expect(doc.articles.slice(1).map((unit) => unit.paragraphs.length)).toEqual([7, 6, 5, 3, 4]);

    const first = doc.articles[1]!;
    expect(first.label).toBe('\u00a7 1');
    expect(first.paragraphs[0]!.text.startsWith('Opening the session, Andrey Martovoy (ABBL) and Isadora Pardo')).toBe(
      true,
    );
    expect(first.paragraphs[3]!.text.startsWith('DORA is driving tangible organisational uplift, particularly')).toBe(
      true,
    );
    expect(first.text).toBe(first.paragraphs.map((paragraph) => paragraph.text).join('\n\n'));

    const last = doc.articles[5]!;
    expect(last.paragraphs[3]!.text).toContain('member-relations@abbl.lu');
    // Author card, newsletter form, TOC and related news slider are outside the body container.
    const all = doc.articles.map((unit) => unit.text).join('\n');
    expect(all).not.toMatch(/Senior Adviser|See all articles|Subscribe|More on this topic|Published on/);
  });

  it('gives the same document before and after the theme script ran', () => {
    const raw = parse('news-one-year-into-dora.html');
    const rendered = parse('news-one-year-into-dora-rendered.html');
    expect(rendered).toEqual(raw);
    expect(raw.articles.map((unit) => unit.anchor)).toEqual([
      undefined,
      'a-sector-moving-from-obligation-to-transformation',
      'supervisory-insights-from-guidance-to-intensified-supervision',
      'what-to-expect-in-2026',
      'resilience-as-a-shared-responsibility',
      undefined,
    ]);
  });

  it('reads the native heading ids of the rendered page, and predicts exactly those on the raw page', () => {
    const { dom } = load('news-one-year-into-dora-rendered.html');
    const anchors = Array.from(dom.querySelectorAll('[data-summary-content] h2 > a[id]'));
    expect(anchors).toHaveLength(4);
    for (const anchor of anchors) {
      expect(predictHeadingAnchor(anchor.parentElement!.textContent)).toBe(anchor.getAttribute('id'));
    }
    const { dom: raw } = load('news-one-year-into-dora.html');
    expect(raw.querySelectorAll('[data-summary-content] h2 > a[id]')).toHaveLength(0);
  });

  it('parses the long Circular 26/906 article with its block variants', () => {
    const doc = parse('news-circular-26-906-governance-framework.html');
    // The h1 wins over the custom SEO <title>, editorial typo included.
    expect(doc.title).toBe(
      'Key takeways from ABBL/CSSF conference on Circular 26/906: what the new governance framework means for payment and e-money institutions',
    );
    expect(doc.pageKind).toBe('landing');
    expect(doc.language).toBe('en');
    expect(doc.attachments).toEqual([]);

    // 10 h2 (9 in the site TOC + 1 ignored block) plus the lead.
    expect(doc.articles).toHaveLength(11);
    const intro = doc.articles[0]!;
    // The lead is pasted again as first body block: kept once.
    expect(intro.id).toBe('sec-intro');
    expect(intro.paragraphs).toHaveLength(1);
    expect(intro.text.startsWith('At a joint ABBL/CSSF workshop, members explored the practical')).toBe(true);

    expect(doc.articles[1]).toMatchObject({
      id: 'sec-1',
      title: 'A timely discussion for Luxembourg\u2019s payments sector',
      anchor: 'a-timely-discussion-for-luxembourgs-payments-sector',
    });
    // Two grids in the same block (text + image, then text): 3 + 2 paragraphs, the image adds nothing.
    expect(doc.articles[3]).toMatchObject({ id: 'sec-3', title: 'Governance as a strategic enabler' });
    expect(doc.articles[3]!.paragraphs).toHaveLength(5);

    // Related publication card: the h3 title is kept, the navigation links are not.
    const card = doc.articles[9]!;
    expect(card.title).toBe('Access the presentation (members only)');
    expect(card.text).toBe('Governance for Payment and E-money Institutions \u2013 CSSF Circular 26/906');
    expect(card.anchor).toBeUndefined();

    // Highlight <section> block with the invalid <p><h2> nesting.
    const last = doc.articles[10]!;
    expect(last).toMatchObject({
      id: 'sec-10',
      title: 'Looking ahead to implementation',
      anchor: 'looking-ahead-to-implementation',
    });
    expect(last.paragraphs).toHaveLength(5);
    expect(last.paragraphs[4]!.text.startsWith('ABBL warmly thanks Suzanne Weber and Karen O\u2019Sullivan')).toBe(
      true,
    );

    // 45 p with text, minus the duplicated lead, plus the card title (the only li).
    const sections = doc.articles.slice(1);
    expect(sections.reduce((sum, unit) => sum + unit.paragraphs.length, 0)).toBe(45);
    expect(sections.map((unit) => unit.text).join('\n')).not.toMatch(/See more|See all publications/);
  });

  it('parses the short Circular 26/906 article and keeps bold pseudo headings as paragraphs', () => {
    const doc = parse('news-cssf-circular-26-906-key-milestone.html');
    expect(doc.title).toBe('CSSF Circular 26/906: a key milestone for PI and EMI governance');
    expect(doc.articles.map((unit) => [unit.id, unit.title, unit.paragraphs.length])).toEqual([
      ['sec-intro', 'Introduction', 1],
      ['sec-1', 'Key takeaways', 4],
      ['sec-2', 'ABBL advocacy', 6],
    ]);
    expect(doc.articles[1]!.paragraphs[0]!.text).toBe('Formalised and documented proportionality assessment');
    const advocacy = doc.articles[2]!.paragraphs.map((paragraph) => paragraph.text);
    expect(advocacy[1]).toBe(
      'The ABBL has also called for a framework adapted to the operational realities of PIs and EMIs.',
    );
    expect(advocacy.slice(3)).toEqual(['Further information', 'CSSF Circular 26/906', 'CSSF press release']);
    // The two links go to cssf.lu pages, not to PDF files.
    expect(doc.attachments).toEqual([]);
  });

  it('never mistakes a mention of external law for a unit of the page', () => {
    for (const name of NEWS) {
      const doc = parse(name);
      expect(doc.articles.every((unit) => unit.kind === 'section' && unit.id.startsWith('sec-'))).toBe(true);
      expect(doc.recitals).toEqual([]);
      expect(doc.annexes).toEqual([]);
      expect(doc.outline).toEqual([]);
    }
  });
});

describe('listings', () => {
  it.each(LISTINGS)('%s is a listing with zero units', (name) => {
    const sink: ElementSink = new Map();
    const doc = parse(name, sink);
    expect(doc.pageKind).toBe('listing');
    expect(doc.title).toBe('Publications');
    expect(doc.id).toBe('https://www.abbl.lu/professionals/publications/');
    expect(doc.docType).toBeUndefined();
    expect(doc.articles).toEqual([]);
    expect(doc.rootArticleIds).toEqual([]);
    // The 15 rendered cards link to landing pages: nothing to attach.
    expect(doc.attachments).toEqual([]);
    expect(doc.notices).toEqual([]);
    expect(sink.size).toBe(0);
  });

  it('recognises a listing from its body class or its mount point alone', () => {
    const byClass = page('<main id="main"><div><h1>News</h1></div></main>', 'page-template-template-news-index');
    expect(abblAdapter.parseDocument(byClass, { url: 'https://www.abbl.lu/professionals/news/' }).pageKind).toBe(
      'listing',
    );
    const byMount = page('<main id="main"><div><h1>News</h1></div><div id="news-search-mount"></div></main>');
    expect(abblAdapter.parseDocument(byMount, { url: 'https://www.abbl.lu/consumers/news/' }).pageKind).toBe('listing');
    const home = page('<main id="main"><div><h1>ABBL</h1></div></main>', 'home page-template-front');
    expect(abblAdapter.parseDocument(home, { url: 'https://www.abbl.lu/' }).pageKind).toBe('listing');
  });
});

describe('page variants without a fixture', () => {
  const summary =
    '<div><h2>Executive summary</h2><div class="wysiwyg"><p>Positionspapier zum AML-Paket.</p></div></div>';
  const download =
    '<a class="cta_element download-publication" href="https://office-membernet.abbl.lu/newDocRequest/TOKEN/paper-de.pdf"><span>Download PDF</span></a>';

  it('falls back on the download link when the body class is gone', () => {
    const dom = page(`<main id="main"><div><h1>Paper</h1></div><aside>${summary}${download}</aside></main>`);
    const doc = abblAdapter.parseDocument(dom, { url: 'https://www.abbl.lu/publications/paper-de/' });
    expect(doc).toMatchObject({
      pageKind: 'landing',
      docType: 'publication',
      title: 'Paper',
      notices: ['landing-page'],
    });
    expect(doc.articles.map((unit) => unit.title)).toEqual(['Executive summary']);
    // Too little text to tell the language: the slug suffix is the fallback, for the PDF as well.
    expect(doc.language).toBe('de');
    expect(doc.attachments).toEqual([
      {
        title: 'Paper',
        url: 'https://office-membernet.abbl.lu/newDocRequest/TOKEN/paper-de.pdf',
        type: 'pdf',
        language: 'de',
      },
    ]);
  });

  it('lets the text decide the document language, the slug suffix only labels the PDF', () => {
    const english =
      '<div><h2>Executive summary</h2><div class="wysiwyg"><p>The paper sets out the position of the sector on the proposals of the Commission.</p></div></div>';
    const dom = page(`<main id="main"><div><h1>Paper</h1></div><aside>${english}${download}</aside></main>`);
    const doc = abblAdapter.parseDocument(dom, { url: 'https://www.abbl.lu/publications/paper-de/' });
    expect(doc.language).toBe('en');
    expect(doc.attachments[0]!.language).toBe('de');
  });

  it('adds the partial notice when a news page lost its body container, not when it has no h2', () => {
    const hero = '<div><h1>Post</h1><div class="wysiwyg"><p>Published on 02 March 2026</p><p>Lead.</p></div></div>';
    const lost = page(`<main id="main">${hero}</main>`, 'single-post');
    const lostDoc = abblAdapter.parseDocument(lost, { url: 'https://www.abbl.lu/post/' });
    expect(lostDoc.notices).toEqual(['landing-page', 'partial']);
    expect(lostDoc.articles.map((unit) => unit.text)).toEqual(['Lead.']);

    const short = page(
      `<main id="main">${hero}<section><div data-summary-content><div><p>Lead.</p><p>Only text.</p></div></div></section></main>`,
      'single-post',
    );
    const shortDoc = abblAdapter.parseDocument(short, { url: 'https://www.abbl.lu/post/' });
    expect(shortDoc.notices).toEqual(['landing-page']);
    expect(shortDoc.articles.map((unit) => [unit.id, unit.text])).toEqual([['sec-intro', 'Lead.\n\nOnly text.']]);
  });

  it('adds the partial notice when a publication page lost its summary or its PDF', () => {
    const dom = page(`<main id="main"><div><h1>Paper</h1></div><aside>${summary}</aside></main>`, 'single-publication');
    const doc = abblAdapter.parseDocument(dom, { url: 'https://www.abbl.lu/publications/paper/' });
    expect(doc.pageKind).toBe('landing');
    expect(doc.notices).toEqual(['landing-page', 'partial']);
    expect(doc.attachments).toEqual([]);
  });

  it('parses a topic page with the block parser of the news pages', () => {
    const dom = page(
      '<main id="main"><div><h1>AML/CFT</h1><div class="wysiwyg"><p>Lead of the topic.</p></div></div>' +
        '<section><div data-summary-content>' +
        '<div><div class="wysiwyg"><h2>Context</h2><p>First&nbsp;paragraph.</p><ul><li>One</li><li>Two</li></ul></div></div>' +
        '<div><div class="wysiwyg"><h2>Documents</h2><p>See <a href="/app/uploads/2026/01/guide.pdf">the guide</a>.</p>' +
        '<a class="cta_element" href="/professionals/contact">Contact us</a></div></div>' +
        '</div></section></main>',
      'page-template-default page',
    );
    const sink: ElementSink = new Map();
    const doc = abblAdapter.parseDocument(dom, { url: 'https://www.abbl.lu/professionals/aml-cft/', sink });
    expect(doc).toMatchObject({ pageKind: 'landing', docType: 'other', title: 'AML/CFT' });
    expect(doc.articles.map((unit) => [unit.id, unit.title, unit.text])).toEqual([
      ['sec-intro', 'Introduction', 'Lead of the topic.'],
      ['sec-1', 'Context', 'First paragraph.\n\nOne\n\nTwo'],
      ['sec-2', 'Documents', 'See the guide.'],
    ]);
    expect(doc.attachments).toEqual([
      { title: 'the guide', url: 'https://www.abbl.lu/app/uploads/2026/01/guide.pdf', type: 'pdf' },
    ]);
    expect([...sink.keys()].sort()).toEqual(['sec-1', 'sec-2', 'sec-intro']);
  });

  it('keeps a native id on the heading, and gives none when the slug rule was not observed', () => {
    const dom = page(
      '<main id="main"><div><h1>Post</h1></div><section><div data-summary-content>' +
        '<div><h2 id="native-id">Risk &amp; resilience</h2><p>Text one.</p></div>' +
        '<div><h2>Third-party risk (DORA)</h2><p>Text two.</p></div>' +
        '<div><h2>Same title</h2><p>Text three.</p></div>' +
        '<div><h2>Same title</h2><p>Text four.</p></div>' +
        '</div></section></main>',
      'single-post',
    );
    const doc = abblAdapter.parseDocument(dom, { url: 'https://www.abbl.lu/post/' });
    expect(doc.articles.map((unit) => unit.anchor)).toEqual(['native-id', undefined, 'same-title', undefined]);
    // No lead and no text before the first heading: no introduction unit.
    expect(doc.articles.map((unit) => unit.id)).toEqual(['sec-1', 'sec-2', 'sec-3', 'sec-4']);
  });
});

describe('robustness', () => {
  it('returns an unknown document for an empty page', () => {
    const doc = abblAdapter.parseDocument(parseHtml(''), { url: 'https://www.abbl.lu/whatever/' });
    expect(doc).toMatchObject({ source: 'abbl', pageKind: 'unknown', title: '', articles: [], attachments: [] });
    expect(doc.url).toBe('https://www.abbl.lu/whatever/');
  });

  it('returns an unknown document for a static page of the site', () => {
    const dom = page('<main id="main"><div><h1>Privacy policy</h1></div><div><p>Text.</p></div></main>', 'page');
    const doc = abblAdapter.parseDocument(dom, { url: 'https://www.abbl.lu/some-static-page/' });
    expect(doc).toMatchObject({ pageKind: 'unknown', title: 'Privacy policy', articles: [], notices: [] });
  });

  it('does not throw on a page from another site', () => {
    const html = readFileSync(join(FIXTURES, 'cssf/circular-cssf-22-806-en.html'), 'utf8');
    const doc = abblAdapter.parseDocument(parseHtml(html), {
      url: 'https://www.cssf.lu/en/Document/circular-cssf-22-806/',
    });
    expect(doc.pageKind).toBe('unknown');
    expect(doc.articles).toEqual([]);
    expect(doc.attachments).toEqual([]);
  });

  it('never throws, even on something that is not a document', () => {
    const doc = abblAdapter.parseDocument({} as Document);
    expect(doc).toMatchObject({ source: 'abbl', pageKind: 'unknown', articles: [] });
  });

  it('strips the fragment and works without a context', () => {
    const { dom } = load('publication-eu-dora-regulation.html');
    const doc = abblAdapter.parseDocument(dom, { url: 'https://www.abbl.lu/publications/eu-dora-regulation/?x=1#top' });
    expect(doc.url).toBe('https://www.abbl.lu/publications/eu-dora-regulation/?x=1');
    expect(doc.id).toBe('https://www.abbl.lu/publications/eu-dora-regulation/');
    expect(abblAdapter.parseDocument(dom).articles).toHaveLength(1);
  });

  it('reports a PDF shown by the browser as pdf', () => {
    const doc = abblAdapter.parseDocument(parseHtml('<embed type="application/pdf">'), {
      url: 'https://www.abbl.lu/app/uploads/2025/01/annual%20report.pdf',
    });
    expect(doc).toMatchObject({ pageKind: 'pdf', title: 'annual report.pdf', articles: [] });
  });

  it.each(['news-cssf-circular-26-906-key-milestone.html', 'publication-eu-dora-regulation.html'])(
    'does not modify the DOM of %s',
    (name) => {
      const { dom, url } = load(name);
      const before = dom.documentElement.outerHTML;
      abblAdapter.parseDocument(dom, { url, sink: new Map() });
      expect(dom.documentElement.outerHTML).toBe(before);
    },
  );
});

describe('invariants on every fixture', () => {
  const ALL = [...PUBLICATIONS, ...NEWS, ...LISTINGS];

  it.each(ALL)('%s: ids are unique and every unit hangs from the root', (name) => {
    const doc = parse(name);
    const ids = doc.articles.map((unit) => unit.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(doc.rootArticleIds).toEqual(ids);
    expect(doc.articles.every((unit) => unit.path.length === 0)).toBe(true);
    // The model is plain JSON.
    expect(JSON.parse(JSON.stringify(doc))).toEqual(doc);
  });

  it.each(ALL)('%s: text is clean', (name) => {
    const doc = parse(name);
    const strings = [
      doc.title,
      ...doc.attachments.map((attachment) => attachment.title),
      ...doc.articles.flatMap((unit) => [
        unit.label,
        unit.title ?? '',
        unit.text,
        ...unit.paragraphs.map((paragraph) => paragraph.text),
      ]),
    ];
    for (const value of strings) {
      expect(value).toBe(value.trim());
      expect(value).not.toMatch(/\u00a0|\u202f|\t| {2}/);
      expect(value).not.toContain('undefined');
      // No footnote call markers, no leftover labels of the page chrome.
      expect(value).not.toMatch(/\[\d+\]|^Published on|Back to (publications|news)|Load more|Share on linkedin/i);
    }
    for (const unit of doc.articles) {
      expect(unit.paragraphs.length).toBeGreaterThan(0);
      expect(unit.paragraphs.every((paragraph) => paragraph.text !== '')).toBe(true);
      expect(unit.text).toBe(unit.paragraphs.map((paragraph) => paragraph.text).join('\n\n'));
      // The site numbers nothing: no paragraph number, no paragraph anchor.
      expect(
        unit.paragraphs.every((paragraph) => paragraph.number === undefined && paragraph.anchor === undefined),
      ).toBe(true);
    }
  });

  it.each([...PUBLICATIONS, ...NEWS])('%s: the sink holds the element of every unit', (name) => {
    const sink: ElementSink = new Map();
    const doc = parse(name, sink);
    expect([...sink.keys()].sort()).toEqual(doc.articles.map((unit) => unit.id).sort());
    for (const unit of doc.articles) {
      const element = sink.get(unit.id)!;
      expect(element.isConnected).toBe(true);
      if (unit.id === 'sec-intro') {
        expect(element.tagName).toBe('P');
        expect(element.textContent.trim()).toBe(unit.paragraphs[0]!.text);
      } else {
        expect(element.tagName).toBe('H2');
        expect(element.textContent.trim()).toBe(unit.title);
      }
    }
    // Same document with or without a sink.
    expect(parse(name)).toEqual(doc);
  });
});

describe('pure helpers', () => {
  it('predicts the heading ids of the theme only on the verified charset', () => {
    expect(predictHeadingAnchor('ABBL\u2019s role in supporting the ecosystem')).toBe(
      'abbls-role-in-supporting-the-ecosystem',
    );
    expect(predictHeadingAnchor('Central administration in Luxembourg: substance must be demonstrable')).toBe(
      'central-administration-in-luxembourg-substance-must-be-demonstrable',
    );
    expect(predictHeadingAnchor('  What to expect\u00a0in 2026 ')).toBe('what-to-expect-in-2026');
    expect(predictHeadingAnchor('Access the presentation (members only)')).toBeUndefined();
    expect(predictHeadingAnchor('Third-party risk')).toBeUndefined();
    expect(predictHeadingAnchor('R\u00e9silience')).toBeUndefined();
    expect(predictHeadingAnchor('Costs : benefits')).toBeUndefined();
    expect(predictHeadingAnchor(':')).toBeUndefined();
    expect(predictHeadingAnchor('')).toBeUndefined();
  });

  it('detects the language of a text from its function words', () => {
    expect(
      detectTextLanguage('The paper sets out the position of the sector on the proposals of the Commission.'),
    ).toBe('en');
    expect(
      detectTextLanguage(
        'La fiche pr\u00e9sente le contexte r\u00e9glementaire de la RSE pour les banques et les enjeux du secteur.',
      ),
    ).toBe('fr');
    expect(
      detectTextLanguage(
        'Die Stellungnahme der ABBL zu den Vorschl\u00e4gen der Kommission und die Folgen f\u00fcr den Sektor.',
      ),
    ).toBe('de');
    expect(detectTextLanguage('DORA')).toBeUndefined();
    expect(detectTextLanguage('')).toBeUndefined();
  });

  it('reads the language suffix of a slug or a title', () => {
    expect(languageSuffixHint('/publications/abbl-rse-factsheet-3-the-regulatory-context-fr/')).toBe('fr');
    expect(languageSuffixHint('ABBL RSE Factsheet 3-The regulatory context-FR')).toBe('fr');
    expect(languageSuffixHint('/publications/annual-report-2024-eng/')).toBe('en');
    expect(languageSuffixHint('/publications/jahresbericht-de')).toBe('de');
    expect(languageSuffixHint('/publications/eu-dora-regulation/')).toBeUndefined();
    expect(languageSuffixHint('Guide')).toBeUndefined();
  });
});

describe('performance', () => {
  // About five times the serial median on a developer machine (see tests/helpers/perf.ts). The
  // fixtures parse in 1 to 2 ms, so their budget has a 25 ms floor against timer and GC noise.
  const LARGEST_BUDGET_MS = 25;
  const INFLATED_BUDGET_MS = 250;

  it(`parses the largest fixture in under ${LARGEST_BUDGET_MS} ms`, PERF_TEST, () => {
    const timing = measure(
      5,
      () => load(LARGEST),
      ({ dom, url }) => abblAdapter.parseDocument(dom, { url, sink: new Map() }),
    );
    console.info(describeMeasurement(`abbl: ${LARGEST}`, timing));
    expectWithin(timing.median, LARGEST_BUDGET_MS, LARGEST);
  });

  it(`parses a body of more than 1 MB in under ${INFLATED_BUDGET_MS} ms`, PERF_TEST, () => {
    /** The governance circular with its body blocks repeated past 1.1 MB, on a fresh DOM. */
    const inflated = (): { dom: Document; url: string; copies: number; bytes: number } => {
      const { dom, url } = load('news-circular-26-906-governance-framework.html');
      const content = dom.querySelector('[data-summary-content]')!;
      const blocks = Array.from(content.children);
      const copies = Math.ceil(1_100_000 / content.innerHTML.length);
      for (let copy = 0; copy < copies; copy++) for (const block of blocks) content.append(block.cloneNode(true));
      return { dom, url, copies, bytes: content.innerHTML.length };
    };
    const { copies, bytes } = inflated();
    expect(bytes).toBeGreaterThan(1_000_000);

    let doc: RegDocument | undefined;
    const timing = measure(3, inflated, ({ dom, url }) => {
      doc = abblAdapter.parseDocument(dom, { url, sink: new Map() });
    });
    console.info(describeMeasurement(`abbl: ${(bytes / 1e6).toFixed(2)} MB body`, timing));
    expect(doc?.articles).toHaveLength(1 + 10 * (copies + 1));
    expectWithin(timing.median, INFLATED_BUDGET_MS, '1 MB body');
  });
});
