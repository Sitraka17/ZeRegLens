/**
 * Structured export of a parsed document: CSV for Excel, TSV for the clipboard, Markdown and JSON.
 *
 * The CSV is pasted into controls matrices by compliance officers and auditors, so the encoders are
 * strict: RFC 4180 quoting, OWASP formula neutralisation, UTF-8 BOM. Everything here is pure and
 * synchronous (no DOM, no browser API, no clock): the caller passes the export date in.
 * The source stays ASCII: accents and typographic characters are written as \u escapes.
 */
import type { Article, OutlineNode, RefGraph, RefKind, Reference, RegDocument } from '@/core/model';

export type ExportLocale = 'en' | 'fr' | 'de';

export interface ExportInput {
  document: RegDocument;
  /** Unit ids to export, in any order; omitted or empty means the whole document. Output is always in document order. */
  unitIds?: string[];
  /** Summary bullets per unit id (may be missing for most units). */
  summaries?: Record<string, string[]>;
  /** Key terms per unit id. */
  keyTerms?: Record<string, string[]>;
  /** Citation graph: outgoing references per unit id. */
  graph?: RefGraph;
  /** Language of the column headers and of the Markdown labels. The content stays in the language of the document. */
  locale: ExportLocale;
}

export interface ExportRow {
  document: string;
  article: string;
  title: string;
  summary: string;
  keyTerms: string;
  references: string;
  anchorUrl: string;
}

/** What a row needs from a unit. `Annex` already has this shape, so annexes can become rows later. */
export type ExportableUnit = Pick<Article, 'id' | 'label' | 'title' | 'anchor'>;

export interface ExportReference {
  /** Human readable: "Article 5(2)", "Annex I", "Article 4(1) of Regulation (EU) No 575/2013". */
  label: string;
  scope: 'internal' | 'external';
  /** Id of the cited unit, annex or outline node; null for external references. */
  targetId: string | null;
  /** The other act, as printed; null for internal references. */
  externalAct: string | null;
}

export interface CsvOptions {
  /** Default: `;` for fr (a French Excel splits on semicolons), `,` for en. */
  separator?: ',' | ';';
  /** UTF-8 byte order mark, on by default: without it Excel reads the file as ANSI and breaks accents. */
  bom?: boolean;
}

export interface ReportOptions {
  /** Export date, printed as given (ISO 8601 advised). Passed in so that the output stays deterministic. */
  exportedAt?: string;
  /** Adds the full text of each unit. Default false. */
  includeText?: boolean;
}

export interface ExportJsonUnit {
  id: string;
  label: string;
  title: string | null;
  number: string;
  summary: string[];
  keyTerms: string[];
  references: ExportReference[];
  anchorUrl: string;
  text?: string;
}

export interface ExportJson {
  schemaVersion: number;
  exportedAt?: string;
  document: {
    id: string;
    title: string;
    shortTitle: string | null;
    url: string;
    language: string;
    celex: string | null;
  };
  units: ExportJsonUnit[];
}

/** Version of the JSON export format. It evolves on its own, not with the internal model. */
export const EXPORT_SCHEMA_VERSION = 1;

const BOM = '\uFEFF';
const CRLF = '\r\n';
/** Summary bullets never start with a hyphen: Excel would read the cell as a formula. */
const BULLET = '\u2022';
/** Words of the title kept in a Text Fragment URL. */
const FRAGMENT_TITLE_WORDS = 5;
const FILE_SLUG_LENGTH = 48;

const COLUMNS = [
  'document',
  'article',
  'title',
  'summary',
  'keyTerms',
  'references',
  'anchorUrl',
] as const satisfies readonly (keyof ExportRow)[];

const HEADERS: Record<ExportLocale, ExportRow> = {
  en: {
    document: 'document',
    article: 'article',
    title: 'title',
    summary: 'summary',
    keyTerms: 'key_terms',
    references: 'references',
    anchorUrl: 'anchor_url',
  },
  fr: {
    document: 'document',
    article: 'article',
    title: 'titre',
    summary: 'r\u00e9sum\u00e9',
    keyTerms: 'termes cl\u00e9s',
    references: 'renvois',
    anchorUrl: 'url_ancre',
  },
  de: {
    document: 'Dokument',
    article: 'Artikel',
    title: 'Titel',
    summary: 'Zusammenfassung',
    keyTerms: 'Schl\u00fcsselbegriffe',
    references: 'Querverweise',
    anchorUrl: 'Anker_URL',
  },
};

