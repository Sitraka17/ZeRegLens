/**
 * Local provider: the AI built into the browser. Gemini Nano on Chrome 138+. On Edge 158+, the
 * Aion Instruct model, through the same Summarizer and Prompt APIs, behind edge://flags (developer
 * preview, not on by default in any channel). Firefox has neither. The text is processed in the
 * browser, and this module makes no network call of its own (the browser downloads the model, on a
 * user gesture).
 *
 * Strategy:
 * - summaries prefer the Summarizer API (key points, markdown, medium: up to 5 bullets) and fall back
 *   to the Prompt API (LanguageModel with a system prompt) when the Summarizer cannot be used;
 * - definitions use the Prompt API only;
 * - availability is asked again before each run, with the same core options as create(): the model
 *   can be purged, a policy can change, and a language can be refused;
 * - sessions are created lazily and kept per (api, output language, declared input language);
 *   each Prompt API call runs on a clone of a primed session, so history never eats the window.
 *
 * Facts about the APIs (states, quotas, renamed members, errors) were checked against the IDL of
 * Chrome 153 (September 2026). The types of @types/dom-chromium-ai declare every member as present;
 * the "view" interfaces below restore the truth for Chrome 138 to 146.
 */
import { estimateTokens } from '@/ai/chunking';
import {
  SUMMARIZER_SHARED_CONTEXT,
  SYSTEM_PROMPT_SUMMARY,
  chunkPrompt,
  definitionPrompt,
  definitionSystemPrompt,
  mergePrompt,
  summarizerContext,
} from '@/ai/prompts';
import {
  AiError,
  type AiProvider,
  type DefinitionRequest,
  type DefinitionResult,
  type OutputLanguage,
  type ProviderAvailability,
  type SummaryRequest,
  type SummaryResult,
} from '@/ai/provider';
import {
  type SummaryEngine,
  cleanDefinition,
  errorName,
  isAbortError,
  summarizeUnit,
  throwIfAborted,
  toSummaryResult,
} from '@/ai/summarize';

/** Languages the built-in model accepts: en from Chrome 138, es and ja from 140, de and fr from 149. */
export const LOCAL_MODEL_LANGUAGES: readonly string[] = ['en', 'es', 'ja', 'de', 'fr'];

/** Used when a session does not expose its quota. The documented values are 9216 (Summarizer) and at most 9216 (Prompt API). */
const FALLBACK_QUOTA_TOKENS = 8192;
/** The answer of the Prompt API must fit in what is left of the window: 5 bullets need far less than this. */
const OUTPUT_RESERVE_TOKENS = 768;
const MIN_BUDGET_TOKENS = 256;
/** A user reads one document at a time: a few language pairs at most are worth keeping in memory. */
const MAX_SESSIONS = 3;

/**
 * Low creativity for a factual task. Only extension contexts take these two (always together),
 * and the explainer announces their removal: see `samplingFor`.
 */
const LOW_CREATIVITY = { topK: 3, temperature: 0.2 } as const;

type ApiKind = 'summarizer' | 'prompt';
type LanguageModelUse = 'prompt' | 'define';
type UsableState = Exclude<Availability, 'unavailable'>;

/**
 * Both globals are missing on Firefox and before Chrome 138. Edge 158+ exposes both (Summarizer and
 * Prompt API, Aion Instruct model) once enabled in edge://flags: a developer preview.
 */
interface AiGlobals {
  Summarizer?: typeof Summarizer;
  LanguageModel?: typeof LanguageModel;
}

/** Members that Chrome 147 renamed. Extensions running on Chrome 138 to 146 only have the legacy names. */
interface LanguageModelView {
  contextWindow?: number;
  contextUsage?: number;
  measureContextUsage?: (input: string, options?: { signal?: AbortSignal }) => Promise<number>;
  inputQuota?: number;
  inputUsage?: number;
  measureInputUsage?: (input: string, options?: { signal?: AbortSignal }) => Promise<number>;
}

interface SummarizerView {
  inputQuota?: number;
  measureInputUsage?: (input: string, options?: SummarizerSummarizeOptions) => Promise<number>;
}

interface ApiProbe {
  state: Availability;
  /** Input language that was declared to get this state. Undefined: none, the model is left to try. */
  declaredInput: string | undefined;
}

