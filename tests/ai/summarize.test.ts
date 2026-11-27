import { describe, expect, it, vi } from 'vitest';
import { estimateTokens, withHeadroom } from '@/ai/chunking';
import { DISCLAIMER } from '@/ai/prompts';
import { AiError, type SummaryRequest } from '@/ai/provider';
import {
  MAX_BULLETS,
  type ChunkPosition,
  type SummaryEngine,
  cleanDefinition,
  errorName,
  isAbortError,
  isDisclaimer,
  parseBullets,
  requireBullets,
  stripWatermark,
  summarizeUnit,
  throwIfAborted,
  toSummaryResult,
} from '@/ai/summarize';
import { OUTPUT_LANGUAGES } from '@/ai/provider';

const SENTENCE = 'Financial entities shall report major ICT-related incidents to the competent authority.';

function paragraph(index: number, length = 300): string {
  return `${index}. ${`${SENTENCE} `.repeat(10)}`.slice(0, length).trim();
}

function request(paragraphs: string[], extra: Partial<SummaryRequest> = {}): SummaryRequest {
  return {
    documentTitle: 'Regulation (EU) 2022/2554',
    unitLabel: 'Article 19',
    unitTitle: 'Reporting of major ICT-related incidents',
    paragraphs,
    inputLanguage: 'en',
    outputLanguage: 'en',
    ...extra,
  };
}

interface FakeEngine extends SummaryEngine {
  chunkCalls: { text: string; position: ChunkPosition }[];
  mergeCalls: string[];
}

/** An engine that answers with numbered bullets, so that the tests can follow them through the pipeline. */
function fakeEngine(
  options: {
    budget?: number;
    bulletsPerChunk?: number;
    bulletsPerMerge?: number;
    onChunk?: (text: string, position: ChunkPosition, call: number) => string | undefined;
    onMerge?: (partials: string, call: number) => string | undefined;
    measure?: SummaryEngine['measure'];
  } = {},
): FakeEngine {
  const engine: FakeEngine = {
    budget: options.budget ?? 9216,
    chunkCalls: [],
    mergeCalls: [],
    ...(options.measure ? { measure: options.measure } : {}),
    summarizeChunk: (text, position) => {
      engine.chunkCalls.push({ text, position });
      const custom = options.onChunk?.(text, position, engine.chunkCalls.length);
      if (custom !== undefined) return Promise.resolve(custom);
      const count = options.bulletsPerChunk ?? 3;
      return Promise.resolve(
        Array.from({ length: count }, (_, index) => `- Part ${position.part} point ${index + 1} shall apply.`).join(
          '\n',
        ),
      );
    },
    merge: (partials) => {
      engine.mergeCalls.push(partials);
      const custom = options.onMerge?.(partials, engine.mergeCalls.length);
      if (custom !== undefined) return Promise.resolve(custom);
      const count = options.bulletsPerMerge ?? 4;
      const call = engine.mergeCalls.length;
      return Promise.resolve(
        Array.from({ length: count }, (_, index) => `- Merge ${call} point ${index + 1} shall apply.`).join('\n'),
      );
    },
  };
  return engine;
}