export function columnHeaders(locale: ExportLocale): string[] {
  return COLUMNS.map((column) => HEADERS[locale][column]);
}

// ---------------------------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------------------------

/** Units to export, always in document order. Unknown ids are ignored, duplicates count once. */
export function selectUnits(input: Pick<ExportInput, 'document' | 'unitIds'>): Article[] {
  const { document, unitIds } = input;
  if (!unitIds || unitIds.length === 0) return document.articles;
  const wanted = new Set(unitIds);
  return document.articles.filter((unit) => wanted.has(unit.id));
}

export function buildRows(input: ExportInput): ExportRow[] {
  const targets = indexTargets(input.document);
  return selectUnits(input).map((unit) => buildRow(input, unit, targets));
}

/** Takes any labelled item, not only an Article: v1 exports units, annexes and recitals can follow. */
function buildRow(input: ExportInput, unit: ExportableUnit, targets: Map<string, Target>): ExportRow {
  return {
    document: documentName(input.document),
    article: clean(unit.label),
    title: clean(unit.title ?? ''),
    summary: summaryBullets(input, unit.id)
      .map((bullet) => `${BULLET} ${bullet}`)
      .join('\n'),
    keyTerms: unitKeyTerms(input, unit.id).join('; '),
    references: collectReferences(input.document, input.graph, unit.id, targets)
      .map((reference) => reference.label)
      .join('; '),
    anchorUrl: anchorUrl(input.document, unit),
  };
}

function documentName(document: RegDocument): string {
  const name = clean(document.shortTitle ?? '') || clean(document.title);
  const celex = clean(document.celex ?? '');
  if (name && celex) return `${name} (${celex})`;
  return name || celex || document.url;
}

/** One line per bullet, without the list marker the model may have produced. */
function summaryBullets(input: ExportInput, unitId: string): string[] {
  return (input.summaries?.[unitId] ?? [])
    .map((bullet) => clean(bullet).replace(/^[-*\u2022\u00b7\u2013\u2014]\s+/, ''))
    .filter((bullet) => bullet !== '');
}

function unitKeyTerms(input: ExportInput, unitId: string): string[] {
  const terms = (input.keyTerms?.[unitId] ?? []).map(clean).filter((term) => term !== '');
  return [...new Set(terms)];
}

/** Collapses every run of white space (NBSP, zero width space and line breaks included) and trims. */
function clean(value: string): string {
  return value.replace(/[\s\u200b]+/g, ' ').trim();
}

// ---------------------------------------------------------------------------------------------
// References
// ---------------------------------------------------------------------------------------------

interface Target {
  /** Label to print, absent when the document gives none (the reference then describes itself). */
  label?: string;
  /** Position in the document: recitals, then divisions and units interleaved, then annexes. */
  rank: number;
}

/** Words used when the document itself gives no label: recital targets and references to other acts. */
const REF_WORDS: Record<ExportLocale, Partial<Record<RefKind, string>>> = {
  en: { annex: 'Annex', chapter: 'Chapter', section: 'Section', title: 'Title', recital: 'Recital' },
  fr: { annex: 'Annexe', chapter: 'Chapitre', section: 'Section', title: 'Titre', recital: 'Consid\u00e9rant' },
  de: { annex: 'Anhang', chapter: 'Kapitel', section: 'Abschnitt', title: 'Titel', recital: 'Erw\u00e4gungsgrund' },
};

