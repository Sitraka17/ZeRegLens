import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PERF_TEST, describeMeasurement, expectWithin, measure } from '../helpers/perf';
import {
  emptyDocument,
  type Annex,
  type Article,
  type OutlineKind,
  type OutlineNode,
  type Recital,
  type RegDocument,
} from '@/core/model';
import {
  buildRefGraph,
  findReferences,
  refLanguage,
  resolveReferences,
  type DetectedReference,
  type RefLanguage,
} from '@/core/refs';

const FIXTURES = join(import.meta.dirname, '../fixtures');

type Expected = Partial<DetectedReference> & { raw: string };
type Case = [text: string, expected: Expected[]];

/** Same raw matches in the same order, the listed fields on each, exact offsets, no overlap. */
function expectReferences(language: RefLanguage, text: string, expected: Expected[]): DetectedReference[] {
  const found = findReferences(text, language);
  expect(found.map((reference) => reference.raw)).toEqual(expected.map((reference) => reference.raw));
  let previousEnd = 0;
  found.forEach((reference, index) => {
    expect(reference).toMatchObject(expected[index]!);
    expect(text.slice(reference.start, reference.end)).toBe(reference.raw);
    expect(reference.start).toBeGreaterThanOrEqual(previousEnd);
    expect(reference.targetId).toBeUndefined();
    previousEnd = reference.end;
  });
  return found;
}

const internal = { scope: 'internal' } as const;

describe('refLanguage', () => {
  it.each([
    ['en', 'en'],
    ['EN', 'en'],
    ['en-GB', 'en'],
    ['fr', 'fr'],
    ['fr-LU', 'fr'],
    ['fra', 'fr'],
  ])('%s is supported', (tag, expected) => {
    expect(refLanguage(tag)).toBe(expected);
  });

  it.each(['de', 'lb', '', 'english'])('%s is not supported', (tag) => {
    expect(refLanguage(tag)).toBeUndefined();
    expect(findReferences('Article 28 and Artikel 28', tag)).toEqual([]);
  });
});

describe('findReferences, English patterns', () => {
  const cases: Case[] = [
    ['Article 28', [{ raw: 'Article 28', kind: 'article', article: '28', ...internal }]],
    ['Article 28(1)', [{ raw: 'Article 28(1)', kind: 'article', article: '28', paragraph: '1' }]],
    [
      'Article 28(1), point (a)',
      [{ raw: 'Article 28(1), point (a)', kind: 'article', article: '28', paragraph: '1', point: 'a' }],
    ],
    ['Article 6(1)(a)', [{ raw: 'Article 6(1)(a)', kind: 'article', article: '6', paragraph: '1', point: 'a' }]],
    ['Article 5a', [{ raw: 'Article 5a', kind: 'article', article: '5a' }]],
    ['article 28(1) in lower case', [{ raw: 'article 28(1)', kind: 'article', article: '28', paragraph: '1' }]],
    [
      'Articles 5 and 6',
      [
        { raw: 'Articles 5', kind: 'article', article: '5' },
        { raw: '6', kind: 'article', article: '6' },
      ],
    ],
    [
      'Articles 5, 6 and 7',
      [
        { raw: 'Articles 5', article: '5' },
        { raw: '6', article: '6' },
        { raw: '7', article: '7' },
      ],
    ],
    [
      'Articles 5 to 14',
      [
        { raw: 'Articles 5', article: '5', rangeTo: '14' },
        { raw: '14', article: '14' },
      ],
    ],
    [
      'Article 28(1) and (2)',
      [
        { raw: 'Article 28(1)', article: '28', paragraph: '1' },
        { raw: '(2)', kind: 'article', article: '28', paragraph: '2' },
      ],
    ],
    [
      'Article 28(1) to (3)',
      [
        { raw: 'Article 28(1)', article: '28', paragraph: '1' },
        { raw: '(3)', kind: 'article', article: '28', paragraph: '3' },
      ],
    ],
    [
      'Article 19(1), (2) and (3)',
      [
        { raw: 'Article 19(1)', paragraph: '1' },
        { raw: '(2)', article: '19', paragraph: '2' },
        { raw: '(3)', article: '19', paragraph: '3' },
      ],
    ],
    [
      'Article 7(4)(b) and (5)',
      [
        { raw: 'Article 7(4)(b)', article: '7', paragraph: '4', point: 'b' },
        { raw: '(5)', article: '7', paragraph: '5' },
      ],
    ],
    [
      'Article 5(1)(a) and (b)',
      [
        { raw: 'Article 5(1)(a)', article: '5', paragraph: '1', point: 'a' },
        { raw: '(b)', article: '5', paragraph: '1', point: 'b' },
      ],
    ],
    [
      'Articles 31(6) and 43(2)',
      [
        { raw: 'Articles 31(6)', article: '31', paragraph: '6' },
        { raw: '43(2)', article: '43', paragraph: '2' },
      ],
    ],
    [
      'Article 39(1) and (2), point (a)',
      [
        { raw: 'Article 39(1)', article: '39', paragraph: '1' },
        { raw: '(2), point (a)', article: '39', paragraph: '2', point: 'a' },
      ],
    ],
    [
      'Article 2(1), points (a), (b) and (d)',
      [
        { raw: 'Article 2(1), points (a)', article: '2', paragraph: '1', point: 'a' },
        { raw: '(b)', kind: 'article', article: '2', paragraph: '1', point: 'b' },
        { raw: '(d)', kind: 'article', article: '2', paragraph: '1', point: 'd' },
      ],
    ],
    [
      'Article 20, first paragraph, point (a), point (ii)',
      [{ raw: 'Article 20, first paragraph, point (a), point (ii)', kind: 'article', article: '20', point: 'a' }],
    ],
    ['Article 6, point 1', [{ raw: 'Article 6, point 1', kind: 'article', article: '6', point: '1' }]],
    ['Article 16(1), first subparagraph, and other', [{ raw: 'Article 16(1)', article: '16', paragraph: '1' }]],
    ['paragraph 1 of Article 5', [{ raw: 'paragraph 1 of Article 5', kind: 'article', article: '5', paragraph: '1' }]],
    [
      'point (a) of Article 6(1)',
      [{ raw: 'point (a) of Article 6(1)', kind: 'article', article: '6', paragraph: '1', point: 'a' }],
    ],
    [
      'points (a) and (b) of paragraph 1',
      [
        { raw: 'points (a)', kind: 'paragraph', paragraph: '1', point: 'a' },
        { raw: '(b) of paragraph 1', kind: 'paragraph', paragraph: '1', point: 'b' },
      ],
    ],
    [
      'point (b) of the first subparagraph of paragraph 1',
      [{ raw: 'point (b) of the first subparagraph of paragraph 1', kind: 'paragraph', paragraph: '1', point: 'b' }],
    ],
    ['paragraph 2', [{ raw: 'paragraph 2', kind: 'paragraph', paragraph: '2', ...internal }]],
    [
      'paragraphs 1 and 2',
      [
        { raw: 'paragraphs 1', kind: 'paragraph', paragraph: '1' },
        { raw: '2', kind: 'paragraph', paragraph: '2' },
      ],
    ],
    [
      'paragraphs 1, 4 and 5',
      [
        { raw: 'paragraphs 1', paragraph: '1' },
        { raw: '4', paragraph: '4' },
        { raw: '5', paragraph: '5' },
      ],
    ],
    [
      'in accordance with paragraph 9 or 10, a summary',
      [
        { raw: 'paragraph 9', paragraph: '9' },
        { raw: '10', kind: 'paragraph', paragraph: '10' },
      ],
    ],
    [
      'laid down in paragraph 3 or 5\u2019;',
      [
        { raw: 'paragraph 3', paragraph: '3' },
        { raw: '5', paragraph: '5' },
      ],
    ],
    ['the first subparagraph of paragraph 1', [{ raw: 'paragraph 1', kind: 'paragraph', paragraph: '1' }]],
    [
      'paragraph 1, second subparagraph, point (a)',
      [{ raw: 'paragraph 1, second subparagraph, point (a)', kind: 'paragraph', paragraph: '1', point: 'a' }],
    ],
    ['point (a)', [{ raw: 'point (a)', kind: 'point', point: 'a', ...internal }]],
    [
      'points (a) to (d)',
      [
        { raw: 'points (a)', kind: 'point', point: 'a', rangeTo: 'd' },
        { raw: '(d)', kind: 'point', point: 'd' },
      ],
    ],
    ['Annex III', [{ raw: 'Annex III', kind: 'annex', number: 'III', ...internal }]],
    [
      'Annexes I and II',
      [
        { raw: 'Annexes I', kind: 'annex', number: 'I' },
        { raw: 'II', kind: 'annex', number: 'II' },
      ],
    ],
    ['as set out in the Annex.', [{ raw: 'Annex', kind: 'annex', number: '' }]],
    ['Annex I, Section A, point 4', [{ raw: 'Annex I, Section A, point 4', kind: 'annex', number: 'I', point: '4' }]],
    [
      'point 4 of Section A of Annex I',
      [{ raw: 'point 4 of Section A of Annex I', kind: 'annex', number: 'I', point: '4' }],
    ],
    ['Chapter II', [{ raw: 'Chapter II', kind: 'chapter', number: 'II', ...internal }]],
    ['Section 3', [{ raw: 'Section 3', kind: 'section', number: '3' }]],
    ['Section II', [{ raw: 'Section II', kind: 'section', number: 'II' }]],
    ['Section 3.2 of the guidelines', [{ raw: 'Section 3.2', kind: 'section', number: '3.2' }]],
    ['Title II', [{ raw: 'Title II', kind: 'title', number: 'II' }]],
    ['Chapter V, Section II', [{ raw: 'Chapter V, Section II', kind: 'section', number: 'II', within: 'cpt-V' }]],
    [
      'Title II, Chapter I, Section 3',
      [{ raw: 'Title II, Chapter I, Section 3', kind: 'section', number: '3', within: 'tis-II.cpt-I' }],
    ],
    ['Section II of Chapter V', [{ raw: 'Section II of Chapter V', kind: 'section', number: 'II', within: 'cpt-V' }]],
    [
      'Chapters III, IV and V, Section I',
      [
        { raw: 'Chapters III', kind: 'chapter', number: 'III' },
        { raw: 'IV', kind: 'chapter', number: 'IV' },
        { raw: 'V, Section I', kind: 'section', number: 'I', within: 'cpt-V' },
      ],
    ],
    ['recital 12', [{ raw: 'recital 12', kind: 'recital', number: '12', ...internal }]],
    [
      'recitals 1 to 3',
      [
        { raw: 'recitals 1', kind: 'recital', number: '1', rangeTo: '3' },
        { raw: '3', kind: 'recital', number: '3' },
      ],
    ],
    [
      'Article\u00a028(1) with a no-break space, as in the page',
      [{ raw: 'Article\u00a028(1)', article: '28', paragraph: '1' }],
    ],
  ];

  it.each(cases)('%s', (text, expected) => {
    expectReferences('en', text, expected);
  });
});