describe('summarizeUnit: one chunk', () => {
  it('makes a single call and no merge when the unit fits', async () => {
    const engine = fakeEngine();
    const onProgress = vi.fn();
    const result = await summarizeUnit(request([paragraph(1), paragraph(2)], { onProgress }), engine);

    expect(engine.chunkCalls).toHaveLength(1);
    expect(engine.chunkCalls[0]?.position).toEqual({ part: 1, parts: 1 });
    expect(engine.chunkCalls[0]?.text).toBe(`${paragraph(1)}\n\n${paragraph(2)}`);
    expect(engine.mergeCalls).toHaveLength(0);
    expect(result).toEqual({
      bullets: ['Part 1 point 1 shall apply.', 'Part 1 point 2 shall apply.', 'Part 1 point 3 shall apply.'],
      chunks: 1,
    });
    expect(onProgress.mock.calls).toEqual([
      [0, 1],
      [1, 1],
    ]);
  });

  it('caps the summary at 5 bullets', async () => {
    const engine = fakeEngine({ bulletsPerChunk: 9 });
    const result = await summarizeUnit(request([paragraph(1)]), engine);
    expect(result.bullets).toHaveLength(MAX_BULLETS);
  });

  it('rejects with bad-response when there is nothing to summarise or nothing usable comes back', async () => {
    await expect(summarizeUnit(request(['', '  ']), fakeEngine())).rejects.toMatchObject({ code: 'bad-response' });
    const mute = fakeEngine({ onChunk: () => '  \n ' });
    await expect(summarizeUnit(request([paragraph(1)]), mute)).rejects.toMatchObject({ code: 'bad-response' });
    const onlyDisclaimer = fakeEngine({ onChunk: () => DISCLAIMER.en });
    await expect(summarizeUnit(request([paragraph(1)]), onlyDisclaimer)).rejects.toMatchObject({
      code: 'bad-response',
    });
  });
});

describe('summarizeUnit: map then reduce', () => {
  // 300 characters per paragraph, 100 tokens each: a budget of 400 tokens leaves 340, three paragraphs per chunk.
  const BUDGET = 400;
  const NINE = Array.from({ length: 9 }, (_, index) => paragraph(index + 1));

  it('summarises each chunk in order, then merges the partial bullets once', async () => {
    const engine = fakeEngine({ budget: BUDGET });
    const onProgress = vi.fn();
    const result = await summarizeUnit(request(NINE, { onProgress }), engine);

    expect(engine.chunkCalls.map((call) => call.position)).toEqual([
      { part: 1, parts: 3 },
      { part: 2, parts: 3 },
      { part: 3, parts: 3 },
    ]);
    // Paragraph boundaries are respected and nothing is lost.
    expect(engine.chunkCalls.flatMap((call) => call.text.split('\n\n'))).toEqual(NINE);
    for (const call of engine.chunkCalls) expect(estimateTokens(call.text)).toBeLessThanOrEqual(withHeadroom(BUDGET));

    expect(engine.mergeCalls).toHaveLength(1);
    expect(engine.mergeCalls[0]?.split('\n')).toEqual([
      '- Part 1 point 1 shall apply.',
      '- Part 1 point 2 shall apply.',
      '- Part 1 point 3 shall apply.',
      '- Part 2 point 1 shall apply.',
      '- Part 2 point 2 shall apply.',
      '- Part 2 point 3 shall apply.',
      '- Part 3 point 1 shall apply.',
      '- Part 3 point 2 shall apply.',
      '- Part 3 point 3 shall apply.',
    ]);
    expect(result.chunks).toBe(3);
    expect(result.bullets).toEqual([
      'Merge 1 point 1 shall apply.',
      'Merge 1 point 2 shall apply.',
      'Merge 1 point 3 shall apply.',
      'Merge 1 point 4 shall apply.',
    ]);
    // Three chunks and one merge: the bar fills up only when the merge is done.
    expect(onProgress.mock.calls).toEqual([
      [0, 4],
      [1, 4],
      [2, 4],
      [3, 4],
      [4, 4],
    ]);
  });

  it('skips the merge when the partial bullets already fit in a summary', async () => {
    const engine = fakeEngine({ budget: BUDGET, bulletsPerChunk: 1 });
    const result = await summarizeUnit(request(NINE), engine);
    expect(engine.chunkCalls).toHaveLength(3);
    expect(engine.mergeCalls).toHaveLength(0);
    expect(result).toEqual({
      bullets: ['Part 1 point 1 shall apply.', 'Part 2 point 1 shall apply.', 'Part 3 point 1 shall apply.'],
      chunks: 3,
    });
  });

  it('merges by groups, then merges the groups, when the partial bullets do not fit in one call', async () => {
    // 51 usable tokens, 153 characters: one 120 character paragraph per chunk, three 40 character bullets per merge.
    const engine = fakeEngine({ budget: 60, bulletsPerChunk: 2, bulletsPerMerge: 1 });
    const sixteen = Array.from({ length: 16 }, (_, index) => paragraph(index + 1, 120));
    const result = await summarizeUnit(request(sixteen), engine);

    expect(engine.chunkCalls).toHaveLength(16);
    // 32 bullets, in groups that fit: first level.
    const firstLevel = engine.mergeCalls.filter((partials) => partials.includes('Part '));
    const secondLevel = engine.mergeCalls.filter((partials) => partials.includes('Merge '));
    expect(firstLevel.length).toBeGreaterThan(1);
    expect(firstLevel.flatMap((partials) => partials.split('\n'))).toHaveLength(32);
    for (const partials of engine.mergeCalls) expect(estimateTokens(partials)).toBeLessThanOrEqual(withHeadroom(60));
    // The merged groups are merged again until 5 bullets or fewer remain.
    expect(secondLevel.length).toBeGreaterThan(0);
    expect(result.bullets.length).toBeGreaterThan(0);
    expect(result.bullets.length).toBeLessThanOrEqual(MAX_BULLETS);
    expect(result.chunks).toBe(16);
  });

  it('fails with too-long instead of looping when merging does not shrink the bullets', async () => {
    const engine = fakeEngine({
      budget: 60,
      bulletsPerChunk: 3,
      // A model that gives back as many bullets as it gets.
      onMerge: (partials, call) =>
        partials
          .split('\n')
          .map((_, index) => `- Again ${call} ${index} shall apply with no reduction.`)
          .join('\n'),
    });
    const eight = Array.from({ length: 8 }, (_, index) => paragraph(index + 1, 120));
    await expect(summarizeUnit(request(eight), engine)).rejects.toMatchObject({ code: 'too-long' });
    expect(engine.mergeCalls.length).toBeLessThan(40);
  });

  it('uses the measure of the engine for both steps', async () => {
    const measure = vi.fn((text: string) => Promise.resolve(Math.ceil(text.length / 2)));
    const engine = fakeEngine({ budget: 600, measure });
    const result = await summarizeUnit(request(NINE), engine);

    // 150 tokens per paragraph for this tokeniser: 510 usable tokens, three paragraphs per chunk at most.
    expect(result.chunks).toBeGreaterThanOrEqual(3);
    for (const call of engine.chunkCalls) expect(Math.ceil(call.text.length / 2)).toBeLessThanOrEqual(510);
    expect((measure.mock.calls as unknown[][]).some((args) => args[1] === 'chunk')).toBe(true);
    expect((measure.mock.calls as unknown[][]).some((args) => args[1] === 'merge')).toBe(true);
  });
});

