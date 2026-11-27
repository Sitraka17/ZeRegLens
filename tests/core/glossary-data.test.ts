/**
 * Data checks for data/glossary.json (audit findings #5, #16 and #77).
 *
 * Conventions checked here:
 * - Every definition ends with its citation in its own language, for example "(DORA, Art. 3(8))." in
 *   English and "(DORA, art. 3, point 8)." in French. Entries that describe an act start with that act
 *   instead ("Regulation (EU) 2022/2554 on ...").
 * - The English citation is the `source` field, optionally preceded by a marker that says the text is
 *   not a quotation: "summary of" (French "d'après"), "see" ("voir") for a general term, "established
 *   by" ("instituée par") for an authority. A citation without a marker means a word for word quote.
 * - Word for word quotes of DORA Art. 3, GDPR Art. 4 and NIS 2 Art. 6 are compared with the real
 *   EUR-Lex fixtures (DORA in English and French, GDPR and NIS 2 in English).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import glossaryJson from '@data/glossary.json';

interface Localized {
  term: string;
  aliases?: string[];
  definition: string;
}

interface Entry {
  id: string;
  en: Localized;
  fr: Localized;
  de?: Localized;
  source: string;
}

type Lang = 'en' | 'fr';

/** U+2014, built from its code so that this file never contains the character itself. */
const EM_DASH = String.fromCharCode(0x2014);

const glossary = glossaryJson as unknown as Record<string, unknown> & { entries: Entry[] };
const ENTRIES = glossary.entries;
const FIXTURES = resolve(__dirname, '../fixtures/eurlex');

