import { isSupportedHost } from '../adapters/hosts';

/** True for https pages of a supported site. `undefined` is what the tabs API gives for every other site. */
export function isSupportedUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && isSupportedHost(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * True for the address of a PDF, which has no page to parse: the panel offers to read the file instead.
 * Besides the obvious `.pdf`, EUR-Lex serves PDFs from `/legal-content/EN/TXT/PDF/?uri=...` and from ELI
 * URLs ending in `/pdf`.
 */
export function looksLikePdfUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const { pathname } = new URL(url);
    const path = pathname.replace(/\/$/, '');
    return path.toLowerCase().endsWith('.pdf') || path.endsWith('/PDF') || path.endsWith('/pdf');
  } catch {
    return false;
  }
}

/** The address without its fragment: two places of the same page or file have the same one. */
export function withoutFragment(url: string): string {
  return url.split('#', 1)[0] ?? '';
}