/** Contracted "de" in front of the act names met in EU and Luxembourg texts ("du r\u00e8glement", "de la directive"). */
const FRENCH_OF = new Map<string, string>([
  ['r\u00e8glement', 'du '],
  ['trait\u00e9', 'du '],
  ['code', 'du '],
  ['protocole', 'du '],
  ['statut', 'du '],
  ['directive', 'de la '],
  ['d\u00e9cision', 'de la '],
  ['d\u00e9cision-cadre', 'de la '],
  ['recommandation', 'de la '],
  ['convention', 'de la '],
  ['loi', 'de la '],
  ['circulaire', 'de la '],
  ['charte', 'de la '],
  ['accord', "de l'"],
  ['acte', "de l'"],
  ['ordonnance', "de l'"],
  ['arr\u00eat\u00e9', "de l'"],
  ['orientations', 'des '],
  ['lignes', 'des '],
  ['normes', 'des '],
  ['statuts', 'des '],
]);

/**
 * References of a unit as the export prints them: internal resolved references first, deduplicated
 * and in document order, then references to other acts, grouped by act.
 * A unit citing one of its own paragraphs is not a cross-reference: self-references are left out.
 */
export function unitReferences(input: Pick<ExportInput, 'document' | 'graph'>, unitId: string): ExportReference[] {
  return collectReferences(input.document, input.graph, unitId, indexTargets(input.document));
}

function collectReferences(
  document: RegDocument,
  graph: RefGraph | undefined,
  unitId: string,
  targets: Map<string, Target>,
): ExportReference[] {
  const language = documentLanguage(document);
  const internal = new Map<string, { reference: ExportReference; rank: number; ref: Reference }>();
  const external = new Map<string, { reference: ExportReference; act: number; ref: Reference }>();
  const acts = new Map<string, number>();

  for (const ref of graph?.outgoing[unitId] ?? []) {
    if (ref.scope === 'external') {
      const act = clean(ref.externalAct ?? '');
      const label = externalLabel(ref, act, language);
      if (external.has(label)) continue;
      if (!acts.has(act)) acts.set(act, acts.size);
      const reference: ExportReference = { label, scope: 'external', targetId: null, externalAct: act || null };
      external.set(label, { reference, act: acts.get(act) ?? 0, ref });
    } else if (ref.targetId !== undefined && ref.targetId !== unitId) {
      const target = targets.get(ref.targetId);
      const label =
        target?.label === undefined ? describeByFields(ref, language) : target.label + subdivision(ref, language);
      if (internal.has(label)) continue;
      const reference: ExportReference = { label, scope: 'internal', targetId: ref.targetId, externalAct: null };
      internal.set(label, { reference, rank: target?.rank ?? Number.MAX_SAFE_INTEGER, ref });
    }
  }

  const sortedInternal = [...internal.values()].sort((a, b) => a.rank - b.rank || compareSubdivision(a.ref, b.ref));
  const sortedExternal = [...external.values()].sort(
    (a, b) =>
      a.act - b.act ||
      compareNatural(a.ref.article ?? a.ref.number, b.ref.article ?? b.ref.number) ||
      compareSubdivision(a.ref, b.ref),
  );
  return [...sortedInternal, ...sortedExternal].map((entry) => entry.reference);
}

/** Labels and document order of everything a reference can point at. */
function indexTargets(document: RegDocument): Map<string, Target> {
  const targets = new Map<string, Target>();
  const language = documentLanguage(document);
  const recitalWord = language === undefined ? undefined : REF_WORDS[language].recital;

  document.recitals.forEach((recital, index) => {
    targets.set(recital.id, {
      label: recitalWord === undefined ? undefined : `${recitalWord} ${recital.number}`,
      rank: index,
    });
  });

  // A division sorts just before its first unit, outer divisions first: `stride` leaves room for them.
  const nodes = flattenOutline(document.outline);
  const stride = nodes.length + 1;
  const bodyStart = document.recitals.length;
  const unitIndex = new Map<string, number>();
  document.articles.forEach((unit, index) => {
    unitIndex.set(unit.id, index);
    targets.set(unit.id, { label: clean(unit.label) || undefined, rank: bodyStart + index * stride + nodes.length });
  });
  nodes.forEach((node, order) => {
    const first = firstUnitIndex(node, unitIndex) ?? document.articles.length;
    targets.set(node.id, { label: tidyLabel(node.label) || undefined, rank: bodyStart + first * stride + order });
  });

  const annexStart = bodyStart + (document.articles.length + 1) * stride;
  document.annexes.forEach((annex, index) => {
    targets.set(annex.id, { label: tidyLabel(annex.label) || undefined, rank: annexStart + index });
  });
  return targets;
}

