/**
 * "Read this PDF": downloads the file of the tab from the publisher site, then reads it here, in the panel.
 * Loaded on the first click only (dynamic import in src/ui/panel-client.ts), with the parser and pdf.js.
 */
import type { SupportedHost } from '@/adapters/hosts';
import type { RegDocument, SourceId } from '@/core/model';
import { downloadPdf, type DownloadFailure } from './download';
import { readPdf } from './index';
import type { PdfFailure } from './types';

export type OpenPdfFailureReason = DownloadFailure['reason'] | PdfFailure['reason'];

export type OpenPdfOutcome =
  { ok: true; document: RegDocument } | { ok: false; reason: OpenPdfFailureReason; detail?: string };

/** Bytes, then pages. `total` is unknown when the site does not give the size of the file. */
export interface OpenPdfProgress {
  step: 'downloading' | 'reading';
  done: number;
  total?: number;
}

export interface OpenPdfOptions {
  signal?: AbortSignal;
  onProgress?: (progress: OpenPdfProgress) => void;
}

/** The adapter ids, by host: the panel does not load the adapters, which only run in the page. */
export const SOURCE_OF_HOST: Record<SupportedHost, SourceId> = {
  'eur-lex.europa.eu': 'eurlex',
  'www.cssf.lu': 'cssf',
  'www.eba.europa.eu': 'eba',
  'www.enisa.europa.eu': 'enisa',
  'www.abbl.lu': 'abbl',
  'www.bis.org': 'bis',
};

/** Never throws. The bytes are dropped once the document is built. */
export async function openPdf(url: string, options: OpenPdfOptions = {}): Promise<OpenPdfOutcome> {
  const { signal, onProgress } = options;
  const report = (step: OpenPdfProgress['step'], done: number, total?: number): void => {
    onProgress?.({ step, done, ...(total === undefined ? {} : { total }) });
  };
  const file = await downloadPdf(url, {
    ...(signal ? { signal } : {}),
    onProgress: (received, total) => {
      report('downloading', received, total);
    },
  });
  if (!file.ok) return file;
  report('reading', 0);
  // downloadPdf only accepts the six hosts.
  const source = SOURCE_OF_HOST[new URL(url).hostname as SupportedHost];
  return readPdf(
    file.bytes,
    { url, source },
    {
      ...(signal ? { signal } : {}),
      onProgress: (page, pageCount) => {
        report('reading', page, pageCount);
      },
    },
  );
}