/** Markers that flag a definition as something other than a word for word quote, EN prefix to FR pattern. */
const MARKERS: { en: string; fr: RegExp }[] = [
  { en: 'summary of ', fr: /^d[’']après / },
  { en: 'see ', fr: /^voir / },
  { en: 'established by ', fr: /^(institué|instituée|établi|établie) par / },
];

/** Entries allowed to summarise a definition point instead of quoting it, with the reason. */
const SUMMARIES_OF_DEFINITIONS: Record<string, string> = {
  'data-subject': 'GDPR Art. 4(1) defines the data subject inside the definition of personal data',
  'management-body': 'DORA Art. 3(30) only lists the sectoral acts that define the management body',
};

/** Acts that DORA and NIS 2 definitions refer to, keyed by their number, with the short name used in sources. */
const REFERRED_ACTS: Record<string, string> = {
  '2022/2555': 'NIS 2',
  '2019/881': 'Regulation (EU) 2019/881',
};

/** A definition that is only a reference, such as "‘cyber threat’ as defined in Article 2, point (8), of Regulation (EU) 2019/881". */
const REFERRAL_EN =
  /^[^;]*? as defined in Article (\d+), point \(?(\d+)\)?, of (?:Directive|Regulation) \(EU\) (\d{4}\/\d+)$/;
const REFERRAL_FR =
  /^[^;]*? au sens de l[’']article \d+, point \d+\), (?:de la directive|du règlement) \(UE\) \d{4}\/\d+$/;

interface QuotedAct {
  /** Matches one citation of a source, capturing the point number. */
  citation: RegExp;
  article: number;
  files: Partial<Record<Lang, string>>;
}

const QUOTED_ACTS: QuotedAct[] = [
  {
    citation: /^DORA, Art\. 3\((\d+)\)$/,
    article: 3,
    files: { en: 'dora-32022r2554-en-standalone.html', fr: 'dora-32022r2554-fr-standalone.html' },
  },
  { citation: /^GDPR, Art\. 4\((\d+)\)$/, article: 4, files: { en: 'gdpr-32016r0679-en-standalone.html' } },
  { citation: /^NIS 2, Art\. 6\((\d+)\)$/, article: 6, files: { en: 'nis2-32022l2555-en-standalone.html' } },
];

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function collapse(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Collapses white space and unifies apostrophes and single quotes, for comparisons. */
function normalize(text: string): string {
  return collapse(text.replace(/[’‘']/g, "'"));
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** Splits "Body text (citation)." into its body and the content of the final parenthesis. */
function splitCitation(definition: string): { body: string; group: string } | null {
  if (!definition.endsWith(').')) return null;
  let depth = 0;
  for (let i = definition.length - 2; i >= 0; i--) {
    const char = definition[i];
    if (char === ')') depth++;
    else if (char === '(') {
      depth--;
      if (depth === 0) return { body: definition.slice(0, i).trimEnd(), group: definition.slice(i + 1, -2) };
    }
  }
  return null;
}

function markerOf(group: string): string {
  return MARKERS.find((marker) => group.startsWith(marker.en))?.en ?? '';
}

function isArticleSource(source: string): boolean {
  return /\bArt\.\s*\d|\bpara\.\s*\d/.test(source);
}

function numbersIn(text: string): string[] {
  return text.match(/\d+/g) ?? [];
}

function containsNumber(text: string, value: string): boolean {
  return new RegExp(`(?<!\\d)${value}(?!\\d)`).test(text);
}

function forms(localized: Localized): string[] {
  return [localized.term, ...(localized.aliases ?? [])].map((form) => normalize(form).toLowerCase());
}

const parsedFixtures = new Map<string, Map<string, string>>();

/** Numbered points of one article of a fixture: label ("8") to the whole text of the point. */
function definitionPoints(file: string, article: number): Map<string, string> {
  const key = `${file}#${article}`;
  const cached = parsedFixtures.get(key);
  if (cached) return cached;
  const html = readFileSync(resolve(FIXTURES, file), 'utf8');
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.getElementById(`art_${article}`);
  if (!root) throw new Error(`art_${article} not found in ${file}`);
  const points = new Map<string, string>();
  for (const table of Array.from(root.querySelectorAll('table'))) {
    const outer = table.parentElement?.closest('table');
    if (outer && root.contains(outer)) continue;
    const rows = Array.from(table.children).flatMap((child) =>
      child.tagName === 'TR' ? [child] : Array.from(child.children).filter((row) => row.tagName === 'TR'),
    );
    for (const row of rows) {
      const cells = Array.from(row.children).filter((cell) => cell.tagName === 'TD');
      if (cells.length < 2) continue;
      const label = collapse(cells[0]!.textContent).replace(/[()]/g, '');
      points.set(label, collapse(cells[1]!.textContent));
    }
  }
  parsedFixtures.set(key, points);
  return points;
}

/** The defining part of a point: what follows "means" (EN) or the separator after the term (FR). */
function definitionBody(point: string, lang: Lang): string {
  let body: string;
  if (lang === 'en') {
    const match = / means:? /.exec(point);
    if (!match) throw new Error(`no "means" in: ${point.slice(0, 80)}`);
    body = point.slice(match.index + match[0].length);
  } else {
    const close = point.indexOf('»');
    const match = /[,:] /.exec(point.slice(close));
    if (close < 0 || !match) throw new Error(`no separator in: ${point.slice(0, 80)}`);
    body = point.slice(close + match.index + 2);
  }
  return body.replace(/[;.]$/, '');
}

/** Terms quoted in a point (‘…’ in English, «…» in French), without a trailing abbreviation such as "(TLPT)". */
function quotedTerms(point: string, lang: Lang): string[] {
  const pattern = lang === 'en' ? /‘([^’]+)’/g : /«([^»]+)»/g;
  return Array.from(point.matchAll(pattern), (match) =>
    normalize(match[1]!)
      .replace(/\s*\([A-Z]+\)$/, '')
      .toLowerCase(),
  );
}

// ---------------------------------------------------------------------------------------------
// Shape and wording
// ---------------------------------------------------------------------------------------------

describe('glossary data: shape', () => {
  it('has unique ids', () => {
    const ids = ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThan(50);
  });

  it('does not point to a missing JSON schema', () => {
    const schema = glossary.$schema;
    if (typeof schema === 'string') expect(existsSync(resolve(__dirname, '../../data', schema))).toBe(true);
  });

  it('gives every entry a non-empty term and definition in English and French', () => {
    for (const entry of ENTRIES) {
      for (const lang of ['en', 'fr'] as const) {
        expect(entry[lang].term.trim(), `${entry.id} ${lang} term`).not.toBe('');
        expect(entry[lang].definition.trim(), `${entry.id} ${lang} definition`).not.toBe('');
        for (const alias of entry[lang].aliases ?? []) expect(alias.trim(), `${entry.id} ${lang} alias`).not.toBe('');
      }
    }
  });

  it('gives every entry a source that contains a number', () => {
    const vague = ENTRIES.filter((entry) => !/\d/.test(entry.source)).map((entry) => `${entry.id}: ${entry.source}`);
    expect(vague).toEqual([]);
  });

  it('never cites a recital and never uses the em dash', () => {
    for (const entry of ENTRIES) {
      const text = JSON.stringify(entry);
      expect(text, entry.id).not.toMatch(/recital|considérant/i);
      expect(text, entry.id).not.toContain(EM_DASH);
    }
  });
});

describe('glossary data: citations', () => {
  it('ends every English definition with its source, or starts it with the act it describes', () => {
    const wrong: string[] = [];
    for (const { id, en, source } of ENTRIES) {
      if (en.definition.startsWith(`${source} `)) continue;
      const group = splitCitation(en.definition)?.group;
      if (group === undefined || group !== markerOf(group) + source) wrong.push(`${id}: ${en.definition.slice(-80)}`);
    }
    expect(wrong).toEqual([]);
  });

  it('ends every French definition with a citation carrying the same numbers and marker as the English one', () => {
    const wrong: string[] = [];
    for (const { id, en, fr, source } of ENTRIES) {
      if (en.definition.startsWith(`${source} `)) {
        const missing = numbersIn(source).filter((value) => !containsNumber(fr.definition, value));
        if (missing.length > 0) wrong.push(`${id}: French text lacks ${missing.join(', ')}`);
        continue;
      }
      const enSplit = splitCitation(en.definition);
      const frSplit = splitCitation(fr.definition);
      if (!enSplit || !frSplit) {
        wrong.push(`${id}: no final citation in French`);
        continue;
      }
      const missing = numbersIn(source).filter((value) => !containsNumber(frSplit.group, value));
      if (missing.length > 0) wrong.push(`${id}: French citation "${frSplit.group}" lacks ${missing.join(', ')}`);
      const enMarker = markerOf(enSplit.group);
      for (const marker of MARKERS) {
        if (marker.fr.test(frSplit.group) !== (marker.en === enMarker)) {
          wrong.push(`${id}: marker mismatch between "${enSplit.group}" and "${frSplit.group}"`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  it('keeps French definitions with an article source at least 80% as long as the English ones', () => {
    const short = ENTRIES.filter((entry) => isArticleSource(entry.source))
      .map((entry) => ({ id: entry.id, ratio: entry.fr.definition.length / entry.en.definition.length }))
      .filter(({ ratio }) => ratio < 0.8)
      .map(({ id, ratio }) => `${id}: ${ratio.toFixed(2)}`);
    expect(short).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// Word for word quotes, checked against the EUR-Lex fixtures
// ---------------------------------------------------------------------------------------------

describe('glossary data: quotes of definition articles', () => {
  it('quotes DORA Art. 3, GDPR Art. 4 and NIS 2 Art. 6 word for word', () => {
    const problems: string[] = [];
    let quotesChecked = 0;
    let referralsChecked = 0;

    for (const entry of ENTRIES) {
      const citations = entry.source.split('; ');
      const marker = markerOf(splitCitation(entry.en.definition)?.group ?? '');
      for (const citation of citations) {
        for (const act of QUOTED_ACTS) {
          const match = act.citation.exec(citation);
          if (!match) continue;
          const label = match[1]!;
          for (const lang of ['en', 'fr'] as const) {
            const file = act.files[lang];
            if (!file) continue;
            const point = definitionPoints(file, act.article).get(label);
            if (!point) {
              problems.push(`${entry.id}: ${citation} does not exist in ${file}`);
              continue;
            }
            // The cited point must define this term (or one of its aliases).
            const terms = quotedTerms(point, lang);
            if (!forms(entry[lang]).some((form) => terms.includes(form))) {
              problems.push(
                `${entry.id}: ${citation} defines ${terms.join(' / ')}, not "${entry[lang].term}" (${lang})`,
              );
            }
            if (marker === 'summary of ') {
              if (!(entry.id in SUMMARIES_OF_DEFINITIONS)) {
                problems.push(`${entry.id}: summarises ${citation}, quote it word for word instead`);
              }
              continue;
            }
            const official = definitionBody(point, lang);
            // A point that only refers to the definition of another act: the source must cite that act too.
            if (lang === 'en') {
              const referral = REFERRAL_EN.exec(official);
              if (referral) {
                const short = REFERRED_ACTS[referral[3]!];
                const expected = `${short ?? referral[3]}, Art. ${referral[1]}(${referral[2]})`;
                if (!short || !citations.includes(expected)) {
                  problems.push(`${entry.id}: ${citation} only refers to another act, cite "${expected}" as well`);
                }
                referralsChecked++;
                continue;
              }
            } else if (REFERRAL_FR.test(official)) {
              continue;
            }
            const quoted = splitCitation(entry[lang].definition)?.body ?? entry[lang].definition;
            if (lowerFirst(normalize(quoted)) !== lowerFirst(normalize(official))) {
              problems.push(
                `${entry.id} (${lang}): not the text of ${citation}\n  glossary: ${quoted}\n  official: ${official}`,
              );
            }
            quotesChecked++;
          }
        }
      }
    }

    expect(problems).toEqual([]);
    // Guards against the test passing because nothing was matched.
    expect(quotesChecked).toBeGreaterThanOrEqual(30);
    expect(referralsChecked).toBeGreaterThanOrEqual(4);
  });

  it('does not cite a DORA article for the ICT abbreviation as if DORA defined it', () => {
    const ict = ENTRIES.find((entry) => entry.id === 'ict')!;
    expect(ict.source).not.toMatch(/Art\. 3\(/);
    expect(ict.en.definition).toMatch(/without defining it/);
    expect(ict.fr.definition).toMatch(/sans la définir/);
  });

  it('cites the ESA founding regulations for the ESAs, not DORA', () => {
    const esas = ENTRIES.find((entry) => entry.id === 'esas')!;
    expect(esas.source).toContain('1093/2010');
    expect(esas.source).not.toContain('DORA');
  });
});
