/**
 * Structured export of a parsed document: CSV for Excel, TSV for the clipboard, Markdown and JSON.
 *
 * The CSV is pasted into controls matrices by compliance officers and auditors, so the encoders are
 * strict: RFC 4180 quoting, OWASP formula neutralisation, UTF-8 BOM. Everything here is pure and
 * synchronous (no DOM, no browser API, no clock): the caller passes the export date and the
 * extension version in.
 * The source stays ASCII: accents and typographic characters are written as \u escapes.
 */
import {
  labelSeparator,
  type Article,
  type DocNotice,
  type OutlineNode,
  type RefGraph,
  type RefKind,
  type Reference,
  type RegDocument,
} from '@/core/model';
import { referenceActUrl } from '@/core/act-links';
import { referenceTargets, type DetectedReference } from '@/core/refs';

export type ExportLocale = 'en' | 'fr' | 'de';

/** Where a summary comes from, so that an export says which AI wrote it. */
export interface ExportSummaryMeta {
  /** `local` (AI built into the browser) or `remote` (the endpoint the user configured). */
  provider: string;
  /** Model name as the provider reports it: "gemini-nano (Summarizer API)", the remote model name. */
  model?: string;
  /** Remote only: origin of the endpoint that received the text, "https://api.mistral.ai". */
  endpoint?: string;
}

export interface ExportInput {
  document: RegDocument;
  /** Unit ids to export, in any order; omitted or empty means the whole document. Output is always in document order. */
  unitIds?: string[];
  /** Summary bullets per unit id (may be missing for most units). */
  summaries?: Record<string, string[]>;
  /** Provider and model of each summary, by unit id. Only read for units that have summary bullets. */
  summaryMeta?: Record<string, ExportSummaryMeta>;
  /** Key terms per unit id: the glossary terms found in the unit (see `keyTermsByUnit` in glossary.ts). */
  keyTerms?: Record<string, string[]>;
  /** Citation graph: the references of each unit, and the units that cite it. */
  graph?: RefGraph;
  /** Language of the column headers and of the Markdown labels. The content stays in the language of the document. */
  locale: ExportLocale;
  /** Export date, printed as given (ISO 8601 advised). `ReportOptions.exportedAt` wins when both are set. */
  exportedAt?: string;
  /** Tool and version that wrote the export, see `exportGenerator`. `ReportOptions.generator` wins when both are set. */
  generator?: string;
}

export interface ExportRow {
  document: string;
  article: string;
  title: string;
  summary: string;
  keyTerms: string;
  references: string;
  anchorUrl: string;
  /** Document read from a PDF only: the divisions that hold the unit, outermost first, and its page. */
  section?: string;
  page?: string;
  /** The units that cite this one, wherever they are: the selection exported does not limit them. */
  citedBy: string;
}

/** What a row needs from a unit. `Annex` already has this shape, so annexes can become rows later. */
export type ExportableUnit = Pick<Article, 'id' | 'label' | 'title' | 'anchor' | 'page' | 'text'> &
  Partial<Pick<Article, 'path'>>;

export interface ExportReference {
  /** Human readable: "Article 5(2)", "Annex I", "Article 4(1) of Regulation (EU) No 575/2013". */
  label: string;
  scope: 'internal' | 'external';
  /** Id of the cited unit, annex or outline node; null for external references. */
  targetId: string | null;
  /** The other act, as printed; null for internal references. */
  externalAct: string | null;
  /**
   * EUR-Lex address of the other act, or of the article cited: the original version, in the language of the
   * document. Null for internal references, and when the printed name does not tell which act it is.
   */
  externalActUrl: string | null;
}

/** A unit that cites another one. */
export interface ExportCitation {
  id: string;
  label: string;
}

export type CsvSeparatorChar = ',' | ';';

export interface CsvOptions {
  /** Default: `defaultCsvSeparator(locale)`, `;` for fr and de, `,` for en. */
  separator?: CsvSeparatorChar;
  /** UTF-8 byte order mark, on by default: without it Excel reads the file as ANSI and breaks accents. */
  bom?: boolean;
}

export interface ReportOptions {
  /** Export date, printed as given (ISO 8601 advised). Passed in so that the output stays deterministic. */
  exportedAt?: string;
  /** Tool and version that wrote the export: "ZeRegLens 0.1.2". Passed in, like the date. */
  generator?: string;
  /** Adds the full text of each unit. Default false. */
  includeText?: boolean;
}

export interface ExportJsonUnit {
  id: string;
  label: string;
  title: string | null;
  /** First words of a unit without a title, so that the points of a circular can be told apart; null otherwise. */
  excerpt: string | null;
  number: string;
  /** The divisions that hold the unit, outermost first: "Chapter V: Managing of ICT third-party risk". */
  path: string[];
  /** Page of the PDF the document was read from; null for a web page. */
  page: number | null;
  summary: string[];
  /** `local` or `remote` when the unit has a summary and the caller said where it came from, null otherwise. */
  summaryProvider: string | null;
  summaryModel: string | null;
  /** Remote summaries: origin of the endpoint that received the text; null otherwise. */
  summaryEndpoint: string | null;
  keyTerms: string[];
  references: ExportReference[];
  /** The units that cite this one, in document order, exported or not. */
  citedBy: ExportCitation[];
  anchorUrl: string;
  text?: string;
}

