/** PanelClient on a tab that shows a PDF: the offer, the click, the reading, the jumps of the viewer. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import type { ContentToPanel } from '@/core/messages';
import { emptyDocument, type Article, type RegDocument } from '@/core/model';
import { acceptDisclosure } from '@/core/storage';
import type { OpenPdfOptions, OpenPdfOutcome } from '@/pdf/open';
import { ADDRESS_TIMEOUT_MS, JUMP_DELAY_MS, PanelClient, pdfFragment, type PanelState } from '@/ui/panel-client';

const PDF = 'https://www.cssf.lu/wp-content/uploads/circular.pdf';
const OTHER = 'https://www.cssf.lu/en/Document/circular-cssf-22-806/';
const TAB = 7;

function point(number: string, page: number): Article {
  const text = `Text of point ${number}.`;
  const path = number === '1' ? [] : ['chp-1', 'sct-1'];
  return {
    ...{ id: `pt-${number}`, kind: 'paragraph', number, label: `Point ${number}`, path, text, page },
    paragraphs: [{ text }],
  };
}

const DOCUMENT: RegDocument = emptyDocument({
  source: 'cssf',
  url: PDF,
  pageKind: 'legal-text',
  articles: [point('1', 2), point('2', 5), point('3', 5)],
  pdf: {
    pageCount: 6,
    pageHeights: [842, 842, 842, 842, 842, 842],
    positions: {
      'pt-1': { page: 2, top: 700 },
      'pt-2': { page: 5, top: 600 },
      'pt-3': { page: 5, top: 200 },
      'chp-1': { page: 4, top: 842 },
    },
    footnotes: 0,
  },
});

type Loose = Record<string, (...args: unknown[]) => unknown>;
const spyOnTabs = (name: string) => vi.spyOn(fakeBrowser.tabs as unknown as Loose, name);

let states: PanelState[];
let events: ContentToPanel[];
let address: string;
let update: ReturnType<typeof spyOnTabs>;
let reload: ReturnType<typeof spyOnTabs>;
let connect: ReturnType<typeof spyOnTabs>;
const openPdf = vi.fn<(url: string, options: OpenPdfOptions) => Promise<OpenPdfOutcome>>();
let client: PanelClient;

const last = () => states.at(-1);
const tab = () => ({ id: TAB, windowId: 1, url: address });

/** The browser reports a load of the tab, the way it does for a navigation and for a reload. */
async function load(url: string): Promise<void> {
  address = url;
  await fakeBrowser.tabs.onUpdated.trigger(TAB, { status: 'loading', url }, tab() as never);
  await fakeBrowser.tabs.onUpdated.trigger(TAB, { status: 'complete' }, tab() as never);
}

async function start(): Promise<void> {
  client = new PanelClient(
    (state) => states.push(state),
    (event) => events.push(event),
    undefined,
    openPdf,
  );
  client.start();
  await vi.waitFor(() => {
    expect(last()?.kind).not.toBe('loading');
    expect(states.length).toBeGreaterThan(1);
  });
}

/** Waits for the request to start: the client checks the address of the tab just before. */
const downloading = () =>
  vi.waitFor(() => {
    expect(openPdf).toHaveBeenCalled();
  });

/** Waits for the jump of the viewer to be over. */
async function jumped(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, JUMP_DELAY_MS + 50));
}

beforeEach(async () => {
  states = [];
  events = [];
  address = PDF;
  openPdf.mockReset().mockResolvedValue({ ok: true, document: DOCUMENT });
  spyOnTabs('query').mockImplementation(() => Promise.resolve([tab()]));
  spyOnTabs('get').mockImplementation(() => Promise.resolve(tab()));
  update = spyOnTabs('update').mockImplementation(async (_id, change) => {
    await load((change as { url: string }).url);
  });
  reload = spyOnTabs('reload').mockImplementation(() => load(address));
  connect = spyOnTabs('connect');
  await acceptDisclosure();
});

afterEach(() => {
  client.stop();
  vi.unstubAllEnvs();
});

describe('before the click', () => {
  it('offers to read the PDF and downloads nothing', async () => {
    await start();
    expect(last()).toEqual({ kind: 'pdf', tabId: TAB, url: PDF });
    expect(openPdf).not.toHaveBeenCalled();
  });

  it('asks for the first-run notice first', async () => {
    await fakeBrowser.storage.local.clear();
    await start();
    expect(last()?.kind).toBe('consent-required');
    await client.readPdf();
    expect(openPdf).not.toHaveBeenCalled();
  });

  it('offers it for a PDF that only the page itself recognises', async () => {
    address = 'https://www.enisa.europa.eu/download/42';
    spyOnTabs('sendMessage').mockResolvedValue({
      ok: true,
      document: emptyDocument({ source: 'enisa', url: 'https://www.enisa.europa.eu/other', pageKind: 'pdf' }),
    });
    await start();
    expect(last()).toEqual({ kind: 'pdf', tabId: TAB, url: address });
  });
});

