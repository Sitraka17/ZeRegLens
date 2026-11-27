import { describe, expect, it } from 'vitest';
import {
  AI_ERROR_CODES,
  AiError,
  OUTPUT_LANGUAGES,
  UNAVAILABLE_REASONS,
  aiErrorInfo,
  isOutputLanguage,
} from '@/ai/provider';

describe('OUTPUT_LANGUAGES', () => {
  it('is the one list of output languages, German included', () => {
    expect(OUTPUT_LANGUAGES).toEqual(['en', 'fr', 'de']);
    for (const language of OUTPUT_LANGUAGES) expect(isOutputLanguage(language)).toBe(true);
    for (const value of ['xx', 'DE', 'auto', '', 1, null, undefined, ['en']])
      expect(isOutputLanguage(value)).toBe(false);
  });
});

describe('AiError', () => {
  it('has stable codes: existing values keep their name', () => {
    // A code is only ever added: the UI keys its translations on these strings.
    expect(AI_ERROR_CODES).toEqual([
      'unavailable',
      'aborted',
      'too-long',
      'filtered',
      'network',
      'cors',
      'auth',
      'rate-limited',
      'bad-response',
      'consent-required',
      'redirect',
    ]);
    expect(UNAVAILABLE_REASONS).toEqual([
      'unsupported-browser',
      'unsupported-language',
      'device-or-policy',
      'not-configured',
      'consent-required',
    ]);
  });

  it('carries a code, an optional reason and the cause', () => {
    const cause = new Error('inner');
    const error = new AiError('unavailable', 'detail', { cause, reason: 'download-required' });
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('AiError');
    expect(error.code).toBe('unavailable');
    expect(error.reason).toBe('download-required');
    expect(error.cause).toBe(cause);
    expect(new AiError('network', 'x').reason).toBeUndefined();
  });

  it('gives the UI what it needs to translate any failure', () => {
    expect(aiErrorInfo(new AiError('unavailable', 'Model missing', { reason: 'download-required' }))).toEqual({
      code: 'unavailable',
      reason: 'download-required',
      detail: 'Model missing',
    });
    expect(aiErrorInfo(new AiError('auth', 'Authentication failed (401).'))).toEqual({
      code: 'auth',
      detail: 'Authentication failed (401).',
    });
    expect(aiErrorInfo(new TypeError('boom'))).toEqual({ code: 'unknown', detail: 'boom' });
    expect(aiErrorInfo('plain')).toEqual({ code: 'unknown', detail: 'plain' });
  });
});
