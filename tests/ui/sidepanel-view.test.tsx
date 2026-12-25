/**
 * The side panel view (src/entrypoints/sidepanel/main.tsx) rendered with Preact into happy-dom, from a
 * hand-built view model: the test decides the state, the view is checked for what it shows and calls.
 * Messages come from the English catalogue (tests/setup.ts).
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from 'preact';
import { useState } from 'preact/hooks';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import de from '@@/public/_locales/de/messages.json';
import en from '@@/public/_locales/en/messages.json';
import fr from '@@/public/_locales/fr/messages.json';
import glossaryJson from '@data/glossary.json';
import { AI_ERROR_CODES, UNAVAILABLE_REASONS, type AiErrorInfo, type SummaryResult } from '@/ai/provider';
import { emptyDocument, type Article, type OutlineNode, type RegDocument } from '@/core/model';
import { citedByText, toJson } from '@/core/export';
import { buildRefGraph } from '@/core/refs';
import { SEARCH_LIMIT, buildSearchIndex, search } from '@/core/search';
import { DEFAULT_SETTINGS, type Settings } from '@/core/settings';
import { loadSections, saveSection } from '@/core/storage';
import {
  ANNOUNCE_DELAY_MS,
  ERROR_EXPLANATIONS,
  NOTICE_KEYS,
  PANEL_BODY_ID,
  PDF_FAILURES,
  PRIVACY_POLICY_URL,
  Panel,
  REASON_EXPLANATIONS,
  TAB_IDS,
  aiStatusView,
  applyUiLanguage,
  definitionCitesSource,
  actWebPage,
  documentPdfs,
  explainError,
  exportRequest,
  navigationStep,
  pdfProgressText,
} from '@/entrypoints/sidepanel/main';
import { COUNT_DELAY_MS, isSearchable, searchIndexOf } from '@/entrypoints/sidepanel/search';
import { SCROLL_SETTLE_MS } from '@/ui/panel-client';
import { startTexts } from '@/ui/start-texts';
import { fakeGetMessage } from '../setup';
import type { PanelState, PdfState } from '@/ui/panel-client';
import { usePanel, type PanelViewModel, type SummaryState } from '@/ui/use-panel';

const PANEL_CSS = readFileSync(resolve(__dirname, '../../src/entrypoints/sidepanel/panel.css'), 'utf8');

// Fixtures

const URL_A = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554';

function article(number: string, text: string, title?: string): Article {
  return {
    id: `art-${number}`,
    kind: 'article',
    number,
    label: `Article ${number}`,
    ...(title ? { title } : {}),
    path: [],
    paragraphs: [{ number: '1', text }],
    text,
  };
}

function legalText(overrides: Partial<RegDocument> = {}): RegDocument {
  return emptyDocument({
    source: 'eurlex',
    url: URL_A,
    title: 'Digital Operational Resilience Act',
    shortTitle: 'DORA',
    language: 'en',
    pageKind: 'legal-text',
    articles: [
      article(
        '5',
        'Financial entities shall comply with Article 6 and Articles 7 to 9. The obligation in Article 5(2) applies. ' +
          'See also Annex I. Article 4 of Regulation (EU) No 575/2013 applies.',
        'General principles',
      ),
      article('6', 'Article 5 applies.', 'Governance'),
      article('7', 'Seven.'),
      article('8', 'Eight.'),
      article('9', 'Nine.'),
    ],
    rootArticleIds: ['art-5', 'art-6', 'art-7', 'art-8', 'art-9'],
    recitals: [
      {
        id: 'rct-1',
        number: '1',
        text: 'In the digital age, information and communication technology supports complex systems.',
      },
      { id: 'rct-2', number: '2', text: 'The use of ICT has gained a pivotal role in the financial sector.' },
    ],
    annexes: [{ id: 'anx-I', number: 'I', label: 'ANNEX I', title: 'Requirements', text: 'Annex text.' }],
    ...overrides,
  });
}

function summaryResult(provider: 'local' | 'remote' = 'local'): SummaryResult {
  return {
    bullets: ['Financial entities manage ICT risk.'],
    disclaimer: en.summaryDisclaimer.message,
    outputLanguage: 'en',
    provider,
    model: provider === 'local' ? 'gemini-nano (Summarizer API)' : 'mistral-small',
    chunks: 1,
  };
}

function settings(overrides: Partial<Settings> = {}): Settings {
  return { ...DEFAULT_SETTINGS, ...overrides };
}

/** A complete view model: AI available locally, article 5 in view, no summary yet. */
function fakeVm(overrides: Partial<PanelViewModel> = {}): PanelViewModel {
  const document = legalText();
  const state: PanelState = { kind: 'ready', tabId: 1, document };
  return {
    state,
    settings: settings(),
    aiAvailability: { status: 'available' },
    aiUnavailableReason: null,
    canSummarize: true,
    downloadProgress: null,
    downloadError: null,
    downloadModel: vi.fn(),
    readPdf: vi.fn(),
    cancelPdf: vi.fn(),
    openInTab: vi.fn(),
    tab: 'outline',
    setTab: vi.fn(),
    visibleUnitId: 'art-5',
    summaries: {},
    summaryExport: { summaries: {}, summaryMeta: {} },
    getKeyTerms: vi.fn(() => ({ 'art-5': ['ICT risk'] })),
    csvSeparator: 'auto',
    glossary: [],
    graph: buildRefGraph(document),
    pageLinks: true,
    showReviewPrompt: false,
    reviewUrl: null,
    requestSummary: vi.fn(),
    regenerate: vi.fn(),
    retry: vi.fn(),
    requestPermissions: vi.fn(),
    acceptConsent: vi.fn(),
    scrollTo: vi.fn(),
    togglePageLinks: vi.fn(),
    dismissReviewPrompt: vi.fn(),
    rateReviewPrompt: vi.fn(),
    ...overrides,
  };
}

const message = (key: keyof typeof en, substitutions?: string | string[]) => fakeGetMessage(key, substitutions);

// Rendering

let container: HTMLElement;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('en-GB');
});

afterEach(() => {
  render(null, container);
  container.remove();
});

function show(vm: PanelViewModel): void {
  // Synchronous callback: Preact flushes the render and the effects before act returns.
  void act(() => {
    render(<Panel vm={vm} />, container);
  });
}

function q(selector: string): HTMLElement {
  const element = container.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`No element matches ${selector}`);
  return element;
}

function buttonNamed(name: string): HTMLButtonElement {
  const button = [...container.querySelectorAll('button')].find((b) => b.textContent.trim() === name);
  if (!button) throw new Error(`No button "${name}"`);
  return button;
}

function click(element: Element): void {
  void act(() => {
    (element as HTMLElement).click();
  });
}

function section(title: string): HTMLElement {
  const header = [...container.querySelectorAll('.section-header')].find((h) =>
    h.querySelector('.section-title')?.textContent.includes(title),
  );
  const found = header?.closest<HTMLElement>('.section');
  if (!found) throw new Error(`No section "${title}"`);
  return found;
}

async function settle(ms = ANNOUNCE_DELAY_MS + 20): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}

// Tests

describe('translations of the panel', () => {
  const catalogues = { en, fr, de } as Record<string, Record<string, { message: string } | undefined>>;
  const keys = [
    ...Object.values(NOTICE_KEYS),
    ...Object.values(REASON_EXPLANATIONS).map((e) => e.key),
    ...Object.values(ERROR_EXPLANATIONS).map((e) => e.key),
    'aiReasonActivationFirefox',
    'aiReasonOff',
  ];

  it.each(['en', 'fr', 'de'])('every message key the view maps to exists in %s', (language) => {
    for (const key of keys) expect(catalogues[language]?.[key]?.message, `${language}/${key}`).toBeTruthy();
  });

  it('explains every unavailable reason and every error code', () => {
    for (const reason of [...UNAVAILABLE_REASONS, 'download-required', 'download-failed'] as const) {
      expect(REASON_EXPLANATIONS[reason].key, reason).toMatch(/^ai/);
    }
    for (const code of [...AI_ERROR_CODES, 'unknown'] as const) expect(ERROR_EXPLANATIONS[code].key, code).toBeTruthy();
  });

  it('prefers the reason of an error to its code, and has a message for unknown errors', () => {
    expect(explainError({ code: 'unavailable', reason: 'unsupported-language', detail: '' }).key).toBe(
      'aiReasonLanguage',
    );
    expect(explainError({ code: 'consent-required', reason: 'consent-required', detail: '' }).key).toBe(
      'aiReasonActivation',
    );
    expect(explainError({ code: 'redirect', detail: '' })).toEqual({ key: 'aiErrorRedirect', action: 'settings' });
    expect(explainError({ code: 'unknown', detail: 'boom' }).key).toBe('summaryFailed');
  });

  it('sets the UI language on <html>', () => {
    vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('fr-FR');
    applyUiLanguage();
    expect(document.documentElement.lang).toBe('fr');
  });
});