/** State of each API for one language pair. A missing key means the global does not exist. */
interface Probe {
  summarizer?: ApiProbe;
  prompt?: ApiProbe;
}

interface Plan {
  api: ApiKind;
  state: UsableState;
  declaredInput: string | undefined;
}

/**
 * Texts are measured before the number of parts is known: count the longer "part x of y" wording,
 * a few tokens too many rather than too few.
 */
const MEASURED_POSITION = { step: 'chunk', part: 9, parts: 9 } as const;

const RANK: Record<Availability, number> = { unavailable: 0, downloadable: 1, downloading: 2, available: 3 };

export class LocalProvider implements AiProvider {
  readonly id = 'local';

  private readonly summarizers = new SessionPool<Summarizer>(MAX_SESSIONS);
  private readonly models = new SessionPool<LanguageModel>(MAX_SESSIONS);
  /** Last usable plan per language pair: prepare() cannot await anything before create(), so it reads it from here. */
  private readonly plans = new Map<string, Plan>();
  /** Aborted by dispose(): stops every request in flight. */
  private lifetime = new AbortController();
  private samplingRefused = false;

  /**
   * `inputLanguage` is an extension of the contract: the language of the document, when it differs
   * from the output language. Default: the output language.
   */
  async availability(
    outputLanguage: OutputLanguage,
    inputLanguage: string = outputLanguage,
  ): Promise<ProviderAvailability> {
    const apis = aiGlobals();
    if (!apis.Summarizer && !apis.LanguageModel) return { status: 'unavailable', reason: 'unsupported-browser' };

    const probe = await this.probe(outputLanguage, inputLanguage);
    const plan = bestPlans(probe)[0];
    if (plan) {
      this.plans.set(pairKey(outputLanguage, inputLanguage), plan);
      return { status: plan.state };
    }
    this.plans.delete(pairKey(outputLanguage, inputLanguage));
    return { status: 'unavailable', reason: await this.refusalReason(outputLanguage), detail: describe(probe) };
  }

  /**
   * Downloads and loads the model. Call it directly in a click handler: when the model is
   * `downloadable`, Chrome requires a user activation at the time create() is called, so NOTHING is
   * awaited before create(). Call availability() first (on render): its result is remembered here.
   * The promise resolves when create() resolves, which is later than the last progress event.
   */
  prepare(
    outputLanguage: OutputLanguage,
    onProgress?: (fraction: number) => void,
    signal?: AbortSignal,
    inputLanguage: string = outputLanguage,
  ): Promise<void> {
    const plan = this.plans.get(pairKey(outputLanguage, inputLanguage)) ?? defaultPlan(inputLanguage);
    if (!plan) return Promise.reject(unsupportedBrowser());
    if (signal?.aborted) return Promise.reject(aborted(signal.reason));

    const scope = linkSignals(signal, this.lifetime.signal);
    const monitor = progressMonitor(onProgress);
    const pending: Promise<unknown> =
      plan.api === 'summarizer'
        ? this.openSummarizer(outputLanguage, plan.declaredInput, scope.signal, monitor)
        : this.openLanguageModel('prompt', outputLanguage, plan.declaredInput, scope.signal, monitor);
    return pending
      .then(
        () => {
          onProgress?.(1);
        },
        (error: unknown) => {
          throw toAiError(error, 'create', scope.signal);
        },
      )
      .finally(scope.release);
  }

  async summarize(request: SummaryRequest): Promise<SummaryResult> {
    const scope = linkSignals(request.signal, this.lifetime.signal);
    try {
      throwIfAborted(scope.signal);
      const plans = bestPlans(await this.probe(request.outputLanguage, request.inputLanguage));
      if (plans.length === 0) throw await this.refusal(request.outputLanguage);

      const { api, engine, release } = await this.openEngine(plans, request, scope.signal);
      try {
        const pipeline = await summarizeUnit({ ...request, signal: scope.signal }, engine);
        return toSummaryResult(request.outputLanguage, pipeline, 'local', modelLabel(api));
      } catch (error) {
        // A session that stopped working (model purged or updated, crash) is not worth keeping.
        if (toAiError(error, 'run', scope.signal).code === 'unavailable') release();
        throw error;
      }
    } catch (error) {
      throw toAiError(error, 'run', scope.signal);
    } finally {
      scope.release();
    }
  }

