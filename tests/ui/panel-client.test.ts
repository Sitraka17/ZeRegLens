import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Browser } from 'wxt/browser';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { ContentToPanel, GetDocumentResponse, PanelToContent } from '@/core/messages';
import { emptyDocument, type Article } from '@/core/model';
import { acceptDisclosure } from '@/core/storage';
import { PanelClient, SCROLL_SETTLE_MS, type PanelState } from '@/ui/panel-client';

const URL_A = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554';
const URL_B = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022L2555';

interface FakePort {
  postMessage: ReturnType<typeof vi.fn<(message: PanelToContent) => void>>;
  disconnect: ReturnType<typeof vi.fn<() => void>>;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
  /** A message from the page. */
  receive(message: ContentToPanel): void;
}

function fakePort(): FakePort {
  const listeners: ((message: unknown) => void)[] = [];
  return {
    postMessage: vi.fn<(message: PanelToContent) => void>(),
    disconnect: vi.fn<() => void>(),
    onMessage: { addListener: (listener) => listeners.push(listener) },
    onDisconnect: { addListener: () => undefined },
    receive: (message) => {
      for (const listener of listeners) listener(message);
    },
  };
}

/** Loose handles on the not-implemented parts of fakeBrowser that PanelClient calls. */
function spyOnTabs(name: 'query' | 'get' | 'sendMessage' | 'connect' | 'update') {
  return vi.spyOn(fakeBrowser.tabs as unknown as Record<typeof name, (...args: unknown[]) => unknown>, name);
}

let ports: FakePort[];
let states: PanelState[];
let events: ContentToPanel[];
/** The tab in front of its window. */
let shown: { id: number; windowId: number; url: string };
/** Address of the tab the panel is opened in. */
let address: string;
let query: ReturnType<typeof spyOnTabs>;
let sendMessage: ReturnType<typeof spyOnTabs>;
let connect: ReturnType<typeof spyOnTabs>;

async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 0));
  expect(condition()).toBe(true);
}

function startClient(): PanelClient {
  const client = new PanelClient(
    (state) => {
      states.push(state);
    },
    (event) => {
      events.push(event);
    },
    undefined,
  );
  client.start();
  return client;
}

const readyCount = () => states.filter((s) => s.kind === 'ready').length;
const settled = () => new Promise((resolve) => setTimeout(resolve, 10));

/** The reader goes to a tab: tab 7 is the one the panel is opened in. */
async function activate(id: number, url = id === 7 ? address : URL_B): Promise<void> {
  shown = { id, windowId: 1, url };
  await fakeBrowser.tabs.onActivated.trigger({ tabId: id, windowId: 1 });
}

function unit(number: string): Article {
  const text = `Text ${number}.`;
  return {
    ...{ id: `art-${number}`, kind: 'article', number, label: `Article ${number}`, path: [], text },
    paragraphs: [{ text }],
  };
}

