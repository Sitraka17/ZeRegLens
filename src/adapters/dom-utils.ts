/**
 * DOM helpers shared by every site adapter.
 * None of them modifies the document: text extraction works on the live nodes, read-only.
 */
import type { Attachment } from '../core/model';
import type { ParseContext } from './types';

/** Collapses every run of white space (NBSP and other Unicode spaces included) and trims. */
export function cleanText(value: string | null | undefined): string {
  return (value ?? '').replace(/[\s\u00a0\u2000-\u200b\u202f\u3000]+/g, ' ').trim();
}

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'BR',
  'DD',
  'DETAILS',
  'DIV',
  'DL',
  'DT',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'TABLE',
  'TBODY',
  'TFOOT',
  'THEAD',
  'TR',
  'UL',
]);

const SKIPPED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'IFRAME', 'BUTTON', 'SELECT']);

/** A line holding nothing but a list label: "(a)", "a)", "1.", "(iv)", a dash or a bullet. */
const LABEL_ONLY = /^(?:\(?[0-9a-zA-Z]{1,4}\)|[0-9]{1,3}\.|[\u2013\u2014\u2022\u00b7-])$/;

/** Ordinal sign that replaces the superscript "o" of the French "numéro" (see `isNumeroSuperscript`). */
export const NUMERO_SIGN = '\u00ba';

/**
 * French "numéro": EUR-Lex writes n<span class="oj-super">o</span>, in its consolidated texts
 * N <span class="superscript">o</span> (with a space), other sites n<sup>o</sup>. Flattened, it would read
 * "no" or "N o" (a typo to a French reader); the ordinal sign keeps it "nº", which the reference
 * patterns of src/core/refs.ts accept (n[o°º]). `before` is the text that precedes the element.
 */
export function isNumeroSuperscript(element: Element, before: string | undefined): boolean {
  return (
    (element.tagName.toUpperCase() === 'SUP' ||
      element.classList.contains('oj-super') ||
      element.classList.contains('superscript')) &&
    element.textContent === 'o' &&
    /(?:^|\P{L})n\s*$/iu.test(before ?? '')
  );
}

/** Appends the ordinal sign of a "numéro" to `parts`, without the space that may precede it. */
export function pushNumeroSign(parts: string[]): void {
  const last = parts.length - 1;
  if (last >= 0) parts[last] = (parts[last] ?? '').replace(/\s+$/u, '');
  parts.push(NUMERO_SIGN);
}

export interface TextOptions {
  /** Descendants matching this selector are left out (footnote calls, amendment markers, navigation...). */
  exclude?: string;
}

/**
 * Plain text of an element, one line per block. Unlike `textContent`, two sibling paragraphs never
 * run into each other, table cells are separated by a space, and a list label sitting alone on its line
 * ("(a)" in the two-column layout tables of EUR-Lex) is joined with the text that follows it.
 */
export function blockText(root: Element, options: TextOptions = {}): string {
  const parts: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      parts.push(node.nodeValue ?? '');
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    const tag = element.tagName.toUpperCase();
    if (SKIPPED_TAGS.has(tag)) return;
    if (options.exclude && element !== root && element.matches(options.exclude)) return;
    if (isNumeroSuperscript(element, parts[parts.length - 1])) {
      pushNumeroSign(parts);
      return;
    }
    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) parts.push('\n');
    else if (tag === 'TD' || tag === 'TH') parts.push(' ');
    for (const child of Array.from(element.childNodes)) walk(child);
    if (isBlock) parts.push('\n');
    else if (tag === 'TD' || tag === 'TH') parts.push(' ');
  };
  walk(root);

  const lines = parts
    .join('')
    .split('\n')
    .map((line) => cleanText(line))
    .filter((line) => line !== '');

  const merged: string[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index] ?? '';
    const next = lines[index + 1];
    if (LABEL_ONLY.test(line) && next !== undefined) {
      lines[index + 1] = `${line} ${next}`;
      continue;
    }
    merged.push(line);
  }
  return merged.join('\n');
}

