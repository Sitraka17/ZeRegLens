import { afterEach, describe, expect, it, vi } from 'vitest';
import { SUPPORTED_HOSTS } from '@/adapters/hosts';
import { allowedPdfAddress, downloadPdf } from '@/pdf/download';
import { MAX_PDF_BYTES } from '@/pdf/limits';

const URL_PDF = 'https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf';

function stubFetch(answer: Response | Error) {
  const mock = vi.fn<typeof fetch>(() => (answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer)));
  vi.stubGlobal('fetch', mock);
  return mock;
}

/** A body in chunks, which counts how many were asked for. */
function chunkedBody(chunkSize: number, count: number) {
  const seen = { pulled: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (seen.pulled === count) {
          controller.close();
          return;
        }
        seen.pulled++;
        controller.enqueue(new Uint8Array(chunkSize).fill(seen.pulled));
      },
      cancel() {
        seen.cancelled = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, seen };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('allowedPdfAddress', () => {
  it('accepts https on the six hosts, and drops the fragment', () => {
    for (const host of SUPPORTED_HOSTS) {
      expect(allowedPdfAddress(`https://${host}/a.pdf#page=3`)).toBe(`https://${host}/a.pdf`);
    }
  });

  it.each([
    ['another host', 'https://example.org/a.pdf'],
    ['a look-alike host', 'https://www.cssf.lu.example.org/a.pdf'],
    ['a subdomain', 'https://files.www.cssf.lu/a.pdf'],
    ['a bare domain', 'https://cssf.lu/a.pdf'],
    ['plain http', 'http://www.cssf.lu/a.pdf'],
    ['another port', 'https://www.cssf.lu:8443/a.pdf'],
    ['credentials', 'https://www.cssf.lu@example.org/a.pdf'],
    ['credentials on a supported host', 'https://user:secret@www.cssf.lu/a.pdf'],
    ['a local file', 'file:///Users/me/a.pdf'],
    ['a blob', 'blob:https://www.cssf.lu/1234'],
    ['something that is not an address', 'www.cssf.lu/a.pdf'],
  ])('refuses %s, without any request', async (_name, url) => {
    const fetched = stubFetch(new Response('%PDF-1.7'));
    expect(allowedPdfAddress(url)).toBeUndefined();
    expect(await downloadPdf(url)).toMatchObject({ ok: false, reason: 'address' });
    expect(fetched).not.toHaveBeenCalled();
  });
});

describe('downloadPdf', () => {
  it('makes one GET, with no cookie, no referrer, no cache and no redirect followed', async () => {
    const fetched = stubFetch(new Response('%PDF-1.7'));
    const outcome = await downloadPdf(`${URL_PDF}#page=7`);
    expect(outcome.ok && new TextDecoder().decode(outcome.bytes)).toBe('%PDF-1.7');
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(fetched).toHaveBeenCalledWith(URL_PDF, {
      method: 'GET',
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
  });

  it('stops at a redirect, wherever it goes', async () => {
    const redirect = Object.defineProperty(Response.error(), 'type', { value: 'opaqueredirect' });
    const fetched = stubFetch(redirect);
    expect(await downloadPdf(URL_PDF)).toEqual({ ok: false, reason: 'redirect' });
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it('refuses an answer that was redirected all the same', async () => {
    stubFetch(Object.defineProperty(new Response('%PDF-1.7'), 'redirected', { value: true }));
    expect(await downloadPdf(URL_PDF)).toEqual({ ok: false, reason: 'redirect' });
  });

  it('says when the site refuses, with the status', async () => {
    stubFetch(new Response('no', { status: 404 }));
    expect(await downloadPdf(URL_PDF)).toEqual({ ok: false, reason: 'http', detail: 'HTTP 404' });
  });

  it('says when there is no answer', async () => {
    stubFetch(new TypeError('Failed to fetch'));
    expect(await downloadPdf(URL_PDF)).toEqual({ ok: false, reason: 'network', detail: 'TypeError: Failed to fetch' });
  });

  it('puts the chunks together and reports the size', async () => {
    const { stream } = chunkedBody(3, 2);
    stubFetch(new Response(stream, { headers: { 'content-length': '6' } }));
    const onProgress = vi.fn();
    const outcome = await downloadPdf(URL_PDF, { onProgress });
    expect(outcome.ok && [...outcome.bytes]).toEqual([1, 1, 1, 2, 2, 2]);
    expect(onProgress.mock.calls).toEqual([
      [3, 6],
      [6, 6],
    ]);
  });

  it('does not read a file that announces a size over the limit', async () => {
    const { stream, seen } = chunkedBody(1024, 1);
    stubFetch(new Response(stream, { headers: { 'content-length': String(MAX_PDF_BYTES + 1) } }));
    expect(await downloadPdf(URL_PDF)).toEqual({ ok: false, reason: 'too-large' });
    expect(seen).toEqual({ pulled: 0, cancelled: true });
  });

  it('stops in the middle of a file that is over the limit without saying so', async () => {
    const { stream, seen } = chunkedBody(1024 * 1024, 40);
    stubFetch(new Response(stream));
    expect(await downloadPdf(URL_PDF)).toEqual({ ok: false, reason: 'too-large' });
    expect(seen).toEqual({ pulled: 16, cancelled: true });
  });

  it('can be cancelled before and during the download', async () => {
    const controller = new AbortController();
    const fetched = vi.fn<typeof fetch>((_url, init) => {
      controller.abort();
      expect(init?.signal).toBe(controller.signal);
      return Promise.reject(new DOMException('aborted', 'AbortError'));
    });
    vi.stubGlobal('fetch', fetched);
    expect(await downloadPdf(URL_PDF, { signal: controller.signal })).toEqual({ ok: false, reason: 'aborted' });
    expect(await downloadPdf(URL_PDF, { signal: controller.signal })).toEqual({ ok: false, reason: 'aborted' });
    expect(fetched).toHaveBeenCalledTimes(1);
  });
});