export interface ExportJson {
  schemaVersion: number;
  exportedAt?: string;
  generator?: string;
  /** The AI summary disclaimer, in the export locale. Present only when at least one unit has a summary. */
  summaryNotice?: string;
  /** The caution about text read from a PDF, in the export locale. Present only for a document read from a PDF. */
  pdfNotice?: string;
  /** The reading aid notice (panelFooterDisclaimer), in the export locale. Always present. */
  notice: string;
  document: {
    id: string;
    title: string;
    shortTitle: string | null;
    url: string;
    language: string;
    celex: string | null;
    /** True for a consolidated text: a documentation tool without legal effect. */
    consolidated: boolean;
    /** `pdf`: read from a PDF file, see `pdfNotice`. */
    notices: (DocNotice | 'pdf')[];
  };
  units: ExportJsonUnit[];
}

/**
 * Version of the JSON export format. It evolves on its own, not with the internal model.
 * 2: generator, summaryNotice, notice, document.consolidated and document.notices, summaryProvider,
 * summaryModel and summaryEndpoint per unit, ranges printed as one reference ("Articles 5 to 14",
 * "Article 2(1), points (a) to (d)").
 * 3: excerpt, path, page and citedBy per unit, externalActUrl per reference, pdfNotice and the `pdf` notice
 * for a document read from a PDF.
 */
export const EXPORT_SCHEMA_VERSION = 3;

/** The generator line of an export, from the extension version: "ZeRegLens 0.1.2". */
export function exportGenerator(version: string): string {
  const trimmed = version.trim();
  return trimmed === '' ? 'ZeRegLens' : `ZeRegLens ${trimmed}`;
}

/**
 * Separator of a CSV file when the user leaves it on auto: a French or German Excel splits on semicolons
 * (the comma is their decimal separator), an English one on commas. Takes any locale tag: "fr", "de-LU".
 */
export function defaultCsvSeparator(locale: string): CsvSeparatorChar {
  const language = locale.slice(0, 2).toLowerCase();
  return language === 'fr' || language === 'de' ? ';' : ',';
}

/** The separator to use for a stored preference: `,` or `;` as chosen, anything else (`auto`, unset) the default. */
export function csvSeparatorFor(preference: string | null | undefined, locale: string): CsvSeparatorChar {
  return preference === ',' || preference === ';' ? preference : defaultCsvSeparator(locale);
}

interface ExportNotices {
  /** Under the summaries: the summaryDisclaimer message of the locales, word for word. */
  summary: string;
  /** Last line of a Markdown export: the panelFooterDisclaimer message of the locales, word for word. */
  footer: string;
  /** For a consolidated text, as EUR-Lex itself warns. */
  consolidated: string;
  /** For a document read from a PDF: the pdfNotice message of the locales, word for word. $1 is the page count. */
  pdf: string;
}

const NOTICES: Record<ExportLocale, ExportNotices> = {
  en: {
    summary:
      'AI-generated summary for reading assistance only. Always verify against the original text. ' +
      'This does not constitute legal advice or an official interpretation.',
    footer: 'Navigation and reading aid only. Not legal advice. Verify all content against official sources.',
    consolidated: 'Consolidated text, documentation tool without legal effect.',
    pdf: 'Read from the PDF (pages: $1), without its footnotes. The layout can cause mistakes: check the original.',
  },
  fr: {
    summary:
      'R\u00e9sum\u00e9 g\u00e9n\u00e9r\u00e9 par IA, fourni uniquement comme aide \u00e0 la lecture. ' +
      'V\u00e9rifiez toujours avec le texte original. ' +
      'Ceci ne constitue ni un avis juridique ni une interpr\u00e9tation officielle.',
    footer:
      "Outil de navigation et d'aide \u00e0 la lecture uniquement. Ne constitue pas un avis juridique. " +
      'V\u00e9rifiez avec les sources officielles.',
    consolidated: 'Texte consolid\u00e9, outil de documentation sans effet juridique.',
    pdf:
      'Lu dans le PDF (pages\u00a0: $1), sans les notes de bas de page. ' +
      "La mise en page peut causer des erreurs\u00a0: v\u00e9rifiez dans l'original.",
  },
  de: {
    summary:
      'KI-generierte Zusammenfassung, nur als Lesehilfe. \u00dcberpr\u00fcfen Sie immer den Originaltext. ' +
      'Dies stellt keine Rechtsberatung oder offizielle Auslegung dar.',
    footer:
      'Nur Navigations- und Lesehilfe. Keine Rechtsberatung. ' +
      '\u00dcberpr\u00fcfen Sie alle Inhalte anhand offizieller Quellen.',
    consolidated: 'Konsolidierter Text, nur zu Informationszwecken, ohne Rechtswirkung.',
    pdf:
      'Aus der PDF gelesen (Seiten: $1), ohne Fu\u00dfnoten. ' +
      'Das Layout kann Fehler verursachen: Pr\u00fcfen Sie das Original.',
  },
};

/** The notices an export prints, in the export locale. */
export function exportNotices(locale: ExportLocale): ExportNotices {
  return { ...NOTICES[locale] };
}

/** EUR-Lex consolidated versions: the adapter sets the flag, the notice, or both. */
function isConsolidated(document: RegDocument): boolean {
  return document.consolidated === true || document.notices.includes('consolidated');
}

