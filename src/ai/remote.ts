/**
 * Remote provider: OpenAI-compatible and Anthropic endpoints.
 *
 * One of the two files allowed to call `fetch`, per the ESLint network-call ban. The other one is
 * src/pdf/download.ts, which downloads the PDF shown in the tab. Every text that the extension sends
 * goes through here.
 *
 * Security:
 * - The endpoint URL, model and key come from the user's settings. No default is ever provided.
 * - The activation is checked before every HTTP request, not only once per summary: the stored
 *   activation must match the current origin and model, and the endpoint, model, provider type and
 *   key must still be the ones the summary started with. On Firefox, the data collection permission
 *   "websiteContent" must be granted too, checked again before every request (the user can take it
 *   back in about:addons). So a long article split into several requests stops at the next request
 *   once the user switches back to local AI, forgets the key or withdraws the permission.
 * - The API key is sent in a header, never in the URL.
 * - Redirects are never followed: a 3xx would carry the text, and the key of the Anthropic header,
 *   to an origin the user never activated. The user is asked to enter the final URL instead.
 * - CORS errors are caught and reported: self-hosted servers need `Access-Control-Allow-Origin: *`.
 * - Error messages are English developer detail; the UI translates AiError.code.
 */
import { DATA_COLLECTION_BUILD, hasWebsiteContentPermission } from '@/ai/data-collection';
import {
  SYSTEM_PROMPT_SUMMARY,
  chunkPrompt,
  definitionPrompt,
  definitionSystemPrompt,
  mergePrompt,
} from '@/ai/prompts';
import {
  AiError,
  type AiProvider,
  type DefinitionRequest,
  type DefinitionResult,
  type ProviderAvailability,
  type SummaryRequest,
  type SummaryResult,
} from '@/ai/provider';
import {
  type SummaryEngine,
  cleanDefinition,
  isAbortError,
  summarizeUnit,
  throwIfAborted,
  toSummaryResult,
} from '@/ai/summarize';
import type { RemoteConfig, RemoteKind, Settings } from '@/core/settings';
import { remoteIsAuthorized, remoteIsConfigured, remoteOrigin } from '@/core/settings';

const OPENAI_MAX_TOKENS = 2048;
const ANTHROPIC_MAX_TOKENS = 2048;

const OUTPUT_RESERVE_TOKENS = 768;
const FALLBACK_BUDGET_TOKENS = 4096;

const REQUEST_TIMEOUT_MS = 60_000;

export interface RemoteProviderOptions {
  /**
   * Check the Firefox data collection permission "websiteContent" before every send.
   * Default: true on the Firefox build only. Tests set it explicitly.
   */
  checkDataCollection?: boolean;
}

export class RemoteProvider implements AiProvider {
  readonly id = 'remote';
  private settings: Settings | undefined;
  private readonly checkDataCollection: boolean;

  constructor(options: RemoteProviderOptions = {}) {
    this.checkDataCollection = options.checkDataCollection ?? DATA_COLLECTION_BUILD;
  }

  /** Called by the factory whenever settings change. */
  configure(settings: Settings): void {
    this.settings = settings;
  }

  async availability(): Promise<ProviderAvailability> {
    const settings = this.settings;
    if (settings?.aiMode !== 'remote' || !remoteIsConfigured(settings.remote)) {
      return { status: 'unavailable', reason: 'not-configured' };
    }
    if (!remoteIsAuthorized(settings) || !(await this.dataCollectionAllowed())) {
      return { status: 'unavailable', reason: 'consent-required' };
    }
    return { status: 'available' };
  }

  async prepare(): Promise<void> {
    // Nothing to download: the remote endpoint is always ready once configured and authorised.
  }

  async summarize(request: SummaryRequest): Promise<SummaryResult> {
    throwIfAborted(request.signal);
    const config = await this.requireConfig();
    throwIfAborted(request.signal);
    const engine = remoteEngine(config, request, () => this.gate(config));
    try {
      const pipeline = await summarizeUnit(request, engine);
      const result = toSummaryResult(request.outputLanguage, pipeline, 'remote', config.model);
      const endpoint = remoteOrigin(config);
      return endpoint ? { ...result, endpoint } : result;
    } catch (error) {
      throw toRemoteError(error, request.signal);
    }
  }

