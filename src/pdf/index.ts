/** Entry point of the PDF support: bytes in, RegDocument or a typed reason out. See parse.ts for what it reads. */
import type { RegDocument } from '@/core/model';
import { extractPdf, type ReadOptions } from './extract';
import { parsePdfContent, type PdfParseContext } from './parse';
import type { PdfOutcome } from './types';

export { MAX_PDF_BYTES, MAX_PDF_PAGES } from './limits';
export type { PdfParseContext } from './parse';
export type { ReadOptions } from './extract';
export type { PdfFailure, PdfFailureReason, PdfOutcome } from './types';

/** Reads a PDF the caller has already downloaded. Never throws, makes no request. */
export async function readPdf(
  bytes: Uint8Array,
  context: PdfParseContext,
  options: ReadOptions = {},
): Promise<PdfOutcome<'document', RegDocument>> {
  const outcome = await extractPdf(bytes, options);
  if (!outcome.ok) return outcome;
  try {
    return parsePdfContent(outcome.content, context);
  } catch (error) {
    return { ok: false, reason: 'unreadable', detail: error instanceof Error ? error.message : String(error) };
  }
}
