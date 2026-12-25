/**
 * Core data model shared by adapters, the content script, the side panel and the exporters.
 *
 * Everything here is plain JSON: a RegDocument travels through extension messaging
 * (content script to side panel) and is what the JSON export serialises.
 * DOM nodes never appear in the model; adapters report them through an ElementSink instead.
 */

export const MODEL_SCHEMA_VERSION = 1;

export type SourceId = 'eurlex' | 'cssf' | 'eba' | 'enisa' | 'abbl' | 'bis';

/** What kind of page the adapter recognised. Only `legal-text` and `landing` carry units. */
export type PageKind = 'legal-text' | 'landing' | 'listing' | 'pdf' | 'unknown';

export type DocType =
  | 'regulation'
  | 'directive'
  | 'decision'
  | 'circular'
  | 'guidelines'
  | 'technical-standard'
  | 'standard'
  | 'publication'
  | 'other';

/** The addressable unit of a text. EU acts use articles; guidelines and standards use other units. */
export type UnitKind = 'article' | 'section' | 'principle' | 'paragraph';

export type OutlineKind = 'part' | 'title' | 'chapter' | 'section' | 'subsection' | 'heading';

export interface Paragraph {
  /** Paragraph number as printed, without punctuation: "1", "2a". Absent for unnumbered text. */
  number?: string;
  /** Plain text of the paragraph, points included, whitespace normalised. */
  text: string;
  /** Native id attribute of the paragraph in the page, when the site provides one (EUR-Lex: "005.002"). */
  anchor?: string;
}

export interface Article {
  /** Unique within the document, stable across parses: "art-28", "sec-3-2", "prn-4". */
  id: string;
  kind: UnitKind;
  /** Number as printed: "28", "5a", "10.1". */
  number: string;
  /** Label in the language of the document: "Article 28", "Principle 4". */
  label: string;
  /** Heading of the unit when the text has one: "General principles". */
  title?: string;
  /** Ids of the outline nodes from the root down to the direct parent. */
  path: string[];
  paragraphs: Paragraph[];
  /** Full plain text: paragraphs joined by a blank line. */
  text: string;
  /** Native id attribute in the page, usable as a URL fragment. Never an id injected by the extension. */
  anchor?: string;
  /** Page the unit starts on, counted from 1. Only set on documents read from a PDF. */
  page?: number;
}

export interface Recital {
  /** "rct-1" */
  id: string;
  number: string;
  text: string;
  anchor?: string;
}

export interface Annex {
  /** "anx-I", or "anx" for a single unnumbered annex. */
  id: string;
  /** Roman or arabic numeral as printed, empty string when the annex is not numbered. */
  number: string;
  /** "ANNEX I" */
  label: string;
  title?: string;
  text: string;
  anchor?: string;
}

export interface OutlineNode {
  /** "cpt-II", "cpt-II.sct-1" */
  id: string;
  kind: OutlineKind;
  /** Label as printed: "CHAPTER II". */
  label: string;
  number?: string;
  title?: string;
  anchor?: string;
  children: OutlineNode[];
  /** Units directly under this node, in document order. */
  articleIds: string[];
}

export interface Attachment {
  title: string;
  url: string;
  type: 'pdf' | 'other';
  language?: string;
}

/**
 * Facts about the page that the reader should be told. The panel turns each one into a translated banner.
 * - `consolidated`: EUR-Lex consolidated text, a documentation tool without legal effect.
 * - `multilingual-view`: side by side language display, structure not recoverable.
 * - `landing-page`: the page describes a document that is only published as PDF.
 * - `partial`: some parts of the page could not be recognized.
 */
export type DocNotice = 'consolidated' | 'multilingual-view' | 'landing-page' | 'partial';

/** Where an item starts in a PDF file. */
export interface PdfPosition {
  /** Page number, counted from 1. */
  page: number;
  /** Top of the first line, in PDF points from the bottom of the page. */
  top: number;
}

/** Where part of the text of an item is printed. */
export interface PdfPassage extends PdfPosition {
  /** Offset in the text of the item. */
  start: number;
}

