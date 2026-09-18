/**
 * Contract shared by the AI providers.
 *
 *   local  : Chrome built-in AI (Gemini Nano), nothing leaves the browser. Default.
 *   remote : endpoint typed by the user (OpenAI-compatible or Anthropic). Off by default, gated by an
 *            explicit consent bound to the exact destination (see core/settings.ts).
 *   off    : no provider at all. Outline, cross-references, static glossary and export keep working.
 *
 * Providers never touch storage, the DOM or the UI: they receive text and return text.
 */

export type OutputLanguage = 'en' | 'fr' | 'de';

export type UnavailableReason =
  /** The browser does not expose the built-in AI APIs (Firefox, Edge stable, old Chrome). */
  | 'unsupported-browser'
  /** The APIs exist but refuse this language pair. The caller may retry with English output. */
  | 'unsupported-language'
  /** Device not eligible, disk space, enterprise policy or the "On-device AI" setting turned off. */
  | 'device-or-policy'
  /** Remote provider: endpoint, model or key missing. */
  | 'not-configured'
  /** Remote provider: the user has not accepted the warning for this destination. */
  | 'consent-required';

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
}

export interface AiProvider {
  readonly id: 'local' | 'remote';
  /** Cheap check, safe to call on every render. Never triggers a download or a network call. */
  availability(outputLanguage: OutputLanguage): Promise<ProviderAvailability>;
  /**
   * Makes the provider ready. Local: downloads the model, reporting a 0..1 fraction; must be called
   * from a click handler when availability is `downloadable`. Remote: no-op.
   */
  prepare(outputLanguage: OutputLanguage, onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void>;
  summarize(request: SummaryRequest): Promise<SummaryResult>;
  /** Defines a term that is absent from the static glossary. The UI labels the result as generated, to be verified. */
  define(request: DefinitionRequest): Promise<DefinitionResult>;
  /** Frees sessions and aborts pending work. */
  dispose(): void;
}

/** Error with a machine-readable code the UI can translate. */
export class AiError extends Error {
  constructor(
    readonly code:
      | 'unavailable'
      | 'aborted'
      | 'too-long'
      | 'filtered'
      | 'network'
      | 'cors'
      | 'auth'
      | 'rate-limited'
      | 'bad-response'
      | 'consent-required',
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'AiError';
  }
}
