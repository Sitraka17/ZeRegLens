import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  remoteIsAuthorized,
  remoteIsConfigured,
  remoteOrigin,
} from '@/core/settings';

describe('settings', () => {
  it('defaults to the local provider with no remote endpoint and no key', () => {
    const settings = normalizeSettings(undefined);
    expect(settings).toEqual(DEFAULT_SETTINGS);
    expect(settings.aiMode).toBe('local');
    expect(settings.remote.apiKey).toBe('');
    expect(settings.remote.baseUrl).toBe('');
  });

  it('drops malformed stored values instead of throwing', () => {
    const settings = normalizeSettings({ aiMode: 'cloud', remote: 42, summaryLanguage: 'klingon', pageLinks: 'yes' });
    expect(settings.aiMode).toBe('local');
    expect(settings.remote.kind).toBe('openai-compatible');
    expect(settings.summaryLanguage).toBe('auto');
  });

  it('only accepts http(s) endpoints', () => {
    expect(remoteOrigin({ ...DEFAULT_SETTINGS.remote, baseUrl: 'https://api.mistral.ai/v1' })).toBe(
      'https://api.mistral.ai',
    );
    expect(remoteOrigin({ ...DEFAULT_SETTINGS.remote, baseUrl: 'javascript:alert(1)' })).toBeNull();
    expect(remoteOrigin({ ...DEFAULT_SETTINGS.remote, baseUrl: '' })).toBeNull();
  });

  it('lets self-hosted OpenAI-compatible servers run without a key, but not Anthropic', () => {
    const base = { baseUrl: 'http://localhost:11434/v1', model: 'mistral', apiKey: '' };
    expect(remoteIsConfigured({ kind: 'openai-compatible', ...base })).toBe(true);
    expect(remoteIsConfigured({ kind: 'anthropic', ...base })).toBe(false);
  });

  it('requires a consent that matches the exact destination and model', () => {
    const remote = {
      kind: 'openai-compatible' as const,
      baseUrl: 'https://api.mistral.ai/v1',
      model: 'mistral-small',
      apiKey: 'k',
    };
    const base = { ...DEFAULT_SETTINGS, aiMode: 'remote' as const, remote };
    expect(remoteIsAuthorized(base)).toBe(false);
    const consent = {
      origin: 'https://api.mistral.ai',
      model: 'mistral-small',
      acceptedAt: '2026-09-18T00:00:00.000Z',
    };
    expect(remoteIsAuthorized({ ...base, remoteConsent: consent })).toBe(true);
    expect(remoteIsAuthorized({ ...base, remoteConsent: { ...consent, origin: 'https://evil.example' } })).toBe(false);
    expect(remoteIsAuthorized({ ...base, remote: { ...remote, model: 'other' }, remoteConsent: consent })).toBe(false);
  });
});