  async define(request: DefinitionRequest): Promise<DefinitionResult> {
    const scope = linkSignals(request.signal, this.lifetime.signal);
    try {
      throwIfAborted(scope.signal);
      const api = aiGlobals().LanguageModel;
      if (!api) {
        throw new AiError('unavailable', 'Definitions need the Prompt API, which this browser does not expose.', {
          reason: 'unsupported-browser',
        });
      }
      const probe = await this.probeLanguageModel(api, request.outputLanguage, request.inputLanguage);
      if (probe.state === 'unavailable') throw await this.refusal(request.outputLanguage);

      const { outputLanguage } = request;
      const base = await this.openLanguageModel('define', outputLanguage, probe.declaredInput, scope.signal).catch(
        (error: unknown) => {
          throw toAiError(error, 'create', scope.signal);
        },
      );
      try {
        const raw = await promptOnce(base, definitionPrompt(request), scope.signal);
        return { definition: cleanDefinition(raw), provider: 'local', model: modelLabel('prompt') };
      } catch (error) {
        if (toAiError(error, 'run', scope.signal).code === 'unavailable') {
          this.models.drop(sessionKey('define', outputLanguage, probe.declaredInput));
        }
        throw error;
      }
    } catch (error) {
      throw toAiError(error, 'run', scope.signal);
    } finally {
      scope.release();
    }
  }

  /** Destroys every session and cancels pending work. The provider can be used again afterwards. */
  dispose(): void {
    this.lifetime.abort();
    this.lifetime = new AbortController();
    this.summarizers.clear();
    this.models.clear();
    this.plans.clear();
  }

  // Availability.

  /** Why no API is usable for this output language. Same device, same policy: when English works, only the language is refused. */
  private async refusalReason(outputLanguage: OutputLanguage): Promise<'unsupported-language' | 'device-or-policy'> {
    if (outputLanguage !== 'en' && bestPlans(await this.probe('en', 'en')).length > 0) return 'unsupported-language';
    return 'device-or-policy';
  }

  /** The error of a run that found no usable API, with the same reason availability() would give. */
  private async refusal(outputLanguage: OutputLanguage): Promise<AiError> {
    const apis = aiGlobals();
    if (!apis.Summarizer && !apis.LanguageModel) return unsupportedBrowser();
    return notAvailable(await this.refusalReason(outputLanguage));
  }

  private async probe(outputLanguage: OutputLanguage, inputLanguage: string): Promise<Probe> {
    const apis = aiGlobals();
    const [summarizer, prompt] = await Promise.all([
      apis.Summarizer ? this.probeSummarizer(apis.Summarizer, outputLanguage, inputLanguage) : undefined,
      apis.LanguageModel ? this.probeLanguageModel(apis.LanguageModel, outputLanguage, inputLanguage) : undefined,
    ]);
    return { ...(summarizer ? { summarizer } : {}), ...(prompt ? { prompt } : {}) };
  }

  private probeSummarizer(api: typeof Summarizer, output: OutputLanguage, input: string): Promise<ApiProbe> {
    return probeWith(input, (declared) => api.availability(summarizerCore(output, declared)));
  }

  private probeLanguageModel(api: typeof LanguageModel, output: OutputLanguage, input: string): Promise<ApiProbe> {
    return probeWith(input, async (declared) => {
      if (this.samplingFor(api)) {
        try {
          return await api.availability(languageModelCore(output, declared, true));
        } catch {
          this.samplingRefused = true;
        }
      }
      return api.availability(languageModelCore(output, declared, false));
    });
  }

  /**
   * `topK` and `temperature` only exist in extension contexts, where the static `params()` exists too.
   * Elsewhere they are ignored, but a future Chrome may reject them: then they are dropped for good.
   */
  private samplingFor(api: typeof LanguageModel): boolean {
    return !this.samplingRefused && 'params' in api;
  }

  // Sessions.

  private openSummarizer(
    output: OutputLanguage,
    declared: string | undefined,
    signal: AbortSignal,
    monitor?: CreateMonitorCallback,
  ): Promise<Summarizer> {
    const api = aiGlobals().Summarizer;
    if (!api) return Promise.reject(unsupportedBrowser());
    return this.summarizers.open(
      sessionKey('summarizer', output, declared),
      (creation) => {
        const attempt = (input: string | undefined): Promise<Summarizer> =>
          api.create({
            ...summarizerCore(output, input),
            sharedContext: SUMMARIZER_SHARED_CONTEXT[output],
            signal: creation,
            ...(monitor ? { monitor } : {}),
          });
        const first = attempt(declared);
        if (declared === undefined) return first;
        // Chrome 138 to 148 refuse a declared "fr" or "de": let the model try without the declaration.
        return first.catch((error: unknown) => {
          if (errorName(error) !== 'NotSupportedError') throw error;
          return attempt(undefined);
        });
      },
      signal,
    );
  }

