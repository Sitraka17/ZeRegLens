import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  CHARS_PER_TOKEN,
  HEADROOM,
  PARAGRAPH_SEPARATOR,
  chunkParagraphs,
  estimateTokens,
  splitSentences,
  splitToFit,
  withHeadroom,
} from '@/ai/chunking';
import { AiError } from '@/ai/provider';

const SENTENCE = 'Financial entities shall maintain a sound and documented ICT risk management framework.';

/** `count` paragraphs of about `length` characters, each one recognisable by its number. */
function paragraphs(count: number, length: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    const head = `${index + 1}. `;
    return (head + `${SENTENCE} `.repeat(Math.ceil(length / SENTENCE.length))).slice(0, length).trim();
  });
}

/** The lines of DORA Article 3 (65 definitions, about 14 kB of text), read from the real page without any adapter. */
function doraArticle3Lines(): string[] {
  const html = readFileSync(resolve(__dirname, '../fixtures/eurlex/dora-32022r2554-en-standalone.html'), 'utf8');
  const fragment = html.slice(html.indexOf('id="art_3"'), html.indexOf('id="art_4"'));
  const dom = new DOMParser().parseFromString(`<div ${fragment}</div>`, 'text/html');
  const lines: string[] = [];
  let label = '';
  for (const node of dom.querySelectorAll('p.oj-normal')) {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- textContent can be null per DOM spec
    const text = (node.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (/^\(\w{1,3}\)$/.test(text)) {
      label = `${text} `;
    } else if (text !== '') {
      lines.push(label + text);
      label = '';
    }
  }
  return lines;
}

describe('estimateTokens and withHeadroom', () => {
  it('counts 3 characters per token, rounded up', () => {
    expect(CHARS_PER_TOKEN).toBe(3);
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abc')).toBe(1);
    expect(estimateTokens('abcd')).toBe(2);
  });

  it('keeps 15 percent of the quota unused', () => {
    expect(HEADROOM).toBe(0.15);
    expect(withHeadroom(9216)).toBe(7833);
    expect(withHeadroom(0)).toBe(1);
  });
});

describe('chunkParagraphs with the character heuristic', () => {
  it('returns no chunk for no text, and drops empty paragraphs', async () => {
    expect(await chunkParagraphs([], { maxTokens: 100 })).toEqual([]);
    expect(await chunkParagraphs(['', '   ', '\n'], { maxTokens: 100 })).toEqual([]);
    expect(await chunkParagraphs([' a ', '', 'b'], { maxTokens: 100 })).toEqual([`a${PARAGRAPH_SEPARATOR}b`]);
  });

  it('keeps a short unit in one chunk, paragraphs joined by a blank line', async () => {
    const input = paragraphs(4, 300);
    expect(await chunkParagraphs(input, { maxTokens: 1000 })).toEqual([input.join('\n\n')]);
  });

  it('splits a long unit on paragraph boundaries only, in order, within the budget', async () => {
    const input = paragraphs(30, 900);
    const maxTokens = 2000;
    const chunks = await chunkParagraphs(input, { maxTokens });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) expect(estimateTokens(chunk)).toBeLessThanOrEqual(maxTokens);
    // Every paragraph comes out whole, once, in the original order.
    expect(chunks.flatMap((chunk) => chunk.split(PARAGRAPH_SEPARATOR))).toEqual(input);
  });

  it('uses as few chunks as greedy packing, but of similar sizes', async () => {
    // 21 paragraphs of 1000 characters, 10 per chunk at most: greedy would give 10 + 10 + 1.
    const input = paragraphs(21, 1000);
    const chunks = await chunkParagraphs(input, { maxTokens: Math.ceil((10 * 1000 + 9 * 2) / CHARS_PER_TOKEN) });
    expect(chunks).toHaveLength(3);
    const sizes = chunks.map((chunk) => chunk.split(PARAGRAPH_SEPARATOR).length);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(5);
    expect(sizes.reduce((sum, size) => sum + size, 0)).toBe(21);
  });

  it('cuts a single giant paragraph on sentence ends, never inside a sentence', async () => {
    const sentences = Array.from(
      { length: 120 },
      (_, index) => `Sentence ${index + 1} states that entities shall comply.`,
    );
    const maxTokens = 400;
    const chunks = await chunkParagraphs([sentences.join(' ')], { maxTokens });

    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) {
      expect(estimateTokens(chunk)).toBeLessThanOrEqual(maxTokens);
      expect(chunk.startsWith('Sentence ')).toBe(true);
      expect(chunk.endsWith('shall comply.')).toBe(true);
    }
    expect(chunks.join(' ')).toBe(sentences.join(' '));
  });

  it('cuts a giant paragraph without sentence ends on the line breaks of its points', async () => {
    const points = Array.from(
      { length: 80 },
      (_, index) => `(${index + 1}) 'term ${index + 1}' means a thing defined in point ${index + 1} of the list;`,
    );
    const maxTokens = 300;
    const chunks = await chunkParagraphs([points.join('\n')], { maxTokens });

    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) expect(estimateTokens(chunk)).toBeLessThanOrEqual(maxTokens);
    expect(chunks.flatMap((chunk) => chunk.split(/\n+/))).toEqual(points);
  });

  it('splits DORA Article 3 (one giant paragraph of 65 definitions) between definitions', async () => {
    const lines = doraArticle3Lines();
    const article = lines.join('\n');
    expect(lines.length).toBeGreaterThan(60);
    expect(article.length).toBeGreaterThan(12000);

    const maxTokens = withHeadroom(2500);
    const chunks = await chunkParagraphs([article], { maxTokens });
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const chunk of chunks) expect(estimateTokens(chunk)).toBeLessThanOrEqual(maxTokens);
    // No definition is cut in two, none is lost, the order is kept.
    expect(chunks.flatMap((chunk) => chunk.split(/\n+/))).toEqual(lines);
  });

  it('falls back to semicolons, then words, then a hard cut, and never loops or throws', async () => {
    const clauses = Array.from({ length: 40 }, (_, index) => `clause ${index + 1} of the enumeration applies`).join(
      '; ',
    );
    const byClause = await chunkParagraphs([clauses], { maxTokens: 60 });
    expect(byClause.length).toBeGreaterThan(3);
    for (const chunk of byClause.slice(0, -1)) expect(chunk.endsWith(';')).toBe(true);

    const words = 'word '.repeat(400).trim();
    const byWord = await chunkParagraphs([words], { maxTokens: 50 });
    for (const chunk of byWord) {
      expect(estimateTokens(chunk)).toBeLessThanOrEqual(50);
      expect(chunk).toMatch(/^word( word)*$/);
    }

    const blob = 'x'.repeat(1000);
    const hard = await chunkParagraphs([blob], { maxTokens: 40 });
    expect(hard.join('')).toBe(blob);
    for (const chunk of hard) expect(estimateTokens(chunk)).toBeLessThanOrEqual(40);

    expect(await chunkParagraphs(['abc def'], { maxTokens: 0 })).not.toHaveLength(0);
  });

  it('joins with the separator it is given', async () => {
    const bullets = ['- one', '- two', '- three'];
    expect(await chunkParagraphs(bullets, { maxTokens: 100, separator: '\n' })).toEqual(['- one\n- two\n- three']);
  });
});

