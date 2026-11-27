import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLocalProvider, toAiError } from '@/ai/local';
import { AiError, type SummaryRequest } from '@/ai/provider';
import { stubSummarizer } from './fake-ai';

afterEach(() => {
  vi.unstubAllGlobals();
});

const REQUEST: SummaryRequest = {
  documentTitle: 'Regulation (EU) 2022/2554',
  unitLabel: 'Article 19',
  paragraphs: ['Financial entities shall report major ICT-related incidents.'],
  inputLanguage: 'de',
  outputLanguage: 'de',
};

function domError(name: string, message = 'x'): DOMException {
  return new DOMException(message, name);
}

describe('toAiError: a reason the UI can turn into a way forward', () => {
  it('points to the real download control when the browser wants a click', () => {
    const error = toAiError(domError('NotAllowedError'), 'create');
    expect(error).toMatchObject({ code: 'unavailable', reason: 'download-required' });
    expect(error.message).toContain('"Download model"');
    expect(error.message).toContain('panel header');
    expect(error.message).not.toContain('download button');
    expect(error.message).not.toContain('Chrome');
  });

  it('tells a failed download, a refused language and a filtered answer apart', () => {
    expect(toAiError(domError('NetworkError'), 'create')).toMatchObject({
      code: 'unavailable',
      reason: 'download-failed',
    });
    expect(toAiError(domError('NotSupportedError'), 'create')).toMatchObject({
      code: 'unavailable',
      reason: 'unsupported-language',
    });
    expect(toAiError(domError('NotSupportedError', 'low quality'), 'run')).toMatchObject({ code: 'filtered' });
    expect(toAiError(domError('NotReadableError'), 'run')).toMatchObject({ code: 'filtered' });
    expect(toAiError(domError('QuotaExceededError'), 'run')).toMatchObject({ code: 'too-long' });
    expect(toAiError(domError('AbortError'), 'run')).toMatchObject({ code: 'aborted' });
    expect(toAiError(new Error('boom'), 'run').reason).toBeUndefined();
  });

  it('passes an AiError through unchanged', () => {
    const original = new AiError('cors', 'blocked');
    expect(toAiError(original, 'run')).toBe(original);
  });
});

describe('LocalProvider: unavailable reasons', () => {
  it('reports a browser without built-in AI', async () => {
    const provider = createLocalProvider();
    expect(await provider.availability('en')).toEqual({ status: 'unavailable', reason: 'unsupported-browser' });
    const error = await provider.summarize(REQUEST).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'unavailable', reason: 'unsupported-browser' });
    await expect(
      provider.define({ term: 'ICT risk', context: 'c', inputLanguage: 'en', outputLanguage: 'en' }),
    ).rejects.toMatchObject({ code: 'unavailable', reason: 'unsupported-browser' });
  });

  it('says the language is refused, and suggests English, when English output works', async () => {
    stubSummarizer((options) => (options.outputLanguage === 'en' ? 'available' : 'unavailable'));
    const provider = createLocalProvider();
    const error = await provider.summarize(REQUEST).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ code: 'unavailable', reason: 'unsupported-language' });
    expect((error as AiError).message).toMatch(/choose English/);
    provider.dispose();
  });

  it('blames the device or the policy when no language works', async () => {
    stubSummarizer(() => 'unavailable');
    const provider = createLocalProvider();
    expect(await provider.availability('fr', 'fr')).toMatchObject({
      status: 'unavailable',
      reason: 'device-or-policy',
    });
    expect(await provider.summarize(REQUEST).catch((caught: unknown) => caught)).toMatchObject({
      code: 'unavailable',
      reason: 'device-or-policy',
    });
    provider.dispose();
  });
});

describe('LocalProvider: Edge', () => {
  it('names the Edge model Aion Instruct, and strips its watermark from the bullets', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36 Edg/158.0.0.0',
    );
    const mark = '​͏⁠​';
    stubSummarizer(() => 'available', `${mark}- Financial entities${mark} shall report incidents.${mark}`);
    const provider = createLocalProvider();

    const result = await provider.summarize({ ...REQUEST, inputLanguage: 'en', outputLanguage: 'en' });
    expect(result.model).toBe('aion-instruct (Summarizer API)');
    expect(result.bullets).toEqual(['Financial entities shall report incidents.']);
    provider.dispose();
  });

  it('keeps the Gemini Nano label elsewhere', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36',
    );
    stubSummarizer(() => 'available');
    const provider = createLocalProvider();
    const result = await provider.summarize({ ...REQUEST, inputLanguage: 'en', outputLanguage: 'en' });
    expect(result.model).toBe('gemini-nano (Summarizer API)');
    provider.dispose();
  });
});