  private openLanguageModel(
    use: LanguageModelUse,
    output: OutputLanguage,
    declared: string | undefined,
    signal: AbortSignal,
    monitor?: CreateMonitorCallback,
  ): Promise<LanguageModel> {
    const api = aiGlobals().LanguageModel;
    if (!api) return Promise.reject(unsupportedBrowser());
    const system = use === 'prompt' ? SYSTEM_PROMPT_SUMMARY[output] : definitionSystemPrompt(output);
    return this.models.open(
      sessionKey(use, output, declared),
      (creation) => {
        const attempt = (input: string | undefined, sampling: boolean): Promise<LanguageModel> =>
          api.create({
            ...languageModelCore(output, input, sampling),
            initialPrompts: [{ role: 'system', content: system }],
            signal: creation,
            ...(monitor ? { monitor } : {}),
          });
        const sampling = this.samplingFor(api);
        return attempt(declared, sampling).catch((error: unknown) => {
          const name = errorName(error);
          if (sampling && (name === 'TypeError' || name === 'RangeError')) {
            this.samplingRefused = true;
            return attempt(declared, false);
          }
          if (declared !== undefined && name === 'NotSupportedError') return attempt(undefined, sampling);
          throw error;
        });
      },
      signal,
    );
  }

  /** Opens the engine of the best plan, and falls back to the other API when that session cannot be created. */
  private async openEngine(
    plans: readonly Plan[],
    request: SummaryRequest,
    signal: AbortSignal,
  ): Promise<{ api: ApiKind; engine: SummaryEngine; release: () => void }> {
    let failure: AiError = notAvailable();
    for (const plan of plans) {
      const { api, declaredInput } = plan;
      const output = request.outputLanguage;
      try {
        if (api === 'summarizer') {
          const session = await this.openSummarizer(output, declaredInput, signal);
          const key = sessionKey('summarizer', output, declaredInput);
          return {
            api,
            engine: summarizerEngine(session, request),
            release: () => {
              this.summarizers.drop(key);
            },
          };
        }
        const session = await this.openLanguageModel('prompt', output, declaredInput, signal);
        const key = sessionKey('prompt', output, declaredInput);
        return {
          api,
          engine: promptEngine(session, request),
          release: () => {
            this.models.drop(key);
          },
        };
      } catch (error) {
        failure = toAiError(error, 'create', signal);
        if (failure.code === 'aborted') throw failure;
      }
    }
    throw failure;
  }
}

export function createLocalProvider(): LocalProvider {
  return new LocalProvider();
}

// Engines: what the shared pipeline needs from each API.

function summarizerEngine(session: Summarizer, request: SummaryRequest): SummaryEngine {
  const view = session as SummarizerView;
  const run = (text: string, context: string, signal?: AbortSignal): Promise<string> =>
    session.summarize(text, { context, ...(signal ? { signal } : {}) }).catch((error: unknown) => {
      throw toAiError(error, 'run', signal);
    });
  return {
    // measureInputUsage counts the shared context and the context too, so the whole quota is the budget.
    budget: positive(view.inputQuota) ?? FALLBACK_QUOTA_TOKENS,
    ...(typeof view.measureInputUsage === 'function'
      ? {
          measure: (text, step, signal) =>
            session.measureInputUsage(text, {
              context: summarizerContext(request, step === 'merge' ? { step } : MEASURED_POSITION),
              ...(signal ? { signal } : {}),
            }),
        }
      : {}),
    summarizeChunk: (text, position, signal) =>
      run(text, summarizerContext(request, { step: 'chunk', ...position }), signal),
    merge: (partials, signal) => run(partials, summarizerContext(request, { step: 'merge' }), signal),
  };
}

