import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createAi,
  currentAvailability,
  effectiveOutputLanguage,
  outputLanguageFromDocument,
  prepareCurrent,
  summaryLanguages,
} from '@/ai/index';
import { DEFAULT_SETTINGS } from '@/core/settings';
import type { Settings } from '@/core/settings';
import { stubSummarizer } from './fake-ai';

afterEach(() => {
  vi.unstubAllGlobals();
});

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

describe('effectiveOutputLanguage', () => {
  it('follows the document for auto, as the summary request does', () => {
    const auto = { summaryLanguage: 'auto' } as const;
    expect(effectiveOutputLanguage(auto, 'fr')).toBe('fr');
    expect(effectiveOutputLanguage(auto, 'fr-LU')).toBe('fr');
    expect(effectiveOutputLanguage(auto, 'de-DE')).toBe('de');
    expect(effectiveOutputLanguage(auto, 'DE')).toBe('de');
    expect(effectiveOutputLanguage(auto, 'en')).toBe('en');
    expect(effectiveOutputLanguage(auto, 'nl')).toBe('en');
    expect(effectiveOutputLanguage(auto, '')).toBe('en');
    expect(effectiveOutputLanguage(auto)).toBe('en');
  });

  it('keeps an explicit language, German included', () => {
    for (const language of ['en', 'fr', 'de'] as const) {
      expect(effectiveOutputLanguage({ summaryLanguage: language }, 'nl')).toBe(language);
      expect(effectiveOutputLanguage({ summaryLanguage: language })).toBe(language);
    }
  });

  it('reads a base language only', () => {
    expect(outputLanguageFromDocument(' fr_BE ')).toBe('fr');
    expect(outputLanguageFromDocument('french')).toBe('en');
    expect(outputLanguageFromDocument('lb')).toBe('en');
  });

  it('gives the pair that availability, prepare and summarize must share', () => {
    expect(summaryLanguages({ summaryLanguage: 'auto' }, 'fr-LU')).toEqual({
      outputLanguage: 'fr',
      inputLanguage: 'fr-LU',
    });
    expect(summaryLanguages({ summaryLanguage: 'en' }, 'de')).toEqual({ outputLanguage: 'en', inputLanguage: 'de' });
    expect(summaryLanguages({ summaryLanguage: 'de' })).toEqual({ outputLanguage: 'de', inputLanguage: 'de' });
    expect(summaryLanguages({ summaryLanguage: 'auto' }, '')).toEqual({ outputLanguage: 'en', inputLanguage: '' });
  });
});

describe('currentAvailability: same language pair as the summary', () => {
  const settings = (summaryLanguage: Settings['summaryLanguage']): Settings => ({
    ...DEFAULT_SETTINGS,
    summaryLanguage,
  });

  it('checks a French document in auto mode with French output and French input', async () => {
    const fake = stubSummarizer(() => 'available');
    const ai = createAi(settings('auto'));
    expect(await currentAvailability(ai, settings('auto'), 'fr')).toEqual({ status: 'available' });
    expect(fake.availability).toHaveBeenCalledWith(
      expect.objectContaining({ outputLanguage: 'fr', expectedInputLanguages: ['fr'] }),
    );
    ai.dispose();
  });

  it('checks German output when German is chosen, instead of English', async () => {
    const fake = stubSummarizer(() => 'available');
    const ai = createAi(settings('de'));
    await currentAvailability(ai, settings('de'), 'en');
    expect(fake.availability).toHaveBeenCalledWith(
      expect.objectContaining({ outputLanguage: 'de', expectedInputLanguages: ['en', 'de'] }),
    );
    expect(fake.availability).not.toHaveBeenCalledWith(expect.objectContaining({ outputLanguage: 'en' }));
    ai.dispose();
  });

  it.each([
    ['auto with a French document', 'auto', 'fr'],
    ['auto with a German document', 'auto', 'de'],
    ['German output', 'de', 'en'],
  ] as const)('reports the refused language for %s, when English output works', async (_case, language, document) => {
    stubSummarizer((options) => (options.outputLanguage === 'en' ? 'available' : 'unavailable'));
    const ai = createAi(settings(language));
    expect(await currentAvailability(ai, settings(language), document)).toMatchObject({
      status: 'unavailable',
      reason: 'unsupported-language',
    });
    ai.dispose();
  });

  it('keeps the old call working: without a document, auto is checked as English', async () => {
    const fake = stubSummarizer(() => 'downloadable');
    const ai = createAi(settings('auto'));
    expect(await currentAvailability(ai, settings('auto'))).toEqual({ status: 'downloadable' });
    expect(fake.availability).toHaveBeenCalledWith(
      expect.objectContaining({ outputLanguage: 'en', expectedInputLanguages: ['en'] }),
    );
    ai.dispose();
  });

  it('asks the remote provider in remote mode, and never the local model', async () => {
    const fake = stubSummarizer(() => 'available');
    const remote: Settings = { ...DEFAULT_SETTINGS, aiMode: 'remote' };
    const ai = createAi(remote, { remote: { checkDataCollection: false } });
    expect(await currentAvailability(ai, remote, 'fr')).toEqual({ status: 'unavailable', reason: 'not-configured' });
    expect(fake.availability).not.toHaveBeenCalled();
    ai.dispose();
  });
});

describe('prepareCurrent', () => {
  it('starts the download synchronously, inside the click, with the plan availability found', async () => {
    // This device refuses a declared French input but accepts the model trying without it.
    const fake = stubSummarizer((options) => (options.expectedInputLanguages ? 'unavailable' : 'downloadable'));
    const s: Settings = { ...DEFAULT_SETTINGS, summaryLanguage: 'auto' };
    const ai = createAi(s);
    expect(await currentAvailability(ai, s, 'fr-LU')).toEqual({ status: 'downloadable' });

    const progress: number[] = [];
    const pending = prepareCurrent(ai, s, 'fr-LU', (fraction) => progress.push(fraction));
    // Nothing awaited before create(): the user activation of the click is still there.
    expect(fake.create).toHaveBeenCalledTimes(1);
    const options = fake.create.mock.calls[0]?.[0];
    expect(options).toMatchObject({ outputLanguage: 'fr' });
    expect(options).not.toHaveProperty('expectedInputLanguages');

    fake.progress(0.5);
    await pending;
    expect(progress).toEqual([0.5, 1]);
    ai.dispose();
  });

  it('does nothing for the remote provider or when AI is off', async () => {
    const fake = stubSummarizer(() => 'downloadable');
    for (const aiMode of ['remote', 'off'] as const) {
      const s: Settings = { ...DEFAULT_SETTINGS, aiMode };
      const ai = createAi(s);
      await expect(prepareCurrent(ai, s, 'fr')).resolves.toBeUndefined();
      ai.dispose();
    }
    expect(fake.create).not.toHaveBeenCalled();
  });
});
