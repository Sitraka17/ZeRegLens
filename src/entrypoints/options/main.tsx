/**
 * Settings page (options_ui). Every user-facing string goes through t() and public/_locales (en, fr, de).
 *
 * Saving: each change is written to storage.local at once, except typing in the remote endpoint fields,
 * which is debounced (SAVE_DEBOUNCE_MS) so that one edit gives one write and one "Saved". The page keeps
 * its own copy of the settings: a storage change made elsewhere (the panel, another settings tab) is
 * merged under the changes this page has not finished writing, so it never undoes what is being typed.
 */
import { render } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { browser } from 'wxt/browser';
import { CACHE_KEY_PREFIX, clearSummaryCache, summaryCacheCount } from '@/ai/cache';
import {
  DATA_COLLECTION_BUILD,
  hasWebsiteContentPermission,
  requestWebsiteContentPermission,
} from '@/ai/data-collection';
import { defaultCsvSeparator } from '@/core/export';
import type { AiMode, RemoteConfig, RemoteConsent, RemoteKind, Settings } from '@/core/settings';
import {
  aiModePatch,
  forgetApiKeyPatch,
  remoteIsAuthorized,
  remoteIsConfigured,
  remoteNeedsHttpWarning,
  remoteOrigin,
} from '@/core/settings';
import { loadSettings, saveSettings, watchStorage } from '@/core/storage';
import { t, uiLanguage, type MessageKey } from '@/i18n';
import './options.css';

export const SOURCE_CODE_URL = 'https://github.com/Sitraka17/ZeRegLens';
export const PRIVACY_POLICY_URL = 'https://github.com/Sitraka17/ZeRegLens/blob/main/docs/PRIVACY.md';
/** Packaged with the extension (public/): the licenses of pdf.js and the other bundled software. */
export const THIRD_PARTY_NOTICES_PATH = '/THIRD-PARTY-NOTICES.txt';

/** Quiet time after the last keystroke in a remote field before the change is written. */
export const SAVE_DEBOUNCE_MS = 500;
/** How long "Saved" stays next to the section that changed. */
export const SAVED_VISIBLE_MS = 2000;

export type SectionId = 'ai' | 'remote' | 'prefs' | 'cache';

export interface Notice {
  section: SectionId;
  text: string;
  tone: 'success' | 'error';
}

interface SaveOptions {
  /** Wait for SAVE_DEBOUNCE_MS without further change before writing (text fields). */
  debounce?: boolean;
  /** Text of the status shown once written. Default: t('optionsSaved'). */
  notice?: string;
}

type Save = (section: SectionId, patch: Partial<Settings>, options?: SaveOptions) => void;

/** The UI language on <html> and a localized tab title, before the first render. */
export function applyPageLanguage(): void {
  document.documentElement.lang = uiLanguage();
  document.title = t('optionsPageTitle');
}

/** Version of the installed extension, or null when the manifest cannot be read. */
export function extensionVersion(): string | null {
  try {
    const version = browser.runtime.getManifest().version;
    return version === '' ? null : version;
  } catch {
    return null;
  }
}

/** Label of the automatic CSV separator: the one the exports use for the UI language (defaultCsvSeparator). */
export function csvAutoLabel(language: string = uiLanguage()): string {
  const name = defaultCsvSeparator(language) === ';' ? t('optionsCsvNameSemicolon') : t('optionsCsvNameComma');
  return t('optionsCsvAuto', name);
}

/** Where the remote endpoint stands, for the activation part of the remote section. */
export type RemoteStep =
  | { step: 'incomplete' }
  | { step: 'activate'; origin: string; permissionMissing: boolean }
  | { step: 'active'; origin: string };

/**
 * `websiteContent`: the Firefox website content permission, null when unknown or not applicable.
 * On Firefox an activation without that permission sends nothing (src/ai/remote.ts), so it is shown as
 * one to renew, not as active.
 */
