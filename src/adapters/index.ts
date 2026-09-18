/**
 * Adapter registry. Adding a site means: one adapter file, one line here, one host in hosts.ts.
 */
import { abblAdapter } from './abbl';
import { bisAdapter } from './bis';
import { cssfAdapter } from './cssf';
import { ebaAdapter } from './eba';
import { enisaAdapter } from './enisa';
import { eurlexAdapter } from './eurlex';
import type { SiteAdapter } from './types';

export const ADAPTERS: readonly SiteAdapter[] = [
  eurlexAdapter,
  cssfAdapter,
  ebaAdapter,
  enisaAdapter,
  abblAdapter,
  bisAdapter,
];

export function findAdapter(url: URL | string): SiteAdapter | undefined {
  let parsed: URL;
  try {
    parsed = typeof url === 'string' ? new URL(url) : url;
  } catch {
    return undefined;
  }
  return ADAPTERS.find((adapter) => adapter.matches(parsed));
}

export type { ElementSink, ParseContext, SiteAdapter } from './types';