describe('summarizeUnit: too long', () => {
  it('cuts a refused chunk again, smaller, once', async () => {
    // The model refuses more than 1000 characters; the unit is 1810 characters long, halves are about 900.
    const limit = 1000;
    const engine = fakeEngine({
      onChunk: (text) => {
        if (text.length > limit) throw new AiError('too-long', 'The input is too large.');
        return undefined;
      },
    });
    const six = Array.from({ length: 6 }, (_, index) => paragraph(index + 1));
    const onProgress = vi.fn();
    // The whole unit fits the announced budget, but the model refuses it.
    const result = await summarizeUnit(request(six, { onProgress }), engine);

    expect(engine.chunkCalls[0]?.position).toEqual({ part: 1, parts: 1 });
    const accepted = engine.chunkCalls.slice(1);
    expect(accepted.length).toBeGreaterThan(1);
    expect(accepted.flatMap((call) => call.text.split('\n\n'))).toEqual(six);
    expect(result.chunks).toBe(accepted.length);
    expect(onProgress.mock.calls.at(-1)).toEqual([accepted.length + 1, accepted.length + 1]);
  });

  it('gives up with too-long when the smaller cut is refused too', async () => {
    const engine = fakeEngine({
      onChunk: () => {
        throw new AiError('too-long', 'The input is too large.');
      },
    });
    await expect(summarizeUnit(request([paragraph(1), paragraph(2)]), engine)).rejects.toMatchObject({
      code: 'too-long',
    });
    // First attempt, then one attempt on the first smaller piece: no endless retry.
    expect(engine.chunkCalls).toHaveLength(2);
  });

  it('merges by halves when the merge is refused', async () => {
    const engine = fakeEngine({
      budget: 400,
      bulletsPerMerge: 2,
      onMerge: (partials) => {
        if (partials.split('\n').length > 6) throw new AiError('too-long', 'The input is too large.');
        return undefined;
      },
    });
    const nine = Array.from({ length: 9 }, (_, index) => paragraph(index + 1));
    const result = await summarizeUnit(request(nine), engine);
    // 9 bullets refused, then 5 and 4: the 4 bullets that come out need no further merge.
    expect(engine.mergeCalls.map((partials) => partials.split('\n').length)).toEqual([9, 5, 4]);
    expect(result.bullets).toEqual([
      'Merge 2 point 1 shall apply.',
      'Merge 2 point 2 shall apply.',
      'Merge 3 point 1 shall apply.',
      'Merge 3 point 2 shall apply.',
    ]);
  });

  it('gives up with too-long when every merge is refused', async () => {
    const engine = fakeEngine({
      budget: 400,
      onMerge: () => {
        throw new AiError('too-long', 'The input is too large.');
      },
    });
    const nine = Array.from({ length: 9 }, (_, index) => paragraph(index + 1));
    await expect(summarizeUnit(request(nine), engine)).rejects.toMatchObject({ code: 'too-long' });
    expect(engine.mergeCalls.length).toBeLessThan(10);
  });

  it('passes other errors through untouched', async () => {
    const engine = fakeEngine({
      onChunk: () => {
        throw new AiError('filtered', 'unsafe');
      },
    });
    await expect(summarizeUnit(request([paragraph(1)]), engine)).rejects.toMatchObject({ code: 'filtered' });
    expect(engine.chunkCalls).toHaveLength(1);
  });
});