describe('AI status', () => {
  const base = { aiUnavailableReason: null, downloadProgress: null } as const;

  it('is a neutral "checking" while settings or availability are not known', () => {
    expect(aiStatusView({ ...base, settings: null, aiAvailability: null }).status).toBe('checking');
    expect(aiStatusView({ ...base, settings: settings(), aiAvailability: null })).toMatchObject({
      status: 'checking',
      label: message('aiChecking'),
    });
  });

  it('is a neutral "off", not an error, when AI is turned off', () => {
    const view = aiStatusView({
      ...base,
      settings: settings({ aiMode: 'off' }),
      aiAvailability: { status: 'unavailable', reason: 'not-configured' },
      aiUnavailableReason: 'not-configured',
    });
    expect(view).toMatchObject({ status: 'off', label: message('aiOff') });
    expect(view.explanation).toEqual({ key: 'aiReasonOff', action: 'settings' });
  });

  it('shows the real download percentage, and no fake number when it is unknown', () => {
    const downloading = { status: 'downloading' } as const;
    // A short badge label (the title stays readable at 320 px) and the long wording as the detail.
    expect(
      aiStatusView({ ...base, settings: settings(), aiAvailability: downloading, downloadProgress: 0.416 }),
    ).toMatchObject({
      label: message('aiBadgeDownloading', '42'),
      detail: 'Downloading model (42%)…',
      percent: 42,
    });
    expect(aiStatusView({ ...base, settings: settings(), aiAvailability: downloading })).toMatchObject({
      label: message('aiBadgeDownloadingNoProgress'),
      detail: 'Downloading model…',
    });
  });

  it('explains remote setup in Remote mode', () => {
    const view = aiStatusView({
      ...base,
      settings: settings({ aiMode: 'remote' }),
      aiAvailability: { status: 'unavailable', reason: 'not-configured' },
      aiUnavailableReason: 'not-configured',
    });
    // A setup step still to take, not a failure: the badge stays neutral.
    expect(view).toMatchObject({ status: 'setup', label: message('aiBadgeRemoteUnavailable') });
    expect(view.explanation).toEqual({ key: 'aiReasonNotConfigured', action: 'settings' });
  });

  it('keeps the error look for a device, a language or a download that fails', () => {
    for (const reason of ['device-or-policy', 'unsupported-language'] as const) {
      const view = aiStatusView({
        ...base,
        settings: settings(),
        aiAvailability: { status: 'unavailable', reason },
        aiUnavailableReason: reason,
      });
      expect(view.status, reason).toBe('unavailable');
    }
    for (const reason of ['consent-required', 'unsupported-browser'] as const) {
      const view = aiStatusView({
        ...base,
        settings: settings({ aiMode: reason === 'consent-required' ? 'remote' : 'local' }),
        aiAvailability: { status: 'unavailable', reason },
        aiUnavailableReason: reason,
      });
      expect(view.status, reason).toBe('setup');
    }
  });

  it('renders "Download model" as a real button that starts the download synchronously', () => {
    const vm = fakeVm({
      aiAvailability: { status: 'downloadable' },
      aiUnavailableReason: 'download-required',
      canSummarize: false,
    });
    show(vm);
    const badge = q('.panel-header button.ai-badge') as HTMLButtonElement;
    expect(badge.dataset.status).toBe('downloadable');
    expect(badge.textContent).toBe(message('aiDownload'));
    // The click handler itself calls downloadModel: nothing is awaited before it.
    badge.click();
    expect(vm.downloadModel).toHaveBeenCalledTimes(1);

    const summary = section(message('summaryTitle'));
    // Blocked, but still in the Tab order so that its description is heard.
    expect(buttonNamed(message('unitSummarize')).disabled).toBe(false);
    expect(buttonNamed(message('unitSummarize')).getAttribute('aria-disabled')).toBe('true');
    expect(summary.querySelector('.ai-note')?.textContent).toContain(message('aiReasonDownload'));
    const download = [...summary.querySelectorAll('button')].find((b) => b.textContent === message('aiDownload'));
    download?.click();
    expect(vm.downloadModel).toHaveBeenCalledTimes(2);
  });

  it('shows the progress of a download as a progress bar', () => {
    show(fakeVm({ aiAvailability: { status: 'downloading' }, downloadProgress: 0.37, canSummarize: false }));
    const badge = q('.ai-badge');
    expect(badge.textContent).toBe(message('aiBadgeDownloading', '37'));
    expect(badge.title).toBe('Downloading model (37%)…');
    // Still a button, so that the focus stays on it when the download starts from it, but inert.
    expect(badge.tagName).toBe('BUTTON');
    expect(badge.getAttribute('aria-disabled')).toBe('true');
    expect(q('.ai-note').textContent).toContain('Downloading model (37%)…');
    expect((q('progress.download-progress') as HTMLProgressElement).getAttribute('value')).toBe('37');
  });

  it('gives each unavailable reason an explanation and an Open Settings button', () => {
    const openOptionsPage = vi.spyOn(fakeBrowser.runtime, 'openOptionsPage').mockResolvedValue(undefined);
    show(
      fakeVm({
        aiAvailability: { status: 'unavailable', reason: 'unsupported-browser' },
        aiUnavailableReason: 'unsupported-browser',
        canSummarize: false,
      }),
    );
    expect(q('.ai-badge').dataset.status).toBe('setup');
    expect(q('.ai-badge').title).toBe(message('aiReasonBrowser'));
    // Nothing the reader can do in this browser: one line, until it is opened.
    click(section(message('summaryTitle')).querySelector('.section-header')!);
    expect(q('.ai-note').textContent).toContain(message('aiReasonBrowser'));
    // Summarize and the way forward are both described by the reason, and only by it.
    const reason = q('#' + CSS.escape(buttonNamed(message('unitSummarize')).getAttribute('aria-describedby') ?? ''));
    expect(reason.closest('.ai-note')).not.toBeNull();
    expect(reason.textContent).toBe(message('aiReasonBrowser'));
    expect(buttonNamed(message('aiOpenSettings')).getAttribute('aria-describedby')).toBe(reason.id);
    click(buttonNamed(message('aiOpenSettings')));
    expect(openOptionsPage).toHaveBeenCalledTimes(1);
  });

  it('keeps the off state neutral in the badge', () => {
    show(
      fakeVm({
        settings: settings({ aiMode: 'off' }),
        aiAvailability: { status: 'unavailable', reason: 'not-configured' },
        aiUnavailableReason: 'not-configured',
        canSummarize: false,
      }),
    );
    expect(q('.ai-badge').dataset.status).toBe('off');
    // The section starts collapsed when AI is turned off on purpose, and shows no Summarize button.
    const summary = section(message('summaryTitle'));
    expect(summary.querySelector('.section-header')?.getAttribute('aria-expanded')).toBe('false');
    click(summary.querySelector('.section-header')!);
    expect(q('.ai-note').textContent).toContain(message('aiReasonOff'));
    expect([...container.querySelectorAll('button')].some((b) => b.textContent === message('unitSummarize'))).toBe(
      false,
    );
    expect(buttonNamed(message('aiOpenSettings'))).toBeTruthy();
  });

  it('does not summarize when the blocked Summarize button is clicked', () => {
    const vm = fakeVm({
      aiAvailability: { status: 'unavailable', reason: 'device-or-policy' },
      aiUnavailableReason: 'device-or-policy',
      canSummarize: false,
    });
    show(vm);
    click(section(message('summaryTitle')).querySelector('.section-header')!);
    click(buttonNamed(message('unitSummarize')));
    expect(vm.requestSummary).not.toHaveBeenCalled();
  });

  it('is one collapsed line when AI cannot run on this computer, and open when there is something to do', () => {
    const expanded = (overrides: Partial<PanelViewModel>) => {
      show(fakeVm({ canSummarize: false, ...overrides }));
      return section(message('summaryTitle')).querySelector('.section-header')?.getAttribute('aria-expanded');
    };
    const unavailable = (reason: 'device-or-policy' | 'unsupported-browser' | 'unsupported-language') =>
      expanded({ aiAvailability: { status: 'unavailable', reason }, aiUnavailableReason: reason });
    expect(unavailable('device-or-policy')).toBe('false');
    expect(container.querySelector('.ai-note')).toBeNull();
    expect(unavailable('unsupported-browser')).toBe('false');
    expect(unavailable('unsupported-language')).toBe('true');
    expect(expanded({ aiAvailability: { status: 'downloadable' }, aiUnavailableReason: 'download-required' })).toBe(
      'true',
    );
    expect(expanded({ aiAvailability: { status: 'available' }, canSummarize: true })).toBe('true');
  });
});

describe('summary section', () => {
  it('is titled "AI summary" while the button keeps "Summarize"', () => {
    const vm = fakeVm();
    show(vm);
    expect(section(message('summaryTitle'))).toBeTruthy();
    click(buttonNamed(message('unitSummarize')));
    expect(vm.requestSummary).toHaveBeenCalledWith(expect.objectContaining({ id: 'art-5' }));
  });

  it('says which model wrote a summary, and offers to regenerate it', () => {
    const vm = fakeVm({ summaries: { 'art-5': { loading: false, result: summaryResult('local'), cached: true } } });
    show(vm);
    expect(q('.summary-meta').textContent).toBe(
      `${message('summaryGeneratedLocal', 'gemini-nano (Summarizer API)')} ${message('summaryCached')}`,
    );
    expect(q('.summary-bullets').getAttribute('lang')).toBe('en');
    expect(q('.summary-disclaimer').textContent).toBe(en.summaryDisclaimer.message);
    click(buttonNamed(message('summaryRegenerate')));
    expect(vm.regenerate).toHaveBeenCalledWith(expect.objectContaining({ id: 'art-5' }));

    show(fakeVm({ summaries: { 'art-5': { loading: false, result: summaryResult('remote') } } }));
    expect(q('.summary-meta').textContent).toBe(message('summaryGeneratedRemote', 'mistral-small'));
  });

  it('translates an error, keeps the raw detail collapsed, and offers Retry', () => {
    const error: AiErrorInfo = { code: 'auth', detail: 'Authentication failed (401). invalid_api_key' };
    const vm = fakeVm({ summaries: { 'art-5': { loading: false, error } } });
    show(vm);
    expect(q('.summary-error').textContent).toBe(message('aiErrorAuth'));
    const details = q('.summary-error-block details') as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector('summary')?.textContent).toBe(message('technicalDetails'));
    expect(details.querySelector('code')?.textContent).toBe(error.detail);
    expect(container.textContent).not.toContain('Summary failed');
    click(buttonNamed(message('actionRetry')));
    expect(vm.requestSummary).toHaveBeenCalledWith(expect.objectContaining({ id: 'art-5' }));
    expect(buttonNamed(message('aiOpenSettings'))).toBeTruthy();
  });
});

describe('live regions', () => {
  it('stay mounted, and announce progress politely and errors assertively', async () => {
    const vm = fakeVm();
    show(vm);
    const polite = q('[role="status"][aria-live="polite"]');
    const alert = q('[role="alert"].sr-only');
    expect(polite.textContent).toBe('');

    const loading: SummaryState = { loading: true };
    show({ ...vm, summaries: { 'art-5': loading } });
    await settle();
    expect(q('[role="status"][aria-live="polite"]')).toBe(polite);
    expect(polite.textContent).toBe(message('unitSummarizing'));

    show({ ...vm, summaries: { 'art-5': { loading: false, result: summaryResult() } } });
    await settle();
    expect(polite.textContent).toBe(message('summaryReady', 'Article 5'));

    show({ ...vm, summaries: { 'art-5': loading } });
    show({ ...vm, summaries: { 'art-5': { loading: false, error: { code: 'rate-limited', detail: '429' } } } });
    await settle();
    expect(alert.textContent).toBe(message('aiErrorRateLimited'));
  });

  it('announce the end of a model download', async () => {
    const vm = fakeVm({ aiAvailability: { status: 'downloading' }, downloadProgress: 0.5, canSummarize: false });
    show(vm);
    show({ ...vm, aiAvailability: { status: 'available' }, downloadProgress: null, canSummarize: true });
    await settle();
    expect(q('[role="status"]').textContent).toBe(message('aiModelReady'));
  });

  it('announce the clipboard copy, and its failure as an alert', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValueOnce(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    show(fakeVm());
    click(buttonNamed(message('exportTsv')));
    await settle();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(q('[role="status"]').textContent).toBe(message('exportCopied'));
    expect(q('.toast').getAttribute('aria-hidden')).toBe('true');

    writeText.mockRejectedValueOnce(new Error('denied'));
    click(buttonNamed(message('exportTsv')));
    await settle();
    expect(q('[role="alert"].sr-only').textContent).toBe(message('exportCopyFailed'));
    expect(container.textContent).not.toContain('Copy failed!');
  });
});