describe('findReferences, French patterns', () => {
  const cases: Case[] = [
    ['l\u2019article 5', [{ raw: 'article 5', kind: 'article', article: '5', ...internal }]],
    ["l'article 5 avec une apostrophe droite", [{ raw: 'article 5', kind: 'article', article: '5' }]],
    [
      '\u00e0 l\u2019article 5, paragraphe 2',
      [{ raw: 'article 5, paragraphe 2', kind: 'article', article: '5', paragraph: '2' }],
    ],
    [
      'l\u2019article 28, paragraphe 1, point a)',
      [{ raw: 'article 28, paragraphe 1, point a)', kind: 'article', article: '28', paragraph: '1', point: 'a' }],
    ],
    [
      'article 6, paragraphe 1, points a) et b)',
      [
        { raw: 'article 6, paragraphe 1, points a)', article: '6', paragraph: '1', point: 'a' },
        { raw: 'b)', kind: 'article', article: '6', paragraph: '1', point: 'b' },
      ],
    ],
    [
      'articles 5 et 6',
      [
        { raw: 'articles 5', article: '5' },
        { raw: '6', kind: 'article', article: '6' },
      ],
    ],
    [
      'articles 5, 6 et 7',
      [
        { raw: 'articles 5', article: '5' },
        { raw: '6', article: '6' },
        { raw: '7', article: '7' },
      ],
    ],
    [
      'articles 5 \u00e0 14',
      [
        { raw: 'articles 5', article: '5', rangeTo: '14' },
        { raw: '14', article: '14' },
      ],
    ],
    [
      'article 6, paragraphes 1 et 2',
      [
        { raw: 'article 6, paragraphes 1', article: '6', paragraph: '1' },
        { raw: '2', kind: 'article', article: '6', paragraph: '2' },
      ],
    ],
    ['article premier', [{ raw: 'article premier', kind: 'article', article: '1' }]],
    ['article 1er', [{ raw: 'article 1er', kind: 'article', article: '1' }]],
    ['l\u2019article 27 octies', [{ raw: 'article 27 octies', kind: 'article', article: '27 octies' }]],
    ['au paragraphe 1', [{ raw: 'paragraphe 1', kind: 'paragraph', paragraph: '1', ...internal }]],
    [
      'paragraphes 1 et 2',
      [
        { raw: 'paragraphes 1', kind: 'paragraph', paragraph: '1' },
        { raw: '2', kind: 'paragraph', paragraph: '2' },
      ],
    ],
    [
      'conform\u00e9ment au paragraphe 9 ou 10, une synth\u00e8se',
      [
        { raw: 'paragraphe 9', paragraph: '9' },
        { raw: '10', kind: 'paragraph', paragraph: '10' },
      ],
    ],
    [
      'au paragraphe 1, deuxi\u00e8me alin\u00e9a, point a)',
      [{ raw: 'paragraphe 1, deuxi\u00e8me alin\u00e9a, point a)', kind: 'paragraph', paragraph: '1', point: 'a' }],
    ],
    ['point a)', [{ raw: 'point a)', kind: 'point', point: 'a', ...internal }]],
    [
      'l\u2019article 20, premier alin\u00e9a, point a) ii)',
      [{ raw: 'article 20, premier alin\u00e9a, point a) ii)', kind: 'article', article: '20', point: 'a' }],
    ],
    [
      'point a) de l\u2019article 6, paragraphe 1',
      [
        {
          raw: 'point a) de l\u2019article 6, paragraphe 1',
          kind: 'article',
          article: '6',
          paragraph: '1',
          point: 'a',
        },
      ],
    ],
    [
      'points a) et b) du paragraphe 1',
      [
        { raw: 'points a)', kind: 'paragraph', paragraph: '1', point: 'a' },
        { raw: 'b) du paragraphe 1', kind: 'paragraph', paragraph: '1', point: 'b' },
      ],
    ],
    [
      'l\u2019article 2, paragraphe 1, points a), b) et d)',
      [
        { raw: 'article 2, paragraphe 1, points a)', point: 'a' },
        { raw: 'b)', article: '2', paragraph: '1', point: 'b' },
        { raw: 'd)', article: '2', paragraph: '1', point: 'd' },
      ],
    ],
    ['annexe III', [{ raw: 'annexe III', kind: 'annex', number: 'III' }]],
    [
      'annexes I et II',
      [
        { raw: 'annexes I', kind: 'annex', number: 'I' },
        { raw: 'II', kind: 'annex', number: 'II' },
      ],
    ],
    ['figurant \u00e0 l\u2019annexe.', [{ raw: 'annexe', kind: 'annex', number: '' }]],
    ['chapitre II', [{ raw: 'chapitre II', kind: 'chapter', number: 'II' }]],
    ['section 3', [{ raw: 'section 3', kind: 'section', number: '3' }]],
    ['titre II', [{ raw: 'titre II', kind: 'title', number: 'II' }]],
    ['titre Ier', [{ raw: 'titre Ier', kind: 'title', number: 'I' }]],
    [
      'des chapitres III et IV et du chapitre V, section I',
      [
        { raw: 'chapitres III', kind: 'chapter', number: 'III' },
        { raw: 'IV', kind: 'chapter', number: 'IV' },
        { raw: 'chapitre V, section I', kind: 'section', number: 'I', within: 'cpt-V' },
      ],
    ],
    ['consid\u00e9rant 12', [{ raw: 'consid\u00e9rant 12', kind: 'recital', number: '12' }]],
    [
      'consid\u00e9rants 1 \u00e0 3',
      [
        { raw: 'consid\u00e9rants 1', kind: 'recital', number: '1', rangeTo: '3' },
        { raw: '3', kind: 'recital', number: '3' },
      ],
    ],
  ];

  it.each(cases)('%s', (text, expected) => {
    expectReferences('fr', text, expected);
  });
});

