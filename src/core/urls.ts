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
 * PDF pages cannot be parsed in v1. Besides the obvious `.pdf`, EUR-Lex serves PDFs from
 * `/legal-content/EN/TXT/PDF/?uri=...` and from ELI URLs ending in `/pdf`.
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