  async define(request: DefinitionRequest): Promise<DefinitionResult> {
    throwIfAborted(request.signal);
    const config = await this.requireConfig();
    throwIfAborted(request.signal);
    const system = definitionSystemPrompt(request.outputLanguage);
    const user = definitionPrompt(request);
    try {
      // Nothing is awaited between requireConfig() and this request, so the check above still holds.
      const raw = await chat(config, system, user, ANTHROPIC_MAX_TOKENS, request.signal);
      const endpoint = remoteOrigin(config);
      return {
        definition: cleanDefinition(raw),
        provider: 'remote',
        model: config.model,
        ...(endpoint ? { endpoint } : {}),
      };
    } catch (error) {
      throw toRemoteError(error, request.signal);
    }
  }

  dispose(): void {
    // No sessions to destroy.
  }

  /** The gate of every send: configured, activated for this destination and, on Firefox, permitted. */
  private async requireConfig(): Promise<RemoteConfig> {
    const settings = this.settings;
    if (!settings?.remote || settings.aiMode !== 'remote') throw notConfigured();
    if (!remoteIsConfigured(settings.remote)) throw notConfigured();
    if (!remoteIsAuthorized(settings)) throw consentRequired();
    if (!(await this.dataCollectionAllowed())) throw dataCollectionRequired();
    // Settings may have changed while the permission was read: send with what the user sees now.
    const current = this.settings;
    if (current !== settings) return this.requireConfig();
    return settings.remote;
  }

  /**
   * Checked before every request of a summary: the gate must still open, for the same destination and
   * key the summary started with. Fields are compared one by one, because every settings write gives
   * a new `remote` object even when nothing in it changed.
   */
  private async gate(sent: RemoteConfig): Promise<void> {
    const now = await this.requireConfig();
    if (!sameDestination(now, sent)) throw consentRequired();
  }

  private async dataCollectionAllowed(): Promise<boolean> {
    return !this.checkDataCollection || (await hasWebsiteContentPermission());
  }
}

export function createRemoteProvider(options?: RemoteProviderOptions): RemoteProvider {
  return new RemoteProvider(options);
}

function sameDestination(a: RemoteConfig, b: RemoteConfig): boolean {
  return a.kind === b.kind && a.baseUrl === b.baseUrl && a.model === b.model && a.apiKey === b.apiKey;
}

/**
 * `gate` runs before every request (each chunk and each merge step): it throws when the activation
 * ended, the key was forgotten, the destination changed or (Firefox) the permission was withdrawn.
 */
