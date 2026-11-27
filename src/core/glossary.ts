/**
 * Glossary term detection: given a piece of text, returns every term from the static glossary that
 * appears in it, with its definition and its position.
 *
 * Matching rules:
 * - Longest match wins: "ICT third-party service provider" beats "ICT".
 * - Acronyms (all upper case, 2-6 letters) are case sensitive: "ICT" matches but "ict" does not.
 * - Full terms are case insensitive: "personal data" matches "Personal Data".
 * - A term is matched only at word boundaries, so "processing" does not match inside "reprocessing".
 * - Aliases (plural, long form, abbreviation) are tried alongside the canonical term.
 * - Apostrophes are interchangeable (', ’ and ʼ), so French elisions match: "l’autorité compétente".
 * - A term is reported at most once per call, at its first occurrence.
 */
import type { OutputLanguage } from '@/ai/provider';
import type { RegDocument } from '@/core/model';

export interface GlossaryEntry {
  id: string;
  term: string;
  aliases?: string[];
  definition: string;
  source: string;
}

export interface GlossaryMatch {
  id: string;
  term: string;
  definition: string;
  source: string;
  start: number;
  end: number;
}

interface LocalizedTerm {
  term: string;
  aliases?: string[];
  definition: string;
}

interface RawEntry {
  id: string;
  en: LocalizedTerm;
  fr: LocalizedTerm;
  de?: LocalizedTerm;
  source: string;
}

function localizedEntry(raw: RawEntry, language: OutputLanguage): LocalizedTerm {
  if (language === 'de') return raw.de ?? raw.en;
  return raw[language];
}

interface IndexEntry {
  id: string;
  term: string;
  definition: string;
  source: string;
  pattern: RegExp;
  length: number;
}

import glossaryJson from '@data/glossary.json';

let cachedData: RawEntry[] | undefined;
let indices: Partial<Record<OutputLanguage, IndexEntry[]>> = {};

function loadData(): RawEntry[] {
  if (cachedData) return cachedData;
  cachedData = (glossaryJson as { entries: RawEntry[] }).entries;
  return cachedData;
}

function buildIndex(language: OutputLanguage): IndexEntry[] {
  if (indices[language]) return indices[language];
  const data = loadData();
  const entries: IndexEntry[] = [];

  for (const raw of data) {
    const localized = localizedEntry(raw, language);
    const allForms = [localized.term, ...(localized.aliases ?? [])];
    for (const form of allForms) {
      const trimmed = form.trim();
      if (!trimmed) continue;
      entries.push({
        id: raw.id,
        term: localized.term,
        definition: localized.definition,
        source: raw.source,
        pattern: termPattern(trimmed),
        length: trimmed.length,
      });
    }
  }

  entries.sort((a, b) => b.length - a.length);
  indices[language] = entries;
  return entries;
}

const ACRONYM = /^[A-Z][A-Z0-9/]{1,7}$/;

/**
 * Apostrophes met in regulatory text: ASCII, typographic (U+2019, what EUR-Lex prints in French) and the
 * modifier letter (U+02BC). Any of them matches any other, before a term and inside it: "l’autorité
 * compétente" and "entreprise d’investissement" match the glossary forms, which are written with "'".
 */
const APOSTROPHES = "'\u2019\u02bc";
const APOSTROPHE = /['\u2019\u02bc]/g;

function termPattern(form: string): RegExp {
  const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(APOSTROPHE, `[${APOSTROPHES}]`);
  const flags = ACRONYM.test(form) ? 'g' : 'gi';
  // Before a term: start, white space, an opening bracket, slash or quote, or an elision (l’, d’, qu’).
  const before = `(?<=^|[\\s(/"\u00ab\u2018\u201c${APOSTROPHES}])`;
  const after = `(?=$|[\\s).,;:!?/"\u00bb\u201d${APOSTROPHES}])`;
  return new RegExp(`${before}${escaped}${after}`, flags);
}

/**
 * Finds glossary terms in a text. Returns one match per distinct term id, at the first occurrence,
 * longest match first.
 */
export function findGlossaryTerms(text: string, language: OutputLanguage): GlossaryMatch[] {
  const index = buildIndex(language);
  const matches: GlossaryMatch[] = [];
  const seen = new Set<string>();
  const occupied: [number, number][] = [];

  for (const entry of index) {
    if (seen.has(entry.id)) continue;
    entry.pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = entry.pattern.exec(text)) !== null) {
      const start = match.index;
      const end = start + match[0].length;
      if (overlaps(occupied, start, end)) continue;
      matches.push({
        id: entry.id,
        term: entry.term,
        definition: entry.definition,
        source: entry.source,
        start,
        end,
      });
      seen.add(entry.id);
      occupied.push([start, end]);
      break;
    }
  }

  return matches.sort((a, b) => a.start - b.start);
}

function overlaps(ranges: readonly [number, number][], start: number, end: number): boolean {
  return ranges.some(([a, b]) => start < b && end > a);
}

/**
 * Glossary language for a document language ("fr", "fr-LU", "de"...): French and German texts use their
 * own forms, anything else the English ones. The glossary has no German entries yet, so German falls
 * back to the English forms entry by entry.
 */
export function glossaryLanguage(documentLanguage: string): OutputLanguage {
  const language = documentLanguage.toLowerCase();
  if (language.startsWith('de')) return 'de';
  if (language.startsWith('fr')) return 'fr';
  return 'en';
}

/**
 * Glossary terms found in each unit of a document, keyed by unit id, in order of first occurrence and in
 * the glossary language of the document: what the export writes in its key terms column. Every unit has
 * an entry, empty when no term was found. Recitals and annexes are not units, so they are not scanned.
 */
export function keyTermsByUnit(
  document: Pick<RegDocument, 'articles' | 'language'>,
  language: OutputLanguage = glossaryLanguage(document.language),
): Record<string, string[]> {
  const terms: Record<string, string[]> = {};
  for (const unit of document.articles) {
    terms[unit.id] = findGlossaryTerms(unit.text, language).map((match) => match.term);
  }
  return terms;
}

/** All entries for a language, for the options page glossary browser. */
export function allGlossaryEntries(language: OutputLanguage): GlossaryEntry[] {
  const data = loadData();
  return data.map((raw) => {
    const localized = localizedEntry(raw, language);
    return {
      id: raw.id,
      term: localized.term,
      aliases: localized.aliases,
      definition: localized.definition,
      source: raw.source,
    };
  });
}

/** One entry by id and language, for the tooltip. */
export function getGlossaryEntry(id: string, language: OutputLanguage): GlossaryEntry | undefined {
  const data = loadData();
  const raw = data.find((entry) => entry.id === id);
  if (!raw) return undefined;
  const localized = localizedEntry(raw, language);
  return {
    id: raw.id,
    term: localized.term,
    aliases: localized.aliases,
    definition: localized.definition,
    source: raw.source,
  };
}

/** Resets the cache, for tests. */
export function resetGlossaryCache(): void {
  cachedData = undefined;
  indices = {};
}