function promptEngine(base: LanguageModel, request: SummaryRequest): SummaryEngine {
  const view = base as LanguageModelView;
  const window = positive(view.contextWindow) ?? positive(view.inputQuota) ?? FALLBACK_QUOTA_TOKENS;
  const used =
    nonNegative(view.contextUsage) ??
    nonNegative(view.inputUsage) ??
    estimateTokens(SYSTEM_PROMPT_SUMMARY[request.outputLanguage]);
  const measure = view.measureContextUsage ?? view.measureInputUsage;
  const promptFor = (step: 'chunk' | 'merge', text: string, part = 1, parts = 1): string =>
    step === 'merge' ? mergePrompt({ ...request, partials: text }) : chunkPrompt({ ...request, text, part, parts });
  return {
    // The system prompt is already in the window, and the answer has to fit in it as well.
    budget: Math.max(MIN_BUDGET_TOKENS, window - used - OUTPUT_RESERVE_TOKENS),
    ...(typeof measure === 'function'
      ? {
          measure: (text, step, signal) =>
            measure.call(base, promptFor(step, text, MEASURED_POSITION.part, MEASURED_POSITION.parts), {
              ...(signal ? { signal } : {}),
            }),
        }
      : {}),
    summarizeChunk: (text, position, signal) =>
      promptOnce(base, promptFor('chunk', text, position.part, position.parts), signal),
    merge: (partials, signal) => promptOnce(base, promptFor('merge', partials), signal),
  };
}

/** One prompt on a clone of the primed session: every call starts from the system prompt alone. */
async function promptOnce(base: LanguageModel, input: string, signal?: AbortSignal): Promise<string> {
  const options = signal ? { signal } : {};
  try {
    const session = await base.clone(options);
    try {
      return await session.prompt(input, options);
    } finally {
      destroyQuietly(session);
    }
  } catch (error) {
    throw toAiError(error, 'run', signal);
  }
}

// Options. The same core options go to availability() and to create().

function summarizerCore(output: OutputLanguage, declared: string | undefined): SummarizerCreateCoreOptions {
  return {
    type: 'key-points',
    format: 'markdown',
    length: 'medium',
    // The merge step feeds bullets written in the output language back in.
    ...(declared ? { expectedInputLanguages: unique([declared, output]) } : {}),
    // Shared context and context are written in English.
    expectedContextLanguages: ['en'],
    outputLanguage: output,
  };
}

function languageModelCore(
  output: OutputLanguage,
  declared: string | undefined,
  sampling: boolean,
): LanguageModelCreateCoreOptions {
  return {
    // English for the prompts, the document language when the model knows it, the output language for the merge step.
    expectedInputs: [{ type: 'text', languages: unique(['en', ...(declared ? [declared] : []), output]) }],
    expectedOutputs: [{ type: 'text', languages: [output] }],
    ...(sampling ? LOW_CREATIVITY : {}),
  };
}

/** Base language when the model supports it ("fr-LU" gives "fr"), undefined otherwise ("nl", "lb", ""). */
function declaredLanguage(language: string): string | undefined {
  const base = language.trim().toLowerCase().split(/[-_]/, 1)[0] ?? '';
  return LOCAL_MODEL_LANGUAGES.includes(base) ? base : undefined;
}

/**
 * Asks with the document language declared, then without it: an unsupported input language must
 * not make the whole provider unavailable, the model is simply left to try. Never throws.
 */
async function probeWith(
  inputLanguage: string,
  ask: (declared: string | undefined) => Promise<Availability>,
): Promise<ApiProbe> {
  const safe = async (declared: string | undefined): Promise<Availability> => {
    try {
      const state = await ask(declared);
      return state in RANK ? state : 'unavailable';
    } catch {
      return 'unavailable';
    }
  };
  const declared = declaredLanguage(inputLanguage);
  const state = await safe(declared);
  if (state !== 'unavailable' || declared === undefined) return { state, declaredInput: declared };
  return { state: await safe(undefined), declaredInput: undefined };
}

/** Usable APIs, best state first. On a tie the Summarizer wins: it is built for the task. */
function bestPlans(probe: Probe): Plan[] {
  const plans: Plan[] = [];
  for (const api of ['summarizer', 'prompt'] as const) {
    const result = probe[api];
    if (result && result.state !== 'unavailable') {
      plans.push({ api, state: result.state, declaredInput: result.declaredInput });
    }
  }
  return plans.sort((a, b) => RANK[b.state] - RANK[a.state]);
}