describe('cross-references', () => {
  it('lists labels from the export, without self citation, with ranges, acts and a translated group title', () => {
    show(fakeVm());
    const refs = section(message('refsTitle'));
    click(refs.querySelector('.section-header')!);
    const groups = [...refs.querySelectorAll('.ref-group')].map((group) => ({
      label: group.querySelector('.ref-group-label')?.textContent,
      rows: [...group.querySelectorAll('.ref-link')].map((row) => row.textContent),
    }));
    expect(groups).toEqual([
      { label: message('refsCited'), rows: ['Article 6: Governance', 'Articles 7 to 9', 'Annex I'] },
      { label: message('refsCitedBy'), rows: ['Article 6: Governance'] },
      {
        label: message('refsExternal'),
        // The label, an arrow for the eye, and the same thing in words for a screen reader.
        rows: [`Article 4 of Regulation (EU) No 575/2013\u00a0\u2197${message('opensNewTab')}`],
      },
    ]);
    expect(refs.querySelector('.count')?.textContent).toBe('5');
    expect(refs.textContent).not.toContain('art-');
  });

  it('scrolls the page to the first unit of a range', () => {
    const vm = fakeVm();
    show(vm);
    const refs = section(message('refsTitle'));
    click(refs.querySelector('.section-header')!);
    const range = [...refs.querySelectorAll('a.ref-link')].find((a) => a.textContent === 'Articles 7 to 9');
    click(range!);
    expect(vm.scrollTo).toHaveBeenCalledWith('art-7');
  });

  it('links the acts it is sure of to EUR-Lex, in a new tab, and prints the others as text', () => {
    const document = legalText({
      articles: [
        article(
          '5',
          'Article 4 of Regulation (EU) No 575/2013 applies. So does Article 12 of the Law of 5 April 1993.',
          'General principles',
        ),
      ],
      rootArticleIds: ['art-5'],
    });
    const vm = fakeVm({ state: { kind: 'ready', tabId: 1, document }, graph: buildRefGraph(document) });
    show(vm);
    const refs = section(message('refsTitle'));
    click(refs.querySelector('.section-header')!);
    const rows = [...refs.querySelectorAll('.ref-link')];
    expect(rows.map((row) => row.tagName)).toEqual(['A', 'SPAN']);
    const link = rows[0] as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(
      'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32013R0575#art_4',
    );
    expect(link.target).toBe('_blank');
    expect(link.rel.split(' ').sort()).toEqual(['noopener', 'noreferrer']);
    expect(link.title).toBe(message('refsActTooltip'));
    expect(link.classList.contains('ref-act')).toBe(true);
    // Read aloud: the act, then that a new tab opens. The arrow is for the eye only.
    expect(link.querySelector('.sr-only')?.textContent).toBe('(opens in a new tab)');
    expect(link.querySelector('.ref-act-arrow')?.getAttribute('aria-hidden')).toBe('true');
    expect(rows[1]?.textContent).toMatch(/^Article 12 of/);
    expect(rows[1]?.querySelector('a, .sr-only')).toBeNull();
    // Internal links have none of it.
    click(link);
    expect(vm.scrollTo).not.toHaveBeenCalled();
  });

  it('copies the "Cited by" list, with the feedback of the export', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    show(fakeVm());
    const refs = section(message('refsTitle'));
    click(refs.querySelector('.section-header')!);
    const button = buttonNamed(message('refsCopy'));
    // On the line of its heading, and named after it.
    expect(button.parentElement?.querySelector('.ref-group-label')?.textContent).toBe(message('refsCitedBy'));
    expect(button.getAttribute('aria-label')).toBe(message('refsCopyCitedBy'));
    click(button);
    await settle();
    const document = legalText();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(
      citedByText({ document, graph: buildRefGraph(document), locale: 'en' }, 'art-5'),
    );
    expect(writeText.mock.calls[0]?.[0]).toMatch(/^Article 6: Governance, https:\/\/eur-lex\.europa\.eu\//);
    expect(q('.toast').textContent).toBe(message('exportCopied'));
    expect(q('[role="status"]').textContent).toBe(message('exportCopied'));

    writeText.mockRejectedValueOnce(new Error('denied'));
    click(button);
    await settle();
    expect(q('.toast').textContent).toBe(message('exportCopyFailed'));
    expect(q('[role="alert"]').textContent).toBe(message('exportCopyFailed'));
  });
});

describe('sections', () => {
  const states = (): Record<string, string | null> => {
    const found: Record<string, string | null> = {};
    for (const header of container.querySelectorAll('.section-header, .outline-group-toggle')) {
      found[header.querySelector('.section-title, .name')?.textContent ?? ''] = header.getAttribute('aria-expanded');
    }
    return found;
  };
  const other = () => {
    const document = legalText({ url: `${URL_A}&other`, title: 'Another act', shortTitle: 'NIS2' });
    return fakeVm({ state: { kind: 'ready', tabId: 1, document } });
  };

  it('keep the choice of the reader when another document replaces this one', () => {
    show(fakeVm());
    expect(states()).toMatchObject({
      [message('summaryTitle')]: 'true',
      [message('refsTitle')]: 'false',
      [message('outlineRecitals')]: 'false',
    });
    click(section(message('summaryTitle')).querySelector('.section-header')!);
    click(section(message('refsTitle')).querySelector('.section-header')!);
    click(q('.outline-group-toggle'));
    // The panel shows "Loading" between two documents: every section goes away.
    show(fakeVm({ state: { kind: 'loading' } }));
    show(other());
    expect(states()).toEqual({
      [message('summaryTitle')]: 'false',
      [message('refsTitle')]: 'true',
      [message('outlineRecitals')]: 'true',
      [message('outlineAnnexes')]: 'false',
    });
  });

  it('are the same in the panel of another tab, and after it was hidden', async () => {
    show(fakeVm());
    click(section(message('refsTitle')).querySelector('.section-header')!);
    await settle();
    expect(await loadSections()).toEqual({ references: true });

    // A panel opened later, in another tab.
    render(null, container);
    show(other());
    await settle();
    expect(states()[message('refsTitle')]).toBe('true');

    // Changed elsewhere while this one was hidden: up to date when it is shown again.
    await saveSection('references', false);
    void act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
    expect(states()[message('refsTitle')]).toBe('false');
  });

  it('open the AI section that cannot run, once and for all, when the reader asks', () => {
    const vm = (state?: PanelState) =>
      fakeVm({
        ...(state ? { state } : {}),
        aiAvailability: { status: 'unavailable', reason: 'device-or-policy' },
        aiUnavailableReason: 'device-or-policy',
        canSummarize: false,
      });
    show(vm());
    click(section(message('summaryTitle')).querySelector('.section-header')!);
    show(vm(other().state));
    expect(states()[message('summaryTitle')]).toBe('true');
  });
});