function remoteEngine(config: RemoteConfig, request: SummaryRequest, gate: () => Promise<void>): SummaryEngine {
  const system = SYSTEM_PROMPT_SUMMARY[request.outputLanguage];
  const maxTokens = config.kind === 'anthropic' ? ANTHROPIC_MAX_TOKENS : OPENAI_MAX_TOKENS;
  const send = async (user: string, signal?: AbortSignal): Promise<string> => {
    throwIfAborted(signal);
    await gate();
    throwIfAborted(signal);
    return chat(config, system, user, maxTokens, signal);
  };
  return {
    budget: Math.max(256, FALLBACK_BUDGET_TOKENS - OUTPUT_RESERVE_TOKENS),
    summarizeChunk: (text, position, signal) =>
      send(chunkPrompt({ ...request, text, part: position.part, parts: position.parts }), signal),
    merge: (partials, signal) => send(mergePrompt({ ...request, partials }), signal),
  };
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

async function chat(
  config: RemoteConfig,
  system: string,
  user: string,
  maxTokens: number,
  signal?: AbortSignal,
): Promise<string> {
  return config.kind === 'anthropic'
    ? chatAnthropic(config, system, user, maxTokens, signal)
    : chatOpenAI(config, system, user, maxTokens, signal);
}

// OpenAI-compatible.

async function chatOpenAI(
  config: RemoteConfig,
  system: string,
  user: string,
  maxTokens: number,
  signal?: AbortSignal,
): Promise<string> {
  const url = openAiUrl(config.baseUrl);
  const messages: ChatMessage[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
  const body = JSON.stringify({ model: config.model, messages, max_tokens: maxTokens, temperature: 0.2 });
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  const response = await timedFetch(url, { method: 'POST', headers, body, signal });
  await requireOk(response, 'openai-compatible');
  const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const content = json.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || content.trim() === '') {
    throw new AiError('bad-response', 'The remote model returned an empty response.');
  }
  return content;
}

function openAiUrl(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  if (base.endsWith('/chat/completions')) return base;
  if (base.endsWith('/v1')) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

// Anthropic.

async function chatAnthropic(
  config: RemoteConfig,
  system: string,
  user: string,
  maxTokens: number,
  signal?: AbortSignal,
): Promise<string> {
  const url = anthropicUrl(config.baseUrl);
  const body = JSON.stringify({
    model: config.model,
    system,
    messages: [{ role: 'user', content: user }],
    max_tokens: maxTokens,
    temperature: 0.2,
  });
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': config.apiKey,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  };

  const response = await timedFetch(url, { method: 'POST', headers, body, signal });
  await requireOk(response, 'anthropic');
  const json = (await response.json()) as { content?: { type: string; text?: string }[] };
  const text = json.content?.find((block) => block.type === 'text')?.text;
  if (typeof text !== 'string' || text.trim() === '') {
    throw new AiError('bad-response', 'The remote model returned an empty response.');
  }
  return text;
}

function anthropicUrl(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  if (base.endsWith('/messages')) return base;
  if (base.endsWith('/v1')) return `${base}/messages`;
  return `${base}/v1/messages`;
}

// Fetch helpers.

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  if (externalSignal?.aborted) throw aborted(externalSignal.reason);

  const timer = setTimeout(() => {
    controller.abort(new Error('Request timed out'));
  }, REQUEST_TIMEOUT_MS);

  const unlink = externalSignal
    ? (() => {
        const handler = (): void => {
          controller.abort(externalSignal.reason);
        };
        externalSignal.addEventListener('abort', handler, { once: true });
        return () => {
          externalSignal.removeEventListener('abort', handler);
        };
      })()
    : undefined;

  try {
    // `manual`: a redirect comes back as an opaque response instead of being followed, see requireOk.
    return await fetch(url, { ...init, redirect: 'manual', signal: controller.signal });
  } catch (error) {
    if (externalSignal?.aborted) throw aborted(externalSignal.reason);
    if (controller.signal.aborted) throw aborted(controller.signal.reason);
    if (isCorsError(error)) {
      const origin = remoteOrigin({ kind: 'openai-compatible', baseUrl: url, model: '', apiKey: '' });
      throw new AiError(
        'cors',
        `The request to ${origin ?? url} was blocked by the browser (CORS). ` +
          'The server must return the header Access-Control-Allow-Origin: *.',
        { cause: error },
      );
    }
    throw new AiError('network', `Network error: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  } finally {
    clearTimeout(timer);
    unlink?.();
  }
}

async function requireOk(response: Response, kind: RemoteKind): Promise<void> {
  const status = response.status;
  if (response.type === 'opaqueredirect' || response.redirected || (status >= 300 && status < 400)) {
    throw new AiError(
      'redirect',
      'The endpoint answered with a redirect, which is never followed. ' +
        'Enter the final URL of the endpoint in Settings (for example https:// instead of http://).',
    );
  }
  if (response.ok) return;
  const detail = await extractDetail(response);
  if (status === 401 || status === 403) {
    throw new AiError('auth', `Authentication failed (${status}). ${detail}`);
  }
  if (status === 429) {
    throw new AiError('rate-limited', `Rate limited (429). ${detail}`);
  }
  throw new AiError('bad-response', `The ${kind} endpoint returned HTTP ${status}. ${detail}`);
}

async function extractDetail(response: Response): Promise<string> {
  try {
    const text = await response.text();
    const json = JSON.parse(text) as { error?: { message?: string } };
    return json.error?.message ?? text.slice(0, 400);
  } catch {
    return response.statusText;
  }
}

function isCorsError(error: unknown): boolean {
  if (!(error instanceof TypeError)) return false;
  const message = error.message.toLowerCase();
  return message.includes('failed to fetch') || message.includes('network') || message.includes('cors');
}

// Error mapping.

function aborted(cause?: unknown): AiError {
  return new AiError('aborted', 'The request was cancelled.', { cause });
}

function notConfigured(): AiError {
  return new AiError(
    'unavailable',
    'The remote provider is not configured: set the endpoint, model and key in Settings.',
    { reason: 'not-configured' },
  );
}

function consentRequired(): AiError {
  return new AiError(
    'consent-required',
    'The remote provider has not been authorised for this endpoint and model: activate it in Settings.',
    { reason: 'consent-required' },
  );
}

function dataCollectionRequired(): AiError {
  return new AiError(
    'consent-required',
    'The "website content" data collection permission is not granted in Firefox: activate remote AI again in Settings.',
    { reason: 'consent-required' },
  );
}

function toRemoteError(error: unknown, signal?: AbortSignal): AiError {
  if (error instanceof AiError) return error;
  if (signal?.aborted || isAbortError(error)) return aborted(error);
  return new AiError('network', `Remote provider error: ${error instanceof Error ? error.message : String(error)}`, {
    cause: error,
  });
}
