import { describe, expect, it } from 'vitest';
import { createRemoteProvider } from '@/ai/remote';
import type { Settings } from '@/core/settings';
import { DEFAULT_SETTINGS } from '@/core/settings';

function configured(): Settings {
  return {
    ...DEFAULT_SETTINGS,
    aiMode: 'remote',
    remote: {
      kind: 'openai-compatible',
      baseUrl: 'https://api.example.com/v1',
      model: 'gpt-4o',
      apiKey: 'sk-test',
    },
    remoteConsent: {
      origin: 'https://api.example.com',
      model: 'gpt-4o',
      acceptedAt: '2026-01-01T00:00:00Z',
    },
  };
}

describe('RemoteProvider.availability', () => {
  it('returns unavailable when not configured', async () => {
    const provider = createRemoteProvider();
    const result = await provider.availability();
    expect(result).toEqual({ status: 'unavailable', reason: 'not-configured' });
  });

  it('returns unavailable when mode is not remote', async () => {
    const provider = createRemoteProvider();
    provider.configure({ ...configured(), aiMode: 'local' });
    const result = await provider.availability();
    expect(result).toEqual({ status: 'unavailable', reason: 'not-configured' });
  });

  it('returns consent-required when consent is missing', async () => {
    const provider = createRemoteProvider();
    provider.configure({ ...configured(), remoteConsent: null });
    const result = await provider.availability();
    expect(result).toEqual({ status: 'unavailable', reason: 'consent-required' });
  });

  it('returns consent-required when consent model does not match', async () => {
    const provider = createRemoteProvider();
    provider.configure({
      ...configured(),
      remoteConsent: { origin: 'https://api.example.com', model: 'other-model', acceptedAt: '2026-01-01T00:00:00Z' },
    });
    const result = await provider.availability();
    expect(result).toEqual({ status: 'unavailable', reason: 'consent-required' });
  });

  it('returns available when fully configured and authorised', async () => {
    const provider = createRemoteProvider();
    provider.configure(configured());
    const result = await provider.availability();
    expect(result).toEqual({ status: 'available' });
  });
});

describe('RemoteProvider.prepare', () => {
  it('resolves immediately', async () => {
    const provider = createRemoteProvider();
    await expect(provider.prepare()).resolves.toBeUndefined();
  });
});

describe('RemoteProvider.summarize', () => {
  it('throws when not configured', async () => {
    const provider = createRemoteProvider();
    await expect(
      provider.summarize({
        documentTitle: 'Test',
        unitLabel: 'Art. 1',
        paragraphs: ['Hello'],
        inputLanguage: 'en',
        outputLanguage: 'en',
      }),
    ).rejects.toThrow(/not configured/i);
  });

  it('throws with consent-required when consent is missing', async () => {
    const provider = createRemoteProvider();
    provider.configure({ ...configured(), remoteConsent: null });
    await expect(
      provider.summarize({
        documentTitle: 'Test',
        unitLabel: 'Art. 1',
        paragraphs: ['Hello'],
        inputLanguage: 'en',
        outputLanguage: 'en',
      }),
    ).rejects.toThrow(/authorised/i);
  });
});

describe('RemoteProvider.define', () => {
  it('throws when not configured', async () => {
    const provider = createRemoteProvider();
    await expect(
      provider.define({
        term: 'ICT',
        context: 'ICT means information technology',
        inputLanguage: 'en',
        outputLanguage: 'en',
      }),
    ).rejects.toThrow(/not configured/i);
  });
});

describe('RemoteProvider.dispose', () => {
  it('does not throw', () => {
    const provider = createRemoteProvider();
    expect(() => {
      provider.dispose();
    }).not.toThrow();
  });
});