describe('reading', () => {
  it('shows the progress, then the document, without a port to the page', async () => {
    openPdf.mockImplementation((_url, options) => {
      options.onProgress?.({ step: 'reading', done: 3, total: 6 });
      return Promise.resolve({ ok: true, document: DOCUMENT });
    });
    await start();
    await client.readPdf();
    expect(openPdf.mock.calls.map(([url]) => url)).toEqual([PDF]);
    expect(states.slice(-3)).toEqual([
      { kind: 'pdf', tabId: TAB, url: PDF, progress: { step: 'downloading', done: 0 } },
      { kind: 'pdf', tabId: TAB, url: PDF, progress: { step: 'reading', done: 3, total: 6 } },
      { kind: 'ready', tabId: TAB, document: DOCUMENT },
    ]);
    expect(connect).not.toHaveBeenCalled();
    expect(events).toEqual([{ type: 'visible-unit', unitId: 'pt-1' }]);
  });

  it('starts at the page named in the address', async () => {
    address = `${PDF}#page=5`;
    await start();
    await client.readPdf();
    expect(events).toEqual([{ type: 'visible-unit', unitId: 'pt-2' }]);
  });

  it('gives the reason of a failure, and reads again on another click', async () => {
    openPdf.mockResolvedValueOnce({ ok: false, reason: 'http', detail: 'HTTP 404' });
    await start();
    await client.readPdf();
    expect(last()).toEqual({ kind: 'pdf', tabId: TAB, url: PDF, failure: { reason: 'http', detail: 'HTTP 404' } });
    await client.readPdf();
    expect(last()?.kind).toBe('ready');
    expect(openPdf).toHaveBeenCalledTimes(2);
  });

  it('reports a reader that cannot be loaded as an unreadable file', async () => {
    openPdf.mockRejectedValue(new Error('chunk missing'));
    await start();
    await client.readPdf();
    expect(last()).toMatchObject({ failure: { reason: 'unreadable', detail: 'Error: chunk missing' } });
  });

  it('ignores a second click while the first one runs', async () => {
    openPdf.mockReturnValue(new Promise(() => undefined));
    await start();
    void client.readPdf();
    void client.readPdf();
    await downloading();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(openPdf).toHaveBeenCalledTimes(1);
  });

  it('stops on Cancel, and drops what comes back later', async () => {
    let finish!: (outcome: OpenPdfOutcome) => void;
    openPdf.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await start();
    const reading = client.readPdf();
    await downloading();
    client.cancelPdf();
    expect(openPdf.mock.calls[0]?.[1].signal?.aborted).toBe(true);
    expect(last()).toEqual({ kind: 'pdf', tabId: TAB, url: PDF });
    finish({ ok: true, document: DOCUMENT });
    await reading;
    expect(last()).toEqual({ kind: 'pdf', tabId: TAB, url: PDF });
  });

  it('survives the end of the load of the PDF itself, and stops when the tab goes to another page', async () => {
    openPdf.mockReturnValue(new Promise(() => undefined));
    await start();
    void client.readPdf();
    await downloading();
    await load(PDF);
    expect(openPdf.mock.calls[0]?.[1].signal?.aborted).toBe(false);
    expect(last()).toMatchObject({ kind: 'pdf', progress: { step: 'downloading' } });
    await load(OTHER);
    expect(openPdf.mock.calls[0]?.[1].signal?.aborted).toBe(true);
  });

  it('goes on while another tab is shown, and after its own comes back', async () => {
    let finish!: (outcome: OpenPdfOutcome) => void;
    openPdf.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await start();
    const reading = client.readPdf();
    await downloading();
    const before = states.length;
    for (const tabId of [TAB + 1, TAB]) {
      await fakeBrowser.tabs.onActivated.trigger({ tabId, windowId: 1 });
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(openPdf.mock.calls[0]?.[1].signal?.aborted).toBe(false);
    expect(states).toHaveLength(before);
    finish({ ok: true, document: DOCUMENT });
    await reading;
    expect(last()).toEqual({ kind: 'ready', tabId: TAB, document: DOCUMENT });
    expect(openPdf).toHaveBeenCalledTimes(1);
  });

  it('withdraws the offer as soon as the tab loads another page, and downloads nothing', async () => {
    await start();
    address = OTHER;
    await fakeBrowser.tabs.onUpdated.trigger(TAB, { status: 'loading', url: OTHER }, tab() as never);
    expect(last()).toEqual({ kind: 'loading' });
    await client.readPdf();
    expect(openPdf).not.toHaveBeenCalled();
  });

  it('downloads nothing when the tab has left the file and the browser has not said so yet', async () => {
    await start();
    address = 'https://www.cssf.lu/wp-content/uploads/other.pdf';
    await client.readPdf();
    expect(openPdf).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(last()).toEqual({ kind: 'pdf', tabId: TAB, url: address });
    });
  });

  it('keeps the document in memory: coming back to the tab downloads nothing again', async () => {
    spyOnTabs('sendMessage').mockResolvedValue({ ok: true, document: emptyDocument({ source: 'cssf', url: OTHER }) });
    connect.mockImplementation(() => {
      throw new Error('no page');
    });
    await start();
    await client.readPdf();
    client.scrollTo('pt-3');
    await load(OTHER);
    await vi.waitFor(() => {
      expect(last()).toMatchObject({ kind: 'ready', document: { url: OTHER } });
    });
    events.length = 0;
    await load(PDF);
    await vi.waitFor(() => {
      expect(last()).toEqual({ kind: 'ready', tabId: TAB, document: DOCUMENT });
    });
    expect(openPdf).toHaveBeenCalledTimes(1);
    expect(events).toEqual([{ type: 'visible-unit', unitId: 'pt-3' }]);
  });
});