describe('search', () => {
  const field = () => q('.search-input') as HTMLInputElement;
  const rows = () => [...container.querySelectorAll<HTMLElement>('.search-result')];
  const typed = (value: string) => {
    void act(() => {
      field().value = value;
      field().dispatchEvent(new Event('input', { bubbles: true }));
    });
  };
  const press = (key: string, target: EventTarget = document.activeElement ?? document.body, init = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    void act(() => {
      target.dispatchEvent(event);
    });
    return event;
  };
  const names = () => rows().map((row) => row.querySelector('.label')?.textContent);

  it('has a labelled field above the list, with its key', () => {
    show(fakeVm());
    expect(field().type).toBe('search');
    expect(field().getAttribute('aria-label')).toBe(message('searchLabel'));
    expect(field().placeholder).toBe(message('searchLabel'));
    expect(field().getAttribute('aria-keyshortcuts')).toBe('/');
    expect(field().getAttribute('aria-controls')).toBe(PANEL_BODY_ID);
    expect(field().closest('[role="search"]')).not.toBeNull();
    expect(field().compareDocumentPosition(q('.tab-bar')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(q('.search-key').getAttribute('aria-hidden')).toBe('true');
  });

  it('replaces the list by the results, by kind, with the total, the excerpt and the words marked', () => {
    show(fakeVm());
    typed('ict');
    expect(container.querySelector('.outline-tree, .tab-bar')).toBeNull();
    expect(q('.search-count').textContent).toBe('1 result');
    typed('art');
    expect(container.querySelector('.outline-tree')).toBeNull();

    typed('governance');
    expect([...container.querySelectorAll('.search-kind')].map((kind) => kind.textContent)).toEqual([
      message('articlesTitle'),
    ]);
    expect(rows()[0]?.querySelector('.title mark')?.textContent).toBe('Governance');

    typed('annex');
    expect(names()).toEqual(['ANNEX I', 'Article 5']);
    expect([...container.querySelectorAll('.search-kind')].map((kind) => kind.textContent)).toEqual([
      message('outlineAnnexes'),
      message('articlesTitle'),
    ]);
    const groups = [...container.querySelectorAll('[role="group"]')];
    for (const group of groups) {
      expect(document.getElementById(group.getAttribute('aria-labelledby') ?? '')?.textContent).toBeTruthy();
    }
    expect(q('.search-count').textContent).toBe('2 results');
    expect(rows()[1]?.querySelector('.result-excerpt mark')?.textContent).toBe('Annex');
    const body = q(`#${PANEL_BODY_ID}`);
    expect([body.getAttribute('role'), body.getAttribute('aria-label')]).toEqual(['region', message('searchResults')]);
    // The text keeps the language of the document.
    expect(rows()[0]?.closest('[lang]')?.getAttribute('lang')).toBe('en');
  });

  it('builds the marks as elements: markup in the text stays text', () => {
    const text = 'The tag <img src=x onerror=alert(1)> and <b>bold</b> words of the page.';
    const document = legalText({ articles: [article('5', text)], rootArticleIds: ['art-5'] });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document }, graph: buildRefGraph(document) }));
    typed('bold');
    expect(rows()[0]?.querySelector('.result-excerpt')?.textContent).toBe(text);
    expect(rows()[0]?.querySelector('img, b')).toBeNull();
    expect([...rows()[0]!.querySelectorAll('mark')].map((mark) => mark.textContent)).toEqual(['bold']);
  });

  it('says when nothing is found, and keeps the list for a single letter', () => {
    show(fakeVm());
    typed('g');
    expect(container.querySelector('.outline-tree')).not.toBeNull();
    typed('banana');
    expect(q('.search-count').textContent).toBe(message('searchNothing'));
    expect(q('.search-hint').textContent).toBe(message('searchNothingHint'));
    expect(rows()).toEqual([]);
    // Core and view agree on what is too short to search for.
    const index = buildSearchIndex(legalText());
    for (const query of ['', ' ', 'g', '"', '(', '5', 'go']) {
      if (!isSearchable(query)) expect(search(index, query).total, query).toBe(0);
    }
    expect(['5', 'go', 'art. 5'].map(isSearchable)).toEqual([true, true, true]);
  });

  it('sends to the PDF when nothing is found on the page that only presents it', () => {
    const file = { title: 'a.pdf', url: 'https://www.cssf.lu/wp-content/uploads/a.pdf', type: 'pdf' } as const;
    const landing = (attachments: RegDocument['attachments']) =>
      legalText({ source: 'cssf', url: 'https://www.cssf.lu/en/Document/x/', pageKind: 'landing', attachments });
    for (const [attachments, hint] of [
      [[file], 'searchLandingHint'],
      [[], 'searchNothingHint'],
    ] as const) {
      show(fakeVm({ state: { kind: 'ready', tabId: 1, document: landing([...attachments]) } }));
      typed('banana');
      expect(q('.search-hint').textContent).toBe(message(hint));
      expect(container.querySelector('.pdf-versions button') !== null).toBe(attachments.length > 0);
      typed('');
    }
    // Something found on the page: no hint.
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: landing([file]) } }));
    typed('governance');
    expect(container.querySelector('.search-hint')).toBeNull();
  });

  it('indexes a document once, however many times the search starts again', () => {
    const document = legalText();
    expect(searchIndexOf(document)).toBe(searchIndexOf(document));
    expect(searchIndexOf(legalText())).not.toBe(searchIndexOf(document));
  });

  it('says how many results are listed when there are too many', () => {
    const articles = Array.from({ length: 60 }, (_, i) => article(String(i + 1), 'The same words.'));
    const document = legalText({ articles, rootArticleIds: articles.map((unit) => unit.id) });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document }, graph: null }));
    typed('same words');
    expect(rows()).toHaveLength(SEARCH_LIMIT);
    expect(q('.search-count').textContent).toBe('First 50 of 60 results');
  });

  it('does on a click or on Enter what the entry of the outline does', () => {
    const vm = fakeVm();
    show(vm);
    typed('governance');
    click(rows()[0]!);
    expect(vm.scrollTo).toHaveBeenLastCalledWith('art-6');
    typed('article 5(1)');
    press('Enter', field());
    // The paragraph named by the query, as the page links do.
    expect(vm.scrollTo).toHaveBeenLastCalledWith('art-5', '1');
    typed('requirements');
    rows()[0]!.focus();
    press('Enter');
    expect(vm.scrollTo).toHaveBeenLastCalledWith('anx-I');
    // The detail pane follows, the results stay.
    expect(q('.unit-detail-header').textContent).toContain('ANNEX I');
    expect(rows()[0]?.getAttribute('aria-current')).toBe('location');
    expect(field().value).toBe('requirements');
  });

  it('opens the passage that is quoted: its paragraph on a page, its place in a PDF', () => {
    const paragraphs = [
      { number: '1', text: 'Entities keep a register.' },
      { number: '2', text: 'Entities report incidents.' },
    ];
    const text = paragraphs.map((paragraph) => paragraph.text).join('\n\n');
    const unit = { ...article('5', text), paragraphs };
    const vm = fakeVm({ state: { kind: 'ready', tabId: 1, document: legalText({ articles: [unit] }) }, graph: null });
    show(vm);
    typed('incidents');
    click(rows()[0]!);
    expect(vm.scrollTo).toHaveBeenLastCalledWith('art-5', '2');

    const pdf: RegDocument['pdf'] = {
      ...{ pageCount: 9, pageHeights: [], footnotes: 0, positions: { 'pt-1': { page: 4, top: 700 } } },
      passages: {
        'pt-1': [
          { start: 0, page: 4, top: 700 },
          { start: paragraphs[0]!.text.length + 2, page: 5, top: 640 },
        ],
      },
    };
    const point: Article = { ...unit, id: 'pt-1', kind: 'paragraph', label: 'Point 1', page: 4 };
    point.paragraphs = paragraphs.map((paragraph) => ({ text: paragraph.text }));
    const document = legalText({ source: 'cssf', url: 'https://www.cssf.lu/a.pdf', articles: [point], pdf });
    const pdfVm = fakeVm({ state: { kind: 'ready', tabId: 1, document }, graph: null });
    show(pdfVm);
    typed('incidents');
    expect(rows()[0]?.querySelector('.page')?.textContent).toBe('p. 5');
    click(rows()[0]!);
    expect(pdfVm.scrollTo).toHaveBeenLastCalledWith('pt-1', undefined, { page: 5, top: 640 });
    typed('point 1');
    expect(rows()[0]?.querySelector('.page')?.textContent).toBe('p. 4');
    click(rows()[0]!);
    expect(pdfVm.scrollTo).toHaveBeenLastCalledWith('pt-1');
  });

  it('gives the results more room than the detail, only while there is a query', () => {
    /** The rule of panel.css that starts with this selector. happy-dom does not lay out: the sizes were seen in Chrome. */
    const rule = (selector: string) => PANEL_CSS.split(`\n${selector} {`)[1]?.split('}')[0] ?? '';
    const share = (selector: string) => Number(/max-height: (\d+)%/.exec(rule(selector))?.[1]);
    expect(share('.results-body ~ .unit-detail')).toBeLessThan(share('.unit-detail') / 1.5);
    // The number of the article stays on one line next to a long title.
    expect(rule('.unit-detail-header .unit-label')).toContain('flex-shrink: 0;');

    const smaller = () => container.querySelector('.results-body ~ .unit-detail');
    show(fakeVm());
    expect(container.querySelector('.unit-detail')).not.toBeNull();
    expect(smaller()).toBeNull();
    typed('ict');
    expect(smaller()).not.toBeNull();
    typed('');
    expect(smaller()).toBeNull();
  });

  it('goes to the first article of a chapter, even when only its sections hold articles', () => {
    const node = (id: string, label: string, title: string, articleIds: string[], children: OutlineNode[] = []) => ({
      ...{ id, label, title, articleIds, children },
      kind: 'chapter' as const,
    });
    const outline = [
      node('cpt-I', 'CHAPTER I', 'Zebra', [], [node('cpt-I.sct-1', 'Section 1', 'Stripes', ['art-7', 'art-8'])]),
    ];
    const document = legalText({ outline, rootArticleIds: ['art-5', 'art-6', 'art-9'] });
    const vm = fakeVm({ state: { kind: 'ready', tabId: 1, document } });
    show(vm);
    // The entry of the outline and its search result do the same.
    click(q('.outline-label'));
    expect(vm.scrollTo).toHaveBeenLastCalledWith('art-7');
    typed('zebra');
    expect(q('.search-kind').textContent).toBe(message('searchDivisions'));
    click(rows()[0]!);
    expect(vm.scrollTo).toHaveBeenCalledTimes(2);
    expect(vm.scrollTo).toHaveBeenLastCalledWith('art-7');
  });

  it('moves in the results with the arrow keys, from the field and back to it', () => {
    const vm = fakeVm();
    show(vm);
    field().focus();
    typed('article');
    expect(rows().length).toBeGreaterThan(2);
    expect(rows().map((row) => row.tabIndex)).toEqual(rows().map((_, i) => (i === 0 ? 0 : -1)));
    expect(press('ArrowDown').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(rows()[0]);
    press('ArrowDown');
    press('j');
    expect(document.activeElement).toBe(rows()[2]);
    // One row in the Tab order: the last one reached.
    expect(rows().filter((row) => row.tabIndex === 0)).toEqual([rows()[2]]);
    press('ArrowUp');
    press('k');
    expect(document.activeElement).toBe(rows()[0]);
    press('ArrowUp');
    expect(document.activeElement).toBe(field());
    // Moving is not choosing: the page did not move.
    expect(vm.scrollTo).not.toHaveBeenCalled();
  });

  it('shows the best result of another query, and the one that the arrow keys reach', () => {
    show(fakeVm());
    const body = () => q(`#${PANEL_BODY_ID}`);
    typed('article');
    body().scrollTop = 300;
    expect(body().scrollTop).toBe(300);
    typed('arti');
    expect(body().scrollTop).toBe(0);

    const reached: Element[] = [];
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element, options) {
      reached.push(this);
      expect(options).toEqual({ block: 'nearest' });
    });
    field().focus();
    press('ArrowDown');
    press('ArrowDown');
    expect(reached).toEqual(rows().slice(0, 2));
  });

  it('never acts on j, k, "/" or an arrow while a text is typed', () => {
    const vm = fakeVm();
    show(vm);
    field().focus();
    for (const key of ['j', 'k', '/', 'ArrowUp', 'ArrowLeft']) {
      expect(press(key, field()).defaultPrevented, key).toBe(false);
    }
    typed('jk');
    for (const key of ['j', 'k', '/']) expect(press(key, field()).defaultPrevented, key).toBe(false);
    expect(document.activeElement).toBe(field());
    expect(vm.scrollTo).not.toHaveBeenCalled();
    // The keys of an input method are its own.
    typed('governance');
    press('Escape', field(), { isComposing: true });
    expect(field().value).toBe('governance');
  });

  it('goes to the field with "/", from anywhere but another field', () => {
    show(fakeVm());
    typed('governance');
    rows()[0]!.focus();
    // With Shift: "/" is on the 7 of a German keyboard.
    expect(press('/', rows()[0], { shiftKey: true }).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(field());
    const checkbox = q('.toggle-row input');
    checkbox.focus();
    press('/', checkbox);
    expect(document.activeElement).toBe(field());
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(press('/', document.body, init).defaultPrevented).toBe(false);
    }
    const area = document.createElement('textarea');
    container.append(area);
    area.focus();
    expect(press('/', area).defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(area);
    area.remove();
  });

  it('clears with Escape and gives the focus back to the list, on the article in view', () => {
    for (const from of ['field', 'result', 'page'] as const) {
      show(fakeVm({ visibleUnitId: 'art-6' }));
      typed('article');
      if (from === 'field') field().focus();
      else if (from === 'result') rows()[1]!.focus();
      else (document.activeElement as HTMLElement).blur();
      press('Escape');
      expect(field().value, from).toBe('');
      expect(document.activeElement, from).toBe(q('.outline-unit[data-active="true"]'));
    }
  });

  it('empties the field with Clear, and keeps the focus in it', () => {
    show(fakeVm());
    typed('article');
    click(buttonNamed(message('searchClear')));
    expect(field().value).toBe('');
    expect(document.activeElement).toBe(field());
    expect(container.querySelector('.outline-tree')).not.toBeNull();
    // Down from an empty field: the list.
    press('ArrowDown');
    expect(document.activeElement).toBe(q('.outline-unit[data-active="true"]'));
  });

  it('forgets the query when another document loads, and not when the same one is read again', () => {
    const vmOf = (url: string) => fakeVm({ state: { kind: 'ready', tabId: 1, document: legalText({ url }) } });
    show(vmOf(URL_A));
    typed('governance');
    show(vmOf(`${URL_A}#art_6`));
    expect(field().value).toBe('governance');
    show(vmOf(`${URL_A}&other`));
    expect(field().value).toBe('');
    expect(container.querySelector('.outline-tree')).not.toBeNull();
    show(vmOf(URL_A));
    expect(field().value).toBe('');
  });

  it('reads the number of results out once the typing stops', async () => {
    show(fakeVm());
    typed('annex');
    typed('governance');
    await settle(COUNT_DELAY_MS / 2);
    expect(q('[role="status"]').textContent).toBe('');
    await settle(COUNT_DELAY_MS / 2 + ANNOUNCE_DELAY_MS + 60);
    expect(q('[role="status"]').textContent).toBe('1 result');
    typed('banana');
    await settle(COUNT_DELAY_MS + ANNOUNCE_DELAY_MS + 60);
    expect(q('[role="status"]').textContent).toBe(message('searchNothing'));
  });

  it('moves the focus to the field after "Not now" when the results hide the tabs', () => {
    show(fakeVm({ showReviewPrompt: true, reviewUrl: 'https://example.org/reviews' }));
    typed('governance');
    click(buttonNamed(message('reviewDismiss')));
    expect(document.activeElement).toBe(field());
  });
});

