/**
 * The settings page (src/entrypoints/options/main.tsx) rendered with Preact into happy-dom, over the
 * fake browser storage. Messages come from the English catalogue (tests/setup.ts) unless a test swaps it.
 */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import en from '@@/public/_locales/en/messages.json';
import { CACHE_KEY_PREFIX } from '@/ai/cache';
import {
  OptionsApp,
  PRIVACY_POLICY_URL,
  THIRD_PARTY_NOTICES_PATH,
  SAVED_VISIBLE_MS,
  SAVE_DEBOUNCE_MS,
  SOURCE_CODE_URL,
  applyPageLanguage,
  csvAutoLabel,
  extensionVersion,
  remoteStep,
} from '@/entrypoints/options/main';
import { DEFAULT_SETTINGS, SETTINGS_KEY, type RemoteConfig, type Settings } from '@/core/settings';
import { loadSettings } from '@/core/storage';

const MISTRAL: RemoteConfig = {
  kind: 'openai-compatible',
  baseUrl: 'https://api.mistral.ai/v1',
  model: 'mistral-small-latest',
  apiKey: '',
};

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

/** Remote mode, configured and activated for its own origin and model. */
function activeRemote(remote: RemoteConfig = MISTRAL): Settings {
  return settings({
    aiMode: 'remote',
    remote,
    remoteConsent: { origin: new URL(remote.baseUrl).origin, model: remote.model, acceptedAt: '2026-11-01T10:00:00Z' },
  });
}

let container: HTMLElement;

beforeEach(() => {
  vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('en-GB');
  vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({
    manifest_version: 3,
    name: 'ZeRegLens',
    version: '0.1.2',
  });
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  void act(() => {
    render(null, container);
  });
  container.remove();
  vi.useRealTimers();
});

/**
 * Lets the fake storage, the effects and the renders they cause run to the end. Several act() rounds:
 * an effect flushed at the end of one round (the cache count) resolves in the next.
 */
async function settle(): Promise<void> {
  for (let round = 0; round < 4; round += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function mount(stored?: Settings, props: { dataCollection?: boolean } = {}): Promise<void> {
  if (stored) await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: stored });
  void act(() => {
    render(<OptionsApp dataCollection={props.dataCollection ?? false} />, container);
  });
  await settle();
}

function $(selector: string): HTMLElement {
  const element = container.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`No element for ${selector}`);
  return element;
}

function inputAt(selector: string): HTMLInputElement {
  const element = $(selector);
  if (!(element instanceof HTMLInputElement)) throw new Error(`${selector} is not an input`);
  return element;
}

function selectAt(selector: string): HTMLSelectElement {
  const element = $(selector);
  if (!(element instanceof HTMLSelectElement)) throw new Error(`${selector} is not a select`);
  return element;
}

function sectionByHeading(text: string): HTMLElement {
  const heading = [...container.querySelectorAll('h2')].find((h) => h.textContent === text);
  const section = heading?.closest('section');
  if (!section) throw new Error(`No section headed ${text}`);
  return section;
}

function statusOf(section: HTMLElement): HTMLElement {
  const status = section.querySelector<HTMLElement>('.section-status');
  if (!status) throw new Error('No section status');
  return status;
}

