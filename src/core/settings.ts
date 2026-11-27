/**
 * User settings. Stored in `storage.local` only, never in `storage.sync`:
 * an API key must not travel through the browser vendor's sync service.
 */
import { type OutputLanguage, isOutputLanguage } from '@/ai/provider';

export type AiMode = 'local' | 'remote' | 'off';

export type RemoteKind = 'openai-compatible' | 'anthropic';

export interface RemoteConfig {
  kind: RemoteKind;
  /** Base URL typed by the user, e.g. "https://api.mistral.ai/v1". No default is ever provided. */
  baseUrl: string;
  model: string;
  apiKey: string;
}

/**
 * Proof that the user went through the activation screen for one precise destination.
 * Changing the endpoint origin or the model invalidates it, and so does leaving the remote mode
 * (see aiModePatch).
 */
export interface RemoteConsent {
  origin: string;
  model: string;
  /** ISO 8601 timestamp. */
  acceptedAt: string;
}

/** `auto` or one of OUTPUT_LANGUAGES (ai/provider.ts). */
export type SummaryLanguage = 'auto' | OutputLanguage;
export type CsvSeparator = 'auto' | ',' | ';';

export interface Settings {
  aiMode: AiMode;
  remote: RemoteConfig;
  remoteConsent: RemoteConsent | null;
  /** `auto` follows the language of the document when the model supports it. */
  summaryLanguage: SummaryLanguage;
  /** Inject clickable cross-reference links into the page while the panel is open. */
  pageLinks: boolean;
  /** `auto`: semicolon for French and German (Excel convention), comma otherwise (defaultCsvSeparator in src/core/export.ts). */
  csvSeparator: CsvSeparator;
}

export const SETTINGS_KEY = 'settings';

export const DEFAULT_SETTINGS: Settings = {
  aiMode: 'local',
  remote: { kind: 'openai-compatible', baseUrl: '', model: '', apiKey: '' },
  remoteConsent: null,
  summaryLanguage: 'auto',
  pageLinks: true,
  csvSeparator: 'auto',
};

/** Merges stored data over defaults and drops anything malformed, so old or corrupted storage never breaks the UI. */
export function normalizeSettings(stored: unknown): Settings {
  const s = asRecord(stored);
  const remote = asRecord(s.remote);
  const consent = asRecord(s.remoteConsent);
  return {
    aiMode: s.aiMode === 'remote' || s.aiMode === 'off' ? s.aiMode : 'local',
    remote: {
      kind: remote.kind === 'anthropic' ? 'anthropic' : 'openai-compatible',
      baseUrl: typeof remote.baseUrl === 'string' ? remote.baseUrl.trim() : '',
      model: typeof remote.model === 'string' ? remote.model.trim() : '',
      apiKey: typeof remote.apiKey === 'string' ? remote.apiKey.trim() : '',
    },
    remoteConsent:
      typeof consent.origin === 'string' && typeof consent.model === 'string' && typeof consent.acceptedAt === 'string'
        ? { origin: consent.origin, model: consent.model, acceptedAt: consent.acceptedAt }
        : null,
    summaryLanguage: isOutputLanguage(s.summaryLanguage) ? s.summaryLanguage : 'auto',
    pageLinks: s.pageLinks !== false,
    csvSeparator: s.csvSeparator === ',' || s.csvSeparator === ';' ? s.csvSeparator : 'auto',
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

/** Origin of the configured endpoint, or null when the URL is empty or invalid. Only http(s) is accepted. */
export function remoteOrigin(config: RemoteConfig): string | null {
  try {
    const url = new URL(config.baseUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * True when the endpoint, the model and (where mandatory) the key are filled in.
 * The key stays optional for OpenAI-compatible endpoints: self-hosted servers
 * (Ollama, LM Studio, vLLM on localhost or on the company network) usually need none.
 */
export function remoteIsConfigured(config: RemoteConfig): boolean {
  if (!remoteOrigin(config) || !config.model) return false;
  return config.kind === 'anthropic' ? config.apiKey !== '' : true;
}

/** True when the remote provider is fully configured AND the user accepted the warning for this exact destination. */
export function remoteIsAuthorized(settings: Settings): boolean {
  const origin = remoteOrigin(settings.remote);
  if (!origin || !remoteIsConfigured(settings.remote)) return false;
  const consent = settings.remoteConsent;
  return consent !== null && consent.origin === origin && consent.model === settings.remote.model;
}

/**
 * True when the endpoint is on this computer: localhost, *.localhost, 127.0.0.0/8 or [::1].
 * Accepts an origin or a full URL; anything that does not parse is not loopback.
 */
export function remoteIsLoopback(origin: string): boolean {
  let hostname: string;
  try {
    // The URL parser normalises the forms that hide a loopback address: "127.1", "0x7f.0.0.1", "[0:0::1]".
    hostname = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }
  const host = hostname.endsWith('.') ? hostname.slice(0, -1) : hostname;
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '[::1]') return true;
  return /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);
}

/**
 * True when the activation screen must add the unencrypted-connection warning: plain http on a host
 * other than this computer. Plain http stays allowed (servers on a company network), with that warning.
 */
export function remoteNeedsHttpWarning(origin: string | null): boolean {
  if (!origin) return false;
  try {
    return new URL(origin).protocol === 'http:' && !remoteIsLoopback(origin);
  } catch {
    return false;
  }
}

/**
 * Settings to save when the user picks an AI mode. Leaving the remote mode ends the activation, so
 * that coming back to it shows the warning again (the activation text promises this). The API key is
 * kept: see forgetApiKeyPatch.
 */
export function aiModePatch(mode: AiMode): Pick<Settings, 'aiMode'> & Partial<Pick<Settings, 'remoteConsent'>> {
  return mode === 'remote' ? { aiMode: mode } : { aiMode: mode, remoteConsent: null };
}

/** Settings to save for the "Forget API key" button: the key is erased and the activation ends with it. */
export function forgetApiKeyPatch(remote: RemoteConfig): Pick<Settings, 'remote' | 'remoteConsent'> {
  return { remote: { ...remote, apiKey: '' }, remoteConsent: null };
}
