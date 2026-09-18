/**
 * Single source of truth for the supported sites.
 *
 * This list feeds three things that must never drift apart: the `host_permissions` of the
 * manifest, the `matches` of the content script, and the adapter registry.
 * Bare domains (cssf.lu, eba.europa.eu...) all redirect to the `www.` host, so only the
 * canonical host is requested: least privilege.
 *
 * Keep this file free of imports: it is loaded by wxt.config.ts at build time.
 */
export const SUPPORTED_HOSTS = [
  'eur-lex.europa.eu',
  'www.cssf.lu',
  'www.eba.europa.eu',
  'www.enisa.europa.eu',
  'www.abbl.lu',
  'www.bis.org',
] as const;

export type SupportedHost = (typeof SUPPORTED_HOSTS)[number];

/** Match patterns for the manifest and the content script. HTTPS only. */
export const HOST_MATCH_PATTERNS: string[] = SUPPORTED_HOSTS.map((host) => `https://${host}/*`);

export function isSupportedHost(hostname: string): hostname is SupportedHost {
  return (SUPPORTED_HOSTS as readonly string[]).includes(hostname);
}