beforeEach(() => {
  ports = [];
  states = [];
  events = [];
  address = URL_A;
  shown = { id: 7, windowId: 1, url: URL_A };
  query = spyOnTabs('query').mockImplementation(() => Promise.resolve([shown]));
  spyOnTabs('get').mockImplementation((id) => Promise.resolve({ id, windowId: 1, url: id === 7 ? address : URL_B }));
  const response: GetDocumentResponse = {
    ok: true,
    document: emptyDocument({
      ...{ source: 'eurlex', url: URL_A, pageKind: 'legal-text' },
      articles: ['1', '2', '3', '4'].map(unit),
    }),
  };
  sendMessage = spyOnTabs('sendMessage').mockResolvedValue(response);
  connect = spyOnTabs('connect').mockImplementation(() => {
    const port = fakePort();
    ports.push(port);
    return port;
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('PanelClient tab activation on Firefox, where one sidebar serves the tabs of a window', () => {
  it('ignores a tab activated in another window', async () => {
    vi.stubEnv('FIREFOX', 'true');
    const client = startClient();
    await until(() => readyCount() === 1);
    expect(query).toHaveBeenCalledTimes(1);

    await fakeBrowser.tabs.onActivated.trigger({ tabId: 9, windowId: 2 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(query).toHaveBeenCalledTimes(1);
    expect(states.at(-1)?.kind).toBe('ready');

    await activate(8);
    await until(() => readyCount() === 2);
    expect(query).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls.map(([tabId]) => tabId)).toEqual([7, 8]);
    client.stop();
  });
});

describe('PanelClient tab activation on Chrome and Edge, where each tab has a panel of its own', () => {
  it('keeps the text on screen when another tab is shown, and when its own comes back', async () => {
    const client = startClient();
    await until(() => readyCount() === 1);
    const before = states.length;
    await activate(8);
    await settled();
    await activate(7);
    await settled();
    // Not even "loading": the search, the open sections and the scroll position stay.
    expect(states).toHaveLength(before);
    expect(ports).toHaveLength(1);
    expect(ports[0]?.disconnect).not.toHaveBeenCalled();
    client.stop();
  });

  it('asks, links and injects nothing in a tab where the reader did not open it', async () => {
    // No content script in any tab: the case where the panel injects one.
    sendMessage.mockRejectedValue(new Error('no receiver'));
    const executeScript = vi
      .spyOn(
        fakeBrowser.scripting as unknown as { executeScript: (options: unknown) => Promise<unknown> },
        'executeScript',
      )
      .mockResolvedValue([]);
    const client = startClient();
    await until(() => states.at(-1)?.kind === 'error');
    sendMessage.mockResolvedValue({ ok: true, document: emptyDocument({ source: 'eurlex', url: URL_A }) });
    await client.refresh();
    await activate(8);
    await activate(9, 'https://www.cssf.lu/en/Document/circular-cssf-22-806/');
    await client.refresh();
    await settled();
    const tabs = [...sendMessage.mock.calls, ...connect.mock.calls].map(([tabId]) => tabId);
    expect(new Set(tabs)).toEqual(new Set([7]));
    expect(connect).toHaveBeenCalledTimes(2);
    expect(executeScript.mock.calls).toEqual([[expect.objectContaining({ target: { tabId: 7 } })]]);
    client.stop();
  });

  it('follows the navigations of its own tab while another one is shown', async () => {
    const client = startClient();
    await until(() => readyCount() === 1);
    await activate(8);
    address = URL_B;
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'complete' }, { id: 7, url: URL_B } as Browser.tabs.Tab);
    await until(() => readyCount() === 2);
    expect(states.at(-1)).toMatchObject({ tabId: 7 });
    await activate(7);
    await settled();
    expect(readyCount()).toBe(2);
    client.stop();
  });

  it('reads its tab again when it comes back at an address that nothing reported', async () => {
    const client = startClient();
    await until(() => readyCount() === 1);
    await activate(8);
    address = `${URL_A}#art_10`;
    await activate(7);
    await settled();
    expect(readyCount()).toBe(1);
    await activate(8);
    address = URL_B;
    await activate(7);
    await until(() => readyCount() === 2);
    client.stop();
  });

  it('shows the text when its tab comes back and the notice was accepted in another one', async () => {
    const answer = sendMessage.getMockImplementation();
    sendMessage.mockResolvedValue({ ok: false, reason: 'consent-required' } satisfies GetDocumentResponse);
    const client = startClient();
    await until(() => states.at(-1)?.kind === 'consent-required');
    await activate(8);
    await acceptDisclosure();
    sendMessage.mockImplementation(answer ?? (() => undefined));
    await activate(7);
    await until(() => readyCount() === 1);
    client.stop();
  });
});

describe('PanelClient and the unit in view', () => {
  const visible = (unitId: string) => ({ type: 'visible-unit', unitId }) as const;

  afterEach(() => {
    vi.useRealTimers();
  });

  async function start(): Promise<PanelClient> {
    const client = startClient();
    await until(() => ports.length === 1);
    return client;
  }

  it('is the one chosen, at once, and not those that the page passes on its way to it', async () => {
    const client = await start();
    ports[0]?.receive(visible('art-1'));
    client.scrollTo('art-4', '2');
    expect(events).toEqual([visible('art-1'), visible('art-4')]);
    expect(ports[0]?.postMessage).toHaveBeenCalledExactlyOnceWith({
      type: 'scroll-to',
      targetId: 'art-4',
      paragraph: '2',
    });
    for (const id of ['art-2', 'art-3']) ports[0]?.receive(visible(id));
    expect(events).toHaveLength(2);
    // Arrived: from here on, the reader scrolls.
    ports[0]?.receive(visible('art-4'));
    ports[0]?.receive(visible('art-3'));
    expect(events.slice(2)).toEqual([visible('art-4'), visible('art-3')]);
    client.stop();
  });

  it('follows the page again when it never arrives', async () => {
    const client = await start();
    vi.useFakeTimers({ toFake: ['Date'] });
    client.scrollTo('art-4');
    vi.advanceTimersByTime(SCROLL_SETTLE_MS - 1);
    ports[0]?.receive(visible('art-2'));
    expect(events).toEqual([visible('art-4')]);
    vi.advanceTimersByTime(1);
    ports[0]?.receive(visible('art-3'));
    expect(events).toEqual([visible('art-4'), visible('art-3')]);
    client.stop();
  });

  it('is not changed by the choice of an entry that is not a unit, and other messages always pass', async () => {
    const client = await start();
    client.scrollTo('anx-I');
    expect(events).toEqual([]);
    client.scrollTo('art-4');
    const clicked = { type: 'reference-clicked', fromUnitId: 'art-1', targetId: 'art-2' } as const;
    ports[0]?.receive(clicked);
    expect(events).toEqual([visible('art-4'), clicked]);
    client.stop();
  });
});

describe('PanelClient page links', () => {
  it('sends nothing about page links before the panel sets the preference', async () => {
    const client = startClient();
    await until(() => readyCount() === 1);
    expect(ports).toHaveLength(1);
    expect(ports[0]!.postMessage).not.toHaveBeenCalled();
    client.stop();
  });

  it('sends the preference to the page, and again each time the port opens', async () => {
    const client = startClient();
    await until(() => readyCount() === 1);
    client.setPageLinks(false);
    expect(ports[0]!.postMessage).toHaveBeenCalledWith({ type: 'set-page-links', enabled: false });

    await client.refresh(); // a reload or a tab switch: a new port
    expect(ports).toHaveLength(2);
    expect(ports[1]!.postMessage).toHaveBeenCalledWith({ type: 'set-page-links', enabled: false });
    client.stop();
  });
});

describe('PanelClient on a page of a supported site without a text', () => {
  const HOME = 'https://eur-lex.europa.eu/homepage.html';

  beforeEach(() => {
    address = HOME;
    shown = { id: 7, windowId: 1, url: HOME };
    spyOnTabs('sendMessage').mockResolvedValue({ ok: false, reason: 'unsupported' } satisfies GetDocumentResponse);
  });

  it('tells it from the page of another site', async () => {
    const client = startClient();
    await until(() => states.at(-1)?.kind === 'no-text');
    expect(ports).toEqual([]);
    client.stop();
  });

  it('opens a text of the start screen in the same tab, and reads it when it is loaded', async () => {
    const update = spyOnTabs('update').mockResolvedValue({});
    const client = startClient();
    await until(() => states.at(-1)?.kind === 'no-text');
    client.openInTab(URL_A);
    client.openInTab('https://example.org/');
    expect(update.mock.calls).toEqual([[7, { url: URL_A }]]);

    address = URL_A;
    spyOnTabs('sendMessage').mockResolvedValue({
      ok: true,
      document: emptyDocument({ source: 'eurlex', url: URL_A, pageKind: 'legal-text' }),
    } satisfies GetDocumentResponse);
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'complete' }, { id: 7, url: URL_A } as Browser.tabs.Tab);
    await until(() => readyCount() === 1);
    client.stop();
  });
});

describe('PanelClient on an unsupported page', () => {
  beforeEach(() => {
    shown = { id: 7, windowId: 1, url: 'https://example.org/' };
  });

  it('does not take the Firefox branch on the Chrome build, although Vitest gives FIREFOX as the string "false"', async () => {
    const contains = vi.spyOn(fakeBrowser.permissions as unknown as { contains: () => Promise<boolean> }, 'contains');
    const client = startClient();
    await until(() => states.at(-1)?.kind === 'unsupported');
    expect(contains).not.toHaveBeenCalled();
    client.stop();
  });

  it('asks for host permissions on the Firefox build when they are missing', async () => {
    vi.stubEnv('FIREFOX', 'true');
    vi.spyOn(fakeBrowser.permissions as unknown as { contains: () => Promise<boolean> }, 'contains').mockResolvedValue(
      false,
    );
    const client = startClient();
    await until(() => states.at(-1)?.kind === 'permission-required');
    client.stop();
  });
});

describe('PanelClient on a same-page anchor', () => {
  it('keeps the panel as it is when only the fragment changes, and reads the page again on a reload', async () => {
    const client = startClient();
    await until(() => readyCount() === 1);
    const before = states.length;

    // Clicking a footnote call or a table of contents link: 'loading' then 'complete', same page.
    const anchored = { id: 7, windowId: 1, url: `${URL_A}#tit_1` } as never;
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'loading', url: `${URL_A}#tit_1` }, anchored);
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'complete' }, anchored);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(states.length).toBe(before);
    expect(query).toHaveBeenCalledTimes(1);
    expect(ports).toHaveLength(1);

    // Another fragment again: still the same document.
    const other = { id: 7, windowId: 1, url: `${URL_A}#art_10` } as never;
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'loading', url: `${URL_A}#art_10` }, other);
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'complete' }, other);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(states.length).toBe(before);

    // A reload of the same URL is read again.
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'loading' }, other);
    expect(states.at(-1)?.kind).toBe('loading');
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'complete' }, other);
    await until(() => readyCount() === 2);
    client.stop();
  });

  it('reads the page again when the tab goes to another page', async () => {
    const client = startClient();
    await until(() => readyCount() === 1);
    const next = {
      id: 7,
      windowId: 1,
      url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022L2555',
    };
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'loading', url: next.url }, next as never);
    expect(states.at(-1)?.kind).toBe('loading');
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'complete' }, next as never);
    await until(() => readyCount() === 2);
    client.stop();
  });
});