function type(input: HTMLInputElement, value: string): void {
  void act(() => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function choose(select: HTMLSelectElement, value: string): void {
  void act(() => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function click(element: HTMLElement): void {
  void act(() => {
    element.click();
  });
}

function radio(value: string): HTMLInputElement {
  return inputAt(`input[name="aiMode"][value="${value}"]`);
}

function buttonNamed(text: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll('button')].find((button) => button.textContent === text);
}

async function stored(): Promise<Settings> {
  return loadSettings();
}

describe('page language and title (#32 #86)', () => {
  it('tags <html> with the UI language and gives the tab a localized title', () => {
    vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('de-DE');
    applyPageLanguage();
    expect(document.documentElement.lang).toBe('de');
    expect(document.title).toBe(en.optionsPageTitle.message);
  });

  it('uses the page title as h1, not the store name', async () => {
    await mount();
    expect($('h1').textContent).toBe(en.optionsPageTitle.message);
    expect($('h1').textContent).not.toBe(en.extName.message);
  });
});

describe('every string comes from the locale files (#31 #53 #56)', () => {
  /** Text nodes of the page, trimmed, without the empty ones. */
  function texts(): string[] {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? '';
      if (text !== '') found.push(text);
    }
    return found;
  }

  it.each([
    ['local mode', settings()],
    ['remote, not set up', settings({ aiMode: 'remote' })],
    ['remote, Anthropic, not set up', settings({ aiMode: 'remote', remote: { ...MISTRAL, kind: 'anthropic' } })],
    [
      'remote, to activate over http',
      settings({ aiMode: 'remote', remote: { ...MISTRAL, baseUrl: 'http://llm.corp:8080' } }),
    ],
    ['remote, active, with a key', activeRemote({ ...MISTRAL, apiKey: 'sk-test' })],
  ])('%s: no hard-coded text', async (_, state) => {
    vi.spyOn(fakeBrowser.i18n, 'getMessage').mockImplementation((key: string) => `<${key}>`);
    await fakeBrowser.storage.local.set({ [`${CACHE_KEY_PREFIX}0123`]: { bullets: [] } });
    await mount(state);
    const found = texts();
    expect(found.length).toBeGreaterThan(20);
    // "Anthropic" is a product name, the same in every language.
    for (const text of found) expect(text, text).toMatch(/^<[A-Za-z]+>$|^Anthropic$/);
  });
});

describe('AI mode (#75 #88, D4)', () => {
  it('groups the three modes in a fieldset whose legend names the group', async () => {
    await mount();
    const fieldset = $('fieldset');
    expect(fieldset.querySelector('legend')?.textContent).toBe(en.optionsAiTitle.message);
    const radios = [...fieldset.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(radios.map((r) => r.value)).toEqual(['local', 'remote', 'off']);
    for (const input of radios) {
      const label = document.getElementById(input.getAttribute('aria-labelledby') ?? '');
      const description = document.getElementById(input.getAttribute('aria-describedby') ?? '');
      expect(label?.textContent).toBeTruthy();
      expect(description?.textContent).toBeTruthy();
    }
    expect(radio('local').checked).toBe(true);
  });

  it('leaving remote clears the activation, so coming back shows the warning again', async () => {
    await mount(activeRemote());
    expect(container.textContent).toContain('Remote AI active for https://api.mistral.ai');
    expect(buttonNamed(en.remoteConsentButton.message)).toBeUndefined();

    click(radio('local'));
    await settle();
    expect((await stored()).aiMode).toBe('local');
    expect((await stored()).remoteConsent).toBeNull();
    expect((await stored()).remote).toEqual(MISTRAL);

    click(radio('remote'));
    await settle();
    expect(container.querySelector('.warning-box')).not.toBeNull();
    expect(buttonNamed(en.remoteConsentButton.message)).toBeDefined();
  });

  it('turning AI off also ends the activation', async () => {
    await mount(activeRemote());
    click(radio('off'));
    await settle();
    expect(await stored()).toMatchObject({ aiMode: 'off', remoteConsent: null });
  });
});

describe('remote endpoint', () => {
  it('activates for the shown origin and model, then moves the focus to the result', async () => {
    await mount(settings({ aiMode: 'remote', remote: MISTRAL }));
    const warning = $('.warning-box');
    expect(warning.textContent).toContain('https://api.mistral.ai');
    expect(warning.textContent).toContain('mistral-small-latest');
    click(buttonNamed(en.remoteConsentButton.message)!);
    await settle();
    expect((await stored()).remoteConsent).toMatchObject({
      origin: 'https://api.mistral.ai',
      model: 'mistral-small-latest',
    });
    const line = $('.status.success');
    expect(line.textContent).toContain('Remote AI active for https://api.mistral.ai');
    expect(document.activeElement).toBe(line);
  });

  it.each([
    ['http://llm.corp.example:8080/v1', true],
    ['http://10.0.0.12:8000', true],
    ['http://127.0.0.1:11434', false],
    ['http://localhost:11434', false],
    ['https://api.mistral.ai/v1', false],
  ])('%s: unencrypted-connection warning %s (#87, D9)', async (baseUrl, warned) => {
    await mount(settings({ aiMode: 'remote', remote: { ...MISTRAL, baseUrl } }));
    const box = $('.warning-box');
    expect(box.textContent.includes(en.remoteHttpWarning.message)).toBe(warned);
  });

  it('keeps the http warning in view once activated', async () => {
    await mount(activeRemote({ ...MISTRAL, baseUrl: 'http://llm.corp.example:8080/v1' }));
    expect(container.textContent).toContain(en.remoteHttpWarning.message);
  });

  it('asks for the key with the Anthropic format', async () => {
    await mount(settings({ aiMode: 'remote', remote: { ...MISTRAL, kind: 'anthropic' } }));
    expect($('label[for="remote-api-key"]').textContent).toBe(en.optionsApiKey.message);
    expect(container.textContent).toContain(en.optionsRemoteIncompleteAnthropic.message);
    expect(container.querySelector('.warning-box')).toBeNull();
  });

  it('flags a URL that is not http or https once the field loses the focus', async () => {
    await mount(settings({ aiMode: 'remote' }));
    const url = inputAt('#remote-base-url');
    void act(() => {
      url.focus();
    });
    type(url, 'localhost:11434');
    expect(url.getAttribute('aria-invalid')).toBe('false');
    void act(() => {
      url.blur();
    });
    expect(url.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(url.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      en.optionsBaseUrlInvalid.message,
    );
  });

  it('Forget API key erases the key and the activation (#88, D4)', async () => {
    await mount(activeRemote({ ...MISTRAL, apiKey: 'sk-test' }));
    const remote = sectionByHeading(en.optionsRemoteTitle.message);
    click(buttonNamed(en.optionsForgetApiKey.message)!);
    await settle();
    expect((await stored()).remote.apiKey).toBe('');
    expect((await stored()).remoteConsent).toBeNull();
    expect(buttonNamed(en.optionsForgetApiKey.message)).toBeUndefined();
    expect(document.activeElement).toBe($('#remote-api-key'));
    expect(statusOf(remote).textContent).toBe(en.optionsApiKeyForgotten.message);
    // Without a key, this OpenAI-compatible endpoint is still set up: it needs a new activation.
    expect(buttonNamed(en.remoteConsentButton.message)).toBeDefined();
  });

  it('shows no Forget button while there is no key', async () => {
    await mount(activeRemote());
    expect(buttonNamed(en.optionsForgetApiKey.message)).toBeUndefined();
  });
});

describe('saving (#34)', () => {
  it('debounces typing in the remote fields: one write, then "Saved" next to that section', async () => {
    await mount(settings({ aiMode: 'remote' }));
    vi.useFakeTimers();
    const set = vi.spyOn(fakeBrowser.storage.local, 'set');
    const url = inputAt('#remote-base-url');
    for (const value of ['h', 'ht', 'http', 'https://api.mistral.ai/v1']) type(url, value);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS - 1);
    });
    expect(set).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(set).toHaveBeenCalledTimes(1);
    expect((await stored()).remote.baseUrl).toBe('https://api.mistral.ai/v1');
    expect(url.value).toBe('https://api.mistral.ai/v1');

    const remote = sectionByHeading(en.optionsRemoteTitle.message);
    const prefs = sectionByHeading(en.optionsPrefsTitle.message);
    expect(statusOf(remote).textContent).toBe(en.optionsSaved.message);
    expect(statusOf(remote).getAttribute('role')).toBe('status');
    expect(statusOf(prefs).textContent).toBe('');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SAVED_VISIBLE_MS);
    });
    expect(statusOf(remote).textContent).toBe('');
  });

  it('keeps "Saved" for the full delay after the last of several quick changes', async () => {
    await mount();
    vi.useFakeTimers();
    const csv = selectAt('#pref-csv-sep');
    const prefs = sectionByHeading(en.optionsPrefsTitle.message);
    choose(csv, ';');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SAVED_VISIBLE_MS - 500);
    });
    choose(csv, ',');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SAVED_VISIBLE_MS - 100);
    });
    // The first timeout was cleared: the second change keeps the status up.
    expect(statusOf(prefs).textContent).toBe(en.optionsSaved.message);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(statusOf(prefs).textContent).toBe('');
  });

  it('a change made elsewhere does not undo what is being typed, and is kept', async () => {
    await mount(settings({ aiMode: 'remote', remote: { ...MISTRAL, model: '' } }));
    vi.useFakeTimers();
    const model = inputAt('#remote-model');
    type(model, 'mis');
    // The panel turns page links off meanwhile.
    await act(async () => {
      await fakeBrowser.storage.local.set({
        [SETTINGS_KEY]: { ...(await stored()), pageLinks: false },
      });
    });
    expect(model.value).toBe('mis');
    expect(inputAt('#pref-page-links').checked).toBe(false);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SAVE_DEBOUNCE_MS);
    });
    expect(await stored()).toMatchObject({ pageLinks: false, remote: { model: 'mis' } });
  });

  it('writes a pending change before another section saves', async () => {
    await mount(settings({ aiMode: 'remote' }));
    vi.useFakeTimers();
    type(inputAt('#remote-model'), 'mistral-small-latest');
    choose(selectAt('#pref-summary-lang'), 'fr');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(await stored()).toMatchObject({ summaryLanguage: 'fr', remote: { model: 'mistral-small-latest' } });
  });

  it('writes a pending change when the page is hidden', async () => {
    await mount(settings({ aiMode: 'remote' }));
    vi.useFakeTimers();
    type(inputAt('#remote-model'), 'mistral-large-latest');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect((await stored()).remote.model).toBe('mistral-large-latest');
  });
});