/** Single-line text of an element (headings, labels, titles). */
export function inlineText(element: Element | null | undefined, options: TextOptions = {}): string {
  if (!element) return '';
  return cleanText(blockText(element, options).replace(/\n/g, ' '));
}

/** Direct element children, optionally filtered by a selector. Layout tables make `:scope >` a daily need. */
export function childElements(parent: Element, selector?: string): Element[] {
  const children = Array.from(parent.children);
  return selector ? children.filter((child) => child.matches(selector)) : children;
}

/** URL of the page being parsed, without fragment. */
export function pageUrl(dom: Document, context?: ParseContext): URL {
  const candidates = [context?.url, (dom as Partial<Document>).location?.href, dom.URL];
  for (const candidate of candidates) {
    if (!candidate || candidate === 'about:blank') continue;
    try {
      const url = new URL(candidate);
      url.hash = '';
      return url;
    } catch {
      // try the next candidate
    }
  }
  return new URL('https://invalid.invalid/');
}

/** Resolves an href against the page URL. Returns undefined for empty, script or mailto links. */
export function absoluteUrl(href: string | null | undefined, base: URL): string | undefined {
  const value = (href ?? '').trim();
  if (!value || value.startsWith('#') || /^(javascript|mailto|tel|data):/i.test(value)) return undefined;
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** True when the URL path ends in .pdf (query string and fragment ignored). */
export function isPdfUrl(url: string): boolean {
  try {
    return /\.pdf$/i.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/** True when the browser is displaying a PDF rather than an HTML page. */
export function isPdfDocument(dom: Document, url: URL): boolean {
  return dom.contentType === 'application/pdf' || /\.pdf$/i.test(url.pathname);
}

/** Links to PDF files found under `root`, deduplicated by URL, in document order. */
export function collectPdfLinks(root: ParentNode, base: URL, selector = 'a[href]'): Attachment[] {
  const seen = new Set<string>();
  const attachments: Attachment[] = [];
  for (const link of Array.from(root.querySelectorAll(selector))) {
    const url = absoluteUrl(link.getAttribute('href'), base);
    if (!url || !isPdfUrl(url) || seen.has(url)) continue;
    seen.add(url);
    const language = cleanText(link.getAttribute('hreflang') ?? link.getAttribute('lang')).toLowerCase();
    attachments.push({
      title:
        inlineText(link) || cleanText(link.getAttribute('title')) || decodeURIComponent(url.split('/').pop() ?? url),
      url,
      type: 'pdf',
      ...(language ? { language: language.slice(0, 2) } : {}),
    });
  }
  return attachments;
}

/** Primary language subtag from a BCP 47 tag or an ISO 639-3 code used by ELI URLs. "fr-LU" and "fra" give "fr". */
export function normalizeLanguage(tag: string | null | undefined): string | undefined {
  const value = cleanText(tag).toLowerCase();
  if (!value) return undefined;
  const iso3: Record<string, string> = { eng: 'en', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de', ltz: 'lb', nld: 'nl' };
  const primary = value.split(/[-_]/)[0] ?? '';
  if (primary.length === 3) return iso3[primary];
  return /^[a-z]{2}$/.test(primary) ? primary : undefined;
}

/** Language declared by the page itself: `<html lang>`, then `<meta http-equiv="content-language">`. */
export function declaredLanguage(dom: Document): string | undefined {
  return (
    normalizeLanguage(dom.documentElement.getAttribute('lang')) ??
    normalizeLanguage(dom.querySelector('meta[http-equiv="content-language" i]')?.getAttribute('content'))
  );
}

/** Lower-case ASCII slug for ids built from headings: "3.2 Risk management" gives "3-2-risk-management". */
export function slugify(value: string, maxLength = 48): string {
  return cleanText(value)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/, '');
}

/** First element matching any of the selectors, in priority order. */
export function firstMatch(root: ParentNode, selectors: readonly string[]): Element | null {
  for (const selector of selectors) {
    const hit = root.querySelector(selector);
    if (hit) return hit;
  }
  return null;
}