describe('summarizeUnit: cancellation', () => {
  it('does not call the model when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const engine = fakeEngine();
    await expect(summarizeUnit(request([paragraph(1)], { signal: controller.signal }), engine)).rejects.toMatchObject({
      name: 'AiError',
      code: 'aborted',
    });
    expect(engine.chunkCalls).toHaveLength(0);
  });

  it('stops between two chunks', async () => {
    const controller = new AbortController();
    const engine = fakeEngine({
      budget: 400,
      onChunk: (_text, position) => {
        if (position.part === 2) controller.abort();
        return undefined;
      },
    });
    const nine = Array.from({ length: 9 }, (_, index) => paragraph(index + 1));
    await expect(summarizeUnit(request(nine, { signal: controller.signal }), engine)).rejects.toMatchObject({
      code: 'aborted',
    });
    expect(engine.chunkCalls).toHaveLength(2);
    expect(engine.mergeCalls).toHaveLength(0);
  });

  it('reports an AbortError thrown by a session as aborted', async () => {
    const engine = fakeEngine({
      onChunk: () => {
        throw new DOMException('The operation was aborted.', 'AbortError');
      },
    });
    await expect(summarizeUnit(request([paragraph(1)]), engine)).rejects.toMatchObject({ code: 'aborted' });
  });

  it('stops while measuring', async () => {
    const controller = new AbortController();
    const measure = vi.fn(() => {
      controller.abort();
      return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
    });
    const engine = fakeEngine({ measure });
    await expect(summarizeUnit(request([paragraph(1)], { signal: controller.signal }), engine)).rejects.toMatchObject({
      code: 'aborted',
    });
    expect(engine.chunkCalls).toHaveLength(0);
  });
});