describe('preferences', () => {
  it('saves the summary language, the CSV separator and page links (#10)', async () => {
    await mount();
    choose(selectAt('#pref-summary-lang'), 'de');
    choose(selectAt('#pref-csv-sep'), ';');
    click(inputAt('#pref-page-links'));
    await settle();
    expect(await stored()).toMatchObject({ summaryLanguage: 'de', csvSeparator: ';', pageLinks: false });
  });

  it('names the languages through the locale files', async () => {
    await mount();
    const options = [...selectAt('#pref-summary-lang').options].map((o) => o.textContent);
    expect(options).toEqual([
      en.optionsLangAuto.message,
      en.optionsLangEn.message,
      en.optionsLangFr.message,
      en.optionsLangDe.message,
    ]);
  });

  it.each([
    ['en', 'Automatic (comma)'],
    ['fr', 'Automatic (semicolon)'],
    ['de', 'Automatic (semicolon)'],
  ])('labels the automatic CSV separator as the exports use it for %s', (language, label) => {
    expect(csvAutoLabel(language)).toBe(label);
  });

  it('follows the UI language for the automatic CSV separator', async () => {
    vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('fr-FR');
    await mount();
    expect(selectAt('#pref-csv-sep').options[0]?.textContent).toBe('Automatic (semicolon)');
  });
});

