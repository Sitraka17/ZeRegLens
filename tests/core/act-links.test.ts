import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EURLEX_SHORT_TITLES, celexFromUrl, eurlexAdapter } from '@/adapters/eurlex';
import { findAdapter } from '@/adapters/index';
import { actCelex, actUrl, referenceActUrl } from '@/core/act-links';
import { unitReferences } from '@/core/export';
import { emptyDocument, type Article, type RegDocument } from '@/core/model';
import { buildRefGraph } from '@/core/refs';
import { isSupportedUrl, looksLikePdfUrl } from '@/core/urls';

const EN = 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:';

describe('actCelex, numbered acts', () => {
  // Names printed in the fixtures and in the CSSF and EBA files. Each CELEX number was read on the
  // Publications Office (publications.europa.eu) on 2026-12-25, with a title that holds the same number.
  it.each([
    ['Regulation (EU) 2022/2554', '32022R2554'],
    ['Regulation (EU) No 575/2013', '32013R0575'],
    ['Regulation (EU) No 648/2012', '32012R0648'],
    ['Regulation (EU) No 600/2014', '32014R0600'],
    ['Regulation (EU) No 1095/2010', '32010R1095'],
    ['Regulation (EU) No 182/2011', '32011R0182'],
    ['Regulation (EC) No 1060/2009', '32009R1060'],
    ['Regulation (EU) No. 596/2014', '32014R0596'],
    ['Regulation (EU) 2016/679', '32016R0679'],
    ['Regulation (EU) 2023/2859', '32023R2859'],
    ['Council Regulation (EU) No 1024/2013', '32013R1024'],
    ['Commission Delegated Regulation (EU) 2016/778', '32016R0778'],
    ['Commission Implementing Regulation (EU) 2018/151', '32018R0151'],
    ['Directive 2013/34/EU', '32013L0034'],
    ['Directive 2009/138/EC', '32009L0138'],
    ['Directive (EU) 2022/2555', '32022L2555'],
    ['Directive (EU) 2016/97', '32016L0097'],
    ['Directive 95/46/EC', '31995L0046'],
    ['Directive 93/22/EEC', '31993L0022'],
    ['Directive 77/780/EEC', '31977L0780'],
    ['Directive 2000/31/EC', '32000L0031'],
    ['Recommendation 2003/361/EC', '32003H0361'],
    ['règlement (UE) nº 909/2014', '32014R0909'],
    ['règlement (CE) nº 1060/2009', '32009R1060'],
    ['règlement d’exécution (UE) 2018/151', '32018R0151'],
    ['règlement délégué (UE) 2017/392', '32017R0392'],
    ['directive 2013/36/UE', '32013L0036'],
    ['directive (UE) 2019/2034', '32019L2034'],
  ])('reads %j', (name, celex) => {
    expect(actCelex(name)).toBe(celex);
  });

  // Titles of the Publications Office in German, which refs.ts does not detect yet.
  it.each([
    ['Verordnung (EU) 2022/2554', '32022R2554'],
    ['Verordnung (EU) Nr. 575/2013', '32013R0575'],
    ['Verordnung (EG) Nr. 1060/2009', '32009R1060'],
    ['Delegierte Verordnung (EU) 2024/1774', '32024R1774'],
    ['Delegierten Verordnung (EU) 2024/1774', '32024R1774'],
    ['Durchführungsverordnung (EU) 2018/151', '32018R0151'],
    ['Richtlinie 2013/36/EU', '32013L0036'],
    ['Richtlinie 95/46/EG', '31995L0046'],
    ['Durchführungsbeschluss (EU) 2016/2321', '32016D2321'],
    ['Empfehlung 2003/361/EG', '32003H0361'],
  ])('reads the German form %j', (name, celex) => {
    expect(actCelex(name)).toBe(celex);
  });

  it('reads old regulations, with a two-digit year and a Community label', () => {
    expect(actCelex('Regulation (EEC) No 1408/71')).toBe('31971R1408');
    expect(actCelex('Council Regulation (Euratom, EEC) No 2053/93')).toBe('31993R2053');
    expect(actCelex('Regulation (Euratom) No 2094/70')).toBe('31970R2094');
    // "17/62" alone could be anything.
    expect(actCelex('Regulation 17/62')).toBeUndefined();
  });

  it('is not misled by a word "No" that was forgotten or added, nor by the wrong treaty', () => {
    expect(actCelex('Regulation (EU) 575/2013')).toBe('32013R0575');
    expect(actCelex('Regulation 575/2013')).toBe('32013R0575');
    expect(actCelex('Regulation (EU) No 2022/2554')).toBe('32022R2554');
    // As the consolidated MiFID II prints Regulation (EC) No 45/2001.
    expect(actCelex('Regulation (EU) No 45/2001')).toBe('32001R0045');
  });

  it('settles two numbers that could both be years from the label, and gives nothing without one', () => {
    expect(actCelex('Regulation (EC) No 2015/2006')).toBe('32006R2015');
    expect(actCelex('Regulation (EU) 2016/2011')).toBe('32016R2011');
    expect(actCelex('Regulation (EU) 2019/2033')).toBe('32019R2033');
    expect(actCelex('Regulation 2016/2011')).toBeUndefined();
  });

  it('links a decision only when its name is enough', () => {
    expect(actCelex('Decision (EU) 2021/914')).toBe('32021D0914');
    expect(actCelex('Commission Implementing Decision (EU) 2016/2321')).toBe('32016D2321');
    expect(actCelex('Council Decision (CFSP) 2019/1092')).toBe('32019D1092');
    expect(actCelex('Decision No 1082/2013/EU')).toBe('32013D1082');
    expect(actCelex('décision nº 1082/2013/UE')).toBe('32013D1082');
    expect(actCelex('Framework Decision 2008/977/JHA')).toBe('32008F0977');
    expect(actCelex('décision-cadre 2008/977/JAI')).toBe('32008F0977');
    // "2007/623/EC" is 32007D0623(01), "No 70/2008/EC" is 32008D0070(01): the name does not say it.
    expect(actCelex('Decision 2007/623/EC')).toBeUndefined();
    expect(actCelex('Decision No 70/2008/EC')).toBeUndefined();
    expect(actCelex('Decision 1999/468/EC')).toBeUndefined();
    // Decision (EU) 2015/839 of the European Central Bank is 32015D0021.
    expect(actCelex('Decision (EU) 2015/839')).toBeUndefined();
    // A decision of the EEA Joint Committee has the same look, without the "/EU" at the end.
    expect(actCelex('Decision No 1078/2011')).toBeUndefined();
    expect(actCelex('Decision 2021/914')).toBeUndefined();
  });

  it.each([
    'Regulations (EU) No 1093/2010, (EU) No 1094/2010 and (EU) No 1095/2010',
    'règlements (UE) nº 1093/2010, (UE) nº 1094/2010 et (UE) nº 1095/2010',
    'Directives 2013/36/EU and 2014/59/EU',
    'Regulations (EU) No 1093/2010',
    'Law of 5 April 1993',
    'loi modifiée du 5 avril 1993',
    'CSSF Regulation No 18-03',
    'règlement CSSF N° 20-04',
    'EBA Guidelines',
    'Benchmark Regulation',
    'Italian Legislative Decree',
    'that Regulation',
    'Regulation',
    'Règlement',
    'Regulation (EU) 2022',
    '(EU) 2022/2554',
    'Regulation (EU) 2023/0210',
    'Regulation (EU) 2554/2022',
    'Regulation (EU) 2022/25540',
    'Directive 34/2013/EU',
    'Directive 12/34/EC',
    // Numbers swapped, some in the official titles: 32014L0065, 32014L0059, 32009L0085, 32009L0089.
    'Directive 65/2014/EU',
    'Directive 59/2014/EU',
    'Directive 61/2011/EU',
    'Richtlinie 85/2009/EG',
    'Richtlinie 89/2009/EG',
    'Recommendation 61/2003/EC',
    // 31991R2092 and 31993R2053, or 32092R0091 and 32053R0093: no label says which.
    'Regulation No 2092/91',
    'Regulation No 2053/93',
    'Regulation 2022/92',
    'Regulation (EU) 2022/2554 and more',
    'UK Regulation (EU) 2022/2554',
    '',
  ])('gives nothing for %j', (name) => {
    expect(actCelex(name)).toBeUndefined();
    expect(actUrl(name, 'en', '5')).toBeUndefined();
  });
});