describe('findReferences, internal versus external', () => {
  const external = (externalAct: string) => ({ scope: 'external', externalAct }) as const;

  const english: Case[] = [
    [
      'as defined in Article 4(1), point (1), of Regulation (EU) No 575/2013 of the European Parliament',
      [{ raw: 'Article 4(1), point (1)', point: '1', ...external('Regulation (EU) No 575/2013') }],
    ],
    ['Article 2 of Directive 2013/36/EU', [{ raw: 'Article 2', ...external('Directive 2013/36/EU') }]],
    ['Article 6(4) of Directive (EU) 2022/2555', [{ raw: 'Article 6(4)', ...external('Directive (EU) 2022/2555') }]],
    ['Article 107 TFEU', [{ raw: 'Article 107', ...external('TFEU') }]],
    ['Article 16 of the Treaty', [{ raw: 'Article 16', ...external('Treaty') }]],
    [
      'Article 127(2) of the Treaty on the Functioning of the European Union;',
      [{ raw: 'Article 127(2)', ...external('Treaty on the Functioning of the European Union') }],
    ],
    ['Article 8 of the Charter', [{ raw: 'Article 8', ...external('Charter') }]],
    [
      'Article 3 of Implementing Regulation (EU) 2021/1234',
      [{ raw: 'Article 3', ...external('Implementing Regulation (EU) 2021/1234') }],
    ],
    [
      'Article 3 of Delegated Regulation (EU) 2024/1774',
      [{ raw: 'Article 3', ...external('Delegated Regulation (EU) 2024/1774') }],
    ],
    ['Article 28 of DORA', [{ raw: 'Article 28', ...external('DORA') }]],
    // The words after an acronym that make it another act are part of its name.
    [
      'Article 48 of the MiFID II Delegated Regulation',
      [{ raw: 'Article 48', ...external('MiFID II Delegated Regulation') }],
    ],
    ['Article 3 DORA RTS, as amended', [{ raw: 'Article 3', ...external('DORA RTS') }]],
    ['Article 4 of CRR II or EMIR 3', [{ raw: 'Article 4', ...external('CRR II') }]],
    ['Article 5 of the GDPR\n2 months later', [{ raw: 'Article 5', ...external('GDPR') }]],
    ['Article 5 of DORA acts as a floor', [{ raw: 'Article 5', ...external('DORA') }]],
    ['Article 4 of that Regulation', [{ raw: 'Article 4', ...external('that Regulation') }]],
    [
      'rules transposing Article 3 of Directive (EU) 2022/2555, for the purposes of Article 4 of that Directive',
      [
        { raw: 'Article 3', ...external('Directive (EU) 2022/2555') },
        { raw: 'Article 4', ...external('Directive (EU) 2022/2555') },
      ],
    ],
    [
      'Regulation (EU) No 600/2014, as referred to in Article 2(1), points (34) to (36) thereof',
      [
        { raw: 'Article 2(1), points (34)', point: '34', ...external('Regulation (EU) No 600/2014') },
        { raw: '(36)', point: '36', ...external('Regulation (EU) No 600/2014') },
      ],
    ],
    [
      'Regulation (EU) 2016/679, and in particular Article 32 thereof',
      [{ raw: 'Article 32', ...external('Regulation (EU) 2016/679') }],
    ],
    [
      'Articles 5 and 6 of Directive 2013/36/EU',
      [
        { raw: 'Articles 5', ...external('Directive 2013/36/EU') },
        { raw: '6', ...external('Directive 2013/36/EU') },
      ],
    ],
    [
      'within the meaning of Article 2, point (10), and Article 22 of Directive 2013/34/EU',
      [
        { raw: 'Article 2, point (10)', ...external('Directive 2013/34/EU') },
        { raw: 'Article 22', ...external('Directive 2013/34/EU') },
      ],
    ],
    [
      'Article 54 of Regulations (EU) No 1093/2010, (EU) No 1094/2010 and (EU) No 1095/2010; and',
      [
        {
          raw: 'Article 54',
          ...external('Regulations (EU) No 1093/2010, (EU) No 1094/2010 and (EU) No 1095/2010'),
        },
      ],
    ],
    [
      'Article 108, second paragraph, of Directive (EU) 2015/2366',
      [{ raw: 'Article 108', ...external('Directive (EU) 2015/2366') }],
    ],
    ['Annex I to Directive 2013/36/EU', [{ raw: 'Annex I', kind: 'annex', ...external('Directive 2013/36/EU') }]],
    [
      'Article 5 of, and Annex I to, Directive 2013/36/EU',
      [
        { raw: 'Article 5', ...external('Directive 2013/36/EU') },
        { raw: 'Annex I', ...external('Directive 2013/36/EU') },
      ],
    ],
    [
      'in accordance with Article 5 and Annex I to Directive 2013/36/EU',
      [
        { raw: 'Article 5', ...external('Directive 2013/36/EU') },
        { raw: 'Annex I', ...external('Directive 2013/36/EU') },
      ],
    ],
    [
      'medium-sized enterprises under Article 2 of the Annex to Recommendation 2003/361/EC. Article 3(4) of the Annex to that Recommendation shall not apply',
      [
        { raw: 'Article 2 of the Annex', kind: 'annex', article: '2', ...external('Recommendation 2003/361/EC') },
        { raw: 'Article 3(4) of the Annex', kind: 'annex', ...external('Recommendation 2003/361/EC') },
      ],
    ],
    [
      'governed by Article 201 of Italian Legislative Decree No 58 of 24 February 1998',
      [{ raw: 'Article 201', ...external('Italian Legislative Decree') }],
    ],
    [
      'Article 24, with the exception of paragraph 5a thereof, Article 25 and Article 27',
      [
        { raw: 'Article 24', ...internal },
        { raw: 'paragraph 5a', kind: 'article', article: '24', paragraph: '5a', ...internal },
        { raw: 'Article 25', ...internal },
        { raw: 'Article 27', ...internal },
      ],
    ],
    ['Article 5 of the Law of 5 April 1993', [{ raw: 'Article 5', ...external('Law of 5 April 1993') }]],
    ['Article 5 of this Regulation', [{ raw: 'Article 5', ...internal }]],
    [
      'Articles 5 to 15 of this Regulation shall not apply',
      [
        { raw: 'Articles 5', rangeTo: '15', ...internal },
        { raw: '15', ...internal },
      ],
    ],
    ['Annex II to this Directive', [{ raw: 'Annex II', ...internal }]],
    ['paragraph 2 of this Article', [{ raw: 'paragraph 2', kind: 'paragraph', ...internal }]],
    ['point (d) of this paragraph', [{ raw: 'point (d)', kind: 'point', ...internal }]],
    [
      'pursuant to Article 6(5) and Article 16(2).',
      [
        { raw: 'Article 6(5)', ...internal },
        { raw: 'Article 16(2)', ...internal },
      ],
    ],
    [
      'Article 5 of this Regulation and Article 3 of Directive 2013/36/EU',
      [
        { raw: 'Article 5', ...internal },
        { raw: 'Article 3', ...external('Directive 2013/36/EU') },
      ],
    ],
    [
      'paragraph 1 and Article 22 of Directive 2013/34/EU',
      [
        { raw: 'paragraph 1', ...internal },
        { raw: 'Article 22', ...external('Directive 2013/34/EU') },
      ],
    ],
    [
      'in accordance with Article 28. Article 3 of Directive 2014/59/EU applies',
      [
        { raw: 'Article 28', ...internal },
        { raw: 'Article 3', ...external('Directive 2014/59/EU') },
      ],
    ],
    [
      'Article 5 of Directive 2013/36/EU and paragraph 2 of that Article',
      [
        { raw: 'Article 5', ...external('Directive 2013/36/EU') },
        { raw: 'paragraph 2', kind: 'article', article: '5', paragraph: '2', ...external('Directive 2013/36/EU') },
      ],
    ],
  ];

  it.each(english)('en: %s', (text, expected) => {
    const found = expectReferences('en', text, expected);
    for (const reference of found) {
      if (reference.scope === 'internal') expect(reference.externalAct).toBeUndefined();
    }
  });

  const french: Case[] = [
    [
      'au sens de l\u2019article 4, paragraphe 1, point 1), du r\u00e8glement (UE) n\u00b0 575/2013 du Parlement',
      [{ raw: 'article 4, paragraphe 1, point 1)', ...external('r\u00e8glement (UE) n\u00b0 575/2013') }],
    ],
    [
      'l\u2019article 4, paragraphe 1, point 1), du r\u00e8glement (UE) no 575/2013',
      [{ raw: 'article 4, paragraphe 1, point 1)', ...external('r\u00e8glement (UE) no 575/2013') }],
    ],
    ['l\u2019article 2 de la directive 2013/36/UE', [{ raw: 'article 2', ...external('directive 2013/36/UE') }]],
    [
      'l\u2019article 6, paragraphe 4, de la directive (UE) 2022/2555',
      [{ raw: 'article 6, paragraphe 4', ...external('directive (UE) 2022/2555') }],
    ],
    [
      'le r\u00e8glement (UE) no 600/2014, tel que vis\u00e9 \u00e0 l\u2019article 2, paragraphe 1, points 34) \u00e0 36), dudit r\u00e8glement',
      [
        { raw: 'article 2, paragraphe 1, points 34)', ...external('r\u00e8glement (UE) no 600/2014') },
        { raw: '36)', ...external('r\u00e8glement (UE) no 600/2014') },
      ],
    ],
    ['l\u2019article 4 dudit r\u00e8glement', [{ raw: 'article 4', ...external('dudit r\u00e8glement') }]],
    ['l\u2019article 4 de ladite directive', [{ raw: 'article 4', ...external('ladite directive') }]],
    ['l\u2019article 4 de cette directive', [{ raw: 'article 4', ...external('cette directive') }]],
    ['l\u2019article 16 du trait\u00e9', [{ raw: 'article 16', ...external('trait\u00e9') }]],
    ['l\u2019article 107 du TFUE', [{ raw: 'article 107', ...external('TFUE') }]],
    ['l\u2019article 8 de la charte', [{ raw: 'article 8', ...external('charte') }]],
    [
      'l\u2019article 127, paragraphe 2, du trait\u00e9 sur le fonctionnement de l\u2019Union europ\u00e9enne;',
      [
        {
          raw: 'article 127, paragraphe 2',
          ...external('trait\u00e9 sur le fonctionnement de l\u2019Union europ\u00e9enne'),
        },
      ],
    ],
    [
      'le r\u00e8glement (UE) 2016/679, et notamment son article 32',
      [{ raw: 'article 32', ...external('r\u00e8glement (UE) 2016/679') }],
    ],
    [
      'en vertu des articles 2 et 3 de la directive 2014/65/UE',
      [
        { raw: 'articles 2', ...external('directive 2014/65/UE') },
        { raw: '3', ...external('directive 2014/65/UE') },
      ],
    ],
    [
      'au sens de l\u2019article 2, point 10), et de l\u2019article 22 de la directive 2013/34/UE',
      [
        { raw: 'article 2, point 10)', ...external('directive 2013/34/UE') },
        { raw: 'article 22', ...external('directive 2013/34/UE') },
      ],
    ],
    [
      'l\u2019article 16 des r\u00e8glements (UE) no 1093/2010, (UE) no 1094/2010 et (UE) no 1095/2010, les AES',
      [
        {
          raw: 'article 16',
          ...external('r\u00e8glements (UE) no 1093/2010, (UE) no 1094/2010 et (UE) no 1095/2010'),
        },
      ],
    ],
    [
      'l\u2019article 5 de la loi du 5 avril 1993 relative au secteur financier',
      [{ raw: 'article 5', ...external('loi du 5 avril 1993') }],
    ],
    [
      'conform\u00e9ment \u00e0 l\u2019article 5 et \u00e0 l\u2019annexe I de la directive 2013/36/UE',
      [
        { raw: 'article 5', ...external('directive 2013/36/UE') },
        { raw: 'annexe I', ...external('directive 2013/36/UE') },
      ],
    ],
    [
      'sans pr\u00e9judice du paragraphe 1 et de l\u2019article 22 de la directive 2013/34/UE',
      [
        { raw: 'paragraphe 1', ...internal },
        { raw: 'article 22', ...external('directive 2013/34/UE') },
      ],
    ],
    ['l\u2019article 5 du pr\u00e9sent r\u00e8glement', [{ raw: 'article 5', ...internal }]],
    ['l\u2019annexe II de la pr\u00e9sente directive', [{ raw: 'annexe II', ...internal }]],
    ['au paragraphe 4 du pr\u00e9sent article', [{ raw: 'paragraphe 4', kind: 'paragraph', ...internal }]],
    [
      'conform\u00e9ment \u00e0 l\u2019article 6, paragraphe 5, et \u00e0 l\u2019article 16, paragraphe 2.',
      [
        { raw: 'article 6, paragraphe 5', ...internal },
        { raw: 'article 16, paragraphe 2', ...internal },
      ],
    ],
  ];

  it.each(french)('fr: %s', (text, expected) => {
    expectReferences('fr', text, expected);
  });

  it('reads an amending provision as references to the amended act', () => {
    const text =
      'Regulation (EU) No 648/2012 is amended as follows: (1) Article 26 is amended as follows: ' +
      '(a) paragraph 3 is replaced by the following: \u20183. A CCP shall comply with Article 12(5) of ' +
      'Regulation (EU) 2022/2554 and with Article 5 of this Regulation.\u2019; (b) paragraph 6 is deleted.';
    expectReferences('en', text, [
      { raw: 'Article 26', ...external('Regulation (EU) No 648/2012') },
      { raw: 'paragraph 3', ...external('Regulation (EU) No 648/2012') },
      { raw: 'Article 12(5)', ...external('Regulation (EU) 2022/2554') },
      // Inside the quoted text, "this Regulation" is the amended act.
      { raw: 'Article 5', ...external('Regulation (EU) No 648/2012') },
      { raw: 'paragraph 6', ...external('Regulation (EU) No 648/2012') },
    ]);
  });

  it('reads a French amending provision the same way', () => {
    const text =
      'Le r\u00e8glement (UE) no 648/2012 est modifi\u00e9 comme suit: 1) L\u2019article 26 est modifi\u00e9 comme suit: ' +
      'a) le paragraphe 3 est remplac\u00e9 par le texte suivant: \u00ab3. Les contreparties centrales respectent ' +
      'l\u2019article 12, paragraphe 5, du r\u00e8glement (UE) 2022/2554.\u00bb';
    expectReferences('fr', text, [
      { raw: 'article 26', ...external('r\u00e8glement (UE) no 648/2012') },
      { raw: 'paragraphe 3', ...external('r\u00e8glement (UE) no 648/2012') },
      { raw: 'article 12, paragraphe 5', ...external('r\u00e8glement (UE) 2022/2554') },
    ]);
  });

  it('keeps "this Regulation" internal in the instruction of an amending provision', () => {
    expectReferences(
      'en',
      'Annex I to Regulation (EU) No 648/2012 is amended in accordance with Annex II to this Regulation.',
      [
        { raw: 'Annex I', ...external('Regulation (EU) No 648/2012') },
        { raw: 'Annex II', ...internal },
      ],
    );
  });
});