/** The caution of a document read from a PDF, undefined for a page of a site. */
function pdfNotice(document: RegDocument, locale: ExportLocale): string | undefined {
  return document.pdf && NOTICES[locale].pdf.replace('$1', String(document.pdf.pageCount));
}

const BOM = '\uFEFF';
const CRLF = '\r\n';
/**
 * Summary bullets never start with a hyphen: Excel would read the cell as a formula. In CSV and TSV the
 * AI summary notice is the last line of the summary cell, so a pasted summary keeps it.
 */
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
/** After them for a document read from a PDF, so that the other columns never move. */
const PDF_COLUMNS = ['section', 'page'] as const satisfies readonly (keyof ExportRow)[];
/** Last of all: the eighth column for a page of a site, the tenth for a PDF. */
const CITED_BY_COLUMN = 'citedBy' satisfies keyof ExportRow;

const HEADERS: Record<ExportLocale, Required<ExportRow>> = {
  en: {
    document: 'document',
    article: 'article',
    title: 'title',
    summary: 'ai_summary',
    keyTerms: 'key_terms',
    references: 'references',
    anchorUrl: 'anchor_url',
    section: 'section',
    page: 'page',
    citedBy: 'cited_by',
  },
  fr: {
    document: 'document',
    article: 'article',
    title: 'titre',
    summary: 'r\u00e9sum\u00e9_ia',
    keyTerms: 'termes_cl\u00e9s',
    references: 'renvois',
    anchorUrl: 'url_ancre',
    section: 'section',
    page: 'page',
    citedBy: 'cit\u00e9_par',
  },
  de: {
    document: 'Dokument',
    article: 'Artikel',
    title: 'Titel',
    summary: 'KI_Zusammenfassung',
    keyTerms: 'Schl\u00fcsselbegriffe',
    references: 'Querverweise',
    anchorUrl: 'Anker_URL',
    section: 'Abschnitt',
    page: 'Seite',
    citedBy: 'Zitiert_von',
  },
};

function columnsOf(document?: RegDocument): readonly (keyof ExportRow)[] {
  return [...COLUMNS, ...(document?.pdf ? PDF_COLUMNS : []), CITED_BY_COLUMN];
}

export function columnHeaders(locale: ExportLocale, document?: RegDocument): string[] {
  return columnsOf(document).map((column) => HEADERS[locale][column]);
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
  const divisions = divisionNames(input.document);
  const citing = citationIndex(input);
  return selectUnits(input).map((unit) => buildRow(input, unit, { targets, divisions, citing }));
}