/** What prepare() does when availability() was not called before: the preferred API that exists. */
function defaultPlan(inputLanguage: string): Plan | undefined {
  const apis = aiGlobals();
  const api: ApiKind | undefined = apis.Summarizer ? 'summarizer' : apis.LanguageModel ? 'prompt' : undefined;
  return api ? { api, state: 'downloadable', declaredInput: declaredLanguage(inputLanguage) } : undefined;
}

function describe(probe: Probe): string {
  const state = (result: ApiProbe | undefined): string => result?.state ?? 'missing';
  return `Summarizer: ${state(probe.summarizer)}, LanguageModel: ${state(probe.prompt)}`;
}

function aiGlobals(): AiGlobals {
  const scope = globalThis as AiGlobals;
  return {
    ...(scope.Summarizer ? { Summarizer: scope.Summarizer } : {}),
    ...(scope.LanguageModel ? { LanguageModel: scope.LanguageModel } : {}),
  };
}

function pairKey(output: OutputLanguage, input: string): string {
  return `${output}|${declaredLanguage(input) ?? '-'}`;
}

function sessionKey(kind: ApiKind | LanguageModelUse, output: OutputLanguage, declared: string | undefined): string {
  return `${kind}|${output}|${declared ?? '-'}`;
}

function modelLabel(api: ApiKind): string {
  // Edge 158+ exposes the same globals on its own model, Aion Instruct (Microsoft documentation,
  // November 2026). The name cannot be read from the API: it is inferred from the browser.
  const edge = typeof navigator !== 'undefined' && /\bEdg\//.test(navigator.userAgent);
  return `${edge ? 'aion-instruct' : 'gemini-nano'} (${api === 'summarizer' ? 'Summarizer API' : 'Prompt API'})`;
}

function progressMonitor(onProgress: ((fraction: number) => void) | undefined): CreateMonitorCallback | undefined {
  if (!onProgress) return undefined;
  return (monitor) => {
    // `loaded` is a fraction (total is always 1): bytes are never exposed.
    monitor.addEventListener('downloadprogress', (event) => {
      onProgress(Math.min(1, Math.max(0, event.loaded)));
    });
  };
}

// Errors.

function aborted(cause?: unknown): AiError {
  return new AiError('aborted', 'The request was cancelled.', { cause });
}

function unsupportedBrowser(): AiError {
  return new AiError('unavailable', 'This browser does not expose the built-in AI APIs (Summarizer, LanguageModel).', {
    reason: 'unsupported-browser',
  });
}

function notAvailable(reason: 'unsupported-language' | 'device-or-policy' = 'device-or-policy'): AiError {
  return new AiError(
    'unavailable',
    reason === 'unsupported-language'
      ? 'The on-device model does not write in this language on this device: choose English as the summary language in Settings.'
      : 'The on-device model is not available on this device (hardware, disk space, enterprise policy or the browser AI setting).',
    { reason },
  );
}

/**
 * Maps what the built-in AI APIs throw to the codes the UI translates.
 * `create`: NotSupportedError means refused options (language). `run`: it means a refused output
 * (untested language, or low quality).
 */
export function toAiError(error: unknown, phase: 'create' | 'run', signal?: AbortSignal): AiError {
  if (error instanceof AiError) return error;
  if (signal?.aborted || isAbortError(error)) return aborted(error);
  const message = error instanceof Error ? error.message : String(error);
  const options = { cause: error };
  switch (errorName(error)) {
    case 'QuotaExceededError':
      return new AiError(
        'too-long',
        `The text does not fit in the context window of the on-device model. ${message}`,
        options,
      );
    case 'NotReadableError':
      return new AiError('filtered', `The on-device model withheld its answer (safety filter). ${message}`, options);
    case 'NotSupportedError':
      return phase === 'create' || /language/i.test(message)
        ? new AiError('unavailable', `The on-device model does not support this language. ${message}`, {
            ...options,
            reason: 'unsupported-language',
          })
        : new AiError('filtered', `The on-device model withheld its answer (quality filter). ${message}`, options);
    case 'NotAllowedError':
      return new AiError(
        'unavailable',
        'The on-device model has to be downloaded first, and the browser only allows that from a click: ' +
          'click "Download model" in the panel header.',
        { ...options, reason: 'download-required' },
      );
    case 'NetworkError':
      return new AiError(
        'unavailable',
        'The download of the on-device model failed. The browser does not download it on a metered or offline connection.',
        { ...options, reason: 'download-failed' },
      );
    default:
      return new AiError('unavailable', `The on-device model failed. ${message}`, options);
  }
}