describe('findReferences, no false positives', () => {
  const english: Case[] = [
    ['Regulation (EU) 2022/2554 lays down uniform requirements.', []],
    ['Directive 2013/36/EU and Regulation (EU) No 575/2013 apply.', []],
    ['Each paragraph of the contract, and this paragraph in particular, shall be read in context.', []],
    ['A new Section begins where the section on scope ends. This Section shall apply.', []],
    ['single points of failure and the primary point of contact', []],
    ['the title of the document and the annex to the contract', []],
    ['A sub-paragraph 2 or a subparagraph 3 is not a paragraph.', []],
    ['a fine under Article 4 and 5 000 EUR', [{ raw: 'Article 4' }]],
    ['a fine under Articles 4 and 5 000 000 EUR', [{ raw: 'Articles 4' }]],
    ['under Article 5 and 12 months later', [{ raw: 'Article 5' }]],
    ['as required by paragraph 1, 3 days after the incident', [{ raw: 'paragraph 1' }]],
    ['(a) comply with Article 5(1), (b) report the incident', [{ raw: 'Article 5(1)' }]],
    ['Article 5 and (b) the entity', [{ raw: 'Article 5' }]],
    // A line break is a block boundary for the adapters and for the page linker.
    ['Paragraph\n2\nLinks', []],
    ['in accordance with Articles 5 and\n6. Financial entities shall', [{ raw: 'Articles 5' }]],
    ['as laid down in paragraph 9 or 10\n(b) the second item', [{ raw: 'paragraph 9' }, { raw: '10' }]],
    ['Article 28\nDORA requires a register of information', [{ raw: 'Article 28', ...internal }]],
    // ... except for the act that follows a reference: reading it can only remove a link, never add a wrong one.
    [
      'Article 3\nof Directive 2013/36/EU',
      [{ raw: 'Article 3', scope: 'external', externalAct: 'Directive 2013/36/EU' }],
    ],
    ['(a) comply with Article 5(1) and (b) notify the authority', [{ raw: 'Article 5(1)' }]],
    ['(a) comply with paragraph 1 and (b) notify the authority', [{ raw: 'paragraph 1' }]],
    [
      'the text \u2018Article 28\u2019 inside a quoted amendment is still a reference',
      [{ raw: 'Article 28', ...internal }],
    ],
  ];
  it.each(english)('en: %s', (text, expected) => {
    expectReferences('en', text, expected);
  });

  const french: Case[] = [
    ['Le r\u00e8glement (UE) 2022/2554 s\u2019applique.', []],
    ['\u00e0 titre volontaire, au titre de la coop\u00e9ration', []],
    ['un point de contact et les points uniques de d\u00e9faillance', []],
    ['consid\u00e9rant ce qui suit:', []],
    ['des sections sp\u00e9cifiques de celui-ci et chaque paragraphe du contrat', []],
    ['une amende au titre de l\u2019article 4 et 5 000 EUR', [{ raw: 'article 4' }]],
    ['en vertu de l\u2019article 5 et 12 mois plus tard', [{ raw: 'article 5' }]],
  ];
  it.each(french)('fr: %s', (text, expected) => {
    expectReferences('fr', text, expected);
  });
});

