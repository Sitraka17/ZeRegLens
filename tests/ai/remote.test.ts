import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiError, type SummaryRequest } from '@/ai/provider';
import { createRemoteProvider } from '@/ai/remote';
import type { Settings } from '@/core/settings';
import { DEFAULT_SETTINGS } from '@/core/settings';
import { spyPermission } from './fake-ai';

afterEach(() => {
  vi.unstubAllGlobals();
});

const REQUEST: SummaryRequest = {
  documentTitle: 'Regulation (EU) 2022/2554',
  unitLabel: 'Article 19',
  paragraphs: ['Financial entities shall report major ICT-related incidents.'],
  inputLanguage: 'en',
  outputLanguage: 'en',
};

/** What a fetch made with `redirect: 'manual'` gives back for a 3xx: an opaque response, status 0. */
function opaqueRedirect(): Response {
  return {
    type: 'opaqueredirect',
    status: 0,
    ok: false,
    redirected: false,
    statusText: '',
    headers: new Headers(),
    url: '',
    text: () => Promise.resolve(''),
    json: () => Promise.reject(new SyntaxError('opaque')),
  } as unknown as Response;
}

function chatCompletion(content: string): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(response: () => Response) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(() => Promise.resolve(response()));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function codeOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return error instanceof AiError ? error.code : `not an AiError: ${String(error)}`;
  }
  return 'resolved';
}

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

describe('RemoteProvider: errors the UI can translate', () => {
  it('names Settings, not Options, and carries a reason', async () => {
    const provider = createRemoteProvider();
    const error = await provider.summarize(REQUEST).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(AiError);
    expect(error).toMatchObject({ code: 'unavailable', reason: 'not-configured' });
    expect((error as AiError).message).toContain('Settings');
    expect((error as AiError).message).not.toContain('Options');

    provider.configure({ ...configured(), remoteConsent: null });
    expect(await provider.summarize(REQUEST).catch((caught: unknown) => caught)).toMatchObject({
      code: 'consent-required',
      reason: 'consent-required',
    });
  });
});

describe('RemoteProvider: redirects', () => {
  it('never follows a redirect: fetch is called with redirect "manual"', async () => {
    const fetchMock = stubFetch(() => chatCompletion('- Entities shall report incidents.'));
    const provider = createRemoteProvider({ checkDataCollection: false });
    provider.configure(configured());

    const result = await provider.summarize(REQUEST);
    expect(result.bullets).toEqual(['Entities shall report incidents.']);
    expect(result).toMatchObject({ provider: 'remote', model: 'gpt-4o' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.example.com/v1/chat/completions');
    expect(init.redirect).toBe('manual');
    expect(init.method).toBe('POST');
  });

  it('reports an opaque redirect with its own code, and does not retry elsewhere', async () => {
    const fetchMock = stubFetch(opaqueRedirect);
    const provider = createRemoteProvider({ checkDataCollection: false });
    provider.configure(configured());

    const error = await provider.summarize(REQUEST).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'redirect' });
    expect((error as AiError).message).toMatch(/redirect/i);
    expect((error as AiError).message).toContain('Settings');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports a redirect on the definition path and for the Anthropic kind too', async () => {
    stubFetch(opaqueRedirect);
    const provider = createRemoteProvider({ checkDataCollection: false });
    const settings = configured();
    provider.configure({ ...settings, remote: { ...settings.remote, kind: 'anthropic' } });

    expect(
      await codeOf(
        provider.define({ term: 'ICT risk', context: 'ICT risk means...', inputLanguage: 'en', outputLanguage: 'en' }),
      ),
    ).toBe('redirect');
    expect(await codeOf(provider.summarize(REQUEST))).toBe('redirect');
  });

  it('treats a followed redirect or a raw 3xx the same way', async () => {
    const provider = createRemoteProvider({ checkDataCollection: false });
    provider.configure(configured());

    stubFetch(
      () =>
        ({
          redirected: true,
          type: 'cors',
          ok: true,
          status: 200,
          json: () => Promise.resolve({ choices: [{ message: { content: '- x shall apply.' } }] }),
        }) as unknown as Response,
    );
    expect(await codeOf(provider.summarize(REQUEST))).toBe('redirect');

    stubFetch(() => new Response('', { status: 307 }));
    expect(await codeOf(provider.summarize(REQUEST))).toBe('redirect');
  });

  it('still maps the other HTTP failures', async () => {
    const provider = createRemoteProvider({ checkDataCollection: false });
    provider.configure(configured());

    stubFetch(() => new Response('{"error":{"message":"bad key"}}', { status: 401 }));
    expect(await codeOf(provider.summarize(REQUEST))).toBe('auth');
    stubFetch(() => new Response('slow down', { status: 429 }));
    expect(await codeOf(provider.summarize(REQUEST))).toBe('rate-limited');
    stubFetch(() => new Response('oops', { status: 500 }));
    expect(await codeOf(provider.summarize(REQUEST))).toBe('bad-response');
  });
});

