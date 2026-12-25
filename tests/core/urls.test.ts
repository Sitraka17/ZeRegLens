import { describe, expect, it } from 'vitest';
import { HOST_MATCH_PATTERNS, SUPPORTED_HOSTS } from '@/adapters/hosts';
import { isSupportedUrl, looksLikePdfUrl, withoutFragment } from '@/core/urls';

describe('urls', () => {
  it('accepts the six supported sites over https and nothing else', () => {
    for (const host of SUPPORTED_HOSTS) expect(isSupportedUrl(`https://${host}/some/page`)).toBe(true);
    expect(isSupportedUrl('http://eur-lex.europa.eu/')).toBe(false);
    expect(isSupportedUrl('https://eur-lex.europa.eu.evil.example/')).toBe(false);
    expect(isSupportedUrl('https://example.org/')).toBe(false);
    expect(isSupportedUrl(undefined)).toBe(false);
    expect(isSupportedUrl('not a url')).toBe(false);
  });

  it('keeps the manifest patterns in step with the host list, without wildcards', () => {
    expect(HOST_MATCH_PATTERNS).toEqual(SUPPORTED_HOSTS.map((host) => `https://${host}/*`));
    for (const pattern of HOST_MATCH_PATTERNS) expect(pattern).not.toMatch(/<all_urls>|\*:\/\/|\/\/\*/);
  });

  it('spots PDF pages, including the EUR-Lex ones that do not end in .pdf', () => {
    expect(looksLikePdfUrl('https://www.bis.org/publ/bcbs239.pdf')).toBe(true);
    expect(looksLikePdfUrl('https://eur-lex.europa.eu/legal-content/EN/TXT/PDF/?uri=CELEX:32022R2554')).toBe(true);
    expect(looksLikePdfUrl('https://eur-lex.europa.eu/eli/reg/2022/2554/oj/eng/pdf')).toBe(true);
    expect(looksLikePdfUrl('https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2554')).toBe(false);
    expect(looksLikePdfUrl('https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554')).toBe(false);
  });

  it('drops the fragment of an address', () => {
    expect(withoutFragment('https://www.cssf.lu/a.pdf?v=1#page=3#x')).toBe('https://www.cssf.lu/a.pdf?v=1');
    expect(withoutFragment('https://www.cssf.lu/a.pdf')).toBe('https://www.cssf.lu/a.pdf');
  });
});
