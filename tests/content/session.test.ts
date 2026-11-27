import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { ParseContext, SiteAdapter } from '@/adapters/types';
import { OVERLAY_ATTRIBUTE } from '@/content/highlight';
import { REF_HOST_ATTRIBUTE } from '@/content/linker';
import { PageSession, type PanelPort } from '@/content/session';
import type { ContentToPanel, GetDocumentRequest } from '@/core/messages';
import { emptyDocument, type Article, type RegDocument } from '@/core/model';

/**
 * The disclosure gate and the page links preference of the content script (D8): both come from the
 * side panel, never from storage, and the gate is fail-closed.
 */

const PAGE =
  '<div data-unit="5"><p>Article 5</p><p>As set out in Article 28(1) and in Articles 6 and 30, entities shall comply.</p></div>' +
  '<div data-unit="6"><p>Article 6</p><p>Without prejudice to Article 5.</p></div>' +
  '<div data-unit="28"><p>Article 28</p><p>General principles.</p></div>' +
  '<div data-unit="30"><p>Article 30</p><p>Key contractual provisions.</p></div>';

const ACCEPTED: Pick<GetDocumentRequest, 'disclosureAccepted'> = { disclosureAccepted: true };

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

/** Reads the [data-unit] blocks of the page, like a real adapter would, and reports their elements. */
function fakeAdapter() {
  const parseDocument = vi.fn((dom: Document, context?: ParseContext): RegDocument => {
    const articles: Article[] = [];
    for (const element of Array.from(dom.querySelectorAll('[data-unit]'))) {
      const number = element.getAttribute('data-unit') ?? '';
      articles.push(unit(number, element.textContent));
      context?.sink?.set(`art-${number}`, element);
    }
    return emptyDocument({
      source: 'eurlex',
      url: context?.url ?? dom.location.href,
      language: 'en',
      pageKind: 'legal-text',
      articles,
      rootArticleIds: articles.map((article) => article.id),
    });
  });
  const adapter: SiteAdapter = {
    id: 'eurlex',
    hosts: ['eur-lex.europa.eu'],
    matches: () => true,
    parseDocument,
  };
  return { adapter, parseDocument };
}

function fakePort(): PanelPort & { postMessage: ReturnType<typeof vi.fn<(message: ContentToPanel) => void>> } {
  return { postMessage: vi.fn<(message: ContentToPanel) => void>() };
}

const linkCount = () => document.querySelectorAll(`[${REF_HOST_ATTRIBUTE}]`).length;
const overlayCount = () => document.querySelectorAll(`[${OVERLAY_ATTRIBUTE}]`).length;

let session: PageSession;
let parseDocument: ReturnType<typeof fakeAdapter>['parseDocument'];
let pristine: string;

beforeEach(() => {
  document.body.innerHTML = PAGE;
  pristine = document.body.innerHTML;
  const fake = fakeAdapter();
  parseDocument = fake.parseDocument;
  session = new PageSession({ adapter: fake.adapter, dom: document });
});

afterEach(() => {
  session.teardown();
  document.body.innerHTML = '';
});