describe('summary cache (#54)', () => {
  async function seed(count: number): Promise<void> {
    const entries: Record<string, unknown> = {};
    for (let index = 0; index < count; index += 1) entries[`${CACHE_KEY_PREFIX}${String(index)}`] = { bullets: [] };
    await fakeBrowser.storage.local.set(entries);
  }

  it('shows the count after clearing, keeps the focus on the button and says it is done', async () => {
    await seed(3);
    await mount();
    expect($('.cache-count').textContent).toBe('Summaries cached locally: 3');
    const button = buttonNamed(en.optionsCacheClear.message)!;
    expect(button.getAttribute('aria-disabled')).toBe('false');
    void act(() => {
      button.focus();
    });
    click(button);
    await settle();
    expect($('.cache-count').textContent).toBe('Summaries cached locally: 0');
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(button);
    expect(statusOf(sectionByHeading(en.optionsCacheTitle.message)).textContent).toBe(en.optionsCacheCleared.message);
  });

  it('does nothing when the cache is empty', async () => {
    await mount();
    const remove = vi.spyOn(fakeBrowser.storage.local, 'remove');
    click(buttonNamed(en.optionsCacheClear.message)!);
    await settle();
    expect(remove).not.toHaveBeenCalled();
  });

  it('follows summaries added while the page is open', async () => {
    await mount();
    expect($('.cache-count').textContent).toBe('Summaries cached locally: 0');
    await act(async () => {
      await seed(2);
    });
    await settle();
    expect($('.cache-count').textContent).toBe('Summaries cached locally: 2');
  });
});

