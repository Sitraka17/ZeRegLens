import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { ParseContext, SiteAdapter } from '@/adapters/types';
import { REF_HOST_ATTRIBUTE } from '@/content/linker';
import { PageSession, type PanelPort } from '@/content/session';
import { isGetDocumentRequest, isPanelToContent, type ContentToPanel } from '@/core/messages';
import { emptyDocument, type Article, type RegDocument } from '@/core/model';
import { acceptDisclosure } from '@/core/storage';
import { PanelClient, type PanelState } from '@/ui/panel-client';

/**
 * The real PanelClient talking to a real PageSession through fake tabs.sendMessage and tabs.connect:
 * the panel reads storage, the content script does not (D8), and the page links preference survives a
 * reconnect (#10).
 */

const URL_A = 'https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554';
const PAGE =
  '<div data-unit="5"><p>Article 5</p><p>As set out in Article 28(1) and in Article 30, entities shall comply.</p></div>' +
  '<div data-unit="28"><p>Article 28</p><p>General principles.</p></div>' +
  '<div data-unit="30"><p>Article 30</p><p>Key contractual provisions.</p></div>';

function unit(number: string, text: string): Article {
  return {
    id: `art-${number}`,
    kind: 'article',
    number,
    label: `Article ${number}`,
    path: [],
    paragraphs: [{ text }],
    text,
  };
}

const parseDocument = vi.fn((dom: Document, context?: ParseContext): RegDocument => {
  const articles: Article[] = [];
  for (const element of Array.from(dom.querySelectorAll('[data-unit]'))) {
    const number = element.getAttribute('data-unit') ?? '';
    articles.push(unit(number, element.textContent));
    context?.sink?.set(`art-${number}`, element);
  }
  return emptyDocument({
    source: 'eurlex',
    url: URL_A,
    pageKind: 'legal-text',
    articles,
    rootArticleIds: articles.map((article) => article.id),
  });
});

const adapter: SiteAdapter = { id: 'eurlex', hosts: ['eur-lex.europa.eu'], matches: () => true, parseDocument };

/** Loose handles on the not-implemented parts of fakeBrowser that PanelClient calls. */
function spyOnTabs(name: 'query' | 'get' | 'sendMessage' | 'connect') {
  return vi.spyOn(fakeBrowser.tabs as unknown as Record<typeof name, (...args: unknown[]) => unknown>, name);
}

/** Delivers in order, a task later, like the browser's messaging does. */
function deliver(callback: () => void): void {
  setTimeout(callback, 0);
}

/** A port pair: the panel end returned by tabs.connect, the content end handed to the session. */
function connectPair(session: PageSession) {
  const panelListeners: ((message: unknown) => void)[] = [];
  const contentEnd: PanelPort = {
    postMessage(message: ContentToPanel) {
      deliver(() => {
        for (const listener of panelListeners) listener(message);
      });
    },
  };
  const panelEnd = {
    name: 'reglens-panel',
    postMessage(message: unknown) {
      deliver(() => {
        if (isPanelToContent(message)) session.handle(message);
      });
    },
    disconnect() {
      deliver(() => {
        session.disconnect(contentEnd);
      });
    },
    onMessage: { addListener: (listener: (message: unknown) => void) => panelListeners.push(listener) },
    onDisconnect: { addListener: () => undefined },
  };
  deliver(() => {
    session.connect(contentEnd);
  });
  return panelEnd;
}

async function until(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 100 && !condition(); i++) await new Promise((resolve) => setTimeout(resolve, 0));
  expect(condition()).toBe(true);
}

/** Lets every message in flight arrive. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
const linkCount = () => document.querySelectorAll(`[${REF_HOST_ATTRIBUTE}]`).length;

let session: PageSession;
let states: PanelState[];
let sendMessage: ReturnType<typeof spyOnTabs>;
let connect: ReturnType<typeof spyOnTabs>;
let client: PanelClient | undefined;

function startClient(): PanelClient {
  client = new PanelClient(
    (state) => {
      states.push(state);
    },
    () => undefined,
    undefined,
  );
  client.start();
  return client;
}

beforeEach(() => {
  document.body.innerHTML = PAGE;
  parseDocument.mockClear();
  session = new PageSession({ adapter, dom: document });
  states = [];
  spyOnTabs('query').mockResolvedValue([{ id: 7, windowId: 1, url: URL_A }]);
  spyOnTabs('get').mockResolvedValue({ id: 7, windowId: 1, url: URL_A });
  sendMessage = spyOnTabs('sendMessage').mockImplementation((_tabId: unknown, message: unknown) => {
    if (!isGetDocumentRequest(message)) return Promise.reject(new Error('unexpected message'));
    return Promise.resolve(session.getDocument(message));
  });
  connect = spyOnTabs('connect').mockImplementation(() => connectPair(session));
});

afterEach(() => {
  client?.stop();
  client = undefined;
  session.teardown();
  document.body.innerHTML = '';
});

describe('panel and content script, disclosure', () => {
  it('sends a negative flag when the disclosure is not stored: the page is not read, no port opens', async () => {
    startClient();
    await until(() => states.at(-1)?.kind === 'consent-required');
    expect(sendMessage).toHaveBeenCalledWith(7, { type: 'reglens:get-document', disclosureAccepted: false });
    expect(parseDocument).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();
    expect(linkCount()).toBe(0);
  });

  it('sends the stored acceptance: the page is read and followed', async () => {
    await acceptDisclosure();
    const panel = startClient();
    await until(() => states.at(-1)?.kind === 'ready');
    expect(sendMessage).toHaveBeenCalledWith(7, { type: 'reglens:get-document', disclosureAccepted: true });
    panel.setPageLinks(true);
    await until(() => linkCount() > 0);
    expect(session.active).toBe(true);
  });

  it('counts a failed storage read as not accepted', async () => {
    await acceptDisclosure();
    vi.spyOn(fakeBrowser.storage.local, 'get').mockRejectedValue(new Error('storage unavailable'));
    startClient();
    await until(() => states.at(-1)?.kind === 'consent-required');
    expect(parseDocument).not.toHaveBeenCalled();
  });
});

describe('panel and content script, page links', () => {
  beforeEach(async () => {
    await acceptDisclosure();
  });

  it('keeps the links off after setPageLinks(false) and a refresh (#10)', async () => {
    const panel = startClient();
    await until(() => states.at(-1)?.kind === 'ready');
    panel.setPageLinks(true);
    await until(() => linkCount() > 0);
    panel.setPageLinks(false);
    await until(() => linkCount() === 0);

    await panel.refresh(); // a reload or a tab switch: the port closes and a new one opens
    expect(connect).toHaveBeenCalledTimes(2);
    await settle();
    expect(session.active).toBe(true);
    expect(linkCount()).toBe(0);

    panel.setPageLinks(true);
    await until(() => linkCount() > 0);
  });

  it('injects no link before the panel knows the preference', async () => {
    const panel = startClient();
    await until(() => states.at(-1)?.kind === 'ready');
    await settle();
    expect(session.active).toBe(true);
    expect(linkCount()).toBe(0);
    panel.setPageLinks(true);
    await until(() => linkCount() > 0);
  });
});