describe('PageSession disclosure gate', () => {
  it('answers consent-required without a positive flag, and does not read the page', () => {
    expect(session.getDocument()).toEqual({ ok: false, reason: 'consent-required' });
    expect(session.getDocument({})).toEqual({ ok: false, reason: 'consent-required' });
    expect(session.getDocument({ disclosureAccepted: false })).toEqual({ ok: false, reason: 'consent-required' });
    // Only an explicit true counts.
    expect(session.getDocument({ disclosureAccepted: 'true' as unknown as boolean })).toMatchObject({
      reason: 'consent-required',
    });
    expect(parseDocument).not.toHaveBeenCalled();
    expect(document.body.innerHTML).toBe(pristine);
  });

  it('ignores what storage says: the flag comes from the panel only', async () => {
    const get = vi.spyOn(fakeBrowser.storage.local, 'get');
    await fakeBrowser.storage.local.set({ disclosure: { version: 1, acceptedAt: '2026-11-01T00:00:00.000Z' } });
    expect(session.getDocument({})).toMatchObject({ reason: 'consent-required' });
    session.connect(fakePort());
    session.handle({ type: 'set-page-links', enabled: true });
    expect(parseDocument).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it('on connect without the flag: no parse, no link, no overlay, no message', () => {
    const port = fakePort();
    session.connect(port);
    session.handle({ type: 'set-page-links', enabled: true });
    session.handle({ type: 'scroll-to', targetId: 'art-28' });
    expect(parseDocument).not.toHaveBeenCalled();
    expect(linkCount()).toBe(0);
    expect(overlayCount()).toBe(0);
    expect(document.body.innerHTML).toBe(pristine);
    expect(session.active).toBe(false);
    expect(port.postMessage).not.toHaveBeenCalled();
  });

  it('reads the page and follows it once a request carries the flag', () => {
    const response = session.getDocument(ACCEPTED);
    expect(response.ok).toBe(true);
    if (response.ok)
      expect(response.document.articles.map((article) => article.id)).toEqual(['art-5', 'art-6', 'art-28', 'art-30']);
    expect(parseDocument).toHaveBeenCalledTimes(1);

    session.connect(fakePort());
    expect(session.active).toBe(true);
    // Connecting does not parse again: the document of the request is reused.
    expect(parseDocument).toHaveBeenCalledTimes(1);
    session.handle({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBeGreaterThan(0);
  });

  it('activates a port that connected before the flag, once the flag arrives', () => {
    const port = fakePort();
    session.connect(port);
    expect(session.active).toBe(false);
    session.handle({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBe(0);

    expect(session.getDocument(ACCEPTED).ok).toBe(true);
    expect(session.active).toBe(true);
    expect(linkCount()).toBeGreaterThan(0);
  });

  it('does not activate a port that disconnected while it was waiting for the flag', () => {
    const port = fakePort();
    session.connect(port);
    session.handle({ type: 'set-page-links', enabled: true });
    session.disconnect(port);

    expect(session.getDocument(ACCEPTED).ok).toBe(true);
    expect(session.active).toBe(false);
    session.handle({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBe(0);
    expect(port.postMessage).not.toHaveBeenCalled();
  });

  it('withdraws everything when a later request comes without the flag', () => {
    session.getDocument(ACCEPTED);
    const port = fakePort();
    session.connect(port);
    session.handle({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBeGreaterThan(0);

    expect(session.getDocument({ disclosureAccepted: false })).toEqual({ ok: false, reason: 'consent-required' });
    expect(linkCount()).toBe(0);
    expect(session.active).toBe(false);
    expect(document.body.innerHTML).toBe(pristine);

    // The port is still open, but nothing comes back until the flag does.
    session.handle({ type: 'set-page-links', enabled: true });
    session.handle({ type: 'scroll-to', targetId: 'art-28' });
    session.connect(fakePort());
    expect(linkCount()).toBe(0);
    expect(overlayCount()).toBe(0);
    expect(parseDocument).toHaveBeenCalledTimes(1);
  });

  it('answers unsupported when no adapter handles the page, whatever the flag', () => {
    const unsupported = new PageSession({ adapter: undefined, dom: document });
    expect(unsupported.getDocument(ACCEPTED)).toEqual({ ok: false, reason: 'unsupported' });
    unsupported.connect(fakePort());
    expect(unsupported.active).toBe(false);
  });

  it('reports a parse failure as an error with its detail', () => {
    parseDocument.mockImplementationOnce(() => {
      throw new Error('unexpected markup');
    });
    expect(session.getDocument(ACCEPTED)).toEqual({ ok: false, reason: 'error', detail: 'unexpected markup' });
  });
});

describe('PageSession teardown', () => {
  it('removes links and overlays only when the last panel disconnects', () => {
    session.getDocument(ACCEPTED);
    const first = fakePort();
    const second = fakePort();
    session.connect(first);
    session.connect(second);
    session.handle({ type: 'set-page-links', enabled: true });
    session.handle({ type: 'scroll-to', targetId: 'art-28' });
    expect(linkCount()).toBeGreaterThan(0);
    expect(overlayCount()).toBe(1);

    session.disconnect(first);
    expect(linkCount()).toBeGreaterThan(0);
    expect(session.active).toBe(true);

    session.disconnect(second);
    expect(linkCount()).toBe(0);
    expect(overlayCount()).toBe(0);
    expect(session.active).toBe(false);
    expect(document.body.innerHTML).toBe(pristine);
  });

  it('leaves the page as it was on teardown (extension unloaded)', () => {
    session.getDocument(ACCEPTED);
    session.connect(fakePort());
    session.handle({ type: 'set-page-links', enabled: true });
    session.teardown();
    expect(linkCount()).toBe(0);
    expect(document.body.innerHTML).toBe(pristine);
  });
});

describe('PageSession page links preference', () => {
  beforeEach(() => {
    session.getDocument(ACCEPTED);
  });

  it('injects no link until the panel sends the preference', () => {
    session.connect(fakePort());
    expect(session.active).toBe(true);
    expect(linkCount()).toBe(0);
    session.handle({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBeGreaterThan(0);
  });

  it('keeps the links off after set-page-links(false) and a reconnect (#10)', () => {
    const first = fakePort();
    session.connect(first);
    session.handle({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBeGreaterThan(0);
    session.handle({ type: 'set-page-links', enabled: false });
    expect(linkCount()).toBe(0);

    // A reload of the panel or a tab switch: the port closes, a new one opens.
    session.disconnect(first);
    const second = fakePort();
    session.connect(second);
    expect(linkCount()).toBe(0);
    // The panel sends its preference again, first thing after connecting.
    session.handle({ type: 'set-page-links', enabled: false });
    expect(linkCount()).toBe(0);
    expect(document.body.innerHTML).toBe(pristine);

    // A new document request (same page) does not bring them back either.
    session.getDocument(ACCEPTED);
    expect(linkCount()).toBe(0);
  });

  it('keeps the links off when a second port connects before the first one closes', () => {
    const first = fakePort();
    session.connect(first);
    session.handle({ type: 'set-page-links', enabled: false });
    session.connect(fakePort());
    session.disconnect(first);
    expect(linkCount()).toBe(0);
  });

  it('follows the latest preference while a panel is connected', () => {
    session.connect(fakePort());
    session.handle({ type: 'set-page-links', enabled: true });
    const injected = linkCount();
    expect(injected).toBeGreaterThan(0);
    session.handle({ type: 'set-page-links', enabled: false });
    session.handle({ type: 'set-page-links', enabled: true });
    expect(linkCount()).toBe(injected);
  });
});