describe('chunkParagraphs with a measuring function', () => {
  it('measures once when the unit fits', async () => {
    const measure = vi.fn((text: string) => Promise.resolve(text.length / 4));
    const input = paragraphs(3, 400);
    expect(await chunkParagraphs(input, { maxTokens: 1000, measure })).toEqual([input.join('\n\n')]);
    expect(measure).toHaveBeenCalledTimes(1);
  });

  it('never exceeds the budget according to the real measure, with few measuring calls', async () => {
    // A tokeniser much worse than the heuristic: 2 characters per token.
    const measure = vi.fn((text: string) => Promise.resolve(Math.ceil(text.length / 2)));
    const input = paragraphs(40, 700);
    const maxTokens = 3000;
    const chunks = await chunkParagraphs(input, { maxTokens, measure });

    expect(chunks.length).toBeGreaterThan(4);
    for (const chunk of chunks) expect(Math.ceil(chunk.length / 2)).toBeLessThanOrEqual(maxTokens);
    expect(chunks.flatMap((chunk) => chunk.split(PARAGRAPH_SEPARATOR))).toEqual(input);
    // One calibration call, then one verification per chunk: not one call per paragraph.
    expect(measure.mock.calls.length).toBeLessThanOrEqual(chunks.length + 3);
  });

  it('cuts again the chunks that the calibration underestimated', async () => {
    // The second half of the unit is three times denser in tokens than the first one.
    const light = paragraphs(10, 600);
    const dense = paragraphs(10, 600).map((paragraph) => paragraph.replaceAll('e', '\u00a7'));
    // eslint-disable-next-line @typescript-eslint/no-misused-spread -- simple char iteration, no emoji handling needed
    const cost = (text: string): number => [...text].reduce((sum, ch) => sum + (ch === '\u00a7' ? 1.5 : 0.25), 0);
    const measure = vi.fn((text: string) => Promise.resolve(cost(text)));
    const maxTokens = 600;
    const input = [...light, ...dense];
    const chunks = await chunkParagraphs(input, { maxTokens, measure });

    for (const chunk of chunks) expect(cost(chunk)).toBeLessThanOrEqual(maxTokens);
    expect(chunks.flatMap((chunk) => chunk.split(PARAGRAPH_SEPARATOR))).toEqual(input);
  });

  it('falls back to the heuristic when the measure fails or answers nonsense', async () => {
    const input = paragraphs(10, 900);
    const expected = await chunkParagraphs(input, { maxTokens: 1000 });
    const failing = vi.fn(() => Promise.reject(new Error('model process gone')));
    expect(await chunkParagraphs(input, { maxTokens: 1000, measure: failing })).toEqual(expected);
    expect(failing).toHaveBeenCalledTimes(1);
    const nonsense = vi.fn(() => Promise.resolve(Number.NaN));
    expect(await chunkParagraphs(input, { maxTokens: 1000, measure: nonsense })).toEqual(expected);
  });

  it('lets a cancellation through', async () => {
    const measure = (): Promise<number> => Promise.reject(new AiError('aborted', 'cancelled'));
    await expect(chunkParagraphs(paragraphs(3, 300), { maxTokens: 10, measure })).rejects.toMatchObject({
      code: 'aborted',
    });
  });
});

