/**
 * cssf.lu adapter.
 *
 * The CSSF never publishes legal text as HTML. Every circular, regulation or annex is a WordPress
 * landing page (post type `document`) that holds metadata and links to the real text: PDF files,
 * Legilux or EUR-Lex. The adapter therefore returns a document card: title, type, reference number,
 * the blocks of the page as heading sections, and the language versions as attachments.
 * DOM ground truth: tests/fixtures/cssf/NOTES.md.
 */
import {
  absoluteUrl,
  childElements,
  cleanText,
  collectPdfLinks,
  declaredLanguage,
  inlineText,
  isPdfDocument,
  isPdfUrl,
  normalizeLanguage,
  pageUrl,
} from '@/adapters/dom-utils';
import { parseHeadingSections } from '@/adapters/generic';
import type { ElementSink, SiteAdapter } from '@/adapters/types';
import {
  emptyDocument,
  type Article,
  type Attachment,
  type DocType,
  type Paragraph,
  type RegDocument,
} from '@/core/model';

const HOSTS: readonly string[] = ['www.cssf.lu'];

/** The site writes `/Document/` with a capital D but serves the lower-case path too. */
const RE_DOCUMENT_PATH = /^\/(?:en|fr|de)\/document\/[^/]+\/?$/i;
/** Every content page sits under a Polylang language prefix. */
const RE_LANGUAGE_PATH = /^\/(en|fr|de)(?:\/|$)/i;
const RE_UPLOADED_PDF_PATH = /^\/wp-content\/uploads\/.+\.pdf$/i;
/** Home, search results and the regulatory framework library (paginated) in the three site languages. */
const RE_LISTING_PATH =
  /^\/(?:en|fr|de)(?:\/(?:search|regulatory-framework|cadre-reglementaire|regulatorische-rahmenbedingungen)(?:\/.*)?)?\/?$/i;