describe('start screen', () => {
  const HOME = 'https://www.cssf.lu/en/';
  const homePage = (overrides: Partial<RegDocument> = {}): PanelState => ({
    kind: 'ready',
    tabId: 1,
    document: emptyDocument({ source: 'cssf', url: HOME, title: 'CSSF', pageKind: 'listing', ...overrides }),
  });

  it.each([
    ['a page no adapter reads (EUR-Lex home page, summary)', { kind: 'no-text' } as const],
    ['a page read without any entry (CSSF home page)', homePage()],
  ])('offers texts to open on %s, without outline, search or export', (_, state) => {
    const vm = fakeVm({ state, graph: null, visibleUnitId: null });
    show(vm);
    expect(q('h1').textContent).toBe('ZeRegLens');
    expect(q('main p').textContent).toBe(message('startIntro'));
    expect(container.textContent).not.toContain(message('noArticles'));
    expect(container.textContent).not.toContain(message('panelUnsupportedHint'));
    expect(container.querySelector('.export-bar, .tab-bar, .search-row, .toggle-row')).toBeNull();
    const links = [...container.querySelectorAll<HTMLAnchorElement>('a.start-text')];
    expect(links.map((a) => a.href)).toEqual(startTexts('en').map((text) => text.url));
    expect(buttonOrLink(message('settingsLink'))).toBeTruthy();
    expect(q('.panel-footer-disclaimer').textContent).toBe(message('panelFooterDisclaimer'));

    // In the tab of the page: the panel stays open and reads the text.
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });
    links[0]!.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(vm.openInTab).toHaveBeenCalledExactlyOnceWith(links[0]!.href);
    // With a modifier, the browser opens it where the reader asks.
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    links[1]!.addEventListener('click', (e) => {
      expect(e.defaultPrevented).toBe(false);
      e.preventDefault();
    });
    links[1]!.dispatchEvent(modified);
    expect(vm.openInTab).toHaveBeenCalledTimes(1);
  });

  const buttonOrLink = (name: string) =>
    [...container.querySelectorAll('a, button')].find((element) => element.textContent === name);

  it('keeps the notice and the title of a document that has no text of its own', () => {
    show(
      fakeVm({
        state: homePage({ title: 'Regulation (EU) No 1/2020', pageKind: 'landing', notices: ['landing-page'] }),
        graph: null,
      }),
    );
    expect(q('h1').textContent).toBe('Regulation (EU) No\u00a01/2020');
    expect(q('.notice-banner').textContent).toBe(message('noticeLandingPage'));
    expect(container.querySelectorAll('a.start-text').length).toBeGreaterThan(5);
  });

  it('does not say that the page has no text: a whole act may be there in a view it cannot read', () => {
    // The bilingual view of EUR-Lex: title, notice, and no article recognised.
    const url = 'https://eur-lex.europa.eu/legal-content/EN-FR/TXT/?uri=CELEX:32022R2554';
    const state = homePage({ url, source: 'eurlex', pageKind: 'legal-text', notices: ['multilingual-view'] });
    show(fakeVm({ state, graph: null }));
    expect(q('.notice-banner').textContent).toBe(message('noticeMultilingual'));
    expect(q('main p').textContent).toBe(message('startIntro'));
    expect(container.textContent).not.toMatch(/no text/i);
    // Nor in French and German.
    expect(fr.startIntro.message).not.toMatch(/texte à lire|pas de texte|aucun texte/i);
    expect(de.startIntro.message).not.toMatch(/kein(?:en)? Text/i);
  });

  it('is not for the pages of other sites, nor for a document with one entry of any kind', () => {
    show(fakeVm({ state: { kind: 'unsupported' } }));
    expect(q('.status-screen').textContent).toBe(message('panelUnsupported') + message('panelUnsupportedHint'));
    const { recitals, annexes, articles } = legalText();
    for (const entries of [{ recitals }, { annexes }, { articles }]) {
      show(fakeVm({ state: homePage(entries), graph: null }));
      expect(container.querySelector('.start-screen')).toBeNull();
      expect(container.querySelector('.export-bar')).not.toBeNull();
    }
  });
});

describe('outline', () => {
  it('ends with collapsed Recitals and Annexes groups that scroll the page', () => {
    const vm = fakeVm();
    show(vm);
    const toggles = [...container.querySelectorAll<HTMLButtonElement>('.outline-group-toggle')];
    expect(toggles.map((toggle) => toggle.querySelector('.name')?.textContent)).toEqual([
      message('outlineRecitals'),
      message('outlineAnnexes'),
    ]);
    expect(toggles.map((toggle) => toggle.getAttribute('aria-expanded'))).toEqual(['false', 'false']);
    expect(container.querySelector('.outline-group-items')).toBeNull();

    click(toggles[0]!);
    const items = q(`#${CSS.escape(toggles[0]!.getAttribute('aria-controls') ?? '')}`);
    expect(items.getAttribute('lang')).toBe('en');
    const rows = [...items.querySelectorAll('[role="link"]')];
    expect(rows.map((row) => row.textContent)).toEqual([
      '(1) In the digital age, information and communication technology supports complex systems.',
      '(2) The use of ICT has gained a pivotal role in the financial sector.',
    ]);
    click(rows[1]!);
    expect(vm.scrollTo).toHaveBeenCalledWith('rct-2');

    click(toggles[1]!);
    const annex = [...container.querySelectorAll('.outline-group-items [role="link"]')].find(
      (row) => row.textContent === 'ANNEX I: Requirements',
    );
    click(annex!);
    expect(vm.scrollTo).toHaveBeenCalledWith('anx-I');
  });

  it('shows no raw outline kind, and marks the article in view with aria-current', () => {
    const document = legalText({
      outline: [
        {
          id: 'cpt-II',
          kind: 'chapter',
          label: 'CHAPTER II',
          title: 'ICT risk management',
          children: [],
          articleIds: ['art-5', 'art-6'],
        },
      ],
      rootArticleIds: ['art-7', 'art-8', 'art-9'],
    });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document } }));
    expect(q('.outline-label').textContent).toBe('CHAPTER II ICT risk management');
    expect(container.querySelector('.outline-label .kind')).toBeNull();
    const current = [...container.querySelectorAll('[aria-current]')];
    expect(current.map((row) => [row.textContent, row.getAttribute('aria-current')])).toEqual([
      ['Article 5: General principles', 'location'],
    ]);
  });

  it('translates the notices', () => {
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: legalText({ notices: ['consolidated', 'partial'] }) } }));
    expect([...container.querySelectorAll('.notice-banner')].map((n) => n.textContent)).toEqual([
      message('noticeConsolidated'),
      message('noticePartial'),
    ]);
  });
});

describe('tabs and keyboard', () => {
  it('follows the tab pattern: ids, aria-controls, roving tabindex, arrow keys', () => {
    const vm = fakeVm();
    show(vm);
    const outline = q(`#${TAB_IDS.outline}`) as HTMLButtonElement;
    const articles = q(`#${TAB_IDS.articles}`) as HTMLButtonElement;
    expect(outline.getAttribute('aria-controls')).toBe(PANEL_BODY_ID);
    expect([outline.tabIndex, articles.tabIndex]).toEqual([0, -1]);
    const body = q(`#${PANEL_BODY_ID}`);
    expect(body.getAttribute('role')).toBe('tabpanel');
    expect(body.getAttribute('aria-labelledby')).toBe(TAB_IDS.outline);

    void act(() => {
      outline.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    });
    expect(vm.setTab).toHaveBeenCalledWith('articles');
    void act(() => {
      outline.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    });
    expect(vm.setTab).toHaveBeenLastCalledWith('articles');

    show({ ...vm, tab: 'articles' });
    expect([outline.tabIndex, articles.tabIndex]).toEqual([-1, 0]);
    expect(body.getAttribute('aria-labelledby')).toBe(TAB_IDS.articles);
  });

  it('moves between articles with j/k and arrows, and handles the key', () => {
    const vm = fakeVm();
    show(vm);
    const down = new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true });
    void act(() => {
      document.body.dispatchEvent(down);
    });
    expect(vm.scrollTo).toHaveBeenCalledWith('art-6');
    expect(down.defaultPrevented).toBe(true);
  });

  it('ignores modifiers, fields and the unit detail pane', () => {
    const vm = fakeVm();
    show(vm);
    const fire = (target: Element, init: KeyboardEventInit) => {
      void act(() => {
        target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      });
    };
    fire(document.body, { key: 'ArrowDown', ctrlKey: true });
    fire(document.body, { key: 'j', metaKey: true });
    fire(q('.unit-detail .section-header'), { key: 'ArrowDown' });
    const input = q('.toggle-row input');
    fire(input, { key: 'k' });
    expect(vm.scrollTo).not.toHaveBeenCalled();
  });

  it('navigationStep maps keys to a direction', () => {
    const key = (init: KeyboardEventInit) => navigationStep(new KeyboardEvent('keydown', init));
    expect([key({ key: 'ArrowDown' }), key({ key: 'j' }), key({ key: 'ArrowUp' }), key({ key: 'k' })]).toEqual([
      1, 1, -1, -1,
    ]);
    expect([key({ key: 'j', altKey: true }), key({ key: 'ArrowUp', shiftKey: true }), key({ key: 'x' })]).toEqual([
      null,
      null,
      null,
    ]);
  });
});

describe('glossary', () => {
  it('prints the source only when the definition does not already end with its citation', () => {
    expect(definitionCitesSource('An undertaking providing ICT services (DORA, Art. 3(19)).')).toBe(true);
    expect(definitionCitesSource('Abbreviation (see DORA, Art. 1(1)(a)(i)).')).toBe(true);
    expect(definitionCitesSource('Une entreprise qui fournit des services TIC (DORA, art. 3, point 19).')).toBe(true);
    expect(definitionCitesSource('A provider of cloud services (EBA Guidelines on outsourcing).')).toBe(false);
    expect(definitionCitesSource('A plain definition.')).toBe(false);
    // An act entry already names the act's number at its start, in its own language.
    expect(
      definitionCitesSource(
        'Règlement (UE) 2022/2554 sur la résilience opérationnelle numérique du secteur financier.',
        'Regulation (EU) 2022/2554',
      ),
    ).toBe(true);
    expect(definitionCitesSource('A regulation on digital resilience.', 'Regulation (EU) 2022/2554')).toBe(false);
    expect(definitionCitesSource('A plain definition.', 'EBA Guidelines on outsourcing')).toBe(false);

    show(
      fakeVm({
        glossary: [
          {
            id: 'ict-third-party',
            term: 'ICT third-party service provider',
            definition: 'An undertaking providing ICT services (DORA, Art. 3(19)).',
            source: 'DORA, Art. 3(19)',
            start: 0,
            end: 1,
          },
          {
            id: 'cloud',
            term: 'cloud service',
            definition: 'A service delivered over the network.',
            source: 'EBA Guidelines on outsourcing',
            start: 2,
            end: 3,
          },
        ],
      }),
    );
    const glossary = section(message('glossaryTitle'));
    click(glossary.querySelector('.section-header')!);
    expect([...glossary.querySelectorAll('.term-source')].map((s) => s.textContent)).toEqual([
      'EBA Guidelines on outsourcing',
    ]);
  });

  it('prints no extra source line for any entry of the shipped glossary, in English or French', () => {
    const { entries } = glossaryJson as unknown as {
      entries: { id: string; source: string; en: { definition: string }; fr: { definition: string } }[];
    };
    expect(entries.length).toBeGreaterThan(60);
    const repeated = entries.flatMap((entry) =>
      (['en', 'fr'] as const)
        .filter((lang) => !definitionCitesSource(entry[lang].definition, entry.source))
        .map((lang) => `${entry.id}:${lang}`),
    );
    expect(repeated).toEqual([]);
  });
});

