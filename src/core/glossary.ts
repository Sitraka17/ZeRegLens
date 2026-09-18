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
 * - A term is reported at most once per call, at its first occurrence.
 */
import type { OutputLanguage } from '@/ai/provider';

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

function termPattern(form: string): RegExp {
  const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const flags = ACRONYM.test(form) ? 'g' : 'gi';
  return new RegExp(`(?<=^|[\\s(/"'«‘“])${escaped}(?=$|[\\s).,;:!?/"'»’”])`, flags);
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