describe('actCelex, acronyms', () => {
  // CELEX, title and "in force" read on the Publications Office on 2026-12-25.
  it.each([
    ['AIFMD', '32011L0061'],
    ['AMLD4', '32015L0849'],
    ['AMLD 5', '32018L0843'],
    ['AMLR', '32024R1624'],
    ['BRRD', '32014L0059'],
    ['CRD IV', '32013L0036'],
    ['CRD V', '32019L0878'],
    ['CRD VI', '32024L1619'],
    ['CRR', '32013R0575'],
    ['CSDR', '32014R0909'],
    ['CSRD', '32022L2464'],
    ['DORA', '32022R2554'],
    ['DSGVO', '32016R0679'],
    ['DS-GVO', '32016R0679'],
    ['DSP2', '32015L2366'],
    ['eIDAS', '32014R0910'],
    ['EMD2', '32009L0110'],
    ['EMIR', '32012R0648'],
    ['GDPR', '32016R0679'],
    ['IDD', '32016L0097'],
    ['IORP II', '32016L2341'],
    ['MiCA', '32023R1114'],
    ['MiCAR', '32023R1114'],
    ['MiFID II', '32014L0065'],
    ['MiFIR', '32014R0600'],
    ['NIS2', '32022L2555'],
    ['NIS 2', '32022L2555'],
    ['PSD2', '32015L2366'],
    ['RGPD', '32016R0679'],
    ['SFDR', '32019R2088'],
    ['Solvabilité II', '32009L0138'],
    ['Solvabilität II', '32009L0138'],
    ['Solvency II', '32009L0138'],
    ['SRI 2', '32022L2555'],
    ['SRMR', '32014R0806'],
    ['SSMR', '32013R1024'],
  ])('knows %j', (name, celex) => {
    expect(actCelex(name)).toBe(celex);
  });

  it.each([
    // Several acts, or an act that was repealed.
    ...['CRD', 'MiFID', 'AMLD', 'AMLD3', 'AMLD 6', 'EMD', 'UCITS', 'OPCVM', 'PSD3', 'DSP3'],
    ...['TFEU', 'TEU', 'TFUE', 'TUE'],
    // Luxembourg laws, some named after the directive they transpose.
    ...['LFS', 'LPS', 'LSF', 'LSP', 'BRRD Law', 'NIS Law', 'UCITS Law', 'Loi BRRD', 'loi DORA', 'Loi SRI'],
    ...['UK GDPR', 'DORA RTS', 'ESAs regulation', 'constructor', 'toString', '__proto__', 'II', '2'],
  ])('leaves out %j', (name) => {
    expect(actCelex(name)).toBeUndefined();
  });

  it('accepts the kind of act next to the acronym when it is the right one', () => {
    expect(actCelex('règlement DORA')).toBe('32022R2554');
    expect(actCelex('Règlement EMIR')).toBe('32012R0648');
    expect(actCelex('directive BRRD')).toBe('32014L0059');
    expect(actCelex('CRR Regulation')).toBe('32013R0575');
    expect(actCelex('MiFID II Directive')).toBe('32014L0065');
    expect(actCelex('NIS-2-Richtlinie')).toBe('32022L2555');
    expect(actCelex('DORA-Verordnung')).toBe('32022R2554');
    expect(actCelex('directive DORA')).toBeUndefined();
    expect(actCelex('BRRD Regulation')).toBeUndefined();
    expect(actCelex('règlement DORA Regulation')).toBeUndefined();
  });

  it('agrees with the short titles of the EUR-Lex adapter', () => {
    const known = Object.entries(EURLEX_SHORT_TITLES).filter(([, title]) => actCelex(title) !== undefined);
    expect(known.length).toBeGreaterThanOrEqual(12);
    for (const [celex, title] of known) expect(actCelex(title), title).toBe(celex);
  });
});

