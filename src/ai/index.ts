/**
 * AI provider factory: returns the right provider for the current settings and wires
 * setting changes to the remote provider. The side panel holds a single instance.
 *
 * Usage:
 *   const ai = createAi(settings);
 *   ai.provider.summarize(request);       // uses local or remote
 *   ai.updateSettings(newSettings);       // live switch
 *   ai.dispose();                         // side panel closing
 */
import { createLocalProvider } from '@/ai/local';
import type { AiProvider, ProviderAvailability } from '@/ai/provider';
import { createRemoteProvider, type RemoteProvider } from '@/ai/remote';
import type { Settings } from '@/core/settings';

export interface Ai {
  /** The provider that matches the current AI mode. `null` when the mode is `off`. */
  readonly provider: AiProvider | null;
  readonly local: AiProvider;
  readonly remote: RemoteProvider;
  /** Call when the user changes the settings: the remote provider picks up the new endpoint. */
  updateSettings(settings: Settings): void;
  /** Destroys every session and cancels pending work. */
  dispose(): void;
}

export function createAi(settings: Settings): Ai {
  const local = createLocalProvider();
  const remote = createRemoteProvider();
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

/** Availability of the provider that the settings say the user wants. */
export async function currentAvailability(ai: Ai, settings: Settings): Promise<ProviderAvailability> {
  if (settings.aiMode === 'off') return { status: 'unavailable', reason: 'not-configured' };
  const target = settings.aiMode === 'remote' ? ai.remote : ai.local;
  return target.availability(settings.summaryLanguage === 'fr' ? 'fr' : 'en');
}
