/**
 * Reads the text items, structure tags and bookmarks of a PDF with pdf.js.
 *
 * Works on bytes the caller already has: this module makes no request, and pdf.js gets no address to load from.
 */
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { MAX_PDF_BYTES, MAX_PDF_PAGES, MIN_PAGE_CHARACTERS } from './limits';
import { loadPdfJs, type PdfJs } from './pdfjs';
import type { PdfBookmark, PdfContent, PdfFailure, PdfFailureReason, PdfOutcome, PdfPage, PdfRole } from './types';

export interface ReadOptions {
  signal?: AbortSignal;
  /** Called after each page, for a progress message. */
  onProgress?: (page: number, pageCount: number) => void;
}

type StructNode = NonNullable<Awaited<ReturnType<PDFPageProxy['getStructTree']>>>;
type Bookmarks = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>;

/** Structure tags that matter to the parser. Tags of headings are not used: some files put them on body text. */
const ROLES: Record<string, PdfRole | undefined> = {
  TD: 'table',
  TH: 'table',
  TOC: 'contents',
  TOCI: 'contents',
  Note: 'note',
  FENote: 'note',
};

/** Some of the pages are read before a scan is ruled out: enough to skip a cover made of one picture. */
const SCAN_SAMPLE = 10;

function failure(reason: PdfFailureReason, detail?: string): PdfFailure {
  return { ok: false, reason, ...(detail === undefined ? {} : { detail }) };
}

/** "%PDF-" must come in the first 1024 bytes. An error page served in place of the file does not have it. */
export function isPdf(bytes: Uint8Array): boolean {
  return new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-');
}

/** Role of each marked content id of the page. The outermost role wins: a note inside a table cell is a cell. */
function rolesOf(tree: StructNode | null): Map<string, PdfRole> {
  const roles = new Map<string, PdfRole>();
  const walk = (node: StructNode, role: PdfRole | undefined): void => {
    const own = role ?? ROLES[node.role];
    for (const child of node.children) {
      if ('role' in child) walk(child, own);
      else if (own && child.id) roles.set(child.id, own);
    }
  };
  if (tree) walk(tree, undefined);
  return roles;
}

const round = (value: number): number => Math.round(value * 10) / 10;

async function readPage(page: PDFPageProxy, pdfjs: PdfJs): Promise<PdfPage> {
  // Places as the viewer shows them: a landscape page is often stored upright with a rotation of 90 degrees.
  const { height, transform: view } = page.getViewport({ scale: 1 });
  const roles = rolesOf(await page.getStructTree().catch(() => null));
  const content = await page.getTextContent({ includeMarkedContent: true });
  const items: PdfPage['items'] = [];
  const marks: (PdfRole | undefined)[] = [];
  for (const item of content.items) {
    if (!('str' in item)) {
      if (item.type === 'endMarkedContent') marks.pop();
      else marks.push((item.id ? roles.get(item.id) : undefined) ?? marks.at(-1));
      continue;
    }
    const placed = pdfjs.Util.transform(view, item.transform as number[]) as number[];
    const [a = 0, b = 0, c = 0, d = 0, x = 0, y = 0] = placed;
    // Text set at an angle is a watermark or a margin stamp.
    if (item.str.trim() === '' || Math.abs(b) > Math.abs(a)) continue;
    const role = marks.at(-1);
    items.push({
      text: item.str,
      x: round(x),
      // The viewer counts from the top of the page, the parser from the bottom.
      y: round(height - y),
      width: round(item.width),
      size: round(Math.hypot(c, d)),
      font: item.fontName,
      ...(role ? { role } : {}),
    });
  }
  return { number: page.pageNumber, height: round(height), items };
}

