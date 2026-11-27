/**
 * Contract shared by the AI providers.
 *
 *   local  : AI built into the browser, processed locally. Default. Gemini Nano on Chrome 138+;
 *            on Edge 158+ the Aion Instruct model, behind edge://flags (developer preview).
 *            Firefox has none.
 *   remote : endpoint typed by the user (OpenAI-compatible or Anthropic). Off by default, gated by an
 *            explicit activation bound to the exact destination (see core/settings.ts) and, on
 *            Firefox, by the optional data_collection permission "websiteContent".
 *   off    : no provider at all. Outline, cross-references, static glossary and export keep working.
 *
 * Providers never touch storage, the DOM or the UI: they receive text and return text.
 */

/** Every language a summary or a definition can be written in. The one list: types and checks derive from it. */
export const OUTPUT_LANGUAGES = ['en', 'fr', 'de'] as const;

export type OutputLanguage = (typeof OUTPUT_LANGUAGES)[number];

/** Type guard for values read back from storage or settings. */
export function isOutputLanguage(value: unknown): value is OutputLanguage {
  return typeof value === 'string' && (OUTPUT_LANGUAGES as readonly string[]).includes(value);
}

export type UnavailableReason =
  /** The browser does not expose the built-in AI APIs (Firefox, Edge without the edge://flags preview, Chrome before 138). */
  | 'unsupported-browser'
  /** The APIs exist but refuse this language pair. The caller may retry with English output. */
  | 'unsupported-language'
  /** Device not eligible, disk space, enterprise policy or the browser's on-device AI setting turned off. */
  | 'device-or-policy'
  /** Remote provider: endpoint, model or key missing, or the AI mode is not remote. */
  | 'not-configured'
  /** Remote provider: not activated for this destination, or (Firefox) the websiteContent permission is not granted. */
  | 'consent-required';

/** Every UnavailableReason, so that the UI can check that each one has a translated explanation. */
export const UNAVAILABLE_REASONS = [
  'unsupported-browser',
  'unsupported-language',
  'device-or-policy',
  'not-configured',
  'consent-required',
] as const satisfies readonly UnavailableReason[];

export type ProviderAvailability =
  | { status: 'available' }
  /** Local model not on the device yet. `prepare()` must be called from a user gesture to download it. */
  | { status: 'downloadable' }
  | { status: 'downloading' }
  | { status: 'unavailable'; reason: UnavailableReason; detail?: string };

export interface SummaryRequest {
  documentTitle: string;
  /** "Article 28" */
  unitLabel: string;
  /** "General principles" */
  unitTitle?: string;
  /** Paragraphs of the unit, in order. The provider splits on these boundaries when the unit is too long. */
  paragraphs: string[];
  /** Language of the text: "en", "fr", "de"... */
  inputLanguage: string;
  outputLanguage: OutputLanguage;
  signal?: AbortSignal;
  /** Called as chunks complete: (done, total). */
  onProgress?: (done: number, total: number) => void;
}

export interface SummaryResult {
  /** 3 to 5 factual bullet points, without bullet characters. */
  bullets: string[];
  /** Fixed legal line in the output language. Always appended by code, never left to the model. */
  disclaimer: string;
  outputLanguage: OutputLanguage;
  provider: 'local' | 'remote';
  /** "gemini-nano (Summarizer API)", or the remote model name. */
  model: string;
  /** Remote only: origin of the endpoint that received the text, for example "https://api.mistral.ai". */
  endpoint?: string;
  /** Number of chunks the unit was split into (1 when it fitted in one request). */
  chunks: number;
}

export interface DefinitionRequest {
  term: string;
  /** A few sentences of the document where the term appears. */
  context: string;
  inputLanguage: string;
  outputLanguage: OutputLanguage;
  signal?: AbortSignal;
}

export interface DefinitionResult {
  definition: string;
  provider: 'local' | 'remote';
  model: string;
  /** Remote only: origin of the endpoint that received the text. */
  endpoint?: string;
}

export interface AiProvider {
  readonly id: 'local' | 'remote';
  /**
   * Cheap check, safe to call on every render. Never triggers a download or a network call.
   * `inputLanguage`: language of the document (default: the output language). Pass the same pair
   * as the summary request, see `summaryLanguages()` in ai/index.ts. The remote provider ignores both.
   */
  availability(outputLanguage: OutputLanguage, inputLanguage?: string): Promise<ProviderAvailability>;
  /**
   * Makes the provider ready. Local: downloads the model, reporting a 0..1 fraction; must be called
   * from a click handler when availability is `downloadable`, with the same languages as the
   * availability() call that returned it. Remote: no-op.
   */
  prepare(
    outputLanguage: OutputLanguage,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal,
    inputLanguage?: string,
  ): Promise<void>;
  summarize(request: SummaryRequest): Promise<SummaryResult>;
  /** Defines a term that is absent from the static glossary. The UI labels the result as generated, to be verified. */
  define(request: DefinitionRequest): Promise<DefinitionResult>;
  /** Frees sessions and aborts pending work. */
  dispose(): void;
}

/**
 * Stable, machine-readable error codes. The UI maps each one to a translated message: these values
 * never change meaning, and a new one is only ever added (so a Record<AiErrorCode, ...> in the UI
 * stays exhaustive at compile time).
 */
export const AI_ERROR_CODES = [
  /** The provider cannot run: see AiError.reason for why (download needed, language, device, settings). */
  'unavailable',
  'aborted',
  /** The text does not fit in the context window, even after splitting. */
  'too-long',
  /** The model withheld its answer (safety or quality filter). */
  'filtered',
  'network',
  /** Remote: the browser blocked the request (the server sends no CORS headers). */
  'cors',
  /** Remote: 401 or 403, wrong or missing API key. */
  'auth',
  /** Remote: 429. */
  'rate-limited',
  /** The answer was empty, malformed, or an HTTP error other than the ones above. */
  'bad-response',
  /** Remote: not activated for this endpoint and model, or (Firefox) the websiteContent permission is missing. */
  'consent-required',
  /** Remote: the endpoint answered with a redirect, which is never followed. The user must enter the final URL. */
  'redirect',
] as const;

export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

/**
 * Finer reason for an `unavailable` error, so that the UI can offer a way forward: download the
 * model, choose English output, open Settings...
 */
export type AiErrorReason =
  | UnavailableReason
  /** The local model must be downloaded first, from a click (the "Download model" button of the panel). */
  | 'download-required'
  /** The browser could not download the local model (offline or metered connection). */
  | 'download-failed';

/**
 * Error with a machine-readable code the UI can translate. `message` is developer detail in English:
 * show it, if at all, as secondary technical information, never as the main text.
 */
export class AiError extends Error {
  readonly reason: AiErrorReason | undefined;

  constructor(
    readonly code: AiErrorCode,
    message: string,
    options?: { cause?: unknown; reason?: AiErrorReason },
  ) {
    super(message, options && 'cause' in options ? { cause: options.cause } : undefined);
    this.name = 'AiError';
    this.reason = options?.reason;
  }
}

/** What the UI needs to show any failure: a stable code (or 'unknown'), the reason if any, and the raw detail. */
export interface AiErrorInfo {
  code: AiErrorCode | 'unknown';
  reason?: AiErrorReason;
  /** English developer detail, for a collapsed "technical details" line. */
  detail: string;
}

export function aiErrorInfo(error: unknown): AiErrorInfo {
  if (error instanceof AiError) {
    return { code: error.code, ...(error.reason ? { reason: error.reason } : {}), detail: error.message };
  }
  return { code: 'unknown', detail: error instanceof Error ? error.message : String(error) };
}