describe('parseBullets', () => {
  it.each([
    ['dashes', '- First shall apply.\n- Second may apply.\n- Third should apply.'],
    ['asterisks', '* First shall apply.\n* Second may apply.\n* Third should apply.'],
    ['plus signs', '+ First shall apply.\n+ Second may apply.\n+ Third should apply.'],
    ['bullet characters', '\u2022 First shall apply.\n\u2022 Second may apply.\n\u2022 Third should apply.'],
    ['en dashes', '\u2013 First shall apply.\n\u2013 Second may apply.\n\u2013 Third should apply.'],
    ['em dashes', '\u2014 First shall apply.\n\u2014 Second may apply.\n\u2014 Third should apply.'],
    ['numbers with a period', '1. First shall apply.\n2. Second may apply.\n3. Third should apply.'],
    ['numbers with a bracket', '1) First shall apply.\n2) Second may apply.\n(3) Third should apply.'],
    ['windows line ends', '- First shall apply.\r\n- Second may apply.\r\n- Third should apply.'],
    ['blank lines between bullets', '- First shall apply.\n\n- Second may apply.\n\n\n- Third should apply.'],
  ])('reads lists written with %s', (_name, raw) => {
    expect(parseBullets(raw)).toEqual(['First shall apply.', 'Second may apply.', 'Third should apply.']);
  });

  it('strips markdown emphasis, code marks and links, and keeps the words', () => {
    const raw = [
      '- **Scope:** financial entities __shall__ comply.',
      '- *Competent authorities* may request `logs`.',
      '- See [Article 5](https://example.org/art5) for the _threshold_ of EUR 5 000 000.',
      '- A rate of 2 * 3 stays as written, like snake_case_words.',
    ].join('\n');
    expect(parseBullets(raw)).toEqual([
      'Scope: financial entities shall comply.',
      'Competent authorities may request logs.',
      'See Article 5 for the threshold of EUR 5 000 000.',
      'A rate of 2 * 3 stays as written, like snake_case_words.',
    ]);
  });

  it('drops titles, introductions, rules, empty and duplicate bullets', () => {
    const raw = [
      '## Summary',
      'Here are the key points of the article:',
      '',
      '- First shall apply.',
      '-  ',
      '---',
      '- first SHALL apply',
      '- Second may apply.',
    ].join('\n');
    expect(parseBullets(raw)).toEqual(['First shall apply.', 'Second may apply.']);
  });

  it('joins wrapped lines and folds sub-bullets into their label', () => {
    const raw = [
      '- Financial entities shall report',
      '  major incidents within 4 hours.',
      '- Deadlines:',
      '  - initial notification within 4 hours',
      '  - final report within one month',
      '- Third may apply.',
    ].join('\n');
    expect(parseBullets(raw)).toEqual([
      'Financial entities shall report major incidents within 4 hours.',
      'Deadlines: initial notification within 4 hours; final report within one month',
      'Third may apply.',
    ]);
  });

  it('caps at 5 bullets, or at the number asked for', () => {
    const raw = Array.from({ length: 8 }, (_, index) => `- Bullet number ${index + 1}.`).join('\n');
    expect(parseBullets(raw)).toHaveLength(5);
    expect(parseBullets(raw, 2)).toEqual(['Bullet number 1.', 'Bullet number 2.']);
  });

  it('turns prose into one bullet per sentence, 5 at most, without the introduction', () => {
    const prose =
      'Here is the summary: Entities shall report incidents. Authorities may ask for more. Reports should be complete. ' +
      'A fourth sentence applies. A fifth sentence applies. A sixth sentence applies.';
    expect(parseBullets(prose)).toEqual([
      'Here is the summary: Entities shall report incidents.',
      'Authorities may ask for more.',
      'Reports should be complete.',
      'A fourth sentence applies.',
      'A fifth sentence applies.',
    ]);
    expect(parseBullets('Summary:\nEntities shall report incidents. Authorities may ask for more.')).toEqual([
      'Entities shall report incidents.',
      'Authorities may ask for more.',
    ]);
  });

  it('returns nothing for an empty answer, and requireBullets turns that into bad-response', () => {
    expect(parseBullets('')).toEqual([]);
    expect(parseBullets(' \n\t\n')).toEqual([]);
    expect(() => requireBullets('\n')).toThrow(AiError);
    expect(() => requireBullets('...')).toThrow(/no usable bullet/);
    expect(requireBullets('- One bullet is enough.')).toEqual(['One bullet is enough.']);
  });
});