function flattenOutline(nodes: OutlineNode[]): OutlineNode[] {
  return nodes.flatMap((node) => [node, ...flattenOutline(node.children)]);
}

function firstUnitIndex(node: OutlineNode, unitIndex: Map<string, number>): number | undefined {
  const own = node.articleIds.map((id) => unitIndex.get(id));
  const nested = node.children.map((child) => firstUnitIndex(child, unitIndex));
  const known = [...own, ...nested].filter((index) => index !== undefined);
  return known.length === 0 ? undefined : Math.min(...known);
}

/** "ANNEX I" reads better as "Annex I" in a sentence-like cell. Only `WORD` and `WORD number` labels are touched. */
function tidyLabel(label: string): string {
  return clean(label).replace(
    /^(\p{Lu})(\p{Lu}+)((?: (?:[IVXLCDM]+|\d\S*))?)$/u,
    (_match, first: string, rest: string, number: string) => first + rest.toLowerCase() + number,
  );
}

/** Reference detection only knows English and French; any other language falls back to the printed text. */
function documentLanguage(document: RegDocument): ExportLocale | undefined {
  const language = document.language.slice(0, 2).toLowerCase();
  if (language === 'en' || language === 'fr' || language === 'de') return language;
  return undefined;
}

/** Description built from the parsed fields, for targets the document cannot label (other acts, mostly). */
function describeByFields(ref: Reference, language: ExportLocale | undefined): string {
  if (language === undefined) return clean(ref.raw);
  if (ref.article !== undefined) return `Article ${ref.article}${subdivision(ref, language)}`;
  const word = REF_WORDS[language][ref.kind];
  return word !== undefined && ref.number !== undefined ? `${word} ${ref.number}` : clean(ref.raw);
}

/** Compact citation style: "(2)", "(2)(a)". A point alone is spelled out so it cannot be read as a paragraph. */
function subdivision(ref: Reference, language: ExportLocale | undefined): string {
  const paragraph = ref.paragraph === undefined ? '' : `(${ref.paragraph})`;
  if (ref.point === undefined) return paragraph;
  if (paragraph) return `${paragraph}(${ref.point})`;
  return language === 'fr' ? `, point ${ref.point})` : `, point (${ref.point})`;
}