/** What only a document read from a PDF has. */
export interface PdfDetails {
  pageCount: number;
  /** Height of each page in PDF points, first page first: some viewers count from the top of the page. */
  pageHeights: number[];
  /** Start of each unit, recital, annex and outline node, keyed by its id: a PDF has no DOM element to scroll to. */
  positions: Record<string, PdfPosition>;
  /** Start of each paragraph of a unit, recital or annex, and of each page it runs on to, in order, by the same id. */
  passages?: Record<string, PdfPassage[]>;
  /** Footnotes printed in the file. Like the site adapters, the parser leaves them out of the text of the units. */
  footnotes: number;
}

export interface RegDocument {
  schemaVersion: typeof MODEL_SCHEMA_VERSION;
  /** Stable identifier: the CELEX number when known, otherwise the canonical URL. */
  id: string;
  source: SourceId;
  /** Canonical URL of the page, without fragment. */
  url: string;
  title: string;
  /** Common name when known: "DORA", "NIS2", "GDPR". */
  shortTitle?: string;
  /** Primary language subtag, lower case: "en", "fr". */
  language: string;
  pageKind: PageKind;
  docType?: DocType;
  celex?: string;
  /** True for EUR-Lex consolidated versions (CELEX starting with 0). */
  consolidated?: boolean;
  /** Tree of divisions. Units that sit outside any division are listed in `rootArticleIds`. */
  outline: OutlineNode[];
  rootArticleIds: string[];
  /** Flat list of units in document order. */
  articles: Article[];
  recitals: Recital[];
  annexes: Annex[];
  /** PDF and other downloadable versions linked from the page. */
  attachments: Attachment[];
  notices: DocNotice[];
  /** Set when the document was read from a PDF file, absent for a page of a site. */
  pdf?: PdfDetails;
}

/** Kinds of things a cross-reference can point at. */
export type RefKind = 'article' | 'annex' | 'chapter' | 'section' | 'title' | 'recital' | 'paragraph' | 'point';

export interface Reference {
  /** Exact matched text: "Article 28(1)". */
  raw: string;
  /** Offsets of `raw` in the text that was scanned. */
  start: number;
  end: number;
  kind: RefKind;
  /** Article number when the reference names one: "28". */
  article?: string;
  /** Paragraph number: "1". */
  paragraph?: string;
  /** Point letter or number: "a". */
  point?: string;
  /** Number of the annex, chapter, section, title or recital: "III". */
  number?: string;
  /**
   * `internal`: points inside the current document (including "of this Regulation").
   * `external`: qualified by another act ("of Regulation (EU) No 575/2013"); never linked in the page.
   */
  scope: 'internal' | 'external';
  /** The other act, as printed, for external references. */
  externalAct?: string;
  /** Id of the unit, annex or outline node this reference resolves to in the current document. */
  targetId?: string;
}

/** Internal citation graph of a document, keyed by unit id. */
export interface RefGraph {
  /** References found in each unit, in text order. */
  outgoing: Record<string, Reference[]>;
  /** For each target id, the ids of the units that cite it (deduplicated, document order). */
  incoming: Record<string, string[]>;
}

/** Builds an empty document. Adapters start from this so that every field is always present. */
export function emptyDocument(init: Pick<RegDocument, 'source' | 'url'> & Partial<RegDocument>): RegDocument {
  return {
    schemaVersion: MODEL_SCHEMA_VERSION,
    id: init.url,
    title: '',
    language: 'en',
    pageKind: 'unknown',
    outline: [],
    rootArticleIds: [],
    articles: [],
    recitals: [],
    annexes: [],
    attachments: [],
    notices: [],
    ...init,
  };
}

/** Finds an outline node by id, at any depth. */
export function findOutlineNode(nodes: OutlineNode[], id: string): OutlineNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node;
    const hit = findOutlineNode(node.children, id);
    if (hit) return hit;
  }
  return undefined;
}

/**
 * What joins a label and its heading, in the typography of the document language: "Article 3: Definitions",
 * and in French "Article 3 : Définitions", with a no-break space so that the colon never starts a line.
 */
export function labelSeparator(language: string): string {
  return language.toLowerCase().startsWith('fr') ? '\u00a0: ' : ': ';
}