describe('disclaimers added by the model', () => {
  it('strips its own disclaimer line, as a bullet or as a closing line', () => {
    const english = [
      '- Entities shall report incidents.',
      '- Authorities may ask for more.',
      '- This summary is generated automatically and does not constitute legal advice.',
      '',
      'Disclaimer: this is not legal advice. Please consult a qualified lawyer.',
    ].join('\n');
    expect(parseBullets(english)).toEqual(['Entities shall report incidents.', 'Authorities may ask for more.']);

    const french = [
      '- Les entit\u00e9s doivent notifier les incidents.',
      '- Ce r\u00e9sum\u00e9 est g\u00e9n\u00e9r\u00e9 automatiquement et ne constitue pas un avis juridique.',
      '- Ce texte ne constitue en aucun cas un conseil juridique.',
      'Veuillez consulter un avocat.',
    ].join('\n');
    expect(parseBullets(french)).toEqual(['Les entit\u00e9s doivent notifier les incidents.']);
  });

  it('removes only the disclaimer sentence when it is glued to a real bullet', () => {
    const raw =
      '- Entities shall report incidents. This summary does not constitute legal advice.\n- Second may apply.';
    expect(parseBullets(raw)).toEqual(['Entities shall report incidents.', 'Second may apply.']);
  });

  it.each([
    'This summary is AI-generated.',
    'Note: this is an automatically generated summary.',
    'This information should not be considered as legal advice.',
    'It is not a substitute for professional legal advice.',
    'Ce r\u00e9sum\u00e9 a \u00e9t\u00e9 g\u00e9n\u00e9r\u00e9 par une IA.',
    'Ce document ne remplace pas un avis juridique.',
    'Cela n\u2019est pas un conseil juridique.',
  ])('recognises "%s"', (line) => {
    expect(isDisclaimer(line)).toBe(true);
  });

  it.each([
    'Lawyers are not subject to the reporting obligation when providing legal advice to a client.',
    'Member States shall ensure that legal advice remains subject to professional secrecy.',
    'Les avocats ne sont pas soumis \u00e0 cette obligation lorsqu\u2019ils donnent un avis juridique.',
    'The summary of the incident report shall be generated within 72 hours.',
  ])('keeps the real provision "%s"', (line) => {
    expect(isDisclaimer(line)).toBe(false);
    expect(parseBullets(`- ${line}`)).toEqual([line]);
  });
});