// ---------------------------------------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------------------------------------

function unit(id: string, number: string, path: string[], text = '', init: Partial<Article> = {}): Article {
  return { id, kind: 'article', number, label: `Article ${number}`, path, paragraphs: [], text, ...init };
}

function node(id: string, kind: OutlineKind, number: string, children: OutlineNode[] = []): OutlineNode {
  return { id, kind, label: `${kind} ${number}`, number, children, articleIds: [] };
}

function sampleDocument(language: string, init: Partial<RegDocument> = {}): RegDocument {
  const recitals: Recital[] = ['1', '2', '3'].map((number) => ({ id: `rct-${number}`, number, text: '' }));
  const annexes: Annex[] = ['I', 'II'].map((number) => ({
    id: `anx-${number}`,
    number,
    label: `ANNEX ${number}`,
    text: '',
  }));
  return emptyDocument({
    source: 'eurlex',
    url: 'https://eur-lex.europa.eu/eli/reg/2022/2554/oj',
    language,
    celex: '32022R2554',
    shortTitle: 'DORA',
    outline: [
      node('cpt-I', 'chapter', 'I'),
      node('cpt-II', 'chapter', 'II', [node('cpt-II.sct-1', 'section', '1'), node('cpt-II.sct-2', 'section', '2')]),
      node('cpt-III', 'chapter', 'III', [node('cpt-III.sct-1', 'section', '1')]),
    ],
    articles: [
      unit('art-1', '1', ['cpt-I']),
      unit('art-2', '2', ['cpt-I']),
      unit('art-3', '3', ['cpt-II', 'cpt-II.sct-1'], '', {
        paragraphs: [
          { number: '1', text: '' },
          { number: '2', text: '' },
        ],
      }),
      unit('art-4', '4', ['cpt-II', 'cpt-II.sct-1']),
      unit('art-5', '5', ['cpt-II', 'cpt-II.sct-2']),
      unit('art-6', '6', ['cpt-III', 'cpt-III.sct-1']),
      unit('art-16a', '16a', ['cpt-III', 'cpt-III.sct-1']),
    ],
    recitals,
    annexes,
    ...init,
  });
}

