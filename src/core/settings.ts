/**
 * User settings. Stored in `storage.local` only, never in `storage.sync`:
 * an API key must not travel through the browser vendor's sync service.
 */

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
 * Proof that the user went through the warning screen for one precise destination.
 * Changing the endpoint origin or the model invalidates it.
 */
export interface RemoteConsent {
  origin: string;
  model: string;
  /** ISO 8601 timestamp. */
  acceptedAt: string;
}

export type SummaryLanguage = 'auto' | 'en' | 'fr' | 'de';
export type CsvSeparator = 'auto' | ',' | ';';

export interface Settings {
  aiMode: AiMode;
  remote: RemoteConfig;
  remoteConsent: RemoteConsent | null;
  /** `auto` follows the language of the document when the model supports it. */
  summaryLanguage: SummaryLanguage;
  /** Inject clickable cross-reference links into the page while the panel is open. */
  pageLinks: boolean;
  /** `auto`: semicolon for French locales (Excel convention), comma otherwise. */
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
    summaryLanguage:
      s.summaryLanguage === 'en' || s.summaryLanguage === 'fr' || s.summaryLanguage === 'de'
        ? s.summaryLanguage
        : 'auto',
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
