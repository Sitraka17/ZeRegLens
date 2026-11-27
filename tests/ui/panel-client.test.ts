import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { GetDocumentResponse, PanelToContent } from '@/core/messages';
import { emptyDocument } from '@/core/model';
import { PanelClient, type PanelState } from '@/ui/panel-client';

const URL_A = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554';

interface FakePort {
  postMessage: ReturnType<typeof vi.fn<(message: PanelToContent) => void>>;
  disconnect: ReturnType<typeof vi.fn<() => void>>;
  onMessage: { addListener(listener: (message: unknown) => void): void };
  onDisconnect: { addListener(listener: () => void): void };
}

function fakePort(): FakePort {
  return {
    postMessage: vi.fn<(message: PanelToContent) => void>(),
    disconnect: vi.fn<() => void>(),
    onMessage: { addListener: () => undefined },
    onDisconnect: { addListener: () => undefined },
  };
}

/** Loose handles on the not-implemented parts of fakeBrowser that PanelClient calls. */
function spyOnTabs(name: 'query' | 'sendMessage' | 'connect') {
  return vi.spyOn(fakeBrowser.tabs as unknown as Record<typeof name, (...args: unknown[]) => unknown>, name);
}

let ports: FakePort[];
let states: PanelState[];
let query: ReturnType<typeof spyOnTabs>;

async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 0));
  expect(condition()).toBe(true);
}

function startClient(): PanelClient {
  const client = new PanelClient(
    (state) => {
      states.push(state);
    },
    () => undefined,
    undefined,
  );
  client.start();
  return client;
}

const readyCount = () => states.filter((s) => s.kind === 'ready').length;

beforeEach(() => {
  ports = [];
  states = [];
  query = spyOnTabs('query').mockResolvedValue([{ id: 7, windowId: 1, url: URL_A }]);
  const response: GetDocumentResponse = {
    ok: true,
    document: emptyDocument({ source: 'eurlex', url: URL_A, pageKind: 'legal-text' }),
  };
  spyOnTabs('sendMessage').mockResolvedValue(response);
  spyOnTabs('connect').mockImplementation(() => {
    const port = fakePort();
    ports.push(port);
    return port;
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('PanelClient tab activation', () => {
  it('ignores a tab activated in another window', async () => {
    const client = startClient();
    await until(() => readyCount() === 1);
    expect(query).toHaveBeenCalledTimes(1);

    await fakeBrowser.tabs.onActivated.trigger({ tabId: 9, windowId: 2 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(query).toHaveBeenCalledTimes(1);
    expect(states.at(-1)?.kind).toBe('ready');

    await fakeBrowser.tabs.onActivated.trigger({ tabId: 8, windowId: 1 });
    await until(() => readyCount() === 2);
    expect(query).toHaveBeenCalledTimes(2);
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

describe('PanelClient on an unsupported page', () => {
  beforeEach(() => {
    query.mockResolvedValue([{ id: 7, windowId: 1, url: 'https://example.org/' }]);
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