function resolveText(text: string, document: RegDocument, currentUnitId?: string): DetectedReference[] {
  return resolveReferences(findReferences(text, document.language), document, currentUnitId);
}

function targets(text: string, document: RegDocument, currentUnitId?: string): (string | undefined)[] {
  return resolveText(text, document, currentUnitId).map((reference) => reference.targetId);
}

describe('resolveReferences', () => {
  const english = sampleDocument('en');
  const french = sampleDocument('fr');

  it.each<[string, string | undefined, (string | undefined)[]]>([
    ['Article 5', undefined, ['art-5']],
    ['Article 16a', undefined, ['art-16a']],
    ['Article 99', undefined, [undefined]],
    ['Articles 1, 2 and 99', undefined, ['art-1', 'art-2', undefined]],
    ['recital 2 and recital 9', undefined, ['rct-2', undefined]],
    ['Annex II', undefined, ['anx-II']],
    ['Annex IV', undefined, [undefined]],
    ['the Annex', undefined, [undefined]],
    ['Chapter II', undefined, ['cpt-II']],
    ['Chapter 2', undefined, ['cpt-II']],
    ['Chapter IX', undefined, [undefined]],
    ['Section 2', 'art-1', ['cpt-II.sct-2']],
    ['Section 1', 'art-3', ['cpt-II.sct-1']],
    ['Section 1', 'art-5', ['cpt-II.sct-1']],
    ['Section 1', 'art-6', ['cpt-III.sct-1']],
    ['Section 1', 'art-1', [undefined]],
    ['Section 1', undefined, [undefined]],
    ['Chapter III, Section 1', 'art-3', ['cpt-III.sct-1']],
    ['Section 1 of Chapter II', 'art-6', ['cpt-II.sct-1']],
    ['Chapter I, Section 1', 'art-3', [undefined]],
    ['paragraph 2', 'art-3', ['art-3']],
    ['paragraph 2', undefined, [undefined]],
    ['paragraph 2', 'art-404', [undefined]],
    ['paragraph 7', 'art-3', [undefined]],
    ['paragraph 7', 'art-4', ['art-4']],
    ['point (a)', 'art-4', ['art-4']],
    ['point (a)', 'rct-2', ['rct-2']],
    ['paragraph 1, point (b), of this Article', 'art-3', ['art-3']],
    ['Article 5 of this Regulation', 'art-1', ['art-5']],
    ['Article 5 of Directive 2013/36/EU', 'art-1', [undefined]],
    ['Article 5 of that Regulation', 'art-1', [undefined]],
    ['Article 5 TFEU', 'art-1', [undefined]],
    ['Directive 2013/36/EU, and in particular Article 5 thereof', 'art-1', [undefined]],
    ['Articles 5 and 6 of Directive 2013/36/EU', 'art-1', [undefined, undefined]],
  ])('en: %s read from %s', (text, currentUnitId, expected) => {
    expect(targets(text, english, currentUnitId)).toEqual(expected);
  });

  it.each<[string, string | undefined, (string | undefined)[]]>([
    ['l\u2019article premier', undefined, ['art-1']],
    ['l\u2019article 1er', undefined, ['art-1']],
    ['l\u2019article 16 bis', undefined, ['art-16a']],
    ['l\u2019article 5, paragraphe 2', undefined, ['art-5']],
    ['au paragraphe 2', 'art-3', ['art-3']],
    ['au point a)', 'art-4', ['art-4']],
    ['chapitre II', undefined, ['cpt-II']],
    ['section 1', 'art-6', ['cpt-III.sct-1']],
    ['consid\u00e9rant 3', undefined, ['rct-3']],
    ['annexe I', undefined, ['anx-I']],
    ['l\u2019article 5 de la directive 2013/36/UE', 'art-1', [undefined]],
    ['l\u2019article 5 dudit r\u00e8glement', 'art-1', [undefined]],
  ])('fr: %s read from %s', (text, currentUnitId, expected) => {
    expect(targets(text, french, currentUnitId)).toEqual(expected);
  });

  it('keeps the article as target and the paragraph as a field', () => {
    expect(resolveText('Article 5(2), point (a)', english)).toEqual([
      expect.objectContaining({ targetId: 'art-5', article: '5', paragraph: '2', point: 'a', scope: 'internal' }),
    ]);
  });

  it('is pure: returns new objects and leaves the input untouched', () => {
    const found = findReferences('Article 5 and paragraph 2', 'en');
    const snapshot = structuredClone(found);
    const resolved = resolveReferences(found, english, 'art-3');
    expect(found).toEqual(snapshot);
    expect(resolved[0]).not.toBe(found[0]);
    expect(resolved.map((reference) => reference.targetId)).toEqual(['art-5', 'art-3']);
    // A stale target never survives a second resolution against another document.
    const other = sampleDocument('en', { articles: [] });
    expect(resolveReferences(resolved, other).map((reference) => reference.targetId)).toEqual([undefined, undefined]);
  });

  it('resolves "the Annex" only when the document has a single annex', () => {
    const single = sampleDocument('en', { annexes: [{ id: 'anx', number: '', label: 'ANNEX', text: '' }] });
    expect(targets('as set out in the Annex', single)).toEqual(['anx']);
    expect(targets('as set out in the Annex to Directive 2013/36/EU', single)).toEqual([undefined]);
  });

  it('resolves nested divisions by id suffix', () => {
    const titled = sampleDocument('en', {
      outline: [
        node('tis-I', 'title', 'I', [node('tis-I.cpt-I', 'chapter', 'I', [node('tis-I.cpt-I.sct-3', 'section', '3')])]),
        node('tis-II', 'title', 'II', [
          node('tis-II.cpt-I', 'chapter', 'I', [node('tis-II.cpt-I.sct-3', 'section', '3')]),
        ]),
      ],
      articles: [unit('art-1', '1', ['tis-II', 'tis-II.cpt-I', 'tis-II.cpt-I.sct-3'])],
    });
    expect(targets('Title II', titled)).toEqual(['tis-II']);
    expect(targets('Chapter I', titled)).toEqual([undefined]);
    expect(targets('Chapter I', titled, 'art-1')).toEqual(['tis-II.cpt-I']);
    expect(targets('Title I, Chapter I, Section 3', titled, 'art-1')).toEqual(['tis-I.cpt-I.sct-3']);
    expect(targets('Section 3', titled, 'art-1')).toEqual(['tis-II.cpt-I.sct-3']);
  });

  it('resolves the units of guidelines: sections and numbered paragraphs', () => {
    const guidelines = sampleDocument('en', {
      source: 'eba',
      celex: undefined,
      shortTitle: undefined,
      outline: [],
      articles: [
        unit('sec-3-2', '3.2', [], '', { kind: 'section', label: 'Section 3.2' }),
        unit('par-25', '25', [], '', { kind: 'paragraph', label: 'Paragraph 25' }),
      ],
    });
    expect(targets('Section 3.2 and paragraph 25, but not paragraph 26 nor Article 25', guidelines, 'sec-3-2')).toEqual(
      ['sec-3-2', 'par-25', undefined, undefined],
    );
  });

  it('treats the document itself, named as another act, as internal', () => {
    const [byNumber, byName, other] = resolveText(
      'Article 5 of Regulation (EU) 2022/2554, Article 6 of DORA and Article 2 of Directive (EU) 2022/2555',
      english,
    );
    expect(byNumber).toMatchObject({ scope: 'internal', targetId: 'art-5' });
    expect(byNumber?.externalAct).toBeUndefined();
    expect(byName).toMatchObject({ scope: 'internal', targetId: 'art-6' });
    expect(other).toMatchObject({ scope: 'external', externalAct: 'Directive (EU) 2022/2555' });
    expect(other?.targetId).toBeUndefined();
    // Same number, other type of act: not the document.
    expect(targets('Article 5 of Directive (EU) 2022/2554', english)).toEqual([undefined]);
  });
});

