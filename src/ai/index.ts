/**
 * AI provider factory: returns the right provider for the current settings and wires
 * setting changes to the remote provider. The side panel holds a single instance.
 *
 * Usage:
 *   const ai = createAi(settings);
 *   ai.provider.summarize(request);       // uses local or remote
 *   ai.updateSettings(newSettings);       // live switch
 *   ai.dispose();                         // side panel closing
 *
 * Availability, download and summary must use the same language pair, or the local provider checks
 * one model configuration and runs another: summaryLanguages() is that pair, and currentAvailability()
 * and prepareCurrent() take the document language for this reason.
 */
import { type LocalProvider, createLocalProvider } from '@/ai/local';
import type { AiProvider, OutputLanguage, ProviderAvailability } from '@/ai/provider';
import { createRemoteProvider, type RemoteProvider, type RemoteProviderOptions } from '@/ai/remote';
import type { Settings } from '@/core/settings';

export interface Ai {
  /** The provider that matches the current AI mode. `null` when the mode is `off`. */
  readonly provider: AiProvider | null;
  readonly local: LocalProvider;
  readonly remote: RemoteProvider;
  /** Call when the user changes the settings: the remote provider picks up the new endpoint. */
  updateSettings(settings: Settings): void;
  /** Destroys every session and cancels pending work. */
  dispose(): void;
}

export interface CreateAiOptions {
  remote?: RemoteProviderOptions;
}

export function createAi(settings: Settings, options: CreateAiOptions = {}): Ai {
  const local = createLocalProvider();
  const remote = createRemoteProvider(options.remote);
  remote.configure(settings);

  let currentMode = settings.aiMode;

  const resolveProvider = (): AiProvider | null => {
    if (currentMode === 'off') return null;
    return currentMode === 'remote' ? remote : local;
  };

  let provider = resolveProvider();

  return {
    get provider() {
      return provider;
    },
    local,
    remote,
    updateSettings(next: Settings) {
      remote.configure(next);
      currentMode = next.aiMode;
      provider = resolveProvider();
    },
    dispose() {
      local.dispose();
      remote.dispose();
    },
  };
}

/** Output language that follows a document language: "de-LU" gives "de", "fr" gives "fr", anything else "en". */
export function outputLanguageFromDocument(documentLanguage: string): OutputLanguage {
  const base = documentLanguage.trim().toLowerCase().split(/[-_]/, 1)[0] ?? '';
  if (base === 'de') return 'de';
  if (base === 'fr') return 'fr';
  return 'en';
}

/**
 * Language the summaries are written in: the setting, or, for `auto`, the language of the document.
 * Without a document language, `auto` gives English.
 */
export function effectiveOutputLanguage(
  settings: Pick<Settings, 'summaryLanguage'>,
  documentLanguage = '',
): OutputLanguage {
  return settings.summaryLanguage === 'auto' ? outputLanguageFromDocument(documentLanguage) : settings.summaryLanguage;
}

/**
 * The language pair of a summary: what availability(), prepare() and summarize() must all receive.
 * `inputLanguage` is the document language as the page gives it (the local provider reduces it to
 * a base language itself); without one, the output language, which is what availability() assumes.
 */
export function summaryLanguages(
  settings: Pick<Settings, 'summaryLanguage'>,
  documentLanguage?: string,
): { outputLanguage: OutputLanguage; inputLanguage: string } {
  const outputLanguage = effectiveOutputLanguage(settings, documentLanguage);
  return { outputLanguage, inputLanguage: documentLanguage ?? outputLanguage };
}

/**
 * Availability of the provider that the settings say the user wants, for the language pair of the
 * document (pass `document.language`). Without it, the check is made for `auto` as English output.
 */
export async function currentAvailability(
  ai: Ai,
  settings: Settings,
  documentLanguage?: string,
): Promise<ProviderAvailability> {
  if (settings.aiMode === 'off') return { status: 'unavailable', reason: 'not-configured' };
  if (settings.aiMode === 'remote') return ai.remote.availability();
  const { outputLanguage, inputLanguage } = summaryLanguages(settings, documentLanguage);
  return ai.local.availability(outputLanguage, inputLanguage);
}

/**
 * Downloads the local model for the same language pair as currentAvailability(). Call it directly
 * in the click handler of the "Download model" button, with nothing awaited before it: the browser
 * only allows the download during the user activation of that click. Resolves at once for the
 * remote provider and when AI is off.
 */
export function prepareCurrent(
  ai: Ai,
  settings: Settings,
  documentLanguage?: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (settings.aiMode !== 'local') return Promise.resolve();
  const { outputLanguage, inputLanguage } = summaryLanguages(settings, documentLanguage);
  return ai.local.prepare(outputLanguage, onProgress, signal, inputLanguage);
}