async function readBookmarks(file: PDFDocumentProxy): Promise<PdfBookmark[]> {
  const bookmarks: PdfBookmark[] = [];
  const walk = async (nodes: Bookmarks, depth: number): Promise<void> => {
    for (const node of nodes) {
      const bookmark: PdfBookmark = { title: node.title, depth };
      try {
        const target: unknown = typeof node.dest === 'string' ? await file.getDestination(node.dest) : node.dest;
        if (Array.isArray(target)) {
          const [ref, , , top] = target as unknown[];
          bookmark.page =
            typeof ref === 'number'
              ? ref + 1
              : (await file.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0])) + 1;
          if (typeof top === 'number') bookmark.top = round(top);
        }
      } catch {
        // A bookmark to a page that does not exist: kept without a page, the parser ignores it.
      }
      bookmarks.push(bookmark);
      await walk(node.items as Bookmarks, depth + 1);
    }
  };
  await walk((await file.getOutline().catch(() => null)) ?? [], 1);
  return bookmarks;
}

async function readMetadata(file: PDFDocumentProxy): Promise<Pick<PdfContent, 'title' | 'language'>> {
  const metadata = await file.getMetadata().catch(() => null);
  const info = (metadata?.info ?? {}) as Record<string, unknown>;
  return {
    ...(typeof info.Title === 'string' ? { title: info.Title } : {}),
    ...(typeof info.Language === 'string' ? { language: info.Language } : {}),
  };
}

const characters = (page: PdfPage): number => page.items.reduce((sum, item) => sum + item.text.trim().length, 0);

/** Never throws: every problem comes back as a reason. */
export async function extractPdf(
  bytes: Uint8Array,
  options: ReadOptions = {},
): Promise<PdfOutcome<'content', PdfContent>> {
  const { signal, onProgress } = options;
  if (signal?.aborted) return failure('aborted');
  if (!isPdf(bytes)) return failure('not-a-pdf');
  if (bytes.byteLength > MAX_PDF_BYTES) return failure('too-large');

  let stop: (() => void) | undefined;
  try {
    const pdfjs = await loadPdfJs();
    if (signal?.aborted) return failure('aborted');
    // The worker is ours, to end it at once: task.destroy() waits for an answer that a busy worker never gives.
    const worker = new pdfjs.PDFWorker({ verbosity: pdfjs.VerbosityLevel.ERRORS });
    let reject: (error: Error) => void = () => undefined;
    const stopped = new Promise<never>((_resolve, fail) => (reject = fail));
    stopped.catch(() => undefined);
    stop = () => {
      worker.destroy();
      reject(new Error('stopped'));
    };
    signal?.addEventListener('abort', stop, { once: true });
    const orStop = <T>(work: Promise<T>): Promise<T> => Promise.race([work, stopped]);
    const task = pdfjs.getDocument({
      worker,
      // pdf.js hands the buffer over to its worker: give it a copy, the caller keeps its bytes.
      data: bytes.slice(),
      verbosity: pdfjs.VerbosityLevel.ERRORS,
      // Text only: no font is drawn, no image decoded, and the worker has nothing to load.
      disableFontFace: true,
      useSystemFonts: false,
      useWorkerFetch: false,
      useWasm: false,
      isOffscreenCanvasSupported: false,
      isImageDecoderSupported: false,
      enableXfa: false,
    });
    const file = await orStop(task.promise);
    if (file.numPages > MAX_PDF_PAGES) return failure('too-many-pages', `${file.numPages} pages`);

    const pages: PdfPage[] = [];
    for (let number = 1; number <= file.numPages; number++) {
      if (signal?.aborted) return failure('aborted');
      const page = await orStop(file.getPage(number));
      pages.push(await orStop(readPage(page, pdfjs)));
      page.cleanup();
      onProgress?.(number, file.numPages);
      // A long scan is recognised early, without going through every page.
      if (number === SCAN_SAMPLE && pages.every((p) => characters(p) < MIN_PAGE_CHARACTERS)) {
        return failure('no-text-layer');
      }
    }
    const [bookmarks, metadata] = [await orStop(readBookmarks(file)), await orStop(readMetadata(file))];
    return { ok: true, content: { pages, bookmarks, ...metadata } };
  } catch (error) {
    if (signal?.aborted) return failure('aborted');
    // Without a password handler, pdf.js rejects protected files with this exception.
    if (error instanceof Error && error.name === 'PasswordException') return failure('encrypted');
    return failure('unreadable', error instanceof Error ? `${error.name}: ${error.message}` : 'unknown error');
  } finally {
    if (stop) signal?.removeEventListener('abort', stop);
    stop?.();
  }
}