export function remoteStep(settings: Settings, websiteContent: boolean | null): RemoteStep {
  const origin = remoteOrigin(settings.remote);
  if (origin === null || !remoteIsConfigured(settings.remote)) return { step: 'incomplete' };
  const activated = remoteIsAuthorized(settings);
  if (activated && websiteContent !== false) return { step: 'active', origin };
  return { step: 'activate', origin, permissionMissing: activated && websiteContent === false };
}

// Settings store

interface PendingWrite {
  patch: Partial<Settings>;
  section: SectionId;
  text: string | undefined;
}

function useSettingsStore() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  /** Latest settings shown on the page, ahead of storage while a write is pending. */
  const current = useRef<Settings | null>(null);
  /** Change waiting for its debounce delay. */
  const pending = useRef<PendingWrite | null>(null);
  /** Changes handed to storage and not yet confirmed. */
  const inflight = useRef<Partial<Settings>>({});
  const inflightCount = useRef(0);
  /** Writes run one after the other: each reads the stored settings, then writes them with its change. */
  const queue = useRef<Promise<void>>(Promise.resolve());
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const mounted = useRef(false);

  const show = useCallback((next: Notice) => {
    clearTimeout(noticeTimer.current);
    noticeTimer.current = undefined;
    setNotice(next);
    if (next.tone === 'success') {
      noticeTimer.current = setTimeout(() => {
        noticeTimer.current = undefined;
        setNotice(null);
      }, SAVED_VISIBLE_MS);
    }
  }, []);

  const write = useCallback(
    ({ patch, section, text }: PendingWrite) => {
      inflight.current = { ...inflight.current, ...patch };
      inflightCount.current += 1;
      queue.current = queue.current
        .then(async () => {
          // A fresh read keeps what another context changed meanwhile (the panel saves pageLinks).
          const stored = await loadSettings();
          await saveSettings({ ...stored, ...patch });
        })
        .then(
          () => {
            if (mounted.current) show({ section, text: text ?? t('optionsSaved'), tone: 'success' });
          },
          () => {
            if (mounted.current) show({ section, text: t('optionsSaveFailed'), tone: 'error' });
          },
        )
        .finally(() => {
          inflightCount.current -= 1;
          if (inflightCount.current === 0) inflight.current = {};
        });
    },
    [show],
  );

  const flush = useCallback(() => {
    clearTimeout(debounceTimer.current);
    debounceTimer.current = undefined;
    const job = pending.current;
    pending.current = null;
    if (job) write(job);
  }, [write]);

  const save = useCallback<Save>(
    (section, patch, options = {}) => {
      const base = current.current;
      if (!base) return;
      // One write per section, so that "Saved" appears next to the section that changed.
      if (pending.current && pending.current.section !== section) flush();
      const next = { ...base, ...patch };
      current.current = next;
      setSettings(next);
      pending.current = { patch: { ...pending.current?.patch, ...patch }, section, text: options.notice };
      clearTimeout(debounceTimer.current);
      debounceTimer.current = undefined;
      if (options.debounce) debounceTimer.current = setTimeout(flush, SAVE_DEBOUNCE_MS);
      else flush();
    },
    [flush],
  );

  useEffect(() => {
    mounted.current = true;
    void loadSettings().then((loaded) => {
      if (!mounted.current || current.current) return;
      current.current = loaded;
      setSettings(loaded);
    });
    const unwatch = watchStorage((change) => {
      if (!change.settings) return;
      const next = { ...change.settings, ...inflight.current, ...pending.current?.patch };
      current.current = next;
      setSettings(next);
    });
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    // The tab is closing: no time for the read-then-write of the queue. Write what the page shows.
    const onPageHide = () => {
      const latest = current.current;
      if (!pending.current || !latest) return;
      clearTimeout(debounceTimer.current);
      debounceTimer.current = undefined;
      pending.current = null;
      void saveSettings(latest).catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      flush();
      mounted.current = false;
      unwatch();
      clearTimeout(noticeTimer.current);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flush]);

  return { settings, notice, save, show };
}

// Page