describe('disclaimers in the approved wording, echoed by the model', () => {
  /** Earlier fixed wording of DISCLAIMER: a model primed on older outputs may still write it. */
  const OLD_DISCLAIMER = {
    en: 'This summary is generated automatically and does not constitute legal advice.',
    fr: 'Ce r\u00e9sum\u00e9 est g\u00e9n\u00e9r\u00e9 automatiquement et ne constitue pas un avis juridique.',
    de: 'Diese Zusammenfassung wird automatisch erstellt und stellt keine Rechtsberatung dar.',
  } as const;
  /** panelFooterDisclaimer of the locales. */
  const FOOTER = {
    en: 'Navigation and reading aid only. Not legal advice. Verify all content against official sources.',
    fr: "Outil de navigation et d'aide \u00e0 la lecture uniquement. Ne constitue pas un avis juridique. V\u00e9rifiez avec les sources officielles.",
    de: 'Nur Navigations- und Lesehilfe. Keine Rechtsberatung. \u00dcberpr\u00fcfen Sie alle Inhalte anhand offizieller Quellen.',
  } as const;

  it.each(OUTPUT_LANGUAGES)('strips every sentence of the current, the old and the footer wording (%s)', (language) => {
    for (const notice of [DISCLAIMER[language], OLD_DISCLAIMER[language], FOOTER[language]]) {
      expect(parseBullets(`- Real bullet shall apply.\n- ${notice}`)).toEqual(['Real bullet shall apply.']);
      expect(parseBullets(`- Real bullet shall apply.\n\n${notice}`)).toEqual(['Real bullet shall apply.']);
      expect(parseBullets(`- Real bullet shall apply. ${notice}`)).toEqual(['Real bullet shall apply.']);
    }
  });

  it.each(OUTPUT_LANGUAGES)('strips the disclaimer from a definition too (%s)', (language) => {
    expect(cleanDefinition(`It means any ICT incident. ${DISCLAIMER[language]}`)).toBe('It means any ICT incident.');
  });

  it.each([
    'Obliged entities shall verify the identity of the customer against official sources.',
    'Les autorit\u00e9s comp\u00e9tentes v\u00e9rifient les informations avec les sources officielles.',
    'Rechtsanw\u00e4lte unterliegen nicht der Meldepflicht, soweit sie Rechtsberatung erbringen.',
    'Die Zusammenfassung des Berichts wird der zust\u00e4ndigen Beh\u00f6rde \u00fcbermittelt.',
    'Member States shall ensure that persons with disabilities have access to reading aids.',
  ])('keeps the real provision "%s"', (line) => {
    expect(isDisclaimer(line)).toBe(false);
    expect(parseBullets(`- ${line}`)).toEqual([line]);
  });
});

describe('Edge watermark', () => {
  /** U+200B U+034F U+2060 U+200B: the sequence Edge 158+ inserts into the output of its built-in model. */
  const MARK = '\u200b\u034f\u2060\u200b';
  const INVISIBLE = /\u200b|\u034f|\u2060/;
  const EXPECTED = ['First shall apply.', 'Second may apply.', 'Third should apply.'];

  it.each([
    ['at the start of the first line', `${MARK}- First shall apply.\n- Second may apply.\n- Third should apply.`],
    ['at the start of a later line', `- First shall apply.\n${MARK}- Second may apply.\n- Third should apply.`],
    ['right after the marker', `- ${MARK}First shall apply.\n- Second may apply.\n-${MARK} Third should apply.`],
    ['at the end of a line', `- First shall apply.${MARK}\n- Second may apply.\n- Third should apply.${MARK}`],
    ['between words', `- First ${MARK}shall apply.\n- Second${MARK} may apply.\n- Third should apply.`],
    [
      'several times',
      `${MARK}${MARK}- First shall apply.${MARK}\n- Second ${MARK}may apply.\n- Third should apply.${MARK}`,
    ],
    [
      'as stray parts of a copy',
      `\u2060- First shall apply.\u200b\n- \u034fSecond may apply.\n\u200b- Third should apply.`,
    ],
  ])('is removed from bullets when it sits %s', (_position, raw) => {
    const bullets = parseBullets(raw);
    expect(bullets).toEqual(EXPECTED);
    for (const bullet of bullets) expect(bullet).not.toMatch(INVISIBLE);
  });

  it('does not let a heading or a disclaimer through because of the watermark', () => {
    const raw = `${MARK}## Summary\n- First shall apply.\n${MARK}- ${DISCLAIMER.en}\n- Second may apply.`;
    expect(parseBullets(raw)).toEqual(['First shall apply.', 'Second may apply.']);
  });

  it('turns watermarked prose into clean bullets', () => {
    expect(parseBullets(`Entities shall report${MARK} incidents. ${MARK}Authorities may ask for more.`)).toEqual([
      'Entities shall report incidents.',
      'Authorities may ask for more.',
    ]);
  });

  it.each([
    ['at the start', `${MARK}ICT risk means any circumstance.`],
    ['after a bullet marker', `- ${MARK}ICT risk means any circumstance.`],
    ['between words', `ICT risk ${MARK}means any circumstance.`],
    ['at the end', `ICT risk means any circumstance.${MARK}`],
    ['several times', `${MARK}ICT risk${MARK} means any${MARK} circumstance.${MARK}`],
  ])('is removed from a definition when it sits %s', (_position, raw) => {
    expect(cleanDefinition(raw)).toBe('ICT risk means any circumstance.');
  });

  it('rejects a definition made of the watermark only', () => {
    expect(() => cleanDefinition(`${MARK}\n${MARK}`)).toThrow(/no usable definition/);
  });

  it('leaves text without a watermark untouched', () => {
    const text = 'Les entit\u00e9s doivent notifier les incidents \u2013 dans les 4 heures.';
    expect(stripWatermark(text)).toBe(text);
    expect(stripWatermark(`a${MARK}b${MARK}`)).toBe('ab');
  });
});

