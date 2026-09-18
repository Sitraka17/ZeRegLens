import { render } from 'preact';
import { useCallback, useEffect, useState } from 'preact/hooks';
import { clearSummaryCache, summaryCacheCount } from '@/ai/cache';
import type { AiMode, RemoteKind, Settings } from '@/core/settings';
import { remoteIsConfigured, remoteOrigin } from '@/core/settings';
import { loadSettings, saveSettings, watchStorage } from '@/core/storage';
import { t, uiLanguage } from '@/i18n';
import './options.css';

function App() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [cacheCount, setCacheCount] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void loadSettings().then((s) => {
      setSettings(s);
    });
    void summaryCacheCount().then(setCacheCount);
    const unwatch = watchStorage((change) => {
      if (change.settings) setSettings(change.settings);
    });
    return unwatch;
  }, []);

  const save = useCallback(
    (patch: Partial<Settings>) => {
      if (!settings) return;
      const next = { ...settings, ...patch };
      setSettings(next);
      void saveSettings(next).then(() => {
        setSaved(true);
        setTimeout(() => {
          setSaved(false);
        }, 1500);
      });
    },
    [settings],
  );

  if (!settings) return null;

  return (
    <main>
      <h1>{t('extName')}</h1>
      <AiModeSection settings={settings} onSave={save} />
      {settings.aiMode === 'remote' && <RemoteConfigSection settings={settings} onSave={save} />}
      <PreferencesSection settings={settings} onSave={save} />
      <CacheSection count={cacheCount} onClear={() => void clearSummaryCache().then(setCacheCount)} />
      {saved && <p class="status success">Saved</p>}
    </main>
  );
}

function AiModeSection({ settings, onSave }: { settings: Settings; onSave: (p: Partial<Settings>) => void }) {
  const modes: { value: AiMode; label: string; desc: string }[] = [
    {
      value: 'local',
      label: t('aiLocal'),
      desc: 'Chrome Built-in AI (Gemini Nano). Nothing leaves your device.',
    },
    {
      value: 'remote',
      label: t('aiRemote'),
      desc: 'Send page excerpts to an endpoint you configure. Requires explicit consent.',
    },
    {
      value: 'off',
      label: t('aiOff'),
      desc: 'Outline, cross-references, glossary and export still work.',
    },
  ];

  return (
    <div class="section">
      <h2>AI provider</h2>
      <div class="radio-group">
        {modes.map((m) => (
          <label key={m.value} class="radio-option" data-selected={settings.aiMode === m.value}>
            <input
              type="radio"
              name="aiMode"
              checked={settings.aiMode === m.value}
              onChange={() => {
                onSave({ aiMode: m.value });
              }}
            />
            <div>
              <div class="radio-label">{m.label}</div>
              <div class="radio-desc">{m.desc}</div>
            </div>
          </label>
        ))}
      </div>
    </div>
  );
}