describe('moving the PDF viewer', () => {
  it('writes the place each browser expects', () => {
    const { pdf } = DOCUMENT;
    // Chrome: 842 - 608 = 234 points from the top, 312 pixels. Firefox: from the bottom, in points.
    expect(pdfFragment(pdf!, 'pt-2', false)).toBe('page=5&view=FitH,312');
    expect(pdfFragment(pdf!, 'pt-2', true)).toBe('page=5&zoom=page-width,0,608');
    expect(pdfFragment(pdf!, 'chp-1', false)).toBe('page=4&view=FitH,0');
    expect(pdfFragment({ ...pdf!, pageHeights: [] }, 'pt-2', false)).toBe('page=5');
    expect(pdfFragment(pdf!, 'pt-99', false)).toBeUndefined();
  });

  it('selects the entry, changes the address, then reloads, and keeps the document', async () => {
    await start();
    await client.readPdf();
    const before = states.length;
    client.scrollTo('pt-3');
    expect(events.at(-1)).toEqual({ type: 'visible-unit', unitId: 'pt-3' });
    await jumped();
    expect(update).toHaveBeenCalledExactlyOnceWith(TAB, { url: `${PDF}#page=5&view=FitH,845` });
    expect(reload).toHaveBeenCalledExactlyOnceWith(TAB);
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(reload.mock.invocationCallOrder[0] ?? 0);
    expect(states).toHaveLength(before);
    expect(openPdf).toHaveBeenCalledTimes(1);
  });

  it('waits for the tab to report the new address before the reload', async () => {
    update.mockResolvedValue(undefined);
    await start();
    await client.readPdf();
    client.scrollTo('pt-3');
    await jumped();
    expect(update).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    await load(`${PDF}#page=5&view=FitH,845`);
    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1);
    });
    expect(ADDRESS_TIMEOUT_MS).toBeGreaterThan(JUMP_DELAY_MS);
  });

  it('moves once, to the last entry, when several are chosen quickly', async () => {
    await start();
    await client.readPdf();
    client.scrollTo('pt-1');
    client.scrollTo('pt-2');
    client.scrollTo('pt-3');
    await jumped();
    expect(update).toHaveBeenCalledTimes(1);
    expect(address).toContain('#page=5&view=FitH,845');
  });

  it('goes back to an entry already in the address with a reload alone', async () => {
    await start();
    await client.readPdf();
    address = `${PDF}#page=5&view=FitH,845`;
    client.scrollTo('pt-3');
    await jumped();
    expect(update).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('selects the first unit of a division, and shows the heading itself', async () => {
    await start();
    await client.readPdf();
    client.scrollTo('chp-1');
    expect(events.at(-1)).toEqual({ type: 'visible-unit', unitId: 'pt-2' });
    await jumped();
    expect(address).toBe(`${PDF}#page=4&view=FitH,0`);
  });

  it('opens a passage inside an entry, on its own page, and selects the entry', async () => {
    await start();
    await client.readPdf();
    client.scrollTo('pt-1', undefined, { page: 3, top: 400 });
    expect(events.at(-1)).toEqual({ type: 'visible-unit', unitId: 'pt-1' });
    await jumped();
    // 842 - 408 = 434 points from the top.
    expect(address).toBe(`${PDF}#page=3&view=FitH,579`);
  });

  it('does not reload on Firefox, whose viewer follows the address', async () => {
    vi.stubEnv('FIREFOX', 'true');
    await start();
    await client.readPdf();
    client.scrollTo('pt-2');
    await jumped();
    expect(address).toBe(`${PDF}#page=5&zoom=page-width,0,608`);
    expect(reload).not.toHaveBeenCalled();
  });

  it('never brings the tab back when the reader has left the file', async () => {
    await start();
    await client.readPdf();
    client.scrollTo('pt-3');
    address = OTHER; // the browser has not told the panel yet
    await jumped();
    expect(update).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('opening a PDF from a landing page', () => {
  it('shows it in the tab, on the supported sites only', async () => {
    await start();
    client.openInTab('https://example.org/a.pdf');
    client.openInTab('http://www.cssf.lu/a.pdf');
    expect(update).not.toHaveBeenCalled();
    client.openInTab(PDF);
    expect(update).toHaveBeenCalledExactlyOnceWith(TAB, { url: PDF });
    expect(openPdf).not.toHaveBeenCalled();
  });
});
