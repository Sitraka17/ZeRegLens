// @vitest-environment node
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MAX_PDF_BYTES } from '@/pdf';
import { readPdf } from '@/pdf';
import { extractPdf, isPdf } from '@/pdf/extract';
import { loadPdfJs } from '@/pdf/pdfjs';

// Vite serves the worker by address. Under Node, pdf.js runs the same file in the main thread.
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({
  default: pathToFileURL(resolve('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs')).href,
}));

const CONTEXT = { url: 'https://www.cssf.lu/wp-content/uploads/test.pdf', source: 'cssf' } as const;

/** Builds a small PDF: Helvetica text, one bookmark per page. Enough for pdf.js, no third-party file needed. */
function makePdf(
  pages: readonly (readonly string[])[],
  options: { encrypted?: boolean; landscape?: boolean } = {},
): Uint8Array {
  const objects: string[] = [];
  const add = (body: string): number => objects.push(body);
  add('<< /Type /Catalog /Pages 2 0 R /Outlines 4 0 R >>');
  const kids = pages.map((_, index) => 5 + index * 3);
  add(`<< /Type /Pages /Count ${pages.length} /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}] >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const marks = pages.map((_, index) => 7 + index * 3);
  add(`<< /Type /Outlines /First ${marks[0] ?? 0} 0 R /Last ${marks.at(-1) ?? 0} 0 R /Count ${pages.length} >>`);
  pages.forEach((lines, index) => {
    const own = 5 + index * 3;
    // A landscape page stored upright: its text runs upwards, and /Rotate turns the page to the right.
    const matrix = (row: number) =>
      options.landscape ? `0 1 -1 0 ${82 + row * 24} 72` : `1 0 0 1 72 ${760 - row * 24}`;
    const text = lines.map((line, row) => `${matrix(row)} Tm (${line}) Tj`).join('\n');
    const stream = `BT /F1 10 Tf\n${text}\nET`;
    const page = `/Type /Page /Parent 2 0 R /MediaBox [0 0 595 842]${options.landscape ? ' /Rotate 90' : ''} /Resources << /Font << /F1 3 0 R >> >>`;
    add(`<< ${page} /Contents ${own + 1} 0 R >>`);
    add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const next = marks[index + 1];
    const link = `${next ? `/Next ${next} 0 R ` : ''}${index > 0 ? `/Prev ${marks[index - 1] ?? 0} 0 R ` : ''}`;
    add(`<< /Title (Page mark ${index + 1}) /Parent 4 0 R ${link}/Dest [${own} 0 R /XYZ 0 700 0] >>`);
  });
  let file = '%PDF-1.7\n';
  const offsets = objects.map((body, index) => {
    const offset = file.length;
    file += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const start = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  file += offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  const hex = '00'.repeat(32);
  const lock = options.encrypted ? `/Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <${hex}> /U <${hex}> >> ` : '';
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${lock}/ID [<00> <00>] >>\nstartxref\n${start}\n%%EOF`;
  return new TextEncoder().encode(file);
}

const POINTS = [
  '1. The first point of the text.',
  '2. The second point of the text.',
  '3. The third point of the text.',
];

describe('extractPdf', () => {
  it('makes no request: pdf.js only gets the bytes', async () => {
    const request = vi.fn(() => Promise.reject(new Error('no network here')));
    vi.stubGlobal('fetch', request);
    vi.stubGlobal('XMLHttpRequest', request);
    try {
      expect((await extractPdf(makePdf([POINTS]))).ok).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('reads the text items with their place, and the bookmarks', async () => {
    const onProgress = vi.fn();
    const outcome = await extractPdf(makePdf([POINTS, ['A second page with enough text.']]), { onProgress });
    if (!outcome.ok) throw new Error(outcome.detail ?? outcome.reason);
    const [first] = outcome.content.pages;
    expect(first).toMatchObject({ number: 1, height: 842 });
    expect(first?.items[1]).toMatchObject({ text: POINTS[1], x: 72, y: 736, size: 10 });
    expect(outcome.content.bookmarks).toEqual([
      { title: 'Page mark 1', depth: 1, page: 1, top: 700 },
      { title: 'Page mark 2', depth: 1, page: 2, top: 700 },
    ]);
    expect(onProgress.mock.calls).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it('reads a landscape page stored with a rotation, in the places the viewer shows', async () => {
    const outcome = await extractPdf(makePdf([POINTS], { landscape: true }));
    if (!outcome.ok) throw new Error(outcome.detail ?? outcome.reason);
    const [page] = outcome.content.pages;
    expect(page).toMatchObject({ height: 595 });
    expect(page?.items.map((item) => [item.text, item.x, item.y, item.size])).toEqual([
      [POINTS[0], 72, 513, 10],
      [POINTS[1], 72, 489, 10],
      [POINTS[2], 72, 465, 10],
    ]);
    expect((await readPdf(makePdf([POINTS], { landscape: true }), CONTEXT)).ok).toBe(true);
  });

  it('leaves out text set at an angle, such as a watermark', async () => {
    const file = new TextDecoder().decode(makePdf([POINTS]));
    const turned = file.replace('1 0 0 1 72 736 Tm', '0 1 -1 0 9 99 Tm');
    const outcome = await extractPdf(new TextEncoder().encode(turned));
    expect(outcome.ok && outcome.content.pages[0]?.items.map((item) => item.text)).toEqual([POINTS[0], POINTS[2]]);
  });

  it('gives up at once when the caller does, even if the worker never answers', async () => {
    const pdfjs = await loadPdfJs();
    const destroy = vi.spyOn(pdfjs.PDFWorker.prototype, 'destroy');
    const page = await (await pdfjs.getDocument({ data: makePdf([POINTS]) }).promise).getPage(1);
    const proxy = Object.getPrototypeOf(page) as typeof page;
    const busy = vi.spyOn(proxy, 'getTextContent').mockReturnValue(new Promise<never>(() => undefined));
    const controller = new AbortController();
    const reading = extractPdf(makePdf([POINTS]), { signal: controller.signal });
    await vi.waitFor(() => {
      expect(busy).toHaveBeenCalled();
    });
    destroy.mockClear();
    controller.abort();
    expect(await reading).toEqual({ ok: false, reason: 'aborted' });
    expect(destroy).toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('leaves the bytes of the caller usable and makes no request', async () => {
    const request = vi.spyOn(globalThis, 'fetch');
    const bytes = makePdf([POINTS]);
    const size = bytes.byteLength;
    expect((await extractPdf(bytes)).ok).toBe(true);
    expect(bytes.byteLength).toBe(size);
    expect(request).not.toHaveBeenCalled();
  });

  it('gives a typed reason for every file it cannot read', async () => {
    const reason = async (bytes: Uint8Array, signal?: AbortSignal) => {
      const outcome = await extractPdf(bytes, signal ? { signal } : {});
      return outcome.ok ? 'read' : outcome.reason;
    };
    expect(await reason(new TextEncoder().encode('<!doctype html><title>404</title>'))).toBe('not-a-pdf');
    const large = new Uint8Array(MAX_PDF_BYTES + 1);
    large.set(makePdf([POINTS]));
    expect(await reason(large)).toBe('too-large');
    expect(await reason(makePdf(Array.from({ length: 501 }, () => [])))).toBe('too-many-pages');
    expect(await reason(makePdf(Array.from({ length: 12 }, () => [])))).toBe('no-text-layer');
    expect(await reason(makePdf([POINTS], { encrypted: true }))).toBe('encrypted');
    expect(await reason(new TextEncoder().encode('%PDF-1.7\nnothing else'))).toBe('unreadable');
    expect(await reason(makePdf([POINTS]), AbortSignal.abort())).toBe('aborted');
  });

  it('recognises a PDF whose header is not at the very start', () => {
    expect(isPdf(new TextEncoder().encode('\n\n%PDF-1.4'))).toBe(true);
    expect(isPdf(new Uint8Array())).toBe(false);
  });
});

describe('readPdf', () => {
  it('goes from bytes to a document', async () => {
    const outcome = await readPdf(makePdf([POINTS]), CONTEXT);
    if (!outcome.ok) throw new Error(outcome.detail ?? outcome.reason);
    expect(outcome.document.articles.map((unit) => [unit.id, unit.text, unit.page])).toEqual([
      ['pt-1', 'The first point of the text.', 1],
      ['pt-2', 'The second point of the text.', 1],
      ['pt-3', 'The third point of the text.', 1],
    ]);
  });

  it('reports a scan instead of an empty document', async () => {
    expect(await readPdf(makePdf([[], []]), CONTEXT)).toEqual({ ok: false, reason: 'no-text-layer' });
  });
});