function externalLabel(ref: Reference, act: string, language: ExportLocale | undefined): string {
  const base = describeByFields(ref, language);
  // Without its act an external reference would read as an article of the current document.
  if (!act)
    return `${base} (${language === 'fr' ? 'autre acte' : language === 'de' ? 'anderer Rechtsakt' : 'other act'})`;
  if (base.includes(act)) return base;
  if (language === 'de') return `${base} der ${act}`;
  if (language === 'en') return `${base} of ${act}`;
  if (language === 'fr') {
    if (/^(?:du |de |des |d')/i.test(act)) return `${base} ${act}`;
    const firstWord = /^[\p{L}-]+/u.exec(act)?.[0].toLowerCase() ?? '';
    const of = FRENCH_OF.get(firstWord);
    if (of !== undefined) return `${base} ${of}${act}`;
  }
  // Unknown gender or language: a comma is always grammatical.
  return `${base}, ${act}`;
}

function compareSubdivision(a: Reference, b: Reference): number {
  return compareNatural(a.paragraph, b.paragraph) || compareNatural(a.point, b.point);
}

/** "2" < "2a" < "10"; an absent value (the whole article) comes first. */
function compareNatural(a: string | undefined, b: string | undefined): number {
  if (a === b) return 0;
  if (a === undefined) return -1;
  if (b === undefined) return 1;
  const numberA = Number.parseInt(a, 10);
  const numberB = Number.parseInt(b, 10);
  if (Number.isNaN(numberA) !== Number.isNaN(numberB)) return Number.isNaN(numberA) ? 1 : -1;
  if (!Number.isNaN(numberA) && numberA !== numberB) return numberA - numberB;
  return a < b ? -1 : 1;
}

// ---------------------------------------------------------------------------------------------
// Anchor URL and file name
// ---------------------------------------------------------------------------------------------

/**
 * Deep link to a unit that works without the extension: the native anchor of the page when there is
 * one, otherwise a Text Fragment (`#:~:text=start,end`) from the label to the first words of the title.
 * The `start,end` form is used because label and title usually sit in two blocks, or are separated by
 * punctuation that differs from site to site; a single term cannot match across either.
 */
export function anchorUrl(document: RegDocument, unit: Pick<ExportableUnit, 'label' | 'title' | 'anchor'>): string {
  const base = document.url.split('#')[0] ?? '';
  if (unit.anchor) return `${base}#${encodeFragment(unit.anchor)}`;
  const start = clean(unit.label);
  const end = clean(unit.title ?? '')
    .split(' ')
    .slice(0, FRAGMENT_TITLE_WORDS)
    .join(' ')
    // The end term must stop on a word boundary to match.
    .replace(/[\s,;:.!?]+$/, '');
  if (start && end) return `${base}#:~:text=${encodeFragment(start)},${encodeFragment(end)}`;
  const only = start || end;
  return only ? `${base}#:~:text=${encodeFragment(only)}` : base;
}

/**
 * encodeURIComponent already escapes "," and "&", which separate the terms and the directives.
 * It leaves "-" alone, which marks `prefix-` and `-suffix` in a text directive, and parentheses,
 * which would end a Markdown link early. Lone surrogates are dropped: they make it throw.
 */
function encodeFragment(value: string): string {
  return encodeURIComponent(value.replace(/\p{Cs}/gu, ''))
    .replace(/-/g, '%2D')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
}

/** Safe ASCII file name: "zereglens-dora-32022R2554.csv". */
export function exportFileName(document: RegDocument, extension: 'csv' | 'md' | 'json'): string {
  const name = slug(clean(document.shortTitle ?? '') || document.title);
  const celex = (document.celex ?? '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const parts = ['zereglens', name, celex].filter((part) => part !== '');
  if (parts.length === 1) parts.push('export');
  return `${parts.join('-')}.${extension}`;
}

function slug(value: string): string {
  const ascii = value
    .replace(/[\u0153\u0152]/g, 'oe')
    .replace(/[\u00e6\u00c6]/g, 'ae')
    .replace(/\u00df/g, 'ss')
    // NFKD splits accented letters into a base letter and combining marks, which are then dropped.
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (ascii.length <= FILE_SLUG_LENGTH) return ascii;
  const cut = ascii.slice(0, FILE_SLUG_LENGTH);
  const lastHyphen = cut.lastIndexOf('-');
  return (lastHyphen > 0 ? cut.slice(0, lastHyphen) : cut).replace(/-+$/, '');
}

// ---------------------------------------------------------------------------------------------
// CSV and TSV
// ---------------------------------------------------------------------------------------------

/**
 * OWASP CSV injection: a cell that starts with = + - @ TAB or CR is run as a formula by Excel,
 * LibreOffice and Google Sheets. A leading single quote turns it back into text.
 * Stricter than the OWASP list on two points: leading white space is skipped (some importers trim it)
 * and the full width forms of the four signs count too (East Asian Excel normalises them).
 */
export function neutralizeFormula(cell: string): string {
  return /^[\t\r]|^\s*[=+\-@\uff1d\uff0b\uff0d\uff20]/.test(cell) ? `'${cell}` : cell;
}

function table(input: ExportInput): string[][] {
  const rows = buildRows(input).map((row) => COLUMNS.map((column) => row[column]));
  return [columnHeaders(input.locale), ...rows];
}

/**
 * RFC 4180 with CRLF records. Line breaks inside a cell stay LF, which is what Excel itself writes for
 * Alt+Enter. No `sep=` first line: Excel then ignores the BOM and garbles accents.
 */
export function toCsv(input: ExportInput, options: CsvOptions = {}): string {
  const separator = options.separator ?? (input.locale === 'fr' ? ';' : ',');
  const records = table(input).map((cells) => cells.map(csvCell).join(separator) + CRLF);
  return (options.bom === false ? '' : BOM) + records.join('');
}

/** Both separators trigger the quotes, whichever is in use: the file survives a re-import with the other one. */
function csvCell(value: string): string {
  const cell = neutralizeFormula(value);
  return /[",;\t\r\n]|^\s|\s$/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

/**
 * Clipboard format for a paste into Excel, Sheets or Calc. No BOM (it would land in the first cell).
 * Rows end with LF, without a final one: every spreadsheet accepts LF in pasted text, while a consumer
 * that splits on LF only would glue the CR of a CRLF to the last column, which is the URL.
 */
export function toTsv(input: ExportInput): string {
  return table(input)
    .map((cells) => cells.map(tsvCell).join('\t'))
    .join('\n');
}

function tsvCell(value: string): string {
  // Excel does not paste quoted line breaks reliably: a cell is flattened to a single line instead.
  const cell = neutralizeFormula(value.replace(/[\t\n\v\f\r\u0085\u2028\u2029]+/g, ' ').trim());
  // A paste parser reads a leading quote as the start of a quoted cell: it would swallow the next
  // cells, and strip the quotes of `"=1+1"` to leave a live formula. RFC style quoting keeps it literal.
  return cell.startsWith('"') ? `"${cell.replaceAll('"', '""')}"` : cell;
}

// ---------------------------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------------------------

interface MarkdownWords {
  colon: string;
  source: string;
  language: string;
  exported: string;
  summary: string;
  keyTerms: string;
  references: string;
  link: string;
  text: string;
  untitled: string;
  empty: string;
  legal: string;
}

const MARKDOWN_WORDS: Record<ExportLocale, MarkdownWords> = {
  en: {
    colon: ':',
    source: 'Source',
    language: 'Language',
    exported: 'Exported',
    summary: 'Summary',
    keyTerms: 'Key terms',
    references: 'References',
    link: 'Link',
    text: 'Text',
    untitled: 'Untitled document',
    empty: 'No units to export.',
    legal: 'Summaries are generated automatically and do not constitute legal advice.',
  },
  fr: {
    // French typography puts a space before the colon.
    colon: ' :',
    source: 'Source',
    language: 'Langue',
    exported: 'Export\u00e9 le',
    summary: 'R\u00e9sum\u00e9',
    keyTerms: 'Termes cl\u00e9s',
    references: 'Renvois',
    link: 'Lien',
    text: 'Texte',
    untitled: 'Document sans titre',
    empty: 'Aucune unit\u00e9 \u00e0 exporter.',
    legal: 'Les r\u00e9sum\u00e9s sont g\u00e9n\u00e9r\u00e9s automatiquement et ne constituent pas un avis juridique.',
  },
  de: {
    colon: ':',
    source: 'Quelle',
    language: 'Sprache',
    exported: 'Exportiert am',
    summary: 'Zusammenfassung',
    keyTerms: 'Schl\u00fcsselbegriffe',
    references: 'Querverweise',
    link: 'Link',
    text: 'Text',
    untitled: 'Dokument ohne Titel',
    empty: 'Keine Einheiten zum Exportieren.',
    legal: 'Zusammenfassungen werden automatisch erstellt und stellen keine Rechtsberatung dar.',
  },
};

export function toMarkdown(input: ExportInput, options: ReportOptions = {}): string {
  const { document } = input;
  const words = MARKDOWN_WORDS[input.locale];
  const targets = indexTargets(document);
  const field = (name: string, value: string): string => `**${name}${words.colon}** ${value}`;

  const shortTitle = clean(document.shortTitle ?? '');
  const title = clean(document.title);
  const heading =
    shortTitle && title && shortTitle !== title ? `${shortTitle}${words.colon} ${title}` : shortTitle || title;

  const metadata = [
    field(
      words.source,
      /^[a-z][a-z0-9+.-]*:[^\s<>]*$/i.test(document.url) ? `<${document.url}>` : escapeInline(document.url),
    ),
    field(words.language, escapeInline(document.language)),
  ];
  if (document.celex) metadata.push(field('CELEX', escapeInline(document.celex)));
  if (options.exportedAt) metadata.push(field(words.exported, escapeInline(options.exportedAt)));

  const blocks = [`# ${escapeInline(heading || words.untitled)}`, metadata.map((line) => `- ${line}`).join('\n')];
  const units = selectUnits(input);
  let hasSummary = false;

  for (const unit of units) {
    const label = clean(unit.label);
    const unitTitle = clean(unit.title ?? '');
    const name = label || unitTitle || unit.id;
    blocks.push(`## ${escapeInline(label && unitTitle ? `${label}${words.colon} ${unitTitle}` : name)}`);

    const bullets = summaryBullets(input, unit.id);
    if (bullets.length > 0) {
      hasSummary = true;
      blocks.push(`**${words.summary}**`, markdownList(bullets));
    }
    const terms = unitKeyTerms(input, unit.id);
    if (terms.length > 0) blocks.push(field(words.keyTerms, escapeInline(terms.join('; '))));
    const references = collectReferences(document, input.graph, unit.id, targets);
    if (references.length > 0) {
      blocks.push(`**${words.references}**`, markdownList(references.map((reference) => reference.label)));
    }
    blocks.push(field(words.link, `[${escapeInline(name)}](${markdownDestination(anchorUrl(document, unit))})`));
    if (options.includeText && unit.text.trim() !== '') blocks.push(`**${words.text}**`, markdownQuote(unit.text));
  }

  if (units.length === 0) blocks.push(`_${words.empty}_`);
  if (hasSummary) blocks.push('---', `_${words.legal}_`);
  return `${blocks.join('\n\n')}\n`;
}

/** Backslash escapes for everything that would start inline markup, table pipes included. */
function escapeInline(text: string): string {
  return text.replace(/[\\`*_[\]<>|~#]/g, '\\$&').replace(/&(?=#?\w+;)/g, '\\&');
}

/**
 * Regulatory text often starts with "1." or "-": left alone, Markdown would turn the line into a list
 * and renumber it, and the printed numbering matters to a lawyer.
 */
function escapeLine(line: string): string {
  return escapeInline(line)
    .replace(/^[-+=]/, '\\$&')
    .replace(/^(\d{1,9})([.)])/, '$1\\$2');
}

function markdownList(items: string[]): string {
  return items.map((item) => `- ${escapeLine(item)}`).join('\n');
}

/** The legal text goes in a block quote, so that it cannot be confused with the generated summary. */
function markdownQuote(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n{2,}/)
    .map((paragraph) =>
      paragraph
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '')
        // Two trailing spaces: the hard line break every Markdown flavour understands.
        .map((line) => `> ${escapeLine(line)}`)
        .join('  \n'),
    )
    .filter((paragraph) => paragraph !== '')
    .join('\n>\n');
}

/** Parentheses of the page URL itself (CELEX corrigenda) need the angle bracket form of a link destination. */
function markdownDestination(url: string): string {
  const safe = url.replace(/[\s<>]/g, (character) => encodeURIComponent(character));
  return /[()]/.test(safe) ? `<${safe}>` : safe;
}

// ---------------------------------------------------------------------------------------------
// JSON
// ---------------------------------------------------------------------------------------------

/** Keys are always written in this order, and unknown values are null rather than absent: diffs stay stable. */
export function buildJson(input: ExportInput, options: ReportOptions = {}): ExportJson {
  const { document } = input;
  const targets = indexTargets(document);
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    ...(options.exportedAt === undefined ? {} : { exportedAt: options.exportedAt }),
    document: {
      id: document.id,
      title: document.title,
      shortTitle: document.shortTitle ?? null,
      url: document.url,
      language: document.language,
      celex: document.celex ?? null,
    },
    units: selectUnits(input).map((unit) => ({
      id: unit.id,
      label: unit.label,
      title: unit.title ?? null,
      number: unit.number,
      summary: summaryBullets(input, unit.id),
      keyTerms: unitKeyTerms(input, unit.id),
      references: collectReferences(document, input.graph, unit.id, targets),
      anchorUrl: anchorUrl(document, unit),
      ...(options.includeText ? { text: unit.text } : {}),
    })),
  };
}

export function toJson(input: ExportInput, options: ReportOptions = {}): string {
  return `${JSON.stringify(buildJson(input, options), null, 2)}\n`;
}
