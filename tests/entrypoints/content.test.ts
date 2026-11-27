import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { REF_HOST_ATTRIBUTE } from '@/content/linker';
import { PANEL_PORT, type GetDocumentResponse } from '@/core/messages';
import { emptyDocument, type Article } from '@/core/model';
import contentScript from '@/entrypoints/content';

/**
 * The content script entrypoint reads no extension storage (D8, #90): the disclosure state comes with
 * each document request, the page links preference over the port. Malformed messages are ignored.
 */

const { parseDocument } = vi.hoisted(() => ({ parseDocument: vi.fn() }));

vi.mock('@/adapters', () => ({
  findAdapter: () => ({ id: 'eurlex', hosts: ['eur-lex.europa.eu'], matches: () => true, parseDocument }),
}));

const PAGE =
  '<div data-unit="5"><p>Article 5</p><p>As set out in Article 28(1), entities shall comply.</p></div>' +
  '<div data-unit="28"><p>Article 28</p><p>General principles.</p></div>';

type Listener = (message: unknown) => void;

interface FakePort {
  name: string;
  postMessage: ReturnType<typeof vi.fn>;
  onMessage: { addListener(listener: Listener): void };
  onDisconnect: { addListener(listener: () => void): void };
  receive(message: unknown): void;
  close(): void;
}

function fakePort(name = PANEL_PORT): FakePort {
  const messageListeners: Listener[] = [];
  const disconnectListeners: (() => void)[] = [];
  return {
    name,
    postMessage: vi.fn(),
    onMessage: { addListener: (listener) => messageListeners.push(listener) },
    onDisconnect: { addListener: (listener) => disconnectListeners.push(listener) },
    receive(message) {
      for (const listener of messageListeners) listener(message);
    },
    close() {
      for (const listener of disconnectListeners) listener();
    },
  };
}

let connectListener: ((port: FakePort) => void) | undefined;
let invalidated: (() => void) | undefined;
let storageGet: ReturnType<typeof vi.spyOn>;

/** Sends a runtime message to the content script and returns what it answered. */
async function ask(message: unknown): Promise<{ handled: unknown[]; response: GetDocumentResponse | undefined }> {
  let response: GetDocumentResponse | undefined;
  const handled = await fakeBrowser.runtime.onMessage.trigger(message, {}, (value: unknown) => {
    response = value as GetDocumentResponse;
  });
  return { handled, response };
}

const linkCount = () => document.querySelectorAll(`[${REF_HOST_ATTRIBUTE}]`).length;

beforeEach(async () => {
  document.body.innerHTML = PAGE;
  parseDocument.mockReset();
  parseDocument.mockImplementation((dom: Document, context?: { sink?: Map<string, Element> }) => {
    const articles: Article[] = Array.from(dom.querySelectorAll('[data-unit]')).map((element) => {
      const number = element.getAttribute('data-unit') ?? '';
      context?.sink?.set(`art-${number}`, element);
      const text = element.textContent;
      return {
        id: `art-${number}`,
        kind: 'article',
        number,
        label: `Article ${number}`,
        path: [],
        paragraphs: [{ text }],
        text,
      };
    });
    return emptyDocument({
      source: 'eurlex',
      url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
      pageKind: 'legal-text',
      articles,
      rootArticleIds: articles.map((article) => article.id),
    });
  });

  // Everything a content script could find in storage if it looked: it must not look.
  await fakeBrowser.storage.local.set({
    disclosure: { version: 1, acceptedAt: '2026-11-01T00:00:00.000Z' },
    settings: { pageLinks: true, remote: { apiKey: 'test-key' } },
  });
  storageGet = vi.spyOn(fakeBrowser.storage.local, 'get');
  connectListener = undefined;
  invalidated = undefined;
  vi.spyOn(fakeBrowser.runtime.onConnect, 'addListener').mockImplementation((listener) => {
    connectListener = listener as unknown as (port: FakePort) => void;
  });
  const ctx = {
    onInvalidated: (callback: () => void) => {
      invalidated = callback;
      return () => undefined;
    },
  } as unknown as ContentScriptContext;
  await contentScript.main(ctx);
});

afterEach(() => {
  invalidated?.();
  document.body.innerHTML = '';
});

describe('content script entrypoint', () => {
  it('answers consent-required to a request without the flag, although storage holds an acceptance', async () => {
    const { response } = await ask({ type: 'reglens:get-document' });
    expect(response).toEqual({ ok: false, reason: 'consent-required' });
    expect(parseDocument).not.toHaveBeenCalled();
  });

  it('answers synchronously with the document when the request carries the flag', async () => {
    const { handled, response } = await ask({ type: 'reglens:get-document', disclosureAccepted: true });
    expect(handled).toEqual([false]);
    expect(response?.ok).toBe(true);
    expect(parseDocument).toHaveBeenCalledTimes(1);
  });

  it('ignores other messages, and requests whose flag is not a boolean', async () => {
    expect((await ask({ type: 'something-else' })).response).toBeUndefined();
    expect((await ask({ type: 'reglens:get-document', disclosureAccepted: 'yes' })).response).toBeUndefined();
    expect(parseDocument).not.toHaveBeenCalled();
  });

  it('follows the panel over its port: links on the preference, gone on disconnect', async () => {
    await ask({ type: 'reglens:get-document', disclosureAccepted: true });
    const port = fakePort();
    connectListener?.(port);
    expect(linkCount()).toBe(0);
    port.receive({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBeGreaterThan(0);
    port.receive({ type: 'set-page-links', enabled: 'yes' }); // malformed: ignored
    expect(linkCount()).toBeGreaterThan(0);
    port.receive({ type: 'set-page-links', enabled: false });
    expect(linkCount()).toBe(0);
    port.receive({ type: 'set-page-links', enabled: true });
    port.close();
    expect(linkCount()).toBe(0);
  });

  it('ignores ports with another name', async () => {
    await ask({ type: 'reglens:get-document', disclosureAccepted: true });
    const port = fakePort('someone-else');
    connectListener?.(port);
    port.receive({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBe(0);
  });

  it('removes everything when the extension is unloaded', async () => {
    await ask({ type: 'reglens:get-document', disclosureAccepted: true });
    const port = fakePort();
    connectListener?.(port);
    port.receive({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBeGreaterThan(0);
    invalidated?.();
    expect(linkCount()).toBe(0);
  });

  it('never reads extension storage', async () => {
    await ask({ type: 'reglens:get-document' });
    await ask({ type: 'reglens:get-document', disclosureAccepted: true });
    const port = fakePort();
    connectListener?.(port);
    port.receive({ type: 'set-page-links', enabled: true });
    port.receive({ type: 'scroll-to', targetId: 'art-28' });
    port.close();
    expect(storageGet).not.toHaveBeenCalled();
  });
});
