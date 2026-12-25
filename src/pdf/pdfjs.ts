/**
 * The only place that loads pdf.js. Both files come from the npm package, are bundled in the extension and are
 * loaded on the first PDF only: nothing is fetched from a server and nothing is evaluated from a string.
 *
 * The legacy build is on purpose: the standard one calls functions that Chrome 140, the oldest supported
 * version, does not have.
 */
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';

export type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');

export async function loadPdfJs(): Promise<PdfJs> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return pdfjs;
}