function RemoteConfigSection({ settings, onSave }: { settings: Settings; onSave: (p: Partial<Settings>) => void }) {
  const remote = settings.remote;
  const origin = remoteOrigin(remote);
  const configured = remoteIsConfigured(remote);
  const hasConsent =
    settings.remoteConsent !== null &&
    settings.remoteConsent.origin === origin &&
    settings.remoteConsent.model === remote.model;

  const updateRemote = useCallback(
    (patch: Partial<typeof remote>) => {
      onSave({ remote: { ...remote, ...patch }, remoteConsent: null });
    },
    [remote, onSave],
  );

  const grantConsent = useCallback(() => {
    if (!origin || !remote.model) return;
    onSave({
      remoteConsent: {
        origin,
        model: remote.model,
        acceptedAt: new Date().toISOString(),
      },
    });
  }, [origin, remote.model, onSave]);

  return (
    <div class="section">
      <h2>Remote endpoint</h2>
      <div class="remote-config">
        <div class="field">
          <label htmlFor="remote-kind">Provider type</label>
          <select
            id="remote-kind"
            value={remote.kind}
            onChange={(e) => {
              updateRemote({ kind: (e.target as HTMLSelectElement).value as RemoteKind });
            }}
          >
            <option value="openai-compatible">OpenAI-compatible (Mistral, Ollama, vLLM...)</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </div>
        <div class="field">
          <label htmlFor="remote-base-url">Base URL</label>
          <input
            id="remote-base-url"
            type="url"
            placeholder="https://api.mistral.ai/v1"
            value={remote.baseUrl}
            onInput={(e) => {
              updateRemote({ baseUrl: (e.target as HTMLInputElement).value });
            }}
          />
          <p class="hint">
            {remote.kind === 'anthropic'
              ? 'https://api.anthropic.com for Anthropic, or a proxy.'
              : 'The /v1/chat/completions path is appended automatically.'}
          </p>
        </div>
        <div class="field">
          <label htmlFor="remote-model">Model</label>
          <input
            id="remote-model"
            type="text"
            placeholder={remote.kind === 'anthropic' ? 'claude-sonnet-4-20250514' : 'mistral-small-latest'}
            value={remote.model}
            onInput={(e) => {
              updateRemote({ model: (e.target as HTMLInputElement).value });
            }}
          />
        </div>
        <div class="field">
          <label htmlFor="remote-api-key">
            API key{remote.kind === 'openai-compatible' ? ' (optional for local servers)' : ''}
          </label>
          <input
            id="remote-api-key"
            type="password"
            value={remote.apiKey}
            onInput={(e) => {
              updateRemote({ apiKey: (e.target as HTMLInputElement).value });
            }}
          />
        </div>

        {configured && !hasConsent && (
          <>
            <div class="warning-box">
              <strong>Data will leave your device</strong>
              When you summarize or define a term, the text of that article is sent to <code>{origin}</code> using model{' '}
              <code>{remote.model}</code>. No other data is sent. The URL of the page, your browsing history and your
              settings are never transmitted.
            </div>
            <button class="btn btn-primary" onClick={grantConsent}>
              I understand, enable remote AI
            </button>
          </>
        )}
        {configured && hasConsent && (
          <p class="status success">
            Consent granted for {origin} / {remote.model}
          </p>
        )}
        {!configured && <p class="status">Fill in the base URL and model to enable remote AI.</p>}
      </div>
    </div>
  );
}

function PreferencesSection({ settings, onSave }: { settings: Settings; onSave: (p: Partial<Settings>) => void }) {
  return (
    <div class="section">
      <h2>Preferences</h2>
      <div class="inline-row" style={{ marginBottom: '12px' }}>
        <label class="label" htmlFor="pref-summary-lang">
          Summary language
        </label>
        <select
          id="pref-summary-lang"
          value={settings.summaryLanguage}
          onChange={(e) => {
            onSave({ summaryLanguage: (e.target as HTMLSelectElement).value as Settings['summaryLanguage'] });
          }}
        >
          <option value="auto">Auto (follows the document)</option>
          <option value="en">English</option>
          <option value="fr">French</option>
          <option value="de">German</option>
        </select>
      </div>
      <div class="inline-row">
        <label class="label" htmlFor="pref-csv-sep">
          CSV separator
        </label>
        <select
          id="pref-csv-sep"
          value={settings.csvSeparator}
          onChange={(e) => {
            onSave({ csvSeparator: (e.target as HTMLSelectElement).value as Settings['csvSeparator'] });
          }}
        >
          <option value="auto">Auto ({uiLanguage() === 'fr' ? 'semicolon' : 'comma'})</option>
          <option value=",">Comma (,)</option>
          <option value=";">Semicolon (;)</option>
        </select>
      </div>
    </div>
  );
}

function CacheSection({ count, onClear }: { count: number; onClear: () => void }) {
  return (
    <div class="section">
      <h2>Summary cache</h2>
      <p class="status" style={{ marginBottom: '8px' }}>
        {count} {count === 1 ? 'summary' : 'summaries'} cached locally.
      </p>
      <button class="btn btn-danger" disabled={count === 0} onClick={onClear}>
        Clear cache
      </button>
    </div>
  );
}

const root = document.getElementById('app');
if (root) render(<App />, root);
