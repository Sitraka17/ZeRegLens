import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  aiModePatch,
  forgetApiKeyPatch,
  normalizeSettings,
  remoteIsAuthorized,
  remoteIsConfigured,
  remoteIsLoopback,
  remoteNeedsHttpWarning,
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

  it('accepts every output language as the summary language, German included', () => {
    for (const language of ['en', 'fr', 'de', 'auto'] as const) {
      expect(normalizeSettings({ summaryLanguage: language }).summaryLanguage).toBe(language);
    }
    expect(normalizeSettings({ summaryLanguage: 'DE' }).summaryLanguage).toBe('auto');
    expect(normalizeSettings({ summaryLanguage: 7 }).summaryLanguage).toBe('auto');
  });

  it('keeps accepting plain http endpoints, for servers on this computer or on the company network', () => {
    expect(remoteOrigin({ ...DEFAULT_SETTINGS.remote, baseUrl: 'http://localhost:11434/v1' })).toBe(
      'http://localhost:11434',
    );
    expect(remoteOrigin({ ...DEFAULT_SETTINGS.remote, baseUrl: 'http://llm.intranet.example/v1' })).toBe(
      'http://llm.intranet.example',
    );
  });
});

describe('remoteIsLoopback', () => {
  it.each([
    'http://localhost:11434',
    'http://LOCALHOST',
    'https://localhost./v1',
    'http://ollama.localhost:8080',
    'http://127.0.0.1:8000',
    'http://127.12.34.56',
    'http://127.1',
    'http://0x7f.0.0.1',
    'http://[::1]:1234',
    'http://[0:0:0:0:0:0:0:1]',
  ])('treats %s as this computer', (origin) => {
    expect(remoteIsLoopback(origin)).toBe(true);
  });

  it.each([
    'http://api.example.com',
    'http://localhost.example.com',
    'http://mylocalhost',
    'http://128.0.0.1',
    'http://10.0.0.5:11434',
    'http://192.168.1.10',
    'http://[::2]',
    'http://[::ffff:8.8.8.8]',
    'not a url',
    '',
  ])('does not treat %s as this computer', (origin) => {
    expect(remoteIsLoopback(origin)).toBe(false);
  });
});

describe('remoteNeedsHttpWarning', () => {
  it('flags plain http to another host', () => {
    expect(remoteNeedsHttpWarning('http://api.example.com')).toBe(true);
    expect(remoteNeedsHttpWarning('http://10.0.0.5:11434')).toBe(true);
  });

  it('does not flag https, loopback http, or a missing origin', () => {
    expect(remoteNeedsHttpWarning('https://api.example.com')).toBe(false);
    expect(remoteNeedsHttpWarning('http://127.0.0.1:8000')).toBe(false);
    expect(remoteNeedsHttpWarning('http://localhost:11434')).toBe(false);
    expect(remoteNeedsHttpWarning('http://[::1]:8080')).toBe(false);
    expect(remoteNeedsHttpWarning(null)).toBe(false);
    expect(remoteNeedsHttpWarning('nonsense')).toBe(false);
  });

  it('works on what remoteOrigin returns', () => {
    expect(remoteNeedsHttpWarning(remoteOrigin({ ...DEFAULT_SETTINGS.remote, baseUrl: 'http://gpu-box.lan/v1' }))).toBe(
      true,
    );
  });
});

describe('activation helpers', () => {
  const remote = {
    kind: 'openai-compatible' as const,
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-small',
    apiKey: 'k',
  };
  const consent = { origin: 'https://api.mistral.ai', model: 'mistral-small', acceptedAt: '2026-09-18T00:00:00.000Z' };
  const active = { ...DEFAULT_SETTINGS, aiMode: 'remote' as const, remote, remoteConsent: consent };

  it('ends the activation when the mode leaves remote, so that coming back shows the warning again', () => {
    for (const mode of ['local', 'off'] as const) {
      const patch = aiModePatch(mode);
      expect(patch).toEqual({ aiMode: mode, remoteConsent: null });
      const left = { ...active, ...patch };
      expect(remoteIsAuthorized({ ...left, aiMode: 'remote' })).toBe(false);
      // The key is kept: forgetting it is a separate button.
      expect(left.remote.apiKey).toBe('k');
    }
  });

  it('keeps nothing else when the remote mode is picked', () => {
    expect(aiModePatch('remote')).toEqual({ aiMode: 'remote' });
    expect(remoteIsAuthorized({ ...active, ...aiModePatch('remote') })).toBe(true);
  });

  it('forgets the API key and the activation together, and keeps the endpoint and model', () => {
    const patch = forgetApiKeyPatch(remote);
    expect(patch).toEqual({ remote: { ...remote, apiKey: '' }, remoteConsent: null });
    expect(remote.apiKey).toBe('k');
    expect(remoteIsAuthorized({ ...active, ...patch })).toBe(false);
  });
});
