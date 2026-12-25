/**
 * What the PDF parser works on. `extract.ts` fills these from pdf.js; the parser itself never sees pdf.js, a
 * file or the network, so the tests feed it plain JSON.
 */

/** Hint taken from the structure tags of the file, when it has any. */
export type PdfRole = 'table' | 'contents' | 'note';

export interface PdfTextItem {
  text: string;
  /** Left edge and baseline, in PDF points from the bottom left corner of the page. */
  x: number;
  y: number;
  width: number;
  /** Font size in points. */
  size: number;
  /** Opaque font name: only compared for equality. */
  font: string;
  role?: PdfRole;
}

export interface PdfPage {
  /** Counted from 1. */
  number: number;
  height: number;
  items: PdfTextItem[];
}

export interface PdfBookmark {
  title: string;
  /** 1 for the top level. */
  depth: number;
  page?: number;
  /** Height of the destination on the page, when the bookmark gives one. */
  top?: number;
}

export interface PdfContent {
  pages: PdfPage[];
  bookmarks: PdfBookmark[];
  /** Title and language declared in the metadata. Often wrong: used as a last resort. */
  title?: string;
  language?: string;
}

/**
 * Why a file gave no document. The panel turns each reason into a translated message.
 * - `not-a-pdf`: the bytes are something else, usually an HTML error page.
 * - `too-large`, `too-many-pages`: over the limits of limits.ts.
 * - `encrypted`: the file asks for a password.
 * - `no-text-layer`: scanned pages, there is no text to read.
 * - `unreadable`: damaged file, or the reader could not start.
 * - `aborted`: the caller gave up.
 */
export type PdfFailureReason =
  'not-a-pdf' | 'too-large' | 'too-many-pages' | 'encrypted' | 'no-text-layer' | 'unreadable' | 'aborted';

export interface PdfFailure {
  ok: false;
  reason: PdfFailureReason;
  /** Technical message in English, for the console and bug reports. Never shown as is. */
  detail?: string;
}

export type PdfOutcome<Key extends string, Value> = ({ ok: true } & Record<Key, Value>) | PdfFailure;