/** The first words of a text, cut between two words. */
export function excerpt(text: string, max = 160): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}\u2026`;
}

/** The title of a unit of a PDF without one: its first words, as the panel shows them. */
function firstWords(document: RegDocument, unit: Pick<ExportableUnit, 'title' | 'text'>): string | undefined {
  if (!document.pdf || clean(unit.title ?? '') !== '') return undefined;
  return excerpt(clean(unit.text)) || undefined;
}

/** "Section 4.1.3: Internal control functions", by id. */
function divisionNames(document: RegDocument): Map<string, string> {
  const separator = labelSeparator(document.language);
  return new Map(
    flattenOutline(document.outline).map((node) => {
      const title = clean(node.title ?? '');
      return [node.id, title ? `${clean(node.label)}${separator}${title}` : clean(node.label)];
    }),
  );
}

function pathOf(unit: ExportableUnit, divisions: ReadonlyMap<string, string>): string[] {
  return (unit.path ?? []).map((id) => divisions.get(id)).filter((name) => name !== undefined);
}

/** What the rows of one export share, computed once. */
interface RowContext {
  targets: Map<string, Target>;
  divisions: ReadonlyMap<string, string>;
  citing: CitationIndex;
}

/** Takes any labelled item, not only an Article: units are exported today, annexes and recitals can follow. */
function buildRow(input: ExportInput, unit: ExportableUnit, { targets, divisions, citing }: RowContext): ExportRow {
  const bullets = summaryBullets(input, unit.id);
  return {
    document: documentName(input.document),
    article: clean(unit.label),
    title: clean(unit.title ?? '') || (firstWords(input.document, unit) ?? ''),
    // The cell starts with the bullet character, so formula neutralisation never applies to it.
    summary:
      bullets.length > 0
        ? [...bullets.map((bullet) => `${BULLET} ${bullet}`), NOTICES[input.locale].summary].join('\n')
        : '',
    keyTerms: unitKeyTerms(input, unit.id).join('; '),
    references: collectReferences(input.document, input.graph, unit.id, targets)
      .map((reference) => reference.label)
      .join('; '),
    anchorUrl: anchorUrl(input.document, unit),
    ...(input.document.pdf ? { section: pathOf(unit, divisions).join(' > '), page: String(unit.page ?? '') } : {}),
    citedBy: citing(unit.id)
      .map((source) => clean(source.label))
      .join('; '),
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

/**
 * Collapses every run of white space (NBSP, zero width space and line breaks included) and trims.
 * U+034F and U+2060 go with it: with U+200B they make the invisible watermark that the built-in AI of
 * Edge adds to its output, which must not end up in a spreadsheet cell.
 */
function clean(value: string): string {
  // U+034F is a combining mark: kept out of a character class, where it would read as part of another one.
  return value.replace(/(?:[\s\u200b\u2060]|\u034f)+/g, ' ').trim();
}

// ---------------------------------------------------------------------------------------------
// References
// ---------------------------------------------------------------------------------------------

interface Target {
  /** Label to print, absent when the document gives none (the reference then describes itself). */
  label?: string;
  /** Position in the document: recitals, then divisions and units interleaved, then annexes. */
  rank: number;
  /** True for a unit that is itself a numbered paragraph or point: "paragraph 25", "point 101". */
  numbered?: boolean;
}

/** Words used when the document itself gives no label: recital targets and references to other acts. */
const REF_WORDS: Record<ExportLocale, Partial<Record<RefKind, string>>> = {
  en: { annex: 'Annex', chapter: 'Chapter', section: 'Section', title: 'Title', recital: 'Recital' },
  fr: { annex: 'Annexe', chapter: 'Chapitre', section: 'Section', title: 'Titre', recital: 'Consid\u00e9rant' },
  de: { annex: 'Anhang', chapter: 'Kapitel', section: 'Abschnitt', title: 'Titel', recital: 'Erw\u00e4gungsgrund' },
};

/** "Article" in the language of the document, for articles of other acts (the cited act gives no label). */
const ARTICLE_WORD: Record<ExportLocale, string> = { en: 'Article', fr: 'Article', de: 'Artikel' };

/** A range of units, written the way the texts print it: "Articles 5 to 14", "Annexes I \u00e0 III". */
interface RangeWords {
  to: string;
  plural: Partial<Record<RefKind, string>>;
}

const RANGE_WORDS: Record<ExportLocale, RangeWords> = {
  en: {
    to: 'to',
    plural: {
      article: 'Articles',
      annex: 'Annexes',
      chapter: 'Chapters',
      section: 'Sections',
      title: 'Titles',
      recital: 'Recitals',
      paragraph: 'Paragraphs',
      point: 'Points',
    },
  },
  fr: {
    to: '\u00e0',
    plural: {
      article: 'Articles',
      annex: 'Annexes',
      chapter: 'Chapitres',
      section: 'Sections',
      title: 'Titres',
      recital: 'Consid\u00e9rants',
      paragraph: 'Paragraphes',
      point: 'Points',
    },
  },
  de: {
    to: 'bis',
    plural: {
      article: 'Artikel',
      annex: 'Anh\u00e4nge',
      chapter: 'Kapitel',
      section: 'Abschnitte',
      title: 'Titel',
      recital: 'Erw\u00e4gungsgr\u00fcnde',
      paragraph: 'Abs\u00e4tze',
      point: 'Punkte',
    },
  },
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
  ['lsf', 'de la '],
  ['lsp', 'de la '],
  ['lps', 'de la '],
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
  ['r\u00e8glements', 'des '],
  ['directives', 'des '],
  ['d\u00e9cisions', 'des '],
  ['trait\u00e9s', 'des '],
]);

/**
 * References of a unit as the export prints them: internal resolved references first, deduplicated
 * and in document order, then references to other acts, grouped by act, each with its act.
 * A unit citing one of its own paragraphs is not a cross-reference: self-references are left out.
 * A range of units is one reference, "Articles 5 to 14", whose `targetId` is the first unit of the range
 * (other than the citing unit): it covers what the incoming side of `buildRefGraph` counts. A range whose
 * end is not in the document counts for its start only, as in the graph.
 */
export function unitReferences(input: Pick<ExportInput, 'document' | 'graph'>, unitId: string): ExportReference[] {
  return collectReferences(input.document, input.graph, unitId, indexTargets(input.document));
}

const INTERNAL = { scope: 'internal', externalAct: null, externalActUrl: null } as const;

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
  // The graph keeps what the detector found: a range opens with `rangeTo` set.
  const outgoing: readonly DetectedReference[] = graph?.outgoing[unitId] ?? [];

  for (let position = 0; position < outgoing.length; position++) {
    const ref = outgoing[position];
    if (ref === undefined) continue;
    const closing = closingReference(ref, outgoing[position + 1]);
    // "Article 2(1), points (a) to (d)": one reference, printed as a range, instead of its two ends.
    const subRange =
      closingSubReference(ref, outgoing[position + 1]) === undefined ? undefined : subRangeSuffix(ref, language);
    if (subRange !== undefined) position++;

    if (ref.scope === 'external') {
      const act = clean(ref.externalAct ?? '');
      // Another act cannot be checked: a range printed with both ends is kept as printed.
      let range = closing === undefined ? undefined : rangeLabel(ref, language);
      if (range !== undefined) position++;
      if (subRange !== undefined) range = subRangeHead(ref, language, undefined) + subRange;
      const label = externalLabel(ref, act, language, range);
      if (external.has(label)) continue;
      if (!acts.has(act)) acts.set(act, acts.size);
      const externalActUrl = referenceActUrl(ref, document.language) ?? null;
      const reference: ExportReference = {
        label,
        scope: 'external',
        targetId: null,
        externalAct: act || null,
        externalActUrl,
      };
      external.set(label, { reference, act: acts.get(act) ?? 0, ref });
      continue;
    }

    if (ref.targetId === undefined) continue;
    const covered = ref.rangeTo === undefined ? [ref.targetId] : referenceTargets(ref, document, unitId);
    const range = covered.length > 1 ? rangeLabel(ref, language) : undefined;
    if (range !== undefined) {
      // The end of the range is part of the range label.
      if (closing !== undefined) position++;
      const targetId = covered.find((id) => id !== unitId);
      if (targetId === undefined || internal.has(range)) continue;
      const reference: ExportReference = { label: range, targetId, ...INTERNAL };
      internal.set(range, { reference, rank: targets.get(targetId)?.rank ?? Number.MAX_SAFE_INTEGER, ref });
      continue;
    }

    if (ref.targetId === unitId) continue;
    const target = targets.get(ref.targetId);
    const label =
      subRange !== undefined
        ? subRangeHead(ref, language, target?.label) + subRange
        : target?.label === undefined
          ? describeByFields(ref, language)
          : target.label + subdivision(target.numbered ? withoutUnitNumber(ref) : ref, language);
    if (internal.has(label)) continue;
    const reference: ExportReference = { label, targetId: ref.targetId, ...INTERNAL };
    internal.set(label, { reference, rank: target?.rank ?? Number.MAX_SAFE_INTEGER, ref });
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
    targets.set(unit.id, {
      label: clean(unit.label) || undefined,
      rank: bodyStart + index * stride + nodes.length,
      numbered: unit.kind === 'paragraph',
    });
  });
  const labels = divisionLabels(document.outline);
  nodes.forEach((node, order) => {
    const first = firstUnitIndex(node, unitIndex) ?? document.articles.length;
    const label = labels.get(node.id);
    targets.set(node.id, { label: label === '' ? undefined : label, rank: bodyStart + first * stride + order });
  });

  const annexStart = bodyStart + (document.articles.length + 1) * stride;
  document.annexes.forEach((annex, index) => {
    targets.set(annex.id, { label: tidyLabel(annex.label) || undefined, rank: annexStart + index });
  });
  return targets;
}

/**
 * Label of each division, with the divisions that contain it when both are numbered headings of the
 * "Word number" kind: DORA has three "Section II", so the label reads "Chapter V, Section II".
 */
export function divisionLabels(outline: OutlineNode[]): Map<string, string> {
  const labels = new Map<string, string>();
  const visit = (nodes: OutlineNode[], parent: string | undefined): void => {
    for (const node of nodes) {
      const own = tidyLabel(node.label);
      const label = parent !== undefined && isNumberedHeading(own) ? `${parent}, ${own}` : own;
      labels.set(node.id, label);
      visit(node.children, isNumberedHeading(own) ? label : undefined);
    }
  };
  visit(outline, undefined);
  return labels;
}

/** "Chapter V", "Section II", "Titre III": one word and a number, the labels of EUR-Lex divisions. */
function isNumberedHeading(label: string): boolean {
  return /^\p{L}+ (?:[IVXLCDM]+|\d+[A-Za-z]?)$/u.test(label);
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
  if (ref.article !== undefined) return `${ARTICLE_WORD[language]} ${ref.article}${subdivision(ref, language)}`;
  const word = REF_WORDS[language][ref.kind];
  // "the Annex" of an act with a single annex has no number: "point 8 of Annex" is then clearer as printed.
  if (word !== undefined && ref.number === '') return ref.point === undefined ? word : clean(ref.raw);
  return word !== undefined && ref.number !== undefined ? `${word} ${ref.number}` : clean(ref.raw);
}

/** Compact citation style: "(2)", "(2)(a)". A point alone is spelled out so it cannot be read as a paragraph. */
function subdivision(ref: Reference, language: ExportLocale | undefined): string {
  const paragraph = ref.paragraph === undefined ? '' : `(${ref.paragraph})`;
  if (ref.point === undefined) return paragraph;
  if (paragraph) return `${paragraph}(${ref.point})`;
  return language === 'fr' ? `, point ${ref.point})` : `, point (${ref.point})`;
}

/** "point 101" of a circular, as opposed to "point (a)" of an article. */
function isNumberedPoint(ref: Reference): boolean {
  return (
    ref.kind === 'point' && ref.article === undefined && ref.paragraph === undefined && /^\d+$/.test(ref.point ?? '')
  );
}

/** What is left to print after the label of a numbered unit, which already gives the number: "Point 17, point (a)". */
function withoutUnitNumber(ref: Reference): Reference {
  return { ...ref, paragraph: undefined, ...(isNumberedPoint(ref) ? { point: undefined } : {}) };
}

/** Number of the unit a reference names: the article, the paragraph or point of a guideline, or the division. */
function unitNumber(ref: Reference): string | undefined {
  if (ref.kind === 'article') return ref.article;
  if (ref.kind === 'paragraph') return ref.paragraph;
  if (isNumberedPoint(ref)) return ref.point;
  return ref.number;
}

/**
 * The reference that closes the range `opening` starts. The detector prints it right after the opening one,
 * with the same kind and owner: "Articles 5 to 14" gives "Articles 5" (`rangeTo` "14"), then "14".
 */
function closingReference(opening: DetectedReference, next: DetectedReference | undefined): Reference | undefined {
  if (opening.rangeTo === undefined || next === undefined) return undefined;
  if (next.kind !== opening.kind || next.scope !== opening.scope || next.externalAct !== opening.externalAct) {
    return undefined;
  }
  if (next.point !== undefined && !isNumberedPoint(next)) return undefined;
  if (next.kind !== 'paragraph' && next.paragraph !== undefined) return undefined;
  return unitNumber(next) === opening.rangeTo ? next : undefined;
}

/**
 * The reference that closes the range of points or paragraphs `opening` starts, in the same unit:
 * "Article 2(1), points (a) to (d)" gives "Article 2(1), points (a)" (`subRangeTo` "d"), then "(d)".
 */
function closingSubReference(opening: DetectedReference, next: DetectedReference | undefined): Reference | undefined {
  if (opening.subRangeTo === undefined || next === undefined) return undefined;
  if (next.kind !== opening.kind || next.scope !== opening.scope || next.externalAct !== opening.externalAct) {
    return undefined;
  }
  if (next.article !== opening.article || next.number !== opening.number || next.targetId !== opening.targetId) {
    return undefined;
  }
  if (opening.subRangeKind === 'point') {
    return next.paragraph === opening.paragraph && next.point === opening.subRangeTo ? next : undefined;
  }
  return next.point === undefined && next.paragraph === opening.subRangeTo ? next : undefined;
}

interface SubRangeWords {
  to: string;
  points: string;
  paragraphs: string;
  point: (label: string) => string;
}

const SUB_RANGE_WORDS: Record<ExportLocale, SubRangeWords> = {
  en: { to: 'to', points: 'points', paragraphs: 'paragraphs', point: (label) => `(${label})` },
  fr: { to: '\u00e0', points: 'points', paragraphs: 'paragraphes', point: (label) => `${label})` },
  de: { to: 'bis', points: 'Buchstaben', paragraphs: 'Abs\u00e4tze', point: (label) => label },
};

/** What comes after the unit in a range of points or paragraphs: "(1), points (a) to (d)", ", paragraphs 1 to 3". */
function subRangeSuffix(ref: DetectedReference, language: ExportLocale | undefined): string | undefined {
  if (language === undefined || ref.subRangeTo === undefined) return undefined;
  const words = SUB_RANGE_WORDS[language];
  const end = clean(ref.subRangeTo);
  if (ref.subRangeKind === 'point') {
    if (ref.point === undefined) return undefined;
    const paragraph = ref.paragraph === undefined ? '' : `(${ref.paragraph})`;
    return `${paragraph}, ${words.points} ${words.point(clean(ref.point))} ${words.to} ${words.point(end)}`;
  }
  if (ref.paragraph === undefined) return undefined;
  return `, ${words.paragraphs} ${clean(ref.paragraph)} ${words.to} ${end}`;
}

/** The unit a range of points or paragraphs sits in: its label in the document, or "Article 2" for another act. */
function subRangeHead(ref: Reference, language: ExportLocale | undefined, label: string | undefined): string {
  if (label !== undefined) return label;
  if (language !== undefined && ref.article !== undefined) return `${ARTICLE_WORD[language]} ${ref.article}`;
  return describeByFields({ ...ref, paragraph: undefined, point: undefined }, language);
}

/**
 * "Articles 5 to 14", "Consid\u00e9rants 1 \u00e0 3", "Anh\u00e4nge I bis III". Undefined for a range inside an
 * article, and in a language without range words: both ends are then listed on their own, as printed.
 */
function rangeLabel(ref: DetectedReference, language: ExportLocale | undefined): string | undefined {
  if (language === undefined) return undefined;
  const words = RANGE_WORDS[language];
  const plural = words.plural[ref.kind];
  const start = unitNumber(ref);
  if (plural === undefined || start === undefined || ref.rangeTo === undefined) return undefined;
  if (ref.point !== undefined && !isNumberedPoint(ref)) return undefined;
  if (ref.kind !== 'paragraph' && ref.paragraph !== undefined) return undefined;
  return `${plural} ${clean(start)} ${words.to} ${clean(ref.rangeTo)}`;
}

function externalLabel(ref: Reference, act: string, language: ExportLocale | undefined, range?: string): string {
  const base = range ?? describeByFields(ref, language);
  // Without its act an external reference would read as an article of the current document.
  if (!act)
    return `${base} (${language === 'fr' ? 'autre acte' : language === 'de' ? 'anderer Rechtsakt' : 'other act'})`;
  if (base.includes(act)) return base;
  if (language === 'de') return `${base} der ${act}`;
  // "of the BRRD Law", "of the LFS", "of the SFDR RTS", but "of Regulation (EU) No 575/2013" and "of DORA".
  if (language === 'en') {
    const the = /\bLaw\b|^L[FP]S$|\s(?:regulation|directive|decision|act|[RI]TS|guidelines|standards)$/i.test(act);
    return `${base} of ${the ? 'the ' : ''}${act}`;
  }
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
// Cited by
// ---------------------------------------------------------------------------------------------

/** The units that cite an item, in document order, as the panel lists them. */
type CitationIndex = (id: string) => Article[];

function citationIndex({ document, graph }: Pick<ExportInput, 'document' | 'graph'>): CitationIndex {
  const units = new Map(document.articles.map((unit) => [unit.id, unit]));
  return (id) => (graph?.incoming[id] ?? []).map((source) => units.get(source)).filter((unit) => unit !== undefined);
}

/** What the two functions below need. `locale` is the language of the word "page". */
export type CitedByInput = Pick<ExportInput, 'document' | 'graph' | 'locale'>;

/**
 * The units that cite one unit, recital, annex or division, as text for the clipboard: one per line, with its
 * title (its first words in a PDF, where a point has no title), then its page in a PDF or its address on a site.
 * "Article 5: Governance and organisation, https://...#art_5", "Point 21: Outsourcing arrangements... (page 15)".
 * Empty when nothing cites it. A line that a spreadsheet would run as a formula is neutralised, as in a table.
 */
export function citedByText({ document, graph, locale }: CitedByInput, id: string): string {
  const separator = labelSeparator(document.language);
  return citationIndex({ document, graph })(id)
    .map((unit) => {
      const title = clean(unit.title ?? '') || firstWords(document, unit);
      const place =
        document.pdf && unit.page !== undefined
          ? ` (${HEADERS[locale].page} ${unit.page})`
          : `, ${anchorUrl(document, unit)}`;
      return neutralizeFormula(`${clean(unit.label)}${title ? `${separator}${title}` : ''}${place}`);
    })
    .join('\n');
}

/**
 * The same list as rows to paste in a spreadsheet, without a header: label, title, address, and the page for a
 * document read from a PDF. Cells are written like those of `toTsv`. Empty when nothing cites the item.
 */
export function citedByTsv({ document, graph }: Pick<CitedByInput, 'document' | 'graph'>, id: string): string {
  return citationIndex({ document, graph })(id)
    .map((unit) =>
      [
        clean(unit.label),
        clean(unit.title ?? '') || (firstWords(document, unit) ?? ''),
        anchorUrl(document, unit),
        ...(document.pdf ? [String(unit.page ?? '')] : []),
      ]
        .map(tsvCell)
        .join('\t'),
    )
    .join('\n');
}

// ---------------------------------------------------------------------------------------------
// Anchor URL and file name
// ---------------------------------------------------------------------------------------------

/**
 * Deep link to a unit that works without the extension: the page of a PDF, the native anchor of the page when there is
 * one, otherwise a Text Fragment (`#:~:text=start,end`) from the label to the first words of the title.
 * The `start,end` form is used because label and title usually sit in two blocks, or are separated by
 * punctuation that differs from site to site; a single term cannot match across either.
 */