describe('toSummaryResult', () => {
  it('attaches the fixed disclaimer of the output language by code', () => {
    const pipeline = { bullets: ['One.', 'Two.', 'Three.'], chunks: 2 };
    expect(toSummaryResult('fr', pipeline, 'local', 'gemini-nano (Summarizer API)')).toEqual({
      bullets: ['One.', 'Two.', 'Three.'],
      disclaimer: DISCLAIMER.fr,
      outputLanguage: 'fr',
      provider: 'local',
      model: 'gemini-nano (Summarizer API)',
      chunks: 2,
    });
    expect(toSummaryResult('en', pipeline, 'remote', 'm').disclaimer).toBe(DISCLAIMER.en);
  });
});

describe('cleanDefinition', () => {
  it('returns plain text: no markdown, no bullet, no wrapping quotes, no disclaimer', () => {
    expect(cleanDefinition('- **ICT risk** means any *reasonably identifiable* circumstance.')).toBe(
      'ICT risk means any reasonably identifiable circumstance.',
    );
    expect(cleanDefinition('"Not defined in this excerpt."')).toBe('Not defined in this excerpt.');
    expect(cleanDefinition('It means any ICT incident.\nThis does not constitute legal advice.')).toBe(
      'It means any ICT incident.',
    );
  });

  it('keeps three sentences at most', () => {
    expect(cleanDefinition('One is here. Two is here. Three is here. Four is here.')).toBe(
      'One is here. Two is here. Three is here.',
    );
  });

  it('rejects an empty answer', () => {
    expect(() => cleanDefinition('  \n ')).toThrow(/no usable definition/);
  });
});

describe('error helpers', () => {
  it('recognises aborts whatever their shape', () => {
    expect(isAbortError(new DOMException('x', 'AbortError'))).toBe(true);
    expect(isAbortError(new AiError('aborted', 'x'))).toBe(true);
    expect(isAbortError(new AiError('filtered', 'x'))).toBe(false);
    expect(isAbortError(new Error('x'))).toBe(false);
    expect(isAbortError('AbortError')).toBe(false);
  });

  it('reads the name of anything thrown', () => {
    expect(errorName(new DOMException('x', 'QuotaExceededError'))).toBe('QuotaExceededError');
    expect(errorName(new TypeError('x'))).toBe('TypeError');
    expect(errorName({ name: 42 })).toBe('');
    expect(errorName(null)).toBe('');
  });

  it('throws AiError aborted for an aborted signal only', () => {
    const controller = new AbortController();
    expect(() => {
      throwIfAborted(controller.signal);
    }).not.toThrow();
    expect(() => {
      throwIfAborted(undefined);
    }).not.toThrow();
    controller.abort();
    expect(() => {
      throwIfAborted(controller.signal);
    }).toThrow(AiError);
  });
});