describe('actUrl', () => {
  it('opens the original version in the language of the document', () => {
    expect(actUrl('Regulation (EU) No 575/2013', 'en')).toBe(`${EN}32013R0575`);
    expect(actUrl('règlement (UE) n° 575/2013', 'fr')).toBe(
      'https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32013R0575',
    );
    expect(actUrl('Verordnung (EU) Nr. 575/2013', 'de-LU')).toBe(
      'https://eur-lex.europa.eu/legal-content/DE/TXT/?uri=CELEX:32013R0575',
    );
    // A language the extension does not read falls back to English, never to raw text in the path.
    expect(actUrl('DORA', 'it')).toBe(`${EN}32022R2554`);
    expect(actUrl('DORA', '../..')).toBe(`${EN}32022R2554`);
  });

  it('opens the article when the page has an anchor for it, and the act otherwise', () => {
    expect(actUrl('Regulation (EU) No 575/2013', 'en', '92')).toBe(`${EN}32013R0575#art_92`);
    expect(actUrl('Directive 2005/60/EC', 'en', '3')).toBe(`${EN}32005L0060#art_3`);
    // Pages of acts before 2005 mostly have no anchor.
    expect(actUrl('Directive 95/46/EC', 'en', '28')).toBe(`${EN}31995L0046`);
    // Inserted by a later act: the original version does not have it.
    expect(actUrl('Regulation (EU) No 648/2012', 'en', '4a')).toBe(`${EN}32012R0648`);
    expect(actUrl('CRD IV', 'en', '21c')).toBe(`${EN}32013L0036`);
    // "Article 104 of CRD V" is an article of the directive that CRD V amends.
    expect(actUrl('CRD V', 'en', '104')).toBe(`${EN}32019L0878`);
    for (const article of ['', '0', '05', '1234', '5"onclick', '5/../..', 'premier']) {
      expect(actUrl('DORA', 'en', article), article).toBe(`${EN}32022R2554`);
    }
  });

  it('gives an address that the extension reads: supported site, not a PDF, CELEX and language in it', () => {
    for (const [name, language] of [
      ['Regulation (EU) 2022/2554', 'en'],
      ['directive 95/46/CE', 'fr'],
      ['Beschluss (EU) 2021/914', 'de'],
      ['décision-cadre 2008/977/JAI', 'fr'],
      ['Recommendation 2003/361/EC', 'en'],
    ] as const) {
      const address = actUrl(name, language, '2');
      expect(isSupportedUrl(address), name).toBe(true);
      expect(looksLikePdfUrl(address), name).toBe(false);
      const url = new URL(address ?? '');
      expect(findAdapter(url)?.id, name).toBe('eurlex');
      expect(celexFromUrl(url), name).toBe(actCelex(name));
      expect(url.pathname, name).toBe(`/legal-content/${language.toUpperCase()}/TXT/`);
    }
  });

  it('never lets the text of a page into the address', () => {
    const shape = /^https:\/\/eur-lex\.europa\.eu\/legal-content\/(?:EN|FR|DE)\/TXT\/\?uri=CELEX:3\d{4}[RLDFH]\d{4}$/;
    const names = [
      'Regulation (EU) 2022/2554',
      'Regulation\u00a0(EU)\u00a02022/2554',
      '  Regulation (EU)\n2022/2554 ',
      'Regulation (EU) 2022/2554#x',
      'Regulation (EU) 2022/2554&uri=x',
      'Regulation (EU) 2022/2554/../x',
      'https://evil.example/ Regulation (EU) 2022/2554',
      'javascript:alert(1)',
      'Regulation (EU) \u0662\u0660\u0662\u0662/2554',
      'Regulation (EU) 2022/2554\u0000',
      'DORA<script>',
      'DORA#x',
    ];
    const results = names.map((name) => actUrl(name, 'en'));
    for (const result of results) if (result !== undefined) expect(result).toMatch(shape);
    // The first three differ from the plain name by spaces only.
    expect(results.map((result) => result !== undefined)).toEqual(names.map((_, index) => index < 3));
  });

  it('stays fast on a long name', () => {
    const start = performance.now();
    actUrl(`${'a '.repeat(20_000)}(EU) 2022/2554`, 'en');
    actUrl(`Regulation (${'EU, '.repeat(20_000)}`, 'en');
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe('referenceActUrl', () => {
  it('links external references only, and an article only when the reference is one', () => {
    const externalAct = 'Regulation (EU) No 575/2013';
    expect(referenceActUrl({ scope: 'external', kind: 'article', article: '4', externalAct }, 'en')).toBe(
      `${EN}32013R0575#art_4`,
    );
    // "Article 2 of Annex I to Regulation (EU) No 575/2013".
    expect(referenceActUrl({ scope: 'external', kind: 'annex', article: '2', externalAct }, 'en')).toBe(
      `${EN}32013R0575`,
    );
    expect(referenceActUrl({ scope: 'internal', kind: 'article', article: '4', externalAct }, 'en')).toBeUndefined();
    expect(referenceActUrl({ scope: 'external', kind: 'article', article: '4' }, 'en')).toBeUndefined();
  });

  it('finds the same acts in the English and the French text of DORA', () => {
    const acts = (file: string, language: 'EN' | 'FR'): Set<string> => {
      const html = readFileSync(resolve(import.meta.dirname, `../fixtures/eurlex/${file}`), 'utf8');
      const url = `https://eur-lex.europa.eu/legal-content/${language}/TXT/HTML/?uri=CELEX:32022R2554`;
      const document = eurlexAdapter.parseDocument(new DOMParser().parseFromString(html, 'text/html'), { url });
      const references = Object.values(buildRefGraph(document).outgoing).flat();
      const addresses = references.map((reference) => referenceActUrl(reference, document.language));
      return new Set(
        addresses.flatMap((address) => {
          if (address === undefined) return [];
          expect(address).toContain(`/legal-content/${language}/TXT/`);
          return [celexFromUrl(new URL(address)) ?? 'unreadable'];
        }),
      );
    };
    const english = acts('dora-32022r2554-en-standalone.html', 'EN');
    const french = acts('dora-32022r2554-fr-standalone.html', 'FR');
    expect(english.size).toBeGreaterThan(20);
    expect([...french].sort()).toEqual([...english].sort());
    expect(english).not.toContain('unreadable');
  });
});

/** One unit that holds the sentence, and an Article 4 to fall into by mistake. */
function reading(sentence: string, language: string, init: Partial<RegDocument> = {}): [string, string | null][] {
  const text = sentence;
  const own: Article = {
    ...{ id: 'art-9', kind: 'article', number: '9', label: 'Article 9', path: [], paragraphs: [{ text }], text },
  };
  const other: Article = { ...own, id: 'art-4', number: '4', label: 'Article 4', paragraphs: [], text: '' };
  const document = emptyDocument({
    ...{ source: 'cssf', url: 'https://www.cssf.lu/a', language, pageKind: 'legal-text', articles: [other, own] },
    ...init,
  });
  const references = unitReferences({ document, graph: buildRefGraph(document) }, 'art-9');
  return references.map((reference) => [reference.label, reference.externalActUrl ?? reference.targetId]);
}

describe('from a sentence to the link', () => {
  const DORA = { source: 'eurlex', celex: '32022R2554', shortTitle: 'DORA' } as const;

  // What the panel shows: the whole name, and no link to the act that the acronym alone stands for.
  it.each([
    ['Article 48 of the MiFID II Delegated Regulation applies.', 'Article 48 of the MiFID II Delegated Regulation'],
    ['Article 22 of the SFDR RTS applies.', 'Article 22 of the SFDR RTS'],
    ['Article 22 of the SFDR delegated regulation applies.', 'Article 22 of the SFDR delegated regulation'],
    ['Article 5 of the NIS2 Implementing Regulation.', 'Article 5 of the NIS2 Implementing Regulation'],
    ['Article 4 of the DORA RTS.', 'Article 4 of the DORA RTS'],
    ['Article 4 of the DORA Directive.', 'Article 4 of the DORA Directive'],
    ['Article 4 of the DORA regulatory technical standards.', 'Article 4 of the DORA regulatory technical standards'],
    ['Article 4 of the AIFMD Regulation.', 'Article 4 of the AIFMD Regulation'],
    ['Article 4 of the AIFMD Level 2 Regulation.', 'Article 4 of the AIFMD Level 2 Regulation'],
    ['Article 4 of the Solvency II Delegated Regulation.', 'Article 4 of the Solvency II Delegated Regulation'],
    ['Article 4 of the PSD2 RTS.', 'Article 4 of the PSD2 RTS'],
    ['Article 4 of the NIS 2 Law.', 'Article 4 of the NIS 2 Law'],
    ['Article 4 of the GDPR Implementing Law.', 'Article 4 of the GDPR Implementing Law'],
    ['Article 4 of CRR II.', 'Article 4 of CRR II'],
    ['Article 4 CRR III, as amended.', 'Article 4 of CRR III'],
    ['Article 4 of EMIR 3.', 'Article 4 of EMIR 3'],
    ['Article 4 of EMIR Refit.', 'Article 4 of EMIR Refit'],
    ['Article 4 of BRRD II and Article 4 of eIDAS 2.0.', 'Article 4 of BRRD II', 'Article 4 of eIDAS 2.0'],
  ])('%j has no link', (sentence, ...labels) => {
    expect(reading(sentence, 'en')).toEqual(labels.map((label) => [label, null]));
    // Nor a link to Article 4 of the page when it is DORA itself.
    expect(reading(sentence, 'en', DORA)).toEqual(labels.map((label) => [label, null]));
  });

  it.each([
    ['Voir l’article 4 du CRR II.', 'Article 4, CRR II'],
    ['Voir l’article 4 de la directive BRRD II.', 'Article 4 de la directive BRRD II'],
    ['Voir l’article 4 du règlement eIDAS 2.', 'Article 4 du règlement eIDAS 2'],
    ['Voir l’article 4 du règlement EMIR Refit.', 'Article 4 du règlement EMIR Refit'],
    ['Voir l’article 4 du règlement SFDR de niveau 2.', 'Article 4 du règlement SFDR de niveau 2'],
  ])('%j has no link', (sentence, label) => {
    expect(reading(sentence, 'fr')).toEqual([[label, null]]);
  });

  it('keeps the links of the acronyms that a number belongs to, or that name their own kind of act', () => {
    const celex = (sentence: string, language = 'en') =>
      reading(sentence, language).map(([, address]) => address?.replace(/^.*CELEX:/, ''));
    expect(celex('Article 4 of Solvency II, Article 5 of PSD2 and Article 6 GDPR.')).toEqual([
      '32009L0138#art_4',
      '32015L2366#art_5',
      '32016R0679#art_6',
    ]);
    expect(celex('Article 4 of the DORA Regulation or Article 4 of the CRR regulation.')).toEqual([
      '32022R2554#art_4',
      '32013R0575#art_4',
    ]);
    expect(celex('L’article 4 de la DSP2 et l’article 5 du règlement DORA.', 'fr')).toEqual([
      '32015L2366#art_4',
      '32022R2554#art_5',
    ]);
    // The number of the next paragraph is not part of the name.
    expect(celex('See Article 4 of the GDPR\n2. The controller')).toEqual(['32016R0679#art_4']);
  });

  it('still knows that the DORA Regulation is the text being read', () => {
    expect(reading('See Article 4 of DORA.', 'en', DORA)).toEqual([['Article 4', 'art-4']]);
    expect(reading('See Article 4 of the DORA Regulation.', 'en', DORA)).toEqual([['Article 4', 'art-4']]);
  });

  it('gives no link when the numbers of an act are swapped', () => {
    expect(reading('Article 5 of Directive 65/2014/EU.', 'en')).toEqual([['Article 5 of Directive 65/2014/EU', null]]);
    expect(reading('Article 7 of Regulation No 2092/91.', 'en')).toEqual([
      ['Article 7 of Regulation No 2092/91', null],
    ]);
  });
});
