import { describe, expect, it } from 'vitest';
import { createAi, currentAvailability } from '@/ai/index';
import { DEFAULT_SETTINGS } from '@/core/settings';
import type { Settings } from '@/core/settings';

describe('createAi', () => {
  it('returns local provider by default', () => {
    const ai = createAi(DEFAULT_SETTINGS);
    expect(ai.provider).toBe(ai.local);
    ai.dispose();
  });

  it('returns remote provider when mode is remote', () => {
    const ai = createAi({ ...DEFAULT_SETTINGS, aiMode: 'remote' });
    expect(ai.provider).toBe(ai.remote);
    ai.dispose();
  });

  it('returns null when mode is off', () => {
    const ai = createAi({ ...DEFAULT_SETTINGS, aiMode: 'off' });
    expect(ai.provider).toBeNull();
    ai.dispose();
  });

  it('switches provider on updateSettings', () => {
    const ai = createAi(DEFAULT_SETTINGS);
    expect(ai.provider).toBe(ai.local);
    ai.updateSettings({ ...DEFAULT_SETTINGS, aiMode: 'off' });
    expect(ai.provider).toBeNull();
    ai.updateSettings({ ...DEFAULT_SETTINGS, aiMode: 'remote' });
    expect(ai.provider).toBe(ai.remote);
    ai.dispose();
  });
});

describe('currentAvailability', () => {
  it('returns not-configured when off', async () => {
    const settings: Settings = { ...DEFAULT_SETTINGS, aiMode: 'off' };
    const ai = createAi(settings);
    const result = await currentAvailability(ai, settings);
    expect(result.status).toBe('unavailable');
    ai.dispose();
  });

  it('returns not-configured for unconfigured remote', async () => {
    const settings: Settings = { ...DEFAULT_SETTINGS, aiMode: 'remote' };
    const ai = createAi(settings);
    const result = await currentAvailability(ai, settings);
    expect(result.status).toBe('unavailable');
    ai.dispose();
  });
});
