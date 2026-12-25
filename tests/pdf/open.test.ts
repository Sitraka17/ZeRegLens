import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ADAPTERS } from '@/adapters/index';
import { SUPPORTED_HOSTS, type SupportedHost } from '@/adapters/hosts';
import { emptyDocument, type RegDocument } from '@/core/model';
import { downloadPdf, type DownloadOutcome } from '@/pdf/download';
import { readPdf } from '@/pdf/index';
import { openPdf, SOURCE_OF_HOST } from '@/pdf/open';
import type { PdfOutcome } from '@/pdf/types';

vi.mock('@/pdf/download', () => ({ downloadPdf: vi.fn() }));
vi.mock('@/pdf/index', () => ({ readPdf: vi.fn() }));

const URL_PDF = 'https://www.eba.europa.eu/files/guidelines.pdf';
const download = vi.mocked(downloadPdf);
const read = vi.mocked(readPdf);

beforeEach(() => {
  download.mockReset();
  read.mockReset();
});

describe('openPdf', () => {
  it('downloads, then reads with the source of the site, and reports both steps', async () => {
    const bytes = new Uint8Array([1, 2]);
    const document = emptyDocument({ source: 'eba', url: URL_PDF });
    download.mockImplementation((_url, options): Promise<DownloadOutcome> => {
      options?.onProgress?.(2, undefined);
      return Promise.resolve({ ok: true, bytes });
    });
    read.mockImplementation((_bytes, _context, options): Promise<PdfOutcome<'document', RegDocument>> => {
      options?.onProgress?.(1, 4);
      return Promise.resolve({ ok: true, document });
    });
    const onProgress = vi.fn();
    expect(await openPdf(URL_PDF, { onProgress })).toEqual({ ok: true, document });
    expect(read.mock.calls[0]?.slice(0, 2)).toEqual([bytes, { url: URL_PDF, source: 'eba' }]);
    expect(onProgress.mock.calls.map(([progress]) => progress as unknown)).toEqual([
      { step: 'downloading', done: 2 },
      { step: 'reading', done: 0 },
      { step: 'reading', done: 1, total: 4 },
    ]);
  });

  it('reads nothing when the download failed', async () => {
    download.mockResolvedValue({ ok: false, reason: 'redirect' });
    expect(await openPdf(URL_PDF)).toEqual({ ok: false, reason: 'redirect' });
    expect(read).not.toHaveBeenCalled();
  });

  it('names the same source as the adapters, for every host', () => {
    expect(Object.keys(SOURCE_OF_HOST).sort()).toEqual([...SUPPORTED_HOSTS].sort());
    for (const adapter of ADAPTERS) {
      for (const host of adapter.hosts) expect(SOURCE_OF_HOST[host as SupportedHost]).toBe(adapter.id);
    }
  });
});
