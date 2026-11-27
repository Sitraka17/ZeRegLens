/**
 * The side panel view (src/entrypoints/sidepanel/main.tsx) rendered with Preact into happy-dom, from a
 * hand-built view model: the test decides the state, the view is checked for what it shows and calls.
 * Messages come from the English catalogue (tests/setup.ts).
 */
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import de from '@@/public/_locales/de/messages.json';
import en from '@@/public/_locales/en/messages.json';
import fr from '@@/public/_locales/fr/messages.json';
import glossaryJson from '@data/glossary.json';
import { AI_ERROR_CODES, UNAVAILABLE_REASONS, type AiErrorInfo, type SummaryResult } from '@/ai/provider';
import { emptyDocument, type Article, type RegDocument } from '@/core/model';
import { buildRefGraph } from '@/core/refs';
import { DEFAULT_SETTINGS, type Settings } from '@/core/settings';
import {
  ANNOUNCE_DELAY_MS,
  ERROR_EXPLANATIONS,
  NOTICE_KEYS,
  PANEL_BODY_ID,
  PRIVACY_POLICY_URL,
  Panel,
  REASON_EXPLANATIONS,
  TAB_IDS,
  aiStatusView,
  applyUiLanguage,
  definitionCitesSource,
  explainError,
  exportRequest,
  navigationStep,
} from '@/entrypoints/sidepanel/main';
import { fakeGetMessage } from '../setup';
import type { PanelState } from '@/ui/panel-client';
import type { PanelViewModel, SummaryState } from '@/ui/use-panel';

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
    click(buttonNamed(message('unitSummarize')));
    expect(vm.requestSummary).not.toHaveBeenCalled();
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
      { label: message('refsExternal'), rows: ['Article 4 of Regulation (EU) No 575/2013'] },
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