describe('About (#78)', () => {
  it('links the source code and the privacy policy in a new tab, and shows the version', async () => {
    await mount();
    const about = sectionByHeading(en.optionsAboutTitle.message);
    const links = [...about.querySelectorAll('a')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      [en.optionsAboutSource.message, SOURCE_CODE_URL],
      [en.panelPrivacyLink.message, PRIVACY_POLICY_URL],
      [en.optionsAboutThirdParty.message, THIRD_PARTY_NOTICES_PATH],
    ]);
    for (const link of links) {
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
    }
    expect(about.textContent).toContain('Version 0.1.2');
    // The existing texts stay.
    expect(about.textContent).toContain(en.optionsAboutDescription.message);
    expect(about.textContent).toContain(en.optionsAboutOpenSource.message);
  });

  it('leaves the version out when the manifest cannot be read', () => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockImplementation(() => {
      throw new Error('no manifest');
    });
    expect(extensionVersion()).toBeNull();
  });
});

describe('Firefox website content permission (#13 #24 #27, D5)', () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => {
      resolve = done;
    });
    return { promise, resolve };
  }

  beforeEach(() => {
    vi.spyOn(fakeBrowser.permissions, 'getAll').mockResolvedValue({
      origins: [],
      permissions: [],
      data_collection: [],
    } as never);
  });

  it('requests the permission synchronously in the click, and activates only when granted', async () => {
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
    const answer = deferred<boolean>();
    const request = vi.spyOn(fakeBrowser.permissions, 'request').mockReturnValue(answer.promise as never);
    await mount(settings({ aiMode: 'remote', remote: MISTRAL }), { dataCollection: true });
    expect(container.textContent).toContain(en.optionsFirefoxPermissionNote.message);

    $('.btn-primary').click();
    // Nothing awaited before the request: it is already made when click() returns.
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith({ data_collection: ['websiteContent'] });
    expect((await stored()).remoteConsent).toBeNull();

    await act(async () => {
      answer.resolve(true);
      await answer.promise;
    });
    await settle();
    expect((await stored()).remoteConsent).toMatchObject({ origin: 'https://api.mistral.ai' });
    expect(container.textContent).toContain('Remote AI active for https://api.mistral.ai');
  });

  it('stores nothing and says why when Firefox does not grant it', async () => {
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
    vi.spyOn(fakeBrowser.permissions, 'request').mockResolvedValue(false as never);
    await mount(settings({ aiMode: 'remote', remote: MISTRAL }), { dataCollection: true });
    const alert = $('[role="alert"]');
    expect(alert.textContent).toBe('');
    click($('.btn-primary'));
    await settle();
    expect((await stored()).remoteConsent).toBeNull();
    expect(alert.textContent).toBe(en.optionsFirefoxPermissionRefused.message);
    expect(buttonNamed(en.remoteConsentButton.message)).toBeDefined();
  });

  it('asks again when the permission was removed after the activation', async () => {
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
    await mount(activeRemote(), { dataCollection: true });
    expect(container.textContent).toContain(en.optionsFirefoxPermissionMissing.message);
    expect(buttonNamed(en.remoteConsentButton.message)).toBeDefined();
  });

  it('shows an activation as active while the permission is granted', async () => {
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(true as never);
    await mount(activeRemote(), { dataCollection: true });
    expect(container.textContent).toContain('Remote AI active for https://api.mistral.ai');
  });

  it.each([
    [
      'the API key',
      () => {
        type(inputAt('#remote-api-key'), 'sk-new');
      },
    ],
    [
      'the provider type',
      () => {
        choose(selectAt('#remote-kind'), 'anthropic');
      },
    ],
  ] as const)('stores no activation when %s changes while Firefox is asking', async (_field, edit) => {
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
    const answer = deferred<boolean>();
    vi.spyOn(fakeBrowser.permissions, 'request').mockReturnValue(answer.promise as never);
    await mount(settings({ aiMode: 'remote', remote: { ...MISTRAL, apiKey: 'sk-old' } }), { dataCollection: true });

    click($('.btn-primary'));
    edit();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, SAVE_DEBOUNCE_MS + 50));
    });
    await act(async () => {
      answer.resolve(true);
      await answer.promise;
    });
    await settle();
    expect((await stored()).remoteConsent).toBeNull();
    expect(buttonNamed(en.remoteConsentButton.message)).toBeDefined();
  });

  it('stores the activation when Firefox answers late and nothing was edited meanwhile', async () => {
    vi.spyOn(fakeBrowser.permissions, 'contains').mockResolvedValue(false as never);
    const answer = deferred<boolean>();
    vi.spyOn(fakeBrowser.permissions, 'request').mockReturnValue(answer.promise as never);
    await mount(settings({ aiMode: 'remote', remote: { ...MISTRAL, apiKey: 'sk-old' } }), { dataCollection: true });
    click($('.btn-primary'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, SAVE_DEBOUNCE_MS + 50));
    });
    await act(async () => {
      answer.resolve(true);
      await answer.promise;
    });
    await settle();
    expect((await stored()).remoteConsent).toMatchObject({ origin: 'https://api.mistral.ai', model: MISTRAL.model });
  });

  it('never asks for it outside the Firefox build', async () => {
    const request = vi.spyOn(fakeBrowser.permissions, 'request');
    await mount(settings({ aiMode: 'remote', remote: MISTRAL }), { dataCollection: false });
    expect(container.textContent).not.toContain(en.optionsFirefoxPermissionNote.message);
    click($('.btn-primary'));
    await settle();
    expect(request).not.toHaveBeenCalled();
    expect((await stored()).remoteConsent).not.toBeNull();
  });
});