export function anchorUrl(
  document: RegDocument,
  unit: Pick<ExportableUnit, 'label' | 'title' | 'anchor' | 'page'>,
): string {
  const base = document.url.split('#')[0] ?? '';
  if (document.pdf && unit.page !== undefined) return `${base}#page=${unit.page}`;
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
  const columns = columnsOf(input.document);
  const rows = buildRows(input).map((row) => columns.map((column) => row[column] ?? ''));
  return [columnHeaders(input.locale, input.document), ...rows];
}

/**
 * RFC 4180 with CRLF records. Line breaks inside a cell stay LF, which is what Excel itself writes for
 * Alt+Enter. No `sep=` first line: Excel then ignores the BOM and garbles accents.
 */
export function toCsv(input: ExportInput, options: CsvOptions = {}): string {
  const separator = options.separator ?? defaultCsvSeparator(input.locale);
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
  generator: string;
  summary: string;
  keyTerms: string;
  references: string;
  citedBy: string;
  link: string;
  section: string;
  text: string;
  untitled: string;
  empty: string;
}

const MARKDOWN_WORDS: Record<ExportLocale, MarkdownWords> = {
  en: {
    colon: ':',
    source: 'Source',
    language: 'Language',
    exported: 'Exported',
    generator: 'Generated with',
    summary: 'AI summary',
    keyTerms: 'Key terms',
    references: 'References',
    citedBy: 'Cited by',
    link: 'Link',
    section: 'Section',
    text: 'Text',
    untitled: 'Untitled document',
    empty: 'No units to export.',
  },
  fr: {
    // French typography puts a space before the colon: a no-break one, so the colon never starts a line.
    colon: '\u00a0:',
    source: 'Source',
    language: 'Langue',
    exported: 'Export\u00e9 le',
    generator: 'G\u00e9n\u00e9r\u00e9 avec',
    summary: 'R\u00e9sum\u00e9 IA',
    keyTerms: 'Termes cl\u00e9s',
    references: 'Renvois',
    citedBy: 'Cit\u00e9 par',
    link: 'Lien',
    section: 'Section',
    text: 'Texte',
    untitled: 'Document sans titre',
    empty: 'Aucune unit\u00e9 \u00e0 exporter.',
  },
  de: {
    colon: ':',
    source: 'Quelle',
    language: 'Sprache',
    exported: 'Exportiert am',
    generator: 'Erstellt mit',
    summary: 'KI-Zusammenfassung',
    keyTerms: 'Schl\u00fcsselbegriffe',
    references: 'Querverweise',
    citedBy: 'Zitiert von',
    link: 'Link',
    section: 'Abschnitt',
    text: 'Text',
    untitled: 'Dokument ohne Titel',
    empty: 'Keine Einheiten zum Exportieren.',
  },
};