describe('exports', () => {
  it('pass the date of the click, the version, who wrote each summary and the key terms', () => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ manifest_version: 3, name: 'x', version: '0.1.2' });
    const vm = fakeVm({
      summaryExport: {
        summaries: { 'art-5': ['Bullet.'] },
        summaryMeta: { 'art-5': { provider: 'local', model: 'gemini-nano (Summarizer API)' } },
      },
    });
    const document = legalText();
    const { input, report } = exportRequest(document, vm, 'en', new Date('2026-11-27T10:00:00Z'));
    expect(report).toEqual({ exportedAt: '2026-11-27T10:00:00.000Z', generator: 'ZeRegLens 0.1.2' });
    expect(input.summaries).toEqual({ 'art-5': ['Bullet.'] });
    expect(input.summaryMeta?.['art-5']?.provider).toBe('local');
    expect(input.keyTerms).toEqual({ 'art-5': ['ICT risk'] });
  });

  it('writes JSON with the export metadata, and CSV with the separator of the settings', async () => {
    vi.spyOn(fakeBrowser.runtime, 'getManifest').mockReturnValue({ manifest_version: 3, name: 'x', version: '0.1.2' });
    const blobs: Blob[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      blobs.push(blob as Blob);
      return 'blob:test';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const vm = fakeVm({
      csvSeparator: ';',
      summaryExport: {
        summaries: { 'art-5': ['Bullet.'] },
        summaryMeta: { 'art-5': { provider: 'remote', model: 'mistral-small' } },
      },
    });
    show(vm);

    click(buttonNamed(message('exportJson')));
    const json = JSON.parse(await blobs[0]!.text()) as Record<string, unknown> & {
      units: { id: string; summaryProvider: string | null; keyTerms: string[] }[];
    };
    expect(json.generator).toBe('ZeRegLens 0.1.2');
    expect(typeof json.exportedAt).toBe('string');
    expect(json.summaryNotice).toBe(en.summaryDisclaimer.message);
    expect(json.units[0]).toMatchObject({ id: 'art-5', summaryProvider: 'remote', keyTerms: ['ICT risk'] });

    click(buttonNamed(message('exportCsv')));
    const csv = await blobs[1]!.text();
    const header = csv.replace(/^\uFEFF/, '').split('\r\n')[0] ?? '';
    expect(header.split(';')).toContain('ai_summary');
    expect(header).not.toContain(',');
  });
});

describe('other screens', () => {
  it('offers Retry on the error screen, with the detail collapsed', () => {
    const vm = fakeVm({ state: { kind: 'error', detail: 'TypeError: x is undefined' } });
    show(vm);
    expect(q('[role="alert"]:not(.sr-only)').textContent).toBe(message('panelError'));
    expect(q('.hint').textContent).toBe(message('panelErrorHint'));
    expect(q('details code').textContent).toBe('TypeError: x is undefined');
    click(buttonNamed(message('actionRetry')));
    expect(vm.retry).toHaveBeenCalledTimes(1);
  });

  it('links the privacy policy under the first-run notice', () => {
    show(fakeVm({ state: { kind: 'consent-required' } }));
    const link = q('a.privacy-link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe(PRIVACY_POLICY_URL);
    expect(link.target).toBe('_blank');
    expect(link.rel.split(' ').sort()).toEqual(['noopener', 'noreferrer']);
    expect(link.textContent).toBe(message('panelPrivacyLink'));
  });

  it('shows the review banner only when the view model asks for it, and keeps the footer disclaimer', () => {
    show(fakeVm({ showReviewPrompt: true, reviewUrl: null }));
    expect(container.querySelector('.review-banner')).toBeNull();
    expect(q('.panel-footer-disclaimer').textContent).toBe(en.panelFooterDisclaimer.message);

    const vm = fakeVm({ showReviewPrompt: true, reviewUrl: 'https://chromewebstore.google.com/detail/x/reviews' });
    show(vm);
    const rate = q('.review-banner a') as HTMLAnchorElement;
    expect(rate.getAttribute('href')).toBe('https://chromewebstore.google.com/detail/x/reviews');
    expect(rate.target).toBe('_blank');
    expect(rate.rel.split(' ').sort()).toEqual(['noopener', 'noreferrer']);
    click(buttonNamed(message('reviewDismiss')));
    expect(vm.dismissReviewPrompt).toHaveBeenCalledTimes(1);
  });

  it('tags the regulation text with the language of the document', () => {
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: legalText({ language: 'fr' }) } }));
    expect(q('.panel-title').getAttribute('lang')).toBe('fr');
    expect(q('.unit-detail-header').getAttribute('lang')).toBe('fr');
  });
});

describe('structure and keyboard focus', () => {
  it('has one h1, an h2 for the article in view, an h3 per section, and a main landmark', () => {
    show(fakeVm({ glossary: [] }));
    expect(container.querySelectorAll('h1')).toHaveLength(1);
    expect(q('h1').className).toBe('panel-title');
    expect([...container.querySelectorAll('h2')].map((h) => h.className)).toEqual(['unit-detail-header']);
    const sections = container.querySelectorAll('.section');
    expect(container.querySelectorAll('h3.section-heading')).toHaveLength(sections.length);
    for (const heading of container.querySelectorAll('h3.section-heading')) {
      expect(heading.querySelector('button[aria-expanded][aria-controls]')).not.toBeNull();
    }
    const main = q('main');
    expect(main.querySelector(`#${PANEL_BODY_ID}`)).not.toBeNull();
    expect(main.querySelector('.panel-header')).toBeNull();
    expect(main.querySelector('.panel-footer-disclaimer')).toBeNull();
  });

  it('puts one row of the list in the Tab order: the article in view, else the first', () => {
    show(fakeVm({ tab: 'articles' }));
    const rows = () => [...container.querySelectorAll<HTMLElement>(`#${PANEL_BODY_ID} [role="link"]`)];
    expect(
      rows()
        .filter((row) => row.tabIndex === 0)
        .map((row) => row.textContent),
    ).toEqual(['Article 5General principles']);
    show(fakeVm({ tab: 'articles', visibleUnitId: null }));
    expect(rows().filter((row) => row.tabIndex === 0)).toHaveLength(1);
    expect(rows()[0]?.tabIndex).toBe(0);

    show(fakeVm({ tab: 'outline', visibleUnitId: 'art-6' }));
    const focusable = rows().filter((row) => row.tabIndex === 0);
    expect(focusable.map((row) => row.textContent)).toEqual(['Article 6: Governance']);
  });

  it('moves the focus with the highlight when an arrow key is pressed on a focused row', () => {
    const vm = fakeVm({ tab: 'articles' });
    show(vm);
    const active = q(`#${PANEL_BODY_ID} [data-active="true"]`);
    active.focus();
    void act(() => {
      active.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    });
    expect(vm.scrollTo).toHaveBeenCalledWith('art-6');
    // The page scrolls, and the content script reports the new article in view.
    show({ ...vm, visibleUnitId: 'art-6' });
    expect(document.activeElement?.textContent).toBe('Article 6Governance');
    expect(document.activeElement?.getAttribute('data-active')).toBe('true');
  });

  it('keeps the focus on the selected row when the keys come faster than the page is drawn', async () => {
    const view = legalText();
    const ids = view.articles.map((unit) => unit.id);
    // As the PDF client does: the view model follows each choice at once.
    function Host() {
      const [visibleUnitId, setVisible] = useState('art-5');
      const vm = fakeVm({ state: { kind: 'ready', tabId: 1, document: view }, visibleUnitId, scrollTo: setVisible });
      return <Panel vm={vm} />;
    }
    void act(() => {
      render(<Host />, container);
    });
    q(`#${PANEL_BODY_ID} [data-active="true"]`).focus();
    for (let press = 0; press < 6; press++) {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }),
      );
      // Preact draws in a microtask, its passive effects come later.
      for (let turn = 0; turn < 5; turn++) await Promise.resolve();
      const expected = ids[Math.min(press + 1, ids.length - 1)];
      expect(document.activeElement?.getAttribute('data-active')).toBe('true');
      expect(document.activeElement?.textContent).toContain(`Article ${expected?.slice(4) ?? ''}`);
    }
  });

  it('keeps the focus in the summary section when Summarize removes itself', () => {
    const vm = fakeVm();
    show(vm);
    const summarize = buttonNamed(message('unitSummarize'));
    summarize.focus();
    click(summarize);
    expect(vm.requestSummary).toHaveBeenCalledTimes(1);
    show({ ...vm, summaries: { 'art-5': { loading: true } } });
    const body = section(message('summaryTitle')).querySelector('.section-body');
    expect(document.activeElement).toBe(body);
  });

  it('moves the focus to the selected tab after "Not now"', () => {
    const vm = fakeVm({ showReviewPrompt: true, reviewUrl: 'https://chromewebstore.google.com/detail/x/reviews' });
    show(vm);
    click(buttonNamed(message('reviewDismiss')));
    expect(vm.dismissReviewPrompt).toHaveBeenCalledTimes(1);
    expect(document.activeElement?.id).toBe(TAB_IDS.outline);
  });

  it('names the navigation keys, as text and in aria-keyshortcuts', () => {
    show(fakeVm());
    expect(q(`#${PANEL_BODY_ID}`).getAttribute('aria-keyshortcuts')).toBe('j k ArrowDown ArrowUp');
    expect(q('.panel-shortcuts-hint').textContent).toBe(message('panelShortcutsHint'));
    show(fakeVm({ visibleUnitId: null }));
    expect(container.querySelector('.panel-shortcuts-hint')).toBeNull();
  });

  it('describes the page links toggle for screen readers', () => {
    show(fakeVm());
    const input = q('.toggle-row input');
    const description = q(`#${CSS.escape(input.getAttribute('aria-describedby') ?? '')}`);
    expect(description.textContent).toBe(message('optionsPageLinksDesc'));
    expect(q('.toggle-row').title).toBe(message('optionsPageLinksDesc'));
  });

  it('offers Settings next to Retry for a text too long for the model', () => {
    expect(ERROR_EXPLANATIONS['too-long']).toEqual({ key: 'aiErrorTooLong', action: 'settings' });
    show(fakeVm({ summaries: { 'art-5': { loading: false, error: { code: 'too-long', detail: 'quota' } } } }));
    expect(buttonNamed(message('actionRetry'))).toBeTruthy();
    expect(buttonNamed(message('aiOpenSettings'))).toBeTruthy();
  });
});