/** "Circular CSSF 20/750", "Circulaire CSSF 20/750", "Circular IML 98/143", "Circular CSSF-CPDI 26/51". */
const RE_CIRCULAR = /\bCircula(?:r|ire)\s+((?:CSSF|IML|BCL|CAA)(?:[-\s][A-Z]+)?)\s+(\d{2}\/\d{1,3})\b/;
/** "CSSF Regulation No 12-02", and its French form with the numero sign. */
const RE_CSSF_REGULATION = /\b(?:CSSF Regulation No|R\u00e8glement CSSF N\u00b0)\s*\d{2}-\d{2}\b/;
/** "Regulation (EU) 2022/2554", "Regulation (EC) No 1060/2009", French delegated and implementing forms. */
const RE_EU_ACT =
  /\b(Regulation|Directive|R\u00e8glement)\s+(?:d['\u2019]ex\u00e9cution\s+|d\u00e9l\u00e9gu\u00e9\s+)?\((?:EU|EC|UE|CE)\)\s+(?:No\s+|n\u00b0\s*)?\d{2,4}\/\d{1,4}\b/;

/** `<title>` is "<h1 text> [en dash] CSSF". */
const RE_TITLE_SUFFIX = /\s+[\u2013-]\s+CSSF$/;
const RE_CELEX_PARAM = /[?&]uri=CELEX(?::|%3A)(\d[0-9A-Z]+(?:\(\d+\))?)/i;
const RE_EURLEX_LANGUAGE = /^https:\/\/eur-lex\.europa\.eu\/legal-content\/([A-Za-z]{2})\//;

/**
 * Left out of the unit text: share buttons, what already feeds `title` and `docType`,
 * and the resource buttons ("PDF (291.5Kb)"), which are reported as attachments.
 */
const UNIT_EXCLUDE = '.social-share, .main-category, h1, .related-elements';
/** Titles of related documents are `h4`: they are lines of the "Related documents" unit, not units. */
const UNIT_HEADINGS = 'h2, h3, h4:not(.related-document-title)';

export interface CssfReference {
  /** "CSSF 20/750", "CSSF Regulation No 12-02", "Regulation (EU) 2022/2554". */
  shortTitle: string;
  docType: DocType;
}

/** True for the URL shape of a document landing page. A themed 404 has the same shape: the DOM decides. */
export function isCssfDocumentUrl(url: URL): boolean {
  return HOSTS.includes(url.hostname) && RE_DOCUMENT_PATH.test(url.pathname);
}

/**
 * Reference number printed in a title. Only the earliest hit counts: titles routinely end with
 * other numbers, as in "(as amended by Circulars CSSF 22/828, 25/881 and 26/915)".
 */
export function parseCssfReference(title: string): CssfReference | undefined {
  const text = cleanText(title);
  const circular = RE_CIRCULAR.exec(text);
  const cssfRegulation = RE_CSSF_REGULATION.exec(text);
  const euAct = RE_EU_ACT.exec(text);

  const candidates: { index: number; reference: CssfReference }[] = [];
  if (circular) {
    candidates.push({
      index: circular.index,
      reference: { shortTitle: `${circular[1] ?? ''} ${circular[2] ?? ''}`.trim(), docType: 'circular' },
    });
  }
  if (cssfRegulation) {
    candidates.push({
      index: cssfRegulation.index,
      reference: { shortTitle: cssfRegulation[0], docType: 'regulation' },
    });
  }
  if (euAct) {
    candidates.push({
      index: euAct.index,
      reference: { shortTitle: euAct[0], docType: euAct[1] === 'Directive' ? 'directive' : 'regulation' },
    });
  }
  candidates.sort((a, b) => a.index - b.index);
  return candidates[0]?.reference;
}

/** Document type from the localised category printed above the title ("CSSF circular", "EU regulation"). */
export function cssfDocTypeFromCategory(category: string): DocType | undefined {
  if (!category) return undefined;
  if (/circula/i.test(category)) return 'circular';
  if (/regulation|r\u00e8glement/i.test(category)) return 'regulation';
  if (/directive/i.test(category)) return 'directive';
  return 'other';
}

/**
 * Language of a resource, read from the inline flag next to it: document pages put no `lang` or
 * `hreflang` on the links, and the file name is not reliable. An unknown flag gives undefined.
 */
export function cssfFlagLanguage(holder: Element | null | undefined): string | undefined {
  if (!holder) return undefined;
  // The clipPath id is "flag-uk-a-<random>": match on the attribute, not on the camel-case tag name.
  if (holder.querySelector('[id^="flag-uk"]')) return 'en';
  const fills = new Set<string>();
  for (const path of Array.from(holder.querySelectorAll('path[fill]'))) {
    fills.add((path.getAttribute('fill') ?? '').toLowerCase());
  }
  return fills.has('#00267f') && fills.has('#f31830') ? 'fr' : undefined;
}

function pageLanguage(dom: Document, url: URL): string {
  return (
    declaredLanguage(dom) ??
    normalizeLanguage(RE_LANGUAGE_PATH.exec(url.pathname)?.[1]) ??
    normalizeLanguage(dom.querySelector('ul.lang-switch li.current-lang a[lang]')?.getAttribute('lang')) ??
    'en'
  );
}

/** Last path segment of an absolute URL, decoded when it can be. */
function fileName(href: string): string {
  const last = href.split(/[?#]/)[0]?.split('/').pop() ?? '';
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

function pageTitle(dom: Document, scope: Element): string {
  return (
    inlineText(scope.querySelector('h1.single-news__title, h1.main-title')) ||
    inlineText(scope.querySelector('h1')) ||
    cleanText(dom.title).replace(RE_TITLE_SUFFIX, '')
  );
}

/**
 * Name of a resource, in the language of the file. The tooltip reads
 * "<title of the file> - <kind and size> - <date in the page language>": keep the first part.
 */
function resourceTitle(link: Element, fallback: string, url: string): string {
  const tooltip = cleanText(link.getAttribute('title'));
  const label = inlineText(link.querySelector('.doc-details__info'));
  const cut = label ? tooltip.lastIndexOf(` - ${label} - `) : -1;
  if (cut > 0) return tooltip.slice(0, cut);
  return tooltip || fallback || fileName(url);
}

/** Language versions of the document itself. The Related documents box is another container, on purpose. */
function ownResources(section: Element, base: URL, docTitle: string): Attachment[] {
  const attachments: Attachment[] = [];
  const seen = new Set<string>();
  const holder = childElements(section, '.related-elements-container')[0];
  if (holder) {
    for (const element of Array.from(holder.querySelectorAll('.related-element'))) {
      const flag = cssfFlagLanguage(childElements(element, '.related-element-lang')[0]);
      // One link per language in every page seen so far, but the markup allows several.
      for (const link of Array.from(element.querySelectorAll('a.doc-link-title'))) {
        const url = absoluteUrl(link.getAttribute('href'), base);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        const language =
          flag ??
          normalizeLanguage(link.getAttribute('hreflang')) ??
          normalizeLanguage(RE_EURLEX_LANGUAGE.exec(url)?.[1]);
        attachments.push({
          title: resourceTitle(link, docTitle, url),
          url,
          type: isPdfUrl(url) || link.querySelector('.doc-details.pdf') !== null ? 'pdf' : 'other',
          ...(language ? { language } : {}),
        });
      }
    }
  }
  // PDF files linked from the free text of the page.
  for (const extra of collectPdfLinks(section, base)) {
    if (seen.has(extra.url)) continue;
    seen.add(extra.url);
    attachments.push(extra);
  }
  return attachments;
}

/** One paragraph per related document: "Title: excerpt (date)". */
function relatedParagraphs(box: Element): Paragraph[] {
  const paragraphs: Paragraph[] = [];
  for (const item of Array.from(box.querySelectorAll('li.related-document'))) {
    const title = inlineText(item.querySelector('.related-document-title'));
    if (!title) continue;
    const date = inlineText(item.querySelector('.related-document-date'));
    const excerpt = inlineText(item.querySelector('.related-document-excerpt'));
    paragraphs.push({ text: `${title}${excerpt ? `: ${excerpt}` : ''}${date ? ` (${date})` : ''}` });
  }
  return paragraphs;
}

function parseUnits(container: Element, heading: Element | null, introTitle: string, sink: ElementSink): Article[] {
  const units = parseHeadingSections(container, {
    headingSelector: UNIT_HEADINGS,
    exclude: UNIT_EXCLUDE,
    introTitle,
    sink,
  });
  let relatedBox = container.querySelector('.related-documents-container');
  for (const unit of units) {
    const element = sink.get(unit.id);
    if (relatedBox && element && relatedBox.contains(element)) {
      const paragraphs = relatedParagraphs(relatedBox);
      if (paragraphs.length > 0) unit.paragraphs = paragraphs;
      // One unit per box: a second heading inside it would keep its generic lines.
      relatedBox = null;
    }
    // "Main topic:" is printed with its colon.
    if (unit.title) unit.title = unit.title.replace(/\s*:$/, '');
    unit.text = unit.paragraphs.map((paragraph) => paragraph.text).join('\n\n');
  }
  // The generic parser has no element for the introduction: the reader is sent to the title.
  if (units.some((unit) => unit.id === 'sec-intro')) sink.set('sec-intro', heading ?? container);
  return units;
}

function parseLanding(doc: RegDocument, scope: Element, url: URL, sink: ElementSink): RegDocument {
  const container = scope.querySelector('.page-content') ?? scope;
  const section = container.querySelector('.content-section') ?? container;
  const heading = section.querySelector('h1');
  const category = inlineText(childElements(section, '.main-category')[0]);

  const reference = parseCssfReference(doc.title);
  const docType = cssfDocTypeFromCategory(category) ?? reference?.docType ?? 'other';
  const attachments = ownResources(section, url, doc.title);
  let celex: string | undefined;
  for (const attachment of attachments) {
    celex ??= RE_CELEX_PARAM.exec(attachment.url)?.[1];
  }
  const articles = parseUnits(container, heading, category || doc.title, sink);

  return {
    ...doc,
    pageKind: 'landing',
    docType,
    // A FAQ or a form about a circular quotes its number without being the circular.
    ...(reference && docType !== 'other' ? { shortTitle: reference.shortTitle } : {}),
    ...(celex ? { celex } : {}),
    articles,
    rootArticleIds: articles.map((unit) => unit.id),
    attachments,
    notices: ['landing-page'],
  };
}

function isListing(body: Element, scope: Element, url: URL): boolean {
  if (body.classList.contains('template-library-page-v2') || scope.querySelector('ul.library-table') !== null) {
    return true;
  }
  if (RE_LISTING_PATH.test(url.pathname)) return true;
  // Topic pages are editorial hubs: prose between lists of documents, nothing to segment.
  return body.classList.contains('page') && scope.querySelector('li.related-document, li.library-item') !== null;
}

function parse(dom: Document, url: URL, sink: ElementSink): RegDocument {
  const doc = emptyDocument({ source: 'cssf', url: url.href, language: pageLanguage(dom, url) });
  if (isPdfDocument(dom, url)) return { ...doc, pageKind: 'pdf', title: cleanText(dom.title) || fileName(url.href) };

  const body = dom.querySelector('body');
  if (!body) return doc;
  // The cookie modal (three tables, its own headings) is a child of body: never look outside main.
  const scope = dom.querySelector('main') ?? body;
  doc.title = pageTitle(dom, scope);

  // A themed 404 answers on document URLs too, so the URL alone proves nothing.
  if (body.classList.contains('error404')) return doc;
  const isDocument =
    body.classList.contains('single-document') ||
    (RE_DOCUMENT_PATH.test(url.pathname) && scope.querySelector('h1.single-news__title') !== null);
  if (isDocument) return parseLanding(doc, scope, url, sink);
  if (isListing(body, scope, url)) return { ...doc, pageKind: 'listing' };
  return doc;
}

export const cssfAdapter: SiteAdapter = {
  id: 'cssf',
  hosts: HOSTS,
  matches(url: URL): boolean {
    if (!HOSTS.includes(url.hostname)) return false;
    return RE_LANGUAGE_PATH.test(url.pathname) || RE_UPLOADED_PDF_PATH.test(url.pathname);
  },
  parseDocument(dom, context) {
    let href = context?.url ?? 'https://www.cssf.lu/';
    try {
      const url = pageUrl(dom, context);
      href = url.href;
      // Elements go to a private map first, so that a failure half way leaves the caller's sink untouched.
      const sink: ElementSink = new Map();
      const doc = parse(dom, url, sink);
      if (context?.sink) {
        for (const [id, element] of sink) context.sink.set(id, element);
      }
      return doc;
    } catch {
      return emptyDocument({ source: 'cssf', url: href });
    }
  },
};