/**
 * Header with the source, the export date and the tool, one section per unit, then the notices: the AI
 * summary disclaimer when a summary is exported, and always the reading aid line, last.
 */
export function toMarkdown(input: ExportInput, options: ReportOptions = {}): string {
  const { document } = input;
  const words = MARKDOWN_WORDS[input.locale];
  const notices = NOTICES[input.locale];
  const exportedAt = options.exportedAt ?? input.exportedAt;
  const generator = options.generator ?? input.generator;
  const targets = indexTargets(document);
  const field = (name: string, value: string): string => `**${name}${words.colon}** ${value}`;

  const shortTitle = clean(document.shortTitle ?? '');
  const title = clean(document.title);
  // BIS and CSSF titles already contain their short title ("OPE25 Standardised approach"): do not print it twice.
  const heading =
    shortTitle && title && !title.includes(shortTitle) ? `${shortTitle}${words.colon} ${title}` : title || shortTitle;

  const metadata = [
    field(
      words.source,
      /^[a-z][a-z0-9+.-]*:[^\s<>]*$/i.test(document.url) ? `<${document.url}>` : escapeInline(document.url),
    ),
    field(words.language, escapeInline(document.language)),
  ];
  if (document.celex) metadata.push(field('CELEX', escapeInline(document.celex)));
  if (exportedAt) metadata.push(field(words.exported, escapeInline(exportedAt)));
  if (generator) metadata.push(field(words.generator, escapeInline(generator)));

  const blocks = [`# ${escapeInline(heading || words.untitled)}`, metadata.map((line) => `- ${line}`).join('\n')];
  if (isConsolidated(document)) blocks.push(`_${escapeInline(notices.consolidated)}_`);
  const caution = pdfNotice(document, input.locale);
  if (caution !== undefined) blocks.push(`_${escapeInline(caution)}_`);
  const divisions = divisionNames(document);
  const citing = citationIndex(input);
  const units = selectUnits(input);
  let hasSummary = false;

  for (const unit of units) {
    const label = clean(unit.label);
    const unitTitle = clean(unit.title ?? '') || (firstWords(document, unit) ?? '');
    const name = label || unitTitle || unit.id;
    blocks.push(`## ${escapeInline(label && unitTitle ? `${label}${words.colon} ${unitTitle}` : name)}`);
    const path = pathOf(unit, divisions);
    if (document.pdf && path.length > 0) blocks.push(field(words.section, escapeInline(path.join(' > '))));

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
    const sources = citing(unit.id).map((source) => clean(source.label));
    if (sources.length > 0) blocks.push(field(words.citedBy, escapeInline(sources.join('; '))));
    blocks.push(field(words.link, `[${escapeInline(name)}](${markdownDestination(anchorUrl(document, unit))})`));
    if (options.includeText && unit.text.trim() !== '') blocks.push(`**${words.text}**`, markdownQuote(unit.text));
  }

  if (units.length === 0) blocks.push(`_${words.empty}_`);
  blocks.push('---');
  if (hasSummary) blocks.push(`_${escapeInline(notices.summary)}_`);
  blocks.push(`_${escapeInline(notices.footer)}_`);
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

/**
 * Keys are always written in this order, and unknown values are null rather than absent: diffs stay stable.
 * Four keys are only written when they apply: `exportedAt` and `generator` when the caller gives them (the
 * same input then gives the same bytes), `summaryNotice` when at least one exported unit has a summary,
 * `pdfNotice` when the document was read from a PDF.
 * `notice`, the reading aid line, is always written.
 */
export function buildJson(input: ExportInput, options: ReportOptions = {}): ExportJson {
  const { document } = input;
  const targets = indexTargets(document);
  const exportedAt = options.exportedAt ?? input.exportedAt;
  const generator = options.generator ?? input.generator;
  const divisions = divisionNames(document);
  const citing = citationIndex(input);
  const caution = pdfNotice(document, input.locale);
  const units = selectUnits(input).map((unit): ExportJsonUnit => {
    const summary = summaryBullets(input, unit.id);
    const meta = summary.length > 0 ? input.summaryMeta?.[unit.id] : undefined;
    return {
      id: unit.id,
      label: unit.label,
      title: unit.title ?? null,
      excerpt: firstWords(document, unit) ?? null,
      number: unit.number,
      path: pathOf(unit, divisions),
      page: unit.page ?? null,
      summary,
      summaryProvider: nonEmpty(meta?.provider),
      summaryModel: nonEmpty(meta?.model),
      summaryEndpoint: nonEmpty(meta?.endpoint),
      keyTerms: unitKeyTerms(input, unit.id),
      references: collectReferences(document, input.graph, unit.id, targets),
      citedBy: citing(unit.id).map((source) => ({ id: source.id, label: source.label })),
      anchorUrl: anchorUrl(document, unit),
      ...(options.includeText ? { text: unit.text } : {}),
    };
  });
  const hasSummary = units.some((unit) => unit.summary.length > 0);
  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    ...(exportedAt === undefined ? {} : { exportedAt }),
    ...(generator === undefined ? {} : { generator }),
    ...(hasSummary ? { summaryNotice: NOTICES[input.locale].summary } : {}),
    ...(caution === undefined ? {} : { pdfNotice: caution }),
    notice: NOTICES[input.locale].footer,
    document: {
      id: document.id,
      title: document.title,
      shortTitle: document.shortTitle ?? null,
      url: document.url,
      language: document.language,
      celex: document.celex ?? null,
      consolidated: isConsolidated(document),
      notices: [...document.notices, ...(document.pdf ? (['pdf'] as const) : [])],
    },
    units,
  };
}

function nonEmpty(value: string | undefined): string | null {
  const cleaned = clean(value ?? '');
  return cleaned === '' ? null : cleaned;
}

export function toJson(input: ExportInput, options: ReportOptions = {}): string {
  return `${JSON.stringify(buildJson(input, options), null, 2)}\n`;
}