describe('document language and sources', () => {
  it('writes the French colon, with a no-break space, between a label and its heading', () => {
    const document = legalText({ language: 'fr' });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document } }));
    const rows = [...container.querySelectorAll(`#${PANEL_BODY_ID} [role="link"]`)].map((row) => row.textContent);
    expect(rows).toContain('Article 5 : General principles');
    show(fakeVm());
    expect([...container.querySelectorAll(`#${PANEL_BODY_ID} [role="link"]`)].map((row) => row.textContent)).toContain(
      'Article 5: General principles',
    );
  });

  it('says when a German document falls back to the English glossary', () => {
    const glossary = [
      {
        id: 'ict-risk',
        term: 'ICT risk',
        definition: 'A risk (DORA, Art. 3(5)).',
        source: 'DORA, Art. 3(5)',
        start: 0,
        end: 1,
      },
    ];
    show(fakeVm({ glossary, state: { kind: 'ready', tabId: 1, document: legalText({ language: 'de' }) } }));
    const de = section(message('glossaryTitle'));
    click(de.querySelector('.section-header')!);
    expect(q('.glossary-note').textContent).toBe(message('glossaryEnglishOnly'));
    expect(q('.glossary-list').getAttribute('lang')).toBe('en');

    show(fakeVm({ glossary }));
    expect(container.querySelector('.glossary-note')).toBeNull();
  });

  it('names the endpoint that received the text of a remote summary', () => {
    const result = { ...summaryResult('remote'), endpoint: 'https://api.mistral.ai' };
    show(fakeVm({ summaries: { 'art-5': { loading: false, result } } }));
    expect(q('.summary-meta').textContent).toBe(
      message('summaryGeneratedRemoteAt', ['mistral-small', 'https://api.mistral.ai']),
    );
  });

  it('adds no space after the short title when the document has no title', () => {
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: legalText({ title: '' }) } }));
    expect(q('.panel-title').textContent).toBe('DORA');
  });

  it('puts the short title in front of a title that does not contain it (DORA)', () => {
    show(fakeVm());
    expect(q('.panel-title').textContent).toBe('DORA Digital Operational Resilience Act');
    expect(q('.panel-title .short').textContent).toBe('DORA');
    expect(q('.panel-title').firstElementChild).toBe(q('.panel-title .short'));
  });

  it('highlights the short title where the title already names it, instead of repeating it', () => {
    const bis = legalText({ source: 'bis', title: 'OPE25 Standardised approach', shortTitle: 'OPE25' });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: bis } }));
    expect(q('.panel-title').textContent).toBe('OPE25 Standardised approach');
    expect(q('.panel-title').textContent.match(/OPE25/g)).toHaveLength(1);
    expect(q('.panel-title .short').textContent).toBe('OPE25');

    const cssf = legalText({ source: 'cssf', title: 'Circular CSSF 22/806 (as amended)', shortTitle: 'CSSF 22/806' });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: cssf } }));
    expect(q('.panel-title').textContent).toBe('Circular CSSF 22/806 (as amended)');
    expect(q('.panel-title .short').textContent).toBe('CSSF 22/806');
    expect(q('.panel-title').getAttribute('title')).toBe('Circular CSSF 22/806 (as amended)');
  });

  it('keeps "Nº" and "No" on the line of the act number, in the shown title only', () => {
    const title = 'RÈGLEMENT (UE) Nº 575/2013 DU PARLEMENT EUROPÉEN, modifiant le règlement (UE) nº 648/2012';
    const crr = legalText({ title, shortTitle: 'CRR', language: 'fr' });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: crr } }));
    expect(q('.panel-title').textContent).toBe(
      'CRR RÈGLEMENT (UE) Nº\u00a0575/2013 DU PARLEMENT EUROPÉEN, modifiant le règlement (UE) nº\u00a0648/2012',
    );
    expect(q('.panel-title').getAttribute('title')).toBe(title);

    const en = legalText({ title: 'REGULATION (EU) No 575/2013 OF THE EUROPEAN PARLIAMENT', shortTitle: 'CRR' });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: en } }));
    expect(q('.panel-title').textContent).toBe('CRR REGULATION (EU) No\u00a0575/2013 OF THE EUROPEAN PARLIAMENT');
  });

  it('names the Q&A number once when the title starts with it', () => {
    const title = '2024_7178 Elaboration on the meaning of a separated and dedicated network';
    const qa = legalText({ source: 'eba', title, shortTitle: 'Q&A 2024_7178' });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: qa } }));
    expect(q('.panel-title').textContent).toBe(
      'Q&A 2024_7178 Elaboration on the meaning of a separated and dedicated network',
    );
    expect(q('.panel-title .short').textContent).toBe('Q&A 2024_7178');
    expect(q('.panel-title').getAttribute('title')).toBe(title);

    // A title that only starts like the number is not the number.
    const other = legalText({ source: 'eba', title: '2024_71789 Other question', shortTitle: 'Q&A 2024_7178' });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: other } }));
    expect(q('.panel-title').textContent).toBe('Q&A 2024_7178 2024_71789 Other question');
  });

  it('shows the heading of a cited division, named with its chapter', () => {
    const base = legalText();
    const document = legalText({
      outline: [
        {
          id: 'cpt-V',
          kind: 'chapter',
          label: 'CHAPTER V',
          number: 'V',
          children: [
            {
              id: 'cpt-V.sct-II',
              kind: 'section',
              label: 'Section II',
              number: 'II',
              title: 'Oversight Framework',
              children: [],
              articleIds: ['art-7', 'art-8', 'art-9'],
            },
          ],
          articleIds: ['art-5', 'art-6'],
        },
      ],
      rootArticleIds: [],
      articles: base.articles.map((unit) =>
        unit.id === 'art-5' ? { ...unit, text: 'Chapter V, Section II applies.', paragraphs: [{ text: 'x' }] } : unit,
      ),
    });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document }, graph: buildRefGraph(document) }));
    const refs = section(message('refsTitle'));
    click(refs.querySelector('.section-header')!);
    expect([...refs.querySelectorAll('a.ref-link')].map((row) => row.textContent)).toContain(
      'Chapter V, Section II: Oversight Framework',
    );
  });
});