export function OptionsApp({ dataCollection = DATA_COLLECTION_BUILD }: { dataCollection?: boolean } = {}) {
  const { settings, notice, save, show } = useSettingsStore();
  if (!settings) return null;
  return (
    <main>
      <h1>{t('optionsPageTitle')}</h1>
      <AiModeSection settings={settings} onSave={save} notice={notice} />
      {settings.aiMode === 'remote' && (
        <RemoteSection settings={settings} onSave={save} notice={notice} dataCollection={dataCollection} />
      )}
      <PreferencesSection settings={settings} onSave={save} notice={notice} />
      <CacheSection notice={notice} onCleared={show} />
      <AboutSection />
    </main>
  );
}

/**
 * Status next to a section heading. Always mounted, so that screen readers announce its text when it
 * changes (a live region mounted together with its message is often not announced).
 */
function SectionStatus({ section, notice }: { section: SectionId; notice: Notice | null }) {
  const own = notice?.section === section ? notice : null;
  return (
    <p class="section-status" role="status" aria-atomic="true" data-tone={own?.tone}>
      {own?.text ?? ''}
    </p>
  );
}

interface SectionProps {
  settings: Settings;
  onSave: Save;
  notice: Notice | null;
}

function AiModeSection({ settings, onSave, notice }: SectionProps) {
  const modes: { value: AiMode; label: MessageKey; desc: MessageKey }[] = [
    { value: 'local', label: 'aiLocal', desc: 'optionsAiLocalDesc' },
    { value: 'remote', label: 'aiRemote', desc: 'optionsAiRemoteDesc' },
    { value: 'off', label: 'aiOff', desc: 'optionsAiOffDesc' },
  ];

  return (
    <section class="section" aria-labelledby="opt-ai-title">
      <fieldset class="section-fieldset">
        <legend class="section-legend">
          <h2 id="opt-ai-title">{t('optionsAiTitle')}</h2>
        </legend>
        <SectionStatus section="ai" notice={notice} />
        <div class="radio-group">
          {modes.map((mode) => (
            <label key={mode.value} class="radio-option" data-selected={settings.aiMode === mode.value}>
              <input
                type="radio"
                name="aiMode"
                value={mode.value}
                checked={settings.aiMode === mode.value}
                aria-labelledby={`opt-ai-${mode.value}-label`}
                aria-describedby={`opt-ai-${mode.value}-desc`}
                onChange={() => {
                  // Leaving remote ends the activation (D4): coming back shows the warning again.
                  onSave('ai', aiModePatch(mode.value));
                }}
              />
              <span class="radio-text">
                <span id={`opt-ai-${mode.value}-label`} class="radio-label">
                  {t(mode.label)}
                </span>
                <span id={`opt-ai-${mode.value}-desc`} class="radio-desc">
                  {t(mode.desc)}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

/** Same destination and credentials: what an activation stands for (see PRIVACY.md, "The activation ends..."). */
function sameDestination(a: RemoteConfig, b: RemoteConfig): boolean {
  return (
    a.kind === b.kind &&
    remoteOrigin(a) === remoteOrigin(b) &&
    a.model === b.model &&
    a.apiKey.trim() === b.apiKey.trim()
  );
}

/** Firefox website content permission, kept up to date while the section is open. Null: not checked (yet). */
function useWebsiteContentPermission(enabled: boolean): [boolean | null, (granted: boolean) => void] {
  const [granted, setGranted] = useState<boolean | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const check = () => {
      void hasWebsiteContentPermission().then((value) => {
        if (active) setGranted(value);
      });
    };
    check();
    // The user can grant or remove it in about:addons while this page is open.
    const removers: (() => void)[] = [];
    for (const event of [browser.permissions.onAdded, browser.permissions.onRemoved]) {
      try {
        event.addListener(check);
        removers.push(() => {
          event.removeListener(check);
        });
      } catch {
        // No permission events here: the check on visibility below still catches up.
      }
    }
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      for (const remove of removers) remove();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled]);
  return [granted, setGranted];
}

function RemoteSection({ settings, onSave, notice, dataCollection }: SectionProps & { dataCollection: boolean }) {
  const remote = settings.remote;
  const [websiteContent, setWebsiteContent] = useWebsiteContentPermission(dataCollection);
  const [refused, setRefused] = useState(false);
  const [urlFocused, setUrlFocused] = useState(false);
  const keyInput = useRef<HTMLInputElement>(null);
  const activeLine = useRef<HTMLParagraphElement>(null);
  const focusActiveLine = useRef(false);
  /** False once the user left the remote mode: a late Firefox answer must not store an activation then. */
  const shown = useRef(true);
  /** The remote fields as they are now, for a Firefox answer that comes after an edit. */
  const latestRemote = useRef(remote);
  latestRemote.current = remote;

  const view = remoteStep(settings, dataCollection ? websiteContent : null);
  const urlInvalid = remote.baseUrl.trim() !== '' && remoteOrigin(remote) === null;
  const httpWarning = view.step !== 'incomplete' && remoteNeedsHttpWarning(view.origin);

  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);

  useEffect(() => {
    if (view.step === 'active' && focusActiveLine.current) {
      focusActiveLine.current = false;
      activeLine.current?.focus();
    }
  }, [view.step]);

  const updateRemote = (patch: Partial<RemoteConfig>, debounce: boolean) => {
    setRefused(false);
    // Any change to the destination ends the activation (remoteIsAuthorized also checks origin and model).
    onSave('remote', { remote: { ...remote, ...patch }, remoteConsent: null }, { debounce });
  };

  const storeActivation = (consent: RemoteConsent) => {
    // The button disappears with the activation: move the focus to the line that replaces it.
    focusActiveLine.current = true;
    onSave('remote', { remoteConsent: consent });
  };

  const activate = () => {
    // Firefox: the permission request must be the first statement, with nothing awaited before it,
    // or Firefox no longer counts it as part of the click and shows no prompt.
    const permission = dataCollection ? requestWebsiteContentPermission() : null;
    if (view.step === 'incomplete') return;
    const clicked = remote;
    const consent: RemoteConsent = { origin: view.origin, model: remote.model, acceptedAt: new Date().toISOString() };
    setRefused(false);
    if (!permission) {
      storeActivation(consent);
      return;
    }
    void permission.then((granted) => {
      if (!shown.current) return;
      setWebsiteContent(granted);
      if (!granted) {
        setRefused(true);
        return;
      }
      // A remote field changed while Firefox was asking (the key, the provider type...): that edit ended
      // the activation, and the user never activated the new destination. The button shows again.
      if (!sameDestination(latestRemote.current, clicked)) return;
      storeActivation(consent);
    });
  };

  const forgetKey = () => {
    setRefused(false);
    onSave('remote', forgetApiKeyPatch(remote), { notice: t('optionsApiKeyForgotten') });
    // The button goes away with the key: keep the focus in the form.
    keyInput.current?.focus();
  };

  const urlHintId = 'opt-remote-url-hint';
  const keyHintId = 'opt-remote-key-hint';

  return (
    <section class="section" aria-labelledby="opt-remote-title">
      <div class="section-head">
        <h2 id="opt-remote-title">{t('optionsRemoteTitle')}</h2>
        <SectionStatus section="remote" notice={notice} />
      </div>
      <div class="remote-config">
        <div class="field">
          <label htmlFor="remote-kind">{t('optionsProviderType')}</label>
          <select
            id="remote-kind"
            value={remote.kind}
            onChange={(e) => {
              updateRemote({ kind: e.currentTarget.value as RemoteKind }, false);
            }}
          >
            <option value="openai-compatible">{t('optionsProviderOpenAi')}</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </div>
        <div class="field">
          <label htmlFor="remote-base-url">{t('optionsBaseUrl')}</label>
          <input
            id="remote-base-url"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellcheck={false}
            placeholder={remote.kind === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.mistral.ai/v1'}
            value={remote.baseUrl}
            aria-invalid={urlInvalid && !urlFocused}
            aria-describedby={urlHintId}
            onFocus={() => {
              setUrlFocused(true);
            }}
            onBlur={() => {
              setUrlFocused(false);
            }}
            onInput={(e) => {
              updateRemote({ baseUrl: e.currentTarget.value }, true);
            }}
          />
          <p id={urlHintId} class="hint" data-tone={urlInvalid && !urlFocused ? 'error' : undefined}>
            {urlInvalid && !urlFocused
              ? t('optionsBaseUrlInvalid')
              : t(remote.kind === 'anthropic' ? 'optionsBaseUrlHintAnthropic' : 'optionsBaseUrlHintOpenAi')}
          </p>
        </div>
        <div class="field">
          <label htmlFor="remote-model">{t('optionsModel')}</label>
          <input
            id="remote-model"
            type="text"
            autoComplete="off"
            spellcheck={false}
            placeholder={remote.kind === 'anthropic' ? 'claude-sonnet-4-20250514' : 'mistral-small-latest'}
            value={remote.model}
            onInput={(e) => {
              updateRemote({ model: e.currentTarget.value }, true);
            }}
          />
        </div>
        <div class="field">
          <label htmlFor="remote-api-key">
            {t(remote.kind === 'anthropic' ? 'optionsApiKey' : 'optionsApiKeyOptional')}
          </label>
          <div class="field-row">
            <input
              id="remote-api-key"
              ref={keyInput}
              type="password"
              autoComplete="off"
              spellcheck={false}
              value={remote.apiKey}
              aria-describedby={keyHintId}
              onInput={(e) => {
                updateRemote({ apiKey: e.currentTarget.value }, true);
              }}
            />
            {remote.apiKey !== '' && (
              <button type="button" class="btn btn-secondary" onClick={forgetKey}>
                {t('optionsForgetApiKey')}
              </button>
            )}
          </div>
          <p id={keyHintId} class="hint">
            {t('optionsApiKeyHint')}
          </p>
        </div>

        {view.step === 'activate' && (
          <>
            <div class="warning-box" id="opt-remote-warning">
              <strong>{t('remoteConsentWarning')}</strong>
              <p>{t('remoteConsentBody', [view.origin, remote.model])}</p>
              {httpWarning && <p class="warning-http">{t('remoteHttpWarning')}</p>}
              {view.permissionMissing && <p>{t('optionsFirefoxPermissionMissing')}</p>}
              {dataCollection && <p>{t('optionsFirefoxPermissionNote')}</p>}
            </div>
            <button type="button" class="btn btn-primary" aria-describedby="opt-remote-warning" onClick={activate}>
              {t('remoteConsentButton')}
            </button>
          </>
        )}
        {view.step === 'active' && (
          <>
            <p class="status success" ref={activeLine} tabIndex={-1}>
              {t('remoteConsentGranted', [view.origin, remote.model])}
            </p>
            {httpWarning && <p class="status warning">{t('remoteHttpWarning')}</p>}
          </>
        )}
        {view.step === 'incomplete' && (
          <p class="status">
            {t(remote.kind === 'anthropic' ? 'optionsRemoteIncompleteAnthropic' : 'optionsRemoteIncomplete')}
          </p>
        )}
        <p class="status error" role="alert">
          {refused ? t('optionsFirefoxPermissionRefused') : ''}
        </p>
      </div>
    </section>
  );
}

function PreferencesSection({ settings, onSave, notice }: SectionProps) {
  return (
    <section class="section" aria-labelledby="opt-prefs-title">
      <div class="section-head">
        <h2 id="opt-prefs-title">{t('optionsPrefsTitle')}</h2>
        <SectionStatus section="prefs" notice={notice} />
      </div>
      <div class="pref-grid">
        <label class="label" htmlFor="pref-summary-lang">
          {t('optionsSummaryLanguage')}
        </label>
        <select
          id="pref-summary-lang"
          value={settings.summaryLanguage}
          onChange={(e) => {
            onSave('prefs', { summaryLanguage: e.currentTarget.value as Settings['summaryLanguage'] });
          }}
        >
          <option value="auto">{t('optionsLangAuto')}</option>
          <option value="en">{t('optionsLangEn')}</option>
          <option value="fr">{t('optionsLangFr')}</option>
          <option value="de">{t('optionsLangDe')}</option>
        </select>
        <label class="label" htmlFor="pref-csv-sep">
          {t('optionsCsvSeparator')}
        </label>
        <select
          id="pref-csv-sep"
          value={settings.csvSeparator}
          onChange={(e) => {
            onSave('prefs', { csvSeparator: e.currentTarget.value as Settings['csvSeparator'] });
          }}
        >
          <option value="auto">{csvAutoLabel()}</option>
          <option value=",">{t('optionsCsvComma')}</option>
          <option value=";">{t('optionsCsvSemicolon')}</option>
        </select>
      </div>
      <div class="check-row">
        <input
          id="pref-page-links"
          type="checkbox"
          checked={settings.pageLinks}
          aria-describedby="pref-page-links-desc"
          onChange={(e) => {
            onSave('prefs', { pageLinks: e.currentTarget.checked });
          }}
        />
        <div>
          <label class="label" htmlFor="pref-page-links">
            {t('pageLinksToggle')}
          </label>
          <p id="pref-page-links-desc" class="hint">
            {t('optionsPageLinksDesc')}
          </p>
        </div>
      </div>
    </section>
  );
}

function CacheSection({ notice, onCleared }: { notice: Notice | null; onCleared: (notice: Notice) => void }) {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    const refresh = () => {
      void summaryCacheCount().then(
        (value) => {
          if (active) setCount(value);
        },
        () => undefined,
      );
    };
    refresh();
    // The panel adds summaries while this page is open.
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && Object.keys(changes).some((key) => key.startsWith(CACHE_KEY_PREFIX))) refresh();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(onChanged);
    };
  }, []);

  const empty = count === null || count === 0;

  const clear = () => {
    if (empty) return;
    void clearSummaryCache()
      .then(() => summaryCacheCount())
      .then(
        (left) => {
          setCount(left);
          onCleared({ section: 'cache', text: t('optionsCacheCleared'), tone: 'success' });
        },
        () => {
          onCleared({ section: 'cache', text: t('optionsSaveFailed'), tone: 'error' });
        },
      );
  };

  return (
    <section class="section" aria-labelledby="opt-cache-title">
      <div class="section-head">
        <h2 id="opt-cache-title">{t('optionsCacheTitle')}</h2>
        <SectionStatus section="cache" notice={notice} />
      </div>
      <p class="hint section-desc">{t('optionsCacheDesc')}</p>
      <div class="cache-row">
        <p class="cache-count">{count === null ? '' : t('optionsCacheCount', String(count))}</p>
        {/* aria-disabled, not disabled: a disabled button would drop the focus right after the click. */}
        <button type="button" class="btn btn-danger" aria-disabled={empty} onClick={clear}>
          {t('optionsCacheClear')}
        </button>
      </div>
    </section>
  );
}

function AboutSection() {
  const version = extensionVersion();
  return (
    <section class="section" aria-labelledby="opt-about-title">
      <h2 id="opt-about-title">{t('optionsAboutTitle')}</h2>
      <p class="about-text">{t('optionsAboutDescription')}</p>
      <p class="about-text about-open-source">{t('optionsAboutOpenSource')}</p>
      <ul class="about-links">
        <li>
          <a href={SOURCE_CODE_URL} target="_blank" rel="noopener noreferrer">
            {t('optionsAboutSource')}
          </a>
        </li>
        <li>
          <a href={PRIVACY_POLICY_URL} target="_blank" rel="noopener noreferrer">
            {t('panelPrivacyLink')}
          </a>
        </li>
        <li>
          <a href={THIRD_PARTY_NOTICES_PATH} target="_blank" rel="noopener noreferrer">
            {t('optionsAboutThirdParty')}
          </a>
        </li>
      </ul>
      {version !== null && <p class="about-version">{t('optionsAboutVersion', version)}</p>}
    </section>
  );
}

const root = document.getElementById('app');
if (root) {
  applyPageLanguage();
  render(<OptionsApp />, root);
}