describe('RemoteProvider: Firefox data collection permission', () => {
  function firefoxProvider(): ReturnType<typeof createRemoteProvider> {
    const provider = createRemoteProvider({ checkDataCollection: true });
    provider.configure(configured());
    return provider;
  }

  it('does not check anything outside the Firefox build', async () => {
    const contains = spyPermission('contains');
    const provider = createRemoteProvider();
    provider.configure(configured());
    expect(await provider.availability()).toEqual({ status: 'available' });
    expect(contains).not.toHaveBeenCalled();
  });

  it('is available, and sends, when websiteContent is granted', async () => {
    const contains = spyPermission('contains').mockResolvedValue(true);
    const fetchMock = stubFetch(() => chatCompletion('- Entities shall report incidents.'));
    const provider = firefoxProvider();

    expect(await provider.availability()).toEqual({ status: 'available' });
    expect(contains).toHaveBeenCalledWith({ data_collection: ['websiteContent'] });
    await expect(provider.summarize(REQUEST)).resolves.toMatchObject({ bullets: ['Entities shall report incidents.'] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks for activation, and sends nothing, when websiteContent is not granted or was revoked', async () => {
    spyPermission('contains').mockResolvedValue(false);
    const fetchMock = stubFetch(() => chatCompletion('- x shall apply.'));
    const provider = firefoxProvider();

    expect(await provider.availability()).toEqual({ status: 'unavailable', reason: 'consent-required' });
    const error = await provider.summarize(REQUEST).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'consent-required', reason: 'consent-required' });
    expect((error as AiError).message).toMatch(/website content/i);
    expect(
      await codeOf(provider.define({ term: 'ICT risk', context: 'c', inputLanguage: 'en', outputLanguage: 'en' })),
    ).toBe('consent-required');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('checks again before every send: a permission taken back in about:addons stops the next one', async () => {
    // One check when the summary starts and one before its request.
    const contains = spyPermission('contains')
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValue(false);
    const fetchMock = stubFetch(() => chatCompletion('- x shall apply.'));
    const provider = firefoxProvider();

    await provider.summarize(REQUEST);
    expect(await codeOf(provider.summarize(REQUEST))).toBe('consent-required');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(contains).toHaveBeenCalledTimes(3);
  });

  it('keeps the in-extension activation as the only gate when the browser does not know data_collection', async () => {
    spyPermission('contains').mockRejectedValue(
      new Error('Type error for parameter permissions (Unexpected property "data_collection")'),
    );
    spyPermission('getAll').mockResolvedValue({ origins: [], permissions: [] });
    const fetchMock = stubFetch(() => chatCompletion('- x shall apply.'));
    const provider = firefoxProvider();

    expect(await provider.availability()).toEqual({ status: 'available' });
    await provider.summarize(REQUEST);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // The activation is still required there.
    provider.configure({ ...configured(), remoteConsent: null });
    expect(await provider.availability()).toEqual({ status: 'unavailable', reason: 'consent-required' });
  });

  it('sends nothing when the permission cannot be read on a browser that knows data_collection', async () => {
    spyPermission('contains').mockRejectedValue(new Error('broken'));
    spyPermission('getAll').mockResolvedValue({
      origins: [],
      permissions: [],
      data_collection: [],
    });
    const fetchMock = stubFetch(() => chatCompletion('- x shall apply.'));
    const provider = firefoxProvider();

    expect(await provider.availability()).toEqual({ status: 'unavailable', reason: 'consent-required' });
    expect(await codeOf(provider.summarize(REQUEST))).toBe('consent-required');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not read the permission before the cheap checks fail', async () => {
    const contains = spyPermission('contains').mockResolvedValue(true);
    const provider = createRemoteProvider({ checkDataCollection: true });
    provider.configure({ ...configured(), aiMode: 'local' });
    expect(await provider.availability()).toEqual({ status: 'unavailable', reason: 'not-configured' });
    provider.configure({ ...configured(), remoteConsent: null });
    expect(await provider.availability()).toEqual({ status: 'unavailable', reason: 'consent-required' });
    expect(contains).not.toHaveBeenCalled();
  });
});

describe('RemoteProvider: the gate runs before every request of a long summary', () => {
  /** Three paragraphs of about 2,700 tokens each: one request per paragraph, plus the merge. */
  const LONG_REQUEST: SummaryRequest = {
    ...REQUEST,
    paragraphs: [1, 2, 3].map((n) => `Paragraph ${String(n)}: ${'Financial entities shall report. '.repeat(250)}`),
  };

  function longProvider(checkDataCollection = false) {
    const provider = createRemoteProvider({ checkDataCollection });
    provider.configure(configured());
    return provider;
  }

  it('sends every chunk and the merge while nothing changes, and names the endpoint', async () => {
    const fetchMock = stubFetch(() => chatCompletion('- Entities shall report incidents.'));
    const result = await longProvider().summarize(LONG_REQUEST);
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(result).toMatchObject({ provider: 'remote', model: 'gpt-4o', endpoint: 'https://api.example.com' });
  });

  it('stops after the first request when the user switches back to local AI', async () => {
    const provider = longProvider();
    const fetchMock = stubFetch(() => {
      provider.configure({ ...configured(), aiMode: 'local' });
      return chatCompletion('- Entities shall report incidents.');
    });
    const error = await provider.summarize(LONG_REQUEST).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'unavailable', reason: 'not-configured' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops after the first request when the API key is forgotten (the activation ends)', async () => {
    const provider = longProvider();
    const fetchMock = stubFetch(() => {
      const settings = configured();
      provider.configure({ ...settings, remote: { ...settings.remote, apiKey: '' }, remoteConsent: null });
      return chatCompletion('- Entities shall report incidents.');
    });
    expect(await codeOf(provider.summarize(LONG_REQUEST))).toBe('consent-required');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('stops when the key or the provider type changes, even if the stored activation still matches', async () => {
    const provider = longProvider();
    const fetchMock = stubFetch(() => {
      const settings = configured();
      provider.configure({ ...settings, remote: { ...settings.remote, apiKey: 'sk-other' } });
      return chatCompletion('- Entities shall report incidents.');
    });
    expect(await codeOf(provider.summarize(LONG_REQUEST))).toBe('consent-required');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const second = longProvider();
    const fetchSecond = stubFetch(() => {
      const settings = configured();
      second.configure({ ...settings, remote: { ...settings.remote, kind: 'anthropic' } });
      return chatCompletion('- Entities shall report incidents.');
    });
    expect(await codeOf(second.summarize(LONG_REQUEST))).toBe('consent-required');
    expect(fetchSecond).toHaveBeenCalledTimes(1);
  });

  it('keeps going when the settings are written again with the same values', async () => {
    const provider = longProvider();
    const fetchMock = stubFetch(() => {
      provider.configure(configured());
      return chatCompletion('- Entities shall report incidents.');
    });
    await expect(provider.summarize(LONG_REQUEST)).resolves.toMatchObject({ provider: 'remote' });
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it('stops on Firefox when websiteContent is withdrawn between two chunks', async () => {
    let sent = 0;
    spyPermission('contains').mockImplementation(() => Promise.resolve(sent === 0));
    const fetchMock = stubFetch(() => {
      sent += 1;
      return chatCompletion('- Entities shall report incidents.');
    });
    const error = await longProvider(true)
      .summarize(LONG_REQUEST)
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'consent-required', reason: 'consent-required' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
