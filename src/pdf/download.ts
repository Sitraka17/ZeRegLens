/**
 * Downloads the PDF shown in the tab, after a click on "Read this PDF". Together with src/ai/remote.ts, this
 * is the only file allowed to make a network request (ESLint, tests/build/smoke.test.ts).
 *
 * What it guarantees:
 *   - https, on one of the six supported hosts, or no request at all;
 *   - redirects are never followed, so the request cannot end on another host;
 *   - no cookie, no referrer, no request body, nothing written to the browser's cache;
 *   - it stops as soon as the file is over the size limit.
 */
import { isSupportedHost } from '@/adapters/hosts';
import { MAX_PDF_BYTES } from './limits';

/**
 * - `address`: not a file of a supported site, nothing was requested.
 * - `redirect`: the site answered with another address, which was not followed.
 * - `http`: the site refused to send the file (404, 403...).
 * - `network`: no answer, or the transfer broke off.
 */
export type DownloadFailureReason = 'address' | 'redirect' | 'http' | 'network' | 'too-large' | 'aborted';

export interface DownloadFailure {
  ok: false;
  reason: DownloadFailureReason;
  /** Technical message in English, shown collapsed. */
  detail?: string;
}

export type DownloadOutcome = { ok: true; bytes: Uint8Array } | DownloadFailure;

export interface DownloadOptions {
  signal?: AbortSignal;
  /** Bytes received so far, and the size of the file when the site gives it. */
  onProgress?: (received: number, total: number | undefined) => void;
}

/** Also marks the bundle of this file for tests/build/smoke.test.ts: keep the text in this file only. */
const REFUSED = 'PDF download refused: not an https address of a supported site.';

function failure(reason: DownloadFailureReason, detail?: string): DownloadFailure {
  return { ok: false, reason, ...(detail === undefined ? {} : { detail }) };
}

/** The address to request, without its fragment, or undefined when it is not a file of a supported site. */
export function allowedPdfAddress(url: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  const plain = parsed.port === '' && parsed.username === '' && parsed.password === '';
  if (parsed.protocol !== 'https:' || !plain || !isSupportedHost(parsed.hostname)) return undefined;
  parsed.hash = '';
  return parsed.href;
}

/** Reads the body, and gives up as soon as it is over the limit. */
async function readBody(response: Response, total: number | undefined, options: DownloadOptions) {
  const chunks: Uint8Array[] = [];
  let received = 0;
  const reader = response.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_PDF_BYTES) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
    options.onProgress?.(received, total);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

/** Never throws: every problem comes back as a reason. */
export async function downloadPdf(url: string, options: DownloadOptions = {}): Promise<DownloadOutcome> {
  const { signal } = options;
  const address = allowedPdfAddress(url);
  if (address === undefined) return failure('address', REFUSED);
  if (signal?.aborted) return failure('aborted');
  try {
    const response = await fetch(address, {
      method: 'GET',
      // `manual`: a redirect comes back as an opaque response instead of being followed.
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      ...(signal ? { signal } : {}),
    });
    if (response.type === 'opaqueredirect' || response.redirected) return failure('redirect');
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      return failure('http', `HTTP ${response.status}`);
    }
    const length = Number(response.headers.get('content-length') ?? '');
    const total = Number.isFinite(length) && length > 0 ? length : undefined;
    if (total !== undefined && total > MAX_PDF_BYTES) {
      await response.body?.cancel().catch(() => undefined);
      return failure('too-large');
    }
    const bytes = await readBody(response, total, options);
    return bytes ? { ok: true, bytes } : failure('too-large');
  } catch (error) {
    if (signal?.aborted) return failure('aborted');
    return failure('network', error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error');
  }
}
