import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PdfBookmark, PdfContent, PdfPage, PdfRole, PdfTextItem } from '@/pdf/types';

type Row = [text: string, x: number, y: number, width: number, size: number, font: number, role?: PdfRole];

interface Fixture {
  title?: string;
  language?: string;
  bookmarks: PdfBookmark[];
  pages: { number: number; height: number; items: Row[] }[];
}

/** Reads a fixture of tests/pdf/fixtures (format in NOTES.md there). */
export function loadPdfFixture(name: string): PdfContent {
  const path = resolve(__dirname, 'fixtures', `${name}.json`);
  const { pages, ...rest } = JSON.parse(readFileSync(path, 'utf8')) as Fixture;
  return {
    ...rest,
    pages: pages.map((page) => ({
      ...page,
      items: page.items.map(([text, x, y, width, size, font, role]) => ({
        ...{ text, x, y, width, size, font: `f${font}` },
        ...(role ? { role } : {}),
      })),
    })),
  };
}

export interface LineSpec {
  text: string;
  /** Distance to the line above. 14 by default, 20 starts a paragraph. */
  gap?: number;
  x?: number;
  size?: number;
  font?: string;
  y?: number;
}

/** A page of plain lines, one item each, for the cases no real file covers. */
export function fakePage(number: number, lines: readonly (string | LineSpec)[]): PdfPage {
  let y = 770;
  const items = lines.map((line): PdfTextItem => {
    const spec = typeof line === 'string' ? { text: line } : line;
    y = spec.y ?? y - (spec.gap ?? 14);
    const size = spec.size ?? 10;
    return {
      text: spec.text,
      x: spec.x ?? 72,
      y,
      width: spec.text.length * size * 0.5,
      size,
      font: spec.font ?? 'body',
    };
  });
  return { number, height: 842, items };
}