describe('PDF', () => {
  const PDF_URL = 'https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf';
  const pdfState = (rest: Partial<PdfState> = {}): PdfState => ({ kind: 'pdf', tabId: 1, url: PDF_URL, ...rest });

  function point(number: string, text: string, page: number): Article {
    const label = `Point ${number}`;
    return { id: `pt-${number}`, kind: 'paragraph', number, label, path: [], paragraphs: [{ text }], text, page };
  }

  /** Chapter 1 holds point 1, section 1.1 with point 2, then point 3 after the section. */
  function circular(): RegDocument {
    return emptyDocument({
      source: 'cssf',
      url: PDF_URL,
      title: 'Circular CSSF 22/806',
      pageKind: 'legal-text',
      outline: [
        {
          ...{ id: 'chp-1', kind: 'chapter', label: 'Chapter 1', title: 'Scope', articleIds: ['pt-1', 'pt-3'] },
          children: [
            { id: 'sct-1', kind: 'section', label: 'Section 1.1', children: [], articleIds: ['sec-1', 'pt-2'] },
          ],
        },
      ],
      articles: [
        point('1', 'The first point.', 5),
        {
          ...point('9', 'Words under the heading.', 5),
          id: 'sec-1',
          kind: 'section',
          label: 'Section 1.1',
          title: 'Rules',
        },
        point('2', 'The second point.', 6),
        point('3', 'The third point.', 6),
      ],
      pdf: {
        pageCount: 46,
        pageHeights: [],
        positions: {
          'chp-1': { page: 5, top: 700 },
          'pt-1': { page: 5, top: 600 },
          'sct-1': { page: 5, top: 400 },
          'sec-1': { page: 5, top: 390 },
          'pt-2': { page: 6, top: 700 },
          'pt-3': { page: 6, top: 500 },
        },
        footnotes: 2,
      },
    });
  }

  it('explains what the click does, names the site, and reads only on the click', () => {
    const vm = fakeVm({ state: pdfState() });
    show(vm);
    const screen = q('.status-screen');
    expect(screen.textContent).toContain(message('panelPdf'));
    expect(screen.textContent).toContain(message('pdfOfferHint', 'www.cssf.lu'));
    expect(vm.readPdf).not.toHaveBeenCalled();
    click(buttonNamed(message('pdfRead')));
    expect(vm.readPdf).toHaveBeenCalledTimes(1);
  });

  it('names the button as asked in the three languages', () => {
    expect([en, fr, de].map((catalogue) => catalogue.pdfRead.message)).toEqual([
      'Read this PDF',
      'Lire ce PDF',
      'Diese PDF lesen',
    ]);
  });

  it('shows the progress with a Cancel button that keeps the focus', async () => {
    show(fakeVm({ state: pdfState() }));
    const button = buttonNamed(message('pdfRead'));
    button.focus();
    const vm = fakeVm({ state: pdfState({ progress: { step: 'downloading', done: 0 } }) });
    show(vm);
    expect(q('.status-screen progress').hasAttribute('value')).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(button.textContent).toBe(message('pdfCancel'));
    click(button);
    expect(vm.cancelPdf).toHaveBeenCalledTimes(1);
    await settle();
    expect(q('[role="status"]').textContent).toBe(message('pdfDownloading'));

    show(fakeVm({ state: pdfState({ progress: { step: 'reading', done: 12, total: 83 } }) }));
    expect(q('.status-screen p').textContent).toBe('Reading page 12 of 83…');
    expect(q('.status-screen progress').getAttribute('value')).toBe('12');
    expect(q('.status-screen progress').getAttribute('max')).toBe('83');
  });

  it('writes the size received so far in the format of the reader', () => {
    const done = 1.5 * 1024 * 1024;
    expect(pdfProgressText({ step: 'downloading', done })).toBe('Downloading the PDF… 1.5 MB');
    vi.spyOn(fakeBrowser.i18n, 'getUILanguage').mockReturnValue('fr');
    expect(pdfProgressText({ step: 'downloading', done })).toContain('1,5');
    expect(pdfProgressText({ step: 'reading', done: 0 })).toBe(message('pdfOpening'));
  });

  it.each(Object.keys(PDF_FAILURES) as (keyof typeof PDF_FAILURES)[])('explains the failure "%s"', (reason) => {
    const vm = fakeVm({ state: pdfState({ failure: { reason, detail: 'Raw detail' } }) });
    show(vm);
    const { message: text, retry, webPage } = PDF_FAILURES[reason];
    expect(text()).not.toMatch(/^pdf|\$\d/);
    expect(q('.status-screen [role="alert"]').textContent).toBe(text());
    expect(q('.status-screen').textContent.includes(message('pdfWebPageHint'))).toBe(webPage ?? false);
    expect(q('.tech-details code').textContent).toBe('Raw detail');
    const buttons = [...container.querySelectorAll('.status-screen button')];
    expect(buttons.map((b) => b.textContent)).toEqual(retry ? [message('actionRetry')] : []);
    if (retry) {
      click(buttons[0]!);
      expect(vm.readPdf).toHaveBeenCalledTimes(1);
    }
  });

  it('names the limits, and tells a scan from a file that is too big', () => {
    expect(PDF_FAILURES['too-large'].message()).toContain('15 MB');
    expect(PDF_FAILURES['too-many-pages'].message()).toContain('500');
    expect(PDF_FAILURES['no-text-layer'].message()).toContain('scan');
  });

  it('shows the outline in the order of the pages, with the first words of each point and its page', () => {
    const vm = fakeVm({ state: { kind: 'ready', tabId: 1, document: circular() }, visibleUnitId: 'pt-1' });
    show(vm);
    expect([...container.querySelectorAll('.outline-label, .outline-unit')].map((row) => row.textContent)).toEqual([
      'Chapter 1 Scopep. 5',
      'Point 1: The first point.p. 5',
      'Section 1.1p. 5',
      'Words under the heading.p. 5',
      'Point 2: The second point.p. 6',
      'Point 3: The third point.p. 6',
    ]);
    expect(q('.unit-detail-header').textContent).toBe('Point 1p. 5');
    click(container.querySelectorAll('.outline-label')[1]!);
    expect(vm.scrollTo).toHaveBeenLastCalledWith('sct-1');
  });

  it('has no page links option, says where the text comes from, and exports links to the pages', () => {
    const document = circular();
    const vm = fakeVm({ state: { kind: 'ready', tabId: 1, document } });
    show(vm);
    expect(container.querySelector('.toggle-row')).toBeNull();
    expect(q('.notice-banner').textContent).toBe(message('pdfNotice', '46'));
    const json = JSON.parse(toJson(exportRequest(document, vm, 'en').input)) as { units: { anchorUrl: string }[] };
    expect(json.units.map((unit) => unit.anchorUrl)).toEqual([5, 5, 6, 6].map((page) => `${PDF_URL}#page=${page}`));
    show(fakeVm());
    expect(container.querySelector('.toggle-row')).not.toBeNull();
  });

  it('moves the focus to the selected tab when the document arrives', () => {
    show(fakeVm({ state: pdfState({ progress: { step: 'reading', done: 46, total: 46 } }) }));
    buttonNamed(message('pdfCancel')).focus();
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document: circular() } }));
    expect(document.activeElement?.id).toBe(TAB_IDS.outline);
  });

  it('does not print a heading without a number twice', () => {
    const document = circular();
    const [chapter] = document.outline;
    const section = chapter!.children[0]!;
    section.label = 'Governance';
    const unit = document.articles.find((article) => section.articleIds[0] === article.id)!;
    Object.assign(unit, { label: '\u00a7 3', title: 'Governance' });
    show(fakeVm({ state: { kind: 'ready', tabId: 1, document } }));
    const texts = [...container.querySelectorAll('.outline-label, .outline-unit')].map((row) => row.textContent);
    expect(texts.filter((text) => text.includes('Governance'))).toHaveLength(1);
    expect(texts).toContain('Words under the heading.p. 5');
  });

  it('offers the web page of a EUR-Lex act when parts of its PDF were not recognised', () => {
    const address = (path: string) => `https://eur-lex.europa.eu/legal-content/EN/TXT/${path}?uri=CELEX:31977L0780`;
    const act = { ...circular(), source: 'eurlex' as const, celex: '31977L0780', url: address('PDF/') };
    expect(actWebPage(act)).toBeUndefined();
    const document: RegDocument = { ...act, notices: ['partial'] };
    const vm = fakeVm({ state: { kind: 'ready', tabId: 1, document } });
    show(vm);
    click(buttonNamed(message('pdfWebPage')));
    expect(vm.openInTab).toHaveBeenCalledExactlyOnceWith(address(''));
    expect(actWebPage({ ...circular(), notices: ['partial'] })).toBeUndefined();
  });

  describe('on a landing page', () => {
    const file = (name: string, language?: string, type: 'pdf' | 'other' = 'pdf') => ({
      title: name,
      url: `https://www.cssf.lu/wp-content/uploads/${name}`,
      type,
      ...(language ? { language } : {}),
    });
    const landing = (attachments: RegDocument['attachments'], rest: Partial<RegDocument> = {}) =>
      emptyDocument({
        ...{ source: 'cssf', url: 'https://www.cssf.lu/en/Document/x/', pageKind: 'landing', attachments },
        ...rest,
      });

    it('offers to open the PDF of the document, one per language, the language of the page first', () => {
      const document = landing([
        file('a_fr.pdf', 'fr'),
        file('a_en.pdf', 'en'),
        file('b_en.pdf', 'en'),
        file('form.pdf'),
      ]);
      const vm = fakeVm({ state: { kind: 'ready', tabId: 1, document } });
      show(vm);
      const buttons = [...container.querySelectorAll('.pdf-versions button')];
      expect(buttons.map((b) => b.textContent)).toEqual(['Open the PDF (EN)', 'Open the PDF (FR)']);
      click(buttons[0]!);
      expect(vm.openInTab).toHaveBeenCalledExactlyOnceWith('https://www.cssf.lu/wp-content/uploads/a_en.pdf');
      expect(vm.readPdf).not.toHaveBeenCalled();
    });

    it('names no language when the page gives none', () => {
      show(fakeVm({ state: { kind: 'ready', tabId: 1, document: landing([file('a.pdf')]) } }));
      expect(q('.pdf-versions').textContent).toBe('Open the PDF');
    });

    it('leaves the 24 translations of the EBA to the page, except the languages of the panel', () => {
      const files = ['bg', 'de', 'el', 'en', 'fr', 'sv'].map((language) => file(`gl_${language}.pdf`, language));
      const shown = documentPdfs(landing(files, { source: 'eba' })).map((pdf) => pdf.language);
      expect(shown).toEqual(['en', 'de', 'fr']);
      expect(documentPdfs(landing(files, { source: 'eba', language: 'sv' }))[0]?.language).toBe('sv');
    });

    it('offers nothing without a PDF on a supported site, or on another page', () => {
      expect(documentPdfs(landing([file('a.html', 'en', 'other')]))).toEqual([]);
      expect(documentPdfs(landing([{ title: 'x', url: 'https://example.org/a.pdf', type: 'pdf' }]))).toEqual([]);
      expect(documentPdfs(landing([file('a.pdf')], { source: 'abbl' }))).toEqual([]);
      expect(documentPdfs(landing([file('a.pdf')], { source: 'eba' }))).toHaveLength(1);
      expect(documentPdfs(landing([file('a.pdf')], { source: 'bis' }))).toHaveLength(1);
      expect(documentPdfs(landing([file('a.pdf')], { pageKind: 'listing' }))).toEqual([]);
    });
  });
});

describe('choosing an annex or a recital', () => {
  const open = (title: string) => {
    const toggle = [...container.querySelectorAll<HTMLElement>('.outline-group-toggle')].find((button) =>
      button.textContent.includes(title),
    );
    click(toggle!);
  };
  const rowNamed = (text: string) =>
    [...container.querySelectorAll<HTMLElement>('.outline-unit')].find((row) => row.textContent.includes(text))!;

  it('shows it in the detail pane, instead of the article read before', () => {
    const vm = fakeVm();
    show(vm);
    open(message('outlineAnnexes'));
    click(rowNamed('ANNEX I'));
    expect(vm.scrollTo).toHaveBeenLastCalledWith('anx-I');
    expect(q('.unit-detail').textContent).toBe('ANNEX IRequirements');
    expect(container.querySelectorAll('.outline-tree [data-active="true"]')).toHaveLength(1);
    expect(rowNamed('ANNEX I').getAttribute('data-active')).toBe('true');
    open(message('outlineRecitals'));
    click(rowNamed('(2)'));
    expect(q('.unit-detail-header').textContent).toContain('(2)The use of ICT');
    click(rowNamed('Article 5'));
    expect(q('.unit-label').textContent).toBe('Article 5');
  });

  it('goes back to the article in view when the reader scrolls the page, not while the page moves to the annex', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const vm = fakeVm();
    show(vm);
    open(message('outlineAnnexes'));
    click(rowNamed('ANNEX I'));
    show({ ...vm, visibleUnitId: 'art-9' });
    expect(q('.unit-label').textContent).toBe('ANNEX I');
    now.mockReturnValue(1000 + SCROLL_SETTLE_MS + 1);
    show({ ...vm, visibleUnitId: 'art-8' });
    expect(q('.unit-label').textContent).toBe('Article 8');
  });
});

describe('the panel with its real client', () => {
  function Live() {
    return <Panel vm={usePanel()} />;
  }
  type Loose = Record<string, (...args: unknown[]) => unknown>;
  const spyOnTabs = (name: string) => vi.spyOn(fakeBrowser.tabs as unknown as Loose, name);
  const tab = { id: 7, windowId: 1, url: URL_A };

  async function open(): Promise<void> {
    spyOnTabs('query').mockResolvedValue([tab]);
    spyOnTabs('get').mockResolvedValue(tab);
    spyOnTabs('sendMessage').mockResolvedValue({ ok: true, document: legalText() });
    spyOnTabs('connect').mockReturnValue({
      ...{ postMessage: vi.fn(), disconnect: vi.fn() },
      onMessage: { addListener: vi.fn() },
      onDisconnect: { addListener: vi.fn() },
    });
    void act(() => {
      render(<Live />, container);
    });
    // The effects run at the end of each act: the settings, the tab, then the document.
    for (let round = 0; round < 20 && !container.querySelector('.search-input'); round++) await settle(5);
  }

  it('keeps the query and the results when the reader goes to another tab and back', async () => {
    await open();
    const field = q('.search-input') as HTMLInputElement;
    void act(() => {
      field.value = 'governance';
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    field.focus();
    for (const tabId of [8, 7]) {
      // Not inside act, which would draw the panel once at the end and hide a "Loading" in between.
      await fakeBrowser.tabs.onActivated.trigger({ tabId, windowId: 1 });
      await new Promise((resolve) => setTimeout(resolve, 20));
      // The same element: the panel was not drawn again.
      expect(q('.search-input')).toBe(field);
      expect(field.value).toBe('governance');
      expect(document.activeElement).toBe(field);
      expect(container.querySelectorAll('.search-result')).toHaveLength(1);
    }
  });

  it('moves one article per key, however fast the keys, and shows the one it goes to', async () => {
    await open();
    const label = () => q('.unit-detail .unit-label').textContent;
    const first = [...container.querySelectorAll<HTMLElement>('.outline-unit')][0]!;
    click(first);
    expect(label()).toBe('Article 5');
    for (const expected of ['Article 6', 'Article 7', 'Article 8']) {
      void act(() => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true, cancelable: true }));
      });
      expect(label()).toBe(expected);
    }
  });
});