describe('landmarks', () => {
  it('names every section, the AI provider one included', async () => {
    await mount();
    for (const section of container.querySelectorAll('section')) {
      const id = section.getAttribute('aria-labelledby');
      expect(id, section.outerHTML.slice(0, 80)).toBeTruthy();
      expect(container.querySelector(`#${id ?? ''}`)?.tagName).toBe('H2');
    }
    expect(sectionByHeading(en.optionsAiTitle.message).getAttribute('aria-labelledby')).toBe('opt-ai-title');
  });
});

describe('remoteStep', () => {
  it('needs a valid URL and a model before anything else', () => {
    expect(remoteStep(settings({ aiMode: 'remote' }), null)).toEqual({ step: 'incomplete' });
    expect(remoteStep(settings({ remote: { ...MISTRAL, baseUrl: 'ftp://x' } }), null)).toEqual({ step: 'incomplete' });
  });

  it('asks for an activation that matches the origin and the model', () => {
    const changedModel = { ...activeRemote(), remote: { ...MISTRAL, model: 'mistral-large-latest' } };
    expect(remoteStep(changedModel, null)).toEqual({
      step: 'activate',
      origin: 'https://api.mistral.ai',
      permissionMissing: false,
    });
    expect(remoteStep(activeRemote(), null)).toEqual({ step: 'active', origin: 'https://api.mistral.ai' });
  });

  it('treats an activation without the Firefox permission as one to renew', () => {
    expect(remoteStep(activeRemote(), false)).toEqual({
      step: 'activate',
      origin: 'https://api.mistral.ai',
      permissionMissing: true,
    });
    expect(remoteStep(activeRemote(), true).step).toBe('active');
  });
});