describe('splitSentences', () => {
  it('splits on sentence ends, quotes and brackets included', () => {
    expect(splitSentences('First one. Second one! Third one? "Quoted." (Bracketed.) Last')).toEqual([
      'First one.',
      'Second one!',
      'Third one?',
      '"Quoted."',
      '(Bracketed.)',
      'Last',
    ]);
  });

  it('does not split on abbreviations, initials, list labels or references', () => {
    const kept = [
      'See Regulation (EU) No. 575/2013 and Art. 5 of that act.',
      'The report of J. Smith, e.g. Annex I, applies.',
      'Pursuant to para. 2 and cf. Article 6(1), it shall apply.',
    ];
    for (const sentence of kept) expect(splitSentences(sentence)).toEqual([sentence]);
    expect(splitSentences('1. Financial entities shall comply. 2. They may delegate.')).toEqual([
      '1. Financial entities shall comply.',
      '2. They may delegate.',
    ]);
  });

  it('splits after a roman numeral that ends a sentence', () => {
    expect(splitSentences('The list is set out in Annex I. Member States shall apply Title V. It may change.')).toEqual(
      ['The list is set out in Annex I.', 'Member States shall apply Title V.', 'It may change.'],
    );
  });

  it('splits after a year or an article reference that ends a sentence', () => {
    expect(
      splitSentences('It applies from 17 January 2025. Member States shall comply with Article 5(1). ESAs may act.'),
    ).toEqual(['It applies from 17 January 2025.', 'Member States shall comply with Article 5(1).', 'ESAs may act.']);
  });

  it('handles French capitals and guillemets', () => {
    expect(
      splitSentences(
        'Les entit\u00e9s financi\u00e8res doivent se conformer. \u00c0 d\u00e9faut, l\u2019autorit\u00e9 peut agir. \u00ab Cit\u00e9. \u00bb Fin',
      ),
    ).toHaveLength(4);
  });
});

describe('splitToFit', () => {
  it('returns the text as is when it fits', () => {
    expect(splitToFit('short text', 100)).toEqual(['short text']);
  });

  it('never returns a piece above the limit, and loses nothing but white space', () => {
    const text = `${SENTENCE} `.repeat(50).trim();
    for (const limit of [1, 7, 50, 200, 1000]) {
      const pieces = splitToFit(text, limit);
      for (const piece of pieces) expect(piece.length).toBeLessThanOrEqual(limit);
      expect(pieces.join('').replace(/\s+/g, '')).toBe(text.replace(/\s+/g, ''));
    }
  });
});