// Sessions and signals.

interface Destroyable {
  destroy: () => void;
}

interface PoolEntry<T> {
  promise: Promise<T>;
  /** Cancels a pending creation. Once created, the session is destroyed explicitly. */
  controller: AbortController;
  session?: T;
}

/**
 * Sessions by key, created once, shared by concurrent callers, least recently used out first.
 * The signal given to create() is never the one of a request: aborting it later would destroy a
 * session that other requests reuse. It belongs to the pool, and the request of the caller that
 * started the creation is only wired to it until the creation settles.
 */
class SessionPool<T extends Destroyable> {
  private readonly entries = new Map<string, PoolEntry<T>>();

  constructor(private readonly capacity: number) {}

  /** `create` is called synchronously when there is no session for the key (user activation, see prepare). */
  open(key: string, create: (creation: AbortSignal) => Promise<T>, signal: AbortSignal): Promise<T> {
    const existing = this.entries.get(key);
    if (existing) {
      // Re-insert: a Map iterates in insertion order, which makes it the recency order.
      this.entries.delete(key);
      this.entries.set(key, existing);
      return raceAbort(existing.promise, signal);
    }

    const controller = new AbortController();
    const unlink = onAbort(signal, () => {
      controller.abort();
    });
    let created: Promise<T>;
    try {
      created = create(controller.signal);
    } catch (error) {
      created = Promise.reject(toAiError(error, 'create', signal));
    }
    const entry: PoolEntry<T> = {
      controller,
      promise: created.then(
        (session) => {
          unlink();
          if (this.entries.get(key) !== entry) {
            // Disposed or dropped while the model was loading.
            destroyQuietly(session);
            throw aborted();
          }
          entry.session = session;
          this.evict();
          return session;
        },
        (error: unknown) => {
          unlink();
          if (this.entries.get(key) === entry) this.entries.delete(key);
          throw error;
        },
      ),
    };
    this.entries.set(key, entry);
    return raceAbort(entry.promise, signal);
  }

  drop(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    release(entry);
  }

  clear(): void {
    const entries = [...this.entries.values()];
    this.entries.clear();
    entries.forEach(release);
  }

  private evict(): void {
    for (const [key, entry] of this.entries) {
      if (this.entries.size <= this.capacity) return;
      // A pending creation may be a download in progress: never evicted.
      if (entry.session) this.drop(key);
    }
  }
}

function release(entry: PoolEntry<Destroyable>): void {
  entry.controller.abort();
  if (entry.session) destroyQuietly(entry.session);
  // Nobody may be waiting any more: the rejection of an aborted creation is expected.
  entry.promise.catch(() => undefined);
}

function destroyQuietly(session: Destroyable): void {
  try {
    session.destroy();
  } catch {
    // Already destroyed, or the model process is gone: nothing left to free.
  }
}

/** Calls back once when the signal aborts. Returns the function that removes the listener. */
function onAbort(signal: AbortSignal, callback: () => void): () => void {
  if (signal.aborted) {
    callback();
    return () => undefined;
  }
  signal.addEventListener('abort', callback, { once: true });
  return () => {
    signal.removeEventListener('abort', callback);
  };
}

/** One signal that follows several. `release` detaches it from long lived sources (the provider lifetime). */
function linkSignals(...sources: (AbortSignal | undefined)[]): { signal: AbortSignal; release: () => void } {
  const controller = new AbortController();
  const unlinks = sources
    .filter((source) => source !== undefined)
    .map((source) =>
      onAbort(source, () => {
        controller.abort(source.reason);
      }),
    );
  return {
    signal: controller.signal,
    release: () => {
      unlinks.forEach((unlink) => {
        unlink();
      });
    },
  };
}

/** Stops waiting when the signal aborts, without cancelling the shared promise for the other waiters. */
function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const unlink = onAbort(signal, () => {
      reject(aborted(signal.reason));
    });
    promise.then(
      (value) => {
        unlink();
        resolve(value);
      },
      (error: unknown) => {
        unlink();
        reject(toAiError(error, 'create', signal));
      },
    );
  });
}

function positive(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function nonNegative(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