describe('buildRefGraph', () => {
  const document = sampleDocument('en');
  const texts: Record<string, string> = {
    'art-1': 'See Articles 2 to 4 and Article 6(1). Paragraph 2 of this Article and Article 1 apply.',
    'art-2': 'Article 3 of Directive 2013/36/EU and Annex II, recital 1, Chapter III.',
    'art-5': 'Article 2, Article 2(1) and Article 99.',
    'art-6': 'Article 2 and Articles 4 to 99.',
  };
  document.articles = document.articles.map((article) => ({ ...article, text: texts[article.id] ?? '' }));
  const graph = buildRefGraph(document);

  it('lists the resolved references of every unit', () => {
    expect(Object.keys(graph.outgoing)).toEqual(document.articles.map((article) => article.id));
    expect(graph.outgoing['art-3']).toEqual([]);
    expect(graph.outgoing['art-1']?.map((reference) => [reference.raw, reference.targetId])).toEqual([
      ['Articles 2', 'art-2'],
      ['4', 'art-4'],
      ['Article 6(1)', 'art-6'],
      ['Paragraph 2', 'art-1'],
      ['Article 1', 'art-1'],
    ]);
  });

  it('expands ranges, removes duplicates and self citations, keeps document order', () => {
    expect(graph.incoming).toEqual({
      'art-2': ['art-1', 'art-5', 'art-6'],
      'art-3': ['art-1'],
      'art-4': ['art-1', 'art-6'],
      'art-6': ['art-1'],
      'anx-II': ['art-2'],
      'rct-1': ['art-2'],
      'cpt-III': ['art-2'],
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Real text: DORA, Regulation (EU) 2022/2554, English and French
// ---------------------------------------------------------------------------------------------

const DIVISION_KINDS: Record<string, OutlineKind> = { tis: 'title', cpt: 'chapter', sct: 'section' };

/**
 * Minimal stand-in for the EUR-Lex adapter (written in parallel, not imported here): top-level articles of
 * the OJ format, body text without the "Article N" label and heading, outline from the ids of the ancestors.
 */
function loadDora(language: RefLanguage): RegDocument {
  const html = readFileSync(join(FIXTURES, `eurlex/dora-32022r2554-${language}-standalone.html`), 'utf8');
  const dom = new DOMParser().parseFromString(html, 'text/html');
  const document = emptyDocument({
    source: 'eurlex',
    url: `https://eur-lex.europa.eu/legal-content/${language.toUpperCase()}/TXT/HTML/?uri=CELEX:32022R2554`,
    language,
    celex: '32022R2554',
    pageKind: 'legal-text',
  });
  const nodes = new Map<string, OutlineNode>();
  const elements = Array.from(dom.querySelectorAll('div.eli-subdivision[id^="art_"]')).filter(
    (element) => !element.parentElement?.closest('[id^="art_"]'),
  );
  for (const element of elements) {
    const path: string[] = [];
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (/^(?:tis|cpt|sct)_[^.]+(?:\.(?:tis|cpt|sct)_[^.]+)*$/.test(parent.id))
        path.unshift(parent.id.replaceAll('_', '-'));
    }
    path.forEach((id, depth) => {
      if (nodes.has(id)) return;
      const [prefix = '', number = ''] = (id.split('.').pop() ?? '').split('-');
      const created = node(id, DIVISION_KINDS[prefix] ?? 'heading', number);
      nodes.set(id, created);
      const parentId = path[depth - 1];
      (parentId === undefined ? document.outline : (nodes.get(parentId)?.children ?? [])).push(created);
    });
    const text = Array.from(element.children)
      .filter((child) => !child.matches('p.oj-ti-art, div.eli-title'))
      .map((child) => child.textContent.replace(/\s+/g, ' ').trim())
      .filter((block) => block !== '')
      .join('\n\n');
    const number = element.id.slice('art_'.length);
    document.articles.push(unit(`art-${number}`, number, path, text));
  }
  return document;
}

describe('DORA, real text', () => {
  const documents = { en: loadDora('en'), fr: loadDora('fr') };
  const graphs = { en: buildRefGraph(documents.en), fr: buildRefGraph(documents.fr) };
  const languages: RefLanguage[] = ['en', 'fr'];
  const all = (language: RefLanguage): DetectedReference[] => Object.values(graphs[language].outgoing).flat();
  const isInternalArticle = (reference: DetectedReference): boolean =>
    reference.kind === 'article' && reference.scope === 'internal';
  const outgoing = (language: RefLanguage, unitId: string): DetectedReference[] =>
    graphs[language].outgoing[unitId] ?? [];

  it('loads the 64 articles and the 9 chapters in both languages', () => {
    for (const language of languages) {
      expect(documents[language].articles).toHaveLength(64);
      expect(documents[language].outline.map((chapter) => chapter.id)).toEqual(
        ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].map((number) => `cpt-${number}`),
      );
    }
  });

  it('finds a healthy number of references, with exact offsets', () => {
    for (const language of languages) {
      // Measured on 2026-09-18: 481 references in English, 487 in French.
      expect(all(language).length).toBeGreaterThan(450);
      for (const article of documents[language].articles) {
        let previousEnd = 0;
        for (const reference of outgoing(language, article.id)) {
          expect(article.text.slice(reference.start, reference.end)).toBe(reference.raw);
          expect(reference.start).toBeGreaterThanOrEqual(previousEnd);
          previousEnd = reference.end;
        }
      }
    }
  });

  it('finds the same internal article references in English and in French', () => {
    const count = (language: RefLanguage, unitId: string): number =>
      outgoing(language, unitId).filter(isInternalArticle).length;
    const totals = { en: 0, fr: 0 };
    for (const article of documents.en.articles) {
      const [english, french] = [count('en', article.id), count('fr', article.id)];
      totals.en += english;
      totals.fr += french;
      // The two language versions are drafted in parallel: one reference of tolerance per article.
      expect(Math.abs(english - french), article.id).toBeLessThanOrEqual(1);
    }
    // Measured on 2026-09-18: 170 in both languages.
    expect(totals.en).toBeGreaterThan(150);
    expect(Math.abs(totals.en - totals.fr)).toBeLessThanOrEqual(3);
  });

  it('resolves every internal article reference: DORA has Articles 1 to 64', () => {
    for (const language of languages) {
      const unresolved = all(language).filter((reference) => isInternalArticle(reference) && !reference.targetId);
      expect(unresolved.map((reference) => reference.raw)).toEqual([]);
    }
  });

  it('knows who cites whom (citations checked by reading the Official Journal text)', () => {
    for (const language of languages) {
      const { incoming } = graphs[language];
      // Article 13(6): "in accordance with Article 30(2), point (i)". Article 46 cites Article 30 of
      // Directive 2009/138/EC, which must not count.
      expect(incoming['art-30']).toEqual(['art-13']);
      expect(outgoing(language, 'art-13')).toContainEqual(
        expect.objectContaining({ article: '30', paragraph: '2', point: 'i', targetId: 'art-30', scope: 'internal' }),
      );
      // Article 29(1) "Article 28(4), point (c)", Article 31(10) "Article 28(3)", Article 42(8) "Article 28".
      expect(incoming['art-28']).toEqual(['art-29', 'art-31', 'art-42']);
      // The proportionality principle of Article 4 is cited all over Chapters II, IV and V.
      expect(incoming['art-4']).toEqual(['art-7', 'art-9', 'art-18', 'art-24', 'art-25', 'art-26', 'art-28']);
      // Article 16(1): "Articles 5 to 15 of this Regulation shall not apply to ...": a range counts for every unit.
      for (let number = 5; number <= 15; number++) expect(incoming[`art-${number}`]).toContain('art-16');
      expect(incoming['art-16']).not.toContain('art-16');
    }
  });

  it('never takes an article of another act for Article 3 of DORA', () => {
    // The text names "Article 3" eleven times and every time it is the Article 3 of another act
    // (Directive (EU) 2022/2555, Directive 2011/61/EU, Directive 2014/59/EU...). DORA never cites its own
    // Article 3 (Definitions): an entry here would be a wrong link.
    for (const language of languages) {
      const named = all(language).filter((reference) => reference.kind === 'article' && reference.article === '3');
      expect(named.length).toBeGreaterThanOrEqual(8);
      expect(named.every((reference) => reference.scope === 'external' && !reference.targetId)).toBe(true);
      expect(graphs[language].incoming['art-3']).toBeUndefined();
    }
  });

  it('marks references to other acts as external', () => {
    const acts = (language: RefLanguage, unitId: string): string[] =>
      outgoing(language, unitId).flatMap((reference) =>
        reference.scope === 'external' ? [reference.externalAct ?? ''] : [],
      );
    expect(acts('en', 'art-3')).toEqual(
      expect.arrayContaining(['Regulation (EU) No 575/2013', 'Directive 2013/36/EU', 'Directive (EU) 2022/2555']),
    );
    expect(acts('fr', 'art-3')).toEqual(
      expect.arrayContaining(['r\u00e8glement (UE) no 575/2013', 'directive 2013/36/UE', 'directive (UE) 2022/2555']),
    );
    // Article 1(2): "Article 3 of Directive (EU) 2022/2555 ... Article 4 of that Directive".
    expect(outgoing('en', 'art-1').filter((reference) => reference.scope === 'external')).toEqual([
      expect.objectContaining({ raw: 'Article 3', externalAct: 'Directive (EU) 2022/2555' }),
      expect.objectContaining({ raw: 'Article 4', externalAct: 'Directive (EU) 2022/2555' }),
    ]);
    expect(outgoing('fr', 'art-1').filter((reference) => reference.scope === 'external')).toEqual([
      expect.objectContaining({ raw: 'article 3', externalAct: 'directive (UE) 2022/2555' }),
      expect.objectContaining({ raw: 'article 4', externalAct: 'directive (UE) 2022/2555' }),
    ]);
    // Article 46 only names articles of the sectoral acts.
    for (const language of languages) {
      const articles = outgoing(language, 'art-46').filter((reference) => reference.kind === 'article');
      expect(articles.length).toBeGreaterThan(15);
      expect(articles.every((reference) => reference.scope === 'external')).toBe(true);
    }
  });

  it('reads the amending Articles 59 to 63 as references to the amended acts', () => {
    for (const language of languages) {
      for (const unitId of ['art-59', 'art-60', 'art-62', 'art-63']) {
        expect(outgoing(language, unitId).length).toBeGreaterThan(0);
        expect(outgoing(language, unitId).every((reference) => reference.scope === 'external')).toBe(true);
      }
      // Article 61 quotes the new Article 45 of Regulation (EU) No 909/2014, which cites DORA itself:
      // "as provided for in Article 12(5) and (7) of Regulation (EU) 2022/2554".
      const own = outgoing(language, 'art-61').filter((reference) => reference.scope === 'internal');
      expect(own.map((reference) => [reference.targetId, reference.paragraph])).toEqual([
        ['art-12', '5'],
        ['art-12', '7'],
      ]);
      expect(graphs[language].incoming['art-12']).toContain('art-61');
    }
  });

  it('resolves chapters and sections', () => {
    const divisions = (language: RefLanguage, unitId: string): (string | undefined)[] =>
      outgoing(language, unitId)
        .filter((reference) => reference.kind === 'chapter' || reference.kind === 'section')
        .map((reference) => reference.targetId);
    for (const language of languages) {
      // Article 4: "Chapter II", then "Chapters III, IV and V, Section I".
      expect(divisions(language, 'art-4')).toEqual(['cpt-II', 'cpt-III', 'cpt-IV', 'cpt-V.sct-I']);
      // Article 46: "Chapter V, Section II, of this Regulation".
      expect(divisions(language, 'art-46')).toEqual(['cpt-V.sct-II']);
      expect(graphs[language].incoming['cpt-V.sct-II']).toEqual(['art-46']);
    }
  });

  // About five times the serial median on a developer machine (see tests/helpers/perf.ts).
  const SCAN_BUDGET_MS = 50;

  it(`scans the whole regulation in under ${SCAN_BUDGET_MS} ms`, PERF_TEST, () => {
    for (const language of languages) {
      let count = 0;
      const timing = measure(
        5,
        () => undefined,
        () => {
          count = 0;
          for (const article of documents[language].articles) count += findReferences(article.text, language).length;
        },
      );
      console.info(describeMeasurement(`refs: DORA (${language})`, timing));
      expect(count).toBe(all(language).length);
      expectWithin(timing.median, SCAN_BUDGET_MS, `DORA (${language})`);
    }
  });
});
