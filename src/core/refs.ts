/**
 * Cross-reference engine: finds the references a legal text makes to its own parts ("Article 28(1), point (a)",
 * "l'article 5, paragraphe 2"), tells them apart from references to OTHER acts, resolves the internal ones
 * against a parsed RegDocument and builds the citation graph. No AI, no network: regular expressions only.
 *
 * The engine is language agnostic. Everything a language brings (keywords, number shapes, conjunctions, how an
 * act is named, how "of this Regulation" is said) lives in a Lexicon. Adding German means adding a lexicon.
 *
 * Design rule for doubtful cases: a missing link is harmless, a wrong link misleads a compliance officer.
 * So whenever the owner of a reference is unclear, the reference is marked `external` and never linked.
 */
import { actCelex } from '@/core/act-links';
import type { Article, OutlineNode, RefGraph, RefKind, Reference, RegDocument } from '@/core/model';

export type RefLanguage = 'en' | 'fr';

/** A Reference plus what the model does not carry yet (see the change request on model.ts). */
export type DetectedReference = Reference & {
  /**
   * Set on the reference that opens a range of whole units: "Articles 5 to 14" gives `rangeTo: "14"` on the
   * reference to Article 5 (the reference to Article 14 follows). Not set for ranges of paragraphs or points
   * inside an article ("Article 28(1) to (3)").
   */
  rangeTo?: string;
  /**
   * Set on the reference that opens a range of points or paragraphs inside one unit: "Article 2(1),
   * points (a) to (d)" gives `subRangeTo: "d"` and `subRangeKind: "point"` on the reference to point (a)
   * (the reference to point (d) follows). The units covered are the same, the label is not.
   */
  subRangeTo?: string;
  subRangeKind?: 'paragraph' | 'point';
  /** Enclosing divisions named with the reference, as an id suffix: "Chapter V, Section II" gives "cpt-V". */
  within?: string;
};

type DivisionKind = 'title' | 'chapter' | 'section';
type ActType = 'regulation' | 'directive' | 'decision' | 'recommendation';

// ---------------------------------------------------------------------------------------------
// Lexicons
// ---------------------------------------------------------------------------------------------

/**
 * Language data. Every string is a regular expression source (unicode mode) unless stated otherwise.
 * Sources must not contain capturing groups, except the named groups documented on `Qualifiers`.
 */
interface Lexicon {
  /** Plain words, lower case: [singular, plural]. Capitalised and upper case variants are generated. */
  keywords: Record<RefKind, readonly [string, string]>;
  /** Smaller divisions, singular, read as sections when their number is dotted: "sub-section 4.3.2.3". */
  subdivisions: readonly string[];
  articleNumber: string;
  paragraphNumber: string;
  /** Label of a point as printed: EN "(a)", FR "a)". Parentheses are stripped from the value. */
  pointLabel: string;
  /** A deeper point written right after a label: EN "(a)(ii)", FR "a) ii)". */
  subPoint: string;
  /** Number of an annex, a chapter or a title. */
  divisionNumber: string;
  sectionNumber: string;
  /** Spelled-out numbers, exact match: FR "premier" is 1. */
  aliases: Record<string, string>;
  /** Conjunctions that close an enumeration: "and", "or". */
  and: string;
  /** Range word: "to". */
  to: string;
  /** Words that may sit between two parts of a reference without being one: "first subparagraph". */
  filler: string;
  /** A Part between a reference and its act: "Chapter 2 of Part IV of the LFS". Parts are not references. */
  part: string;
  /** Links a part to the part that contains it: "point (a) OF Article 6". */
  parentLink: string;
  /** Matches the end of "the Annex": a bare keyword is a reference only with its article in front. */
  bareAnnex: string;
  /** Words that may follow an enumerated number when the keyword is singular ("paragraph 9 or 10 of ..."). */
  afterNumber: string;
  qualifiers: Qualifiers;
  /** Matches the end of the text before a reference: FR "son article 5" points at the act named before. */
  possessive: string;
  /** Whole text between two references that share one closing qualifier: ", and ", " et de l'". */
  connector: string;
  /** Acts that can be recognised on their own (numbered, dated, treaties, well known acronyms). */
  acts: string;
  /** Mention of the act being read: "this Regulation". */
  thisAct: string;
  /** Wording of amending provisions: "is amended as follows", "is replaced by the following". */
  amendTrigger: string;
}

interface Qualifiers {
  /** "of this Regulation", "of this Article". */
  internal: string;
  /** "of that Article": the unit named just before. */
  thatUnit: string;
  /** "of that Directive". Named groups: `thatLabel` (as printed), `thatNoun` (the act noun). */
  thatAct: string;
  /** "thereof": the act named just before. */
  backRef: string;
  /** "of Directive 2013/36/EU", "TFEU". Named group: `act` (the act as printed). */
  act: string;
  /** "of the LBC": an abbreviation nobody taught us is still another act. Named group: `unknownLabel`. */
  unknownAct: string;
  /** A preposition left hanging, the act comes later: "Article 5 of, and Annex I to, Directive 2013/36/EU". */
  dangling: string;
}

const LATIN_SUFFIXES = [
  'bis',
  'ter',
  'quater',
  'quinquies',
  'sexies',
  'septies',
  'octies',
  'nonies',
  'decies',
  'undecies',
  'duodecies',
  'terdecies',
  'quaterdecies',
  'quindecies',
  'sexdecies',
  'septdecies',
  'octodecies',
  'novodecies',
  'vicies',
] as const;
const LATIN = LATIN_SUFFIXES.join('|');

const EN_ORDINAL = 'first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last|final|introductory';
const EN_FILLER = String.raw`(?:the\s+)?(?:${EN_ORDINAL})(?:\s+(?:and|or)\s+(?:${EN_ORDINAL}))?\s+(?:(?:sub)?paragraphs?|sentences?|indents?|part|phrase|wording)`;
const EN_ACT_NOUN = String.raw`Regulations?|Directives?|(?:Framework\s+)?Decisions?|Recommendations?`;
const EN_NUM = String.raw`(?:\((?:EU|EC|EEC|ECSC|CFSP|JHA|Euratom)(?:,\s+Euratom)?\)\s+)?(?:No\.?\s+)?\d+/\d+(?:/(?:EU|EC|EEC|JHA|CFSP|Euratom))?`;
const EN_NUMBERED = String.raw`(?:(?:Commission|Council)\s+)?(?:(?:Implementing|Delegated)\s+)?(?:${EN_ACT_NOUN})\s+${EN_NUM}(?:(?:,|,?\s+and)\s+${EN_NUM})*`;
const EN_NAMED = String.raw`Treaty(?:\s+on\s+(?:the\s+Functioning\s+of\s+the\s+)?European\s+Union)?|Treaties|Charter(?:\s+of\s+Fundamental\s+Rights(?:\s+of\s+the\s+European\s+Union)?)?|EEA\s+Agreement`;
const EN_DATED = String.raw`(?:Law|Act)\s+of\s+\d{1,2}\s+[A-Z][a-z]+\s+\d{4}`;
const EN_ACRONYMS = String.raw`TFEU|TEU|GDPR|DORA|CRR|CRD(?:\s?(?:IV|V|VI))?|MiFID(?:\s?II)?|MiFIR|EMIR|PSD\s?[23]|NIS\s?2|AMLD\s?[3-6]?|AMLR|BRRD|SFDR|MiCAR?|CSDR|UCITS|AIFMD|SRMR|SSMR|eIDAS|CSRD|EMD2?|IDD|IORP\s?II|Solvency\s+II|LFS|LPS`;
/** "BRRD Law", "UCITS Law": the Luxembourg law that transposes a directive, not the directive itself. */
const EN_NATIONAL = String.raw`[A-Z][A-Za-z]*[A-Z][A-Z/]*\s+Law`;
const EN_GENERIC = String.raw`(?:(?!Th(?:is|at|ose|e)\s)[A-Z][\w-]*\s+){0,4}(?:${EN_ACT_NOUN}|Laws?|Acts?|Codes?|Circulars?|Constitution|Conventions?|Protocols?|Agreements?|Statutes?|Decrees?|Ordinances?|Guidelines|Rules\s+of\s+Procedure)(?:\s+(?:[A-Z]{2,6}\s+)?(?:No\.?\s+)?\d+[/-]\d+)?`;
/** On the same line only: the next one may start with a number, "2. The institution ...". */
const GAP = String.raw`[^\S\r\n]+`;
/**
 * Words after an acronym that make it the name of another act: "MiFID II Delegated Regulation", "SFDR RTS",
 * "AIFMD Regulation", "CRR II", "EMIR Refit". They stay in the name, and act-links.ts gives such a name no link.
 */
const EN_LEVEL = `[Ll]evel${GAP}[123]`;
const EN_DERIVED = String.raw`(?:${GAP}(?:(?:(?:${EN_LEVEL}|[Dd]elegated|[Ii]mplementing|[Aa]mending|[Tt]ransposing|(?:[Rr]egulatory|[Ii]mplementing)${GAP}[Tt]echnical)${GAP})*(?:[Rr]egulations?|[Dd]irectives?|[Dd]ecisions?|[Ss]tandards|[Gg]uidelines|Acts?|Laws?)|${EN_LEVEL}|RTSs?|ITSs?|[Rr]efit|REFIT|[Qq]uick${GAP}[Ff]ix|(?:I{2,3}|[2-9])(?:\.\d)?)(?![\p{L}\p{N}_]))?`;
const EN_SPECIFIC = `${EN_NUMBERED}|${EN_NAMED}|${EN_DATED}|${EN_NATIONAL}|(?:${EN_ACRONYMS})${EN_DERIVED}`;

const EN: Lexicon = {
  keywords: {
    article: ['article', 'articles'],
    paragraph: ['paragraph', 'paragraphs'],
    point: ['point', 'points'],
    annex: ['annex', 'annexes'],
    chapter: ['chapter', 'chapters'],
    section: ['section', 'sections'],
    title: ['title', 'titles'],
    recital: ['recital', 'recitals'],
  },
  subdivisions: ['sub-section', 'subsection', 'sub-chapter', 'subchapter'],
  articleNumber: String.raw`\d+(?:-\d+)?[a-z]{0,2}`,
  paragraphNumber: String.raw`\(\d+[a-z]?\)|\d+[a-z]?`,
  pointLabel: String.raw`\((?:\d+[a-z]?|[a-z]{1,5})\)|\d+[a-z]?`,
  subPoint: String.raw`\((?:\d+|[a-z]{1,5})\)`,
  divisionNumber: String.raw`[IVXLCDM]+[a-z]?|\d+[a-z]?`,
  sectionNumber: String.raw`[IVXLCDM]+|\d+(?:\.\d+)*[a-z]?|[A-Z]`,
  aliases: {},
  and: 'and|or',
  to: 'to',
  filler: EN_FILLER,
  part: String.raw`of\s+(?:the\s+)?Part\s+(?:[IVXLC]+|\d+|[A-Z][a-z]+)`,
  parentLink: String.raw`of\s+(?:${EN_FILLER}\s+of\s+)?(?:the\s+)?`,
  bareAnnex: String.raw`(?<![\p{L}])(?:[Tt]he|of)\s+Annex$`,
  afterNumber: 'of|to|thereof|and|or|shall|is|are|may|apply|applies|do|does',
  qualifiers: {
    internal: String.raw`(?:of|to|in)\s+this\s+(?:Regulation|Directive|Decision|Recommendation|Article|paragraph|subparagraph|point|Chapter|Section|Title|Annex|Part)`,
    thatUnit: String.raw`of\s+(?:that|the\s+same)\s+(?:Article|paragraph|subparagraph|point|Chapter|Section|Title|Annex)`,
    thatAct: String.raw`(?:of|to)\s+(?<thatLabel>(?:that|those|the\s+said|the\s+same)\s+(?<thatNoun>${EN_ACT_NOUN}|Treaty|Treaties|Law|Act|Code|Convention|Agreement|Protocol))`,
    backRef: 'thereof|thereto',
    // The preposition may only be dropped in front of an acronym on the same line: "Article 107 TFEU".
    act: String.raw`(?:(?:of|to)\s+(?:the\s+)?(?:amended\s+)?|(?<![\r\n]\s*)(?=(?:${EN_ACRONYMS})(?![\p{L}\p{N}_])))(?<act>${EN_SPECIFIC}|${EN_GENERIC})`,
    unknownAct: String.raw`of\s+the\s+(?<unknownLabel>[A-Z]{2,}[A-Za-z0-9/]*(?:[\u2019']s)?(?:\s+(?:[Gg]uidelines|[Ll]aw|[Rr]egulations?|[Dd]irective))?)`,
    dangling: String.raw`(?:of|to),`,
  },
  possessive: String.raw`(?<![\p{L}])its\s+$`,
  connector: String.raw`^(?:\s*,\s*|\s*,?\s+(?:and|or)\s+)(?:(?:in|to|of|with|under|by|from)\s+)?$`,
  acts: EN_SPECIFIC,
  thisAct: String.raw`[Tt]his\s+(?:Regulation|Directive|Decision)`,
  amendTrigger: String.raw`(?:is|are)\s+(?:hereby\s+)?amended\s+as\s+follows|(?:is|are)\s+replaced\s+by\s+the\s+following|the\s+following\s+(?:[\p{L}-]+\s+){1,4}(?:is|are)\s+(?:added|inserted)|(?:is|are)\s+(?:hereby\s+)?amended\s+in\s+accordance\s+with`,
};

const FR_ORDINAL = String.raw`premi(?:er|\u00e8re)|deuxi\u00e8me|seconde?|troisi\u00e8me|quatri\u00e8me|cinqui\u00e8me|sixi\u00e8me|septi\u00e8me|huiti\u00e8me|neuvi\u00e8me|dixi\u00e8me|derni(?:er|\u00e8re)`;
const FR_FILLER = String.raw`(?:(?:${FR_ORDINAL})(?:\s+(?:et|ou)\s+(?:${FR_ORDINAL}))?\s+(?:alin\u00e9as?|phrases?|tirets?)|(?:phrase|partie)\s+introductive)`;
const FR_OF = String.raw`(?:du|de\s+la|de\s+l[\u2019']|des)\s*`;
const FR_ACT_NOUN = String.raw`[Rr]\u00e8glements?|[Dd]irectives?|[Dd]\u00e9cisions?(?:-cadres?)?|[Rr]ecommandations?`;
const FR_NUM = String.raw`(?:\((?:UE|CE|CEE|CECA|PESC|JAI|Euratom)(?:,\s+Euratom)?\)\s+)?(?:n[o\u00b0\u00ba]\s*)?\d+/\d+(?:/(?:UE|CE|CEE|JAI|PESC|Euratom))?`;
const FR_NUMBERED = String.raw`(?:${FR_ACT_NOUN})(?:\s+(?:d\u00e9l\u00e9gu\u00e9e?s?|d[\u2019']ex\u00e9cution))?\s+${FR_NUM}(?:(?:,|,?\s+et)\s+${FR_NUM})*`;
const FR_NAMED = String.raw`[Tt]rait\u00e9s?(?:\s+sur\s+(?:le\s+fonctionnement\s+de\s+)?l[\u2019']Union\s+europ\u00e9enne)?|[Cc]harte(?:\s+des\s+droits\s+fondamentaux(?:\s+de\s+l[\u2019']Union\s+europ\u00e9enne)?)?|accord\s+EEE|Constitution`;
const FR_DATED = String.raw`(?:[Ll]ois?|[Rr]\u00e8glements?\s+grand-ducal|[Aa]rr\u00eat\u00e9s?(?:\s+grand-ducal)?|[Dd]\u00e9crets?|[Oo]rdonnances?)(?:\s+modifi\u00e9e?)?\s+du\s+\d{1,2}(?:er)?\s+\p{L}+\s+\d{4}`;
const FR_ACRONYMS = String.raw`TFUE|TUE|RGPD|DORA|CRR|CRD(?:\s?(?:IV|V|VI))?|MiFID(?:\s?II)?|MiFIR|EMIR|DSP\s?[23]|PSD\s?[23]|NIS\s?2|SRI\s?2|BRRD|SFDR|MiCAR?|CSDR|OPCVM|AIFMD|eIDAS|CSRD|Solvabilit\u00e9\s+II|LSF|LSP|LFS|LPS`;
/** As EN_DERIVED: "CRR II", "directive BRRD II", "r\u00e8glement EMIR Refit", "SFDR de niveau 2". */
const FR_DERIVED = String.raw`(?:${GAP}(?:(?:de${GAP})?[Nn]iveau${GAP}[123]|RTS|ITS|NTR|[Rr]efit|REFIT|(?:I{2,3}|[2-9])(?:\.\d)?)(?![\p{L}\p{N}_]))?`;
/** "Loi BRRD", "r\u00e8glement DORA". "R\u00e8glement CSSF N\u00b0 12-02" is not one: its number says which. */
const FR_CALLED = String.raw`(?:[Ll]oi|[Rr]\u00e8glement|[Dd]irective)\s+(?!(?:CSSF|BCL|CAA|UE|CEE?)(?![A-Z]))(?:(?:${FR_ACRONYMS})${FR_DERIVED}|[A-Z]{2,}(?:/[A-Z]+)?)`;
const FR_GENERIC = String.raw`(?:${FR_ACT_NOUN}|[Ll]ois?|[Cc]ode(?:\s+(?:de\s+la\s+|de\s+|du\s+|des\s+)?\p{L}+)?|[Cc]irculaires?|[Cc]onventions?|[Pp]rotocoles?|[Aa]ccords?|[Ss]tatuts?|[Aa]rr\u00eat\u00e9s?|[Dd]\u00e9crets?|[Oo]rdonnances?)(?:\s+(?:grand-ducal|CSSF|BCL|CAA))?(?:\s+(?:[Nn]\u00b0|n[o\u00ba])?\s*\d+[/-]\d+)?`;
const FR_SPECIFIC = `${FR_NUMBERED}|${FR_NAMED}|${FR_DATED}|${FR_CALLED}|(?:${FR_ACRONYMS})${FR_DERIVED}`;

const FR: Lexicon = {
  keywords: {
    article: ['article', 'articles'],
    paragraph: ['paragraphe', 'paragraphes'],
    point: ['point', 'points'],
    annex: ['annexe', 'annexes'],
    chapter: ['chapitre', 'chapitres'],
    section: ['section', 'sections'],
    title: ['titre', 'titres'],
    recital: ['consid\u00e9rant', 'consid\u00e9rants'],
  },
  subdivisions: ['sous-section', 'sous-chapitre'],
  articleNumber: String.raw`premier|\d+(?:-\d+)?(?:(?:${LATIN})|[a-z]{0,2}(?:\s(?:${LATIN}))?)`,
  paragraphNumber: String.raw`1er|\(\d+[a-z]?\)|\d+(?:(?:${LATIN})|[a-z]?(?:\s(?:${LATIN}))?)`,
  pointLabel: String.raw`\(?(?:\d+[a-z]?|[a-z]{1,5})\)|\d+[a-z]?|[a-z](?=,)`,
  subPoint: String.raw`\s?\(?(?:\d+|[a-z]{1,5})\)`,
  divisionNumber: String.raw`Ier|[IVXLCDM]+[a-z]?|\d+[a-z]?`,
  sectionNumber: String.raw`Ier|[IVXLCDM]+|\d+(?:\.\d+)*[a-z]?|[A-Z]`,
  aliases: { premier: '1', '1er': '1', Ier: 'I' },
  and: 'et|ou',
  to: String.raw`\u00e0`,
  filler: FR_FILLER,
  part: String.raw`de\s+la\s+[Pp]artie\s+(?:[IVXLC]+|\d+)`,
  parentLink: String.raw`${FR_OF}(?:${FR_FILLER}\s+${FR_OF})?`,
  bareAnnex: String.raw`(?<![\p{L}])[Ll][\u2019']annexe$`,
  afterNumber: String.raw`du|de|des|dudit|et|ou|est|sont|ne|s[\u2019']appliquent?|peut|peuvent`,
  qualifiers: {
    internal: String.raw`(?:du|au)\s+pr\u00e9sent\s+(?:r\u00e8glement|article|paragraphe|alin\u00e9a|point|chapitre|titre)|(?:de|\u00e0)\s+la\s+pr\u00e9sente\s+(?:directive|d\u00e9cision|recommandation|section|sous-section|annexe|partie)`,
    thatUnit: String.raw`(?:dudit|du\s+m\u00eame|de\s+ce)\s+(?:article|paragraphe|alin\u00e9a|point|chapitre|titre)|de\s+cet\s+article|(?:de\s+ladite|de\s+la\s+m\u00eame|de\s+cette)\s+(?:section|annexe)`,
    // "de" is fused in "dudit" and separate in "de ladite": only the separate one stays out of the printed label.
    thatAct: String.raw`(?:de\s+)?(?<thatLabel>(?:dudit|du\s+m\u00eame|desdits|desdites|(?<=de\s)(?:ce|ladite|la\s+m\u00eame|cette|ces))\s+(?<thatNoun>r\u00e8glements?|directives?|d\u00e9cisions?(?:-cadres?)?|recommandations?|trait\u00e9s?|lois?|code|conventions?|accords?|protocoles?))`,
    backRef: String.raw`de\s+(?:celui|celle|ceux|celles)-ci`,
    act: String.raw`(?:${FR_OF}|(?<![\r\n]\s*)(?=(?:${FR_ACRONYMS})(?![\p{L}\p{N}_])))(?<act>${FR_SPECIFIC}|${FR_GENERIC})`,
    unknownAct: String.raw`(?:du|de\s+la)\s+(?<unknownLabel>[A-Z]{2,}[A-Za-z0-9/]*)`,
    // French repeats the preposition instead: "de l'article 5 et de l'annexe I de la directive".
    dangling: '(?!)',
  },
  possessive: String.raw`(?<![\p{L}])(?:son|ses)\s+$`,
  connector: String.raw`^(?:\s*,\s*|\s*,?\s+(?:et|ou)\s+)(?:(?:\u00e0|de|dans|par|avec|sur)\s+)?(?:l[\u2019']|(?:les|aux|des|du|au|la|le)\s+)?$`,
  acts: FR_SPECIFIC,
  thisAct: String.raw`pr\u00e9sente?\s+(?:r\u00e8glement|directive|d\u00e9cision)`,
  amendTrigger: String.raw`(?:est|sont)\s+modifi\u00e9e?s?\s+comme\s+suit|(?:est|sont)\s+remplac\u00e9e?s?\s+par\s+le\s+texte\s+suivant|(?:le|la|les)\s+(?:[\p{L}-]+\s+){1,3}suivante?s?\s+(?:est|sont)\s+(?:ajout\u00e9|ins\u00e9r\u00e9)e?s?|le\s+texte\s+suivant\s+est\s+(?:ajout\u00e9|ins\u00e9r\u00e9)|(?:est|sont)\s+modifi\u00e9e?s?\s+conform\u00e9ment`,
};

// Adding a language: its lexicon here, its tags in refLanguage(), its act nouns in ACT_TYPE_WORDS.
const LEXICONS: Record<RefLanguage, Lexicon> = { en: EN, fr: FR };

/** 'en' | 'fr' when the language is supported, undefined otherwise (then no reference is detected). */
export function refLanguage(language: string): RefLanguage | undefined {
  const known: Record<string, RefLanguage> = { en: 'en', eng: 'en', fr: 'fr', fra: 'fr', fre: 'fr' };
  return known[language.trim().toLowerCase().split(/[-_]/)[0] ?? ''];
}

// ---------------------------------------------------------------------------------------------
// Engine: regular expressions compiled once per language
// ---------------------------------------------------------------------------------------------

const KINDS: readonly RefKind[] = ['article', 'paragraph', 'point', 'annex', 'chapter', 'section', 'title', 'recital'];

/** Kinds that may follow a kind in a descending chain: "Article 28(1), point (a)", "Chapter V, Section II". */
const CHILDREN: Record<RefKind, readonly RefKind[]> = {
  title: ['chapter', 'section'],
  chapter: ['section'],
  section: ['point'],
  annex: ['section', 'paragraph', 'point'],
  article: ['paragraph', 'point'],
  paragraph: ['point'],
  point: ['point'],
  recital: [],
};

/**
 * Containers that are only named after what they contain: "Article 2 of the Annex to Recommendation 2003/361/EC".
 * Without this, "Article 2" would be read as an article of the act itself. The descending form is left out:
 * in "as set out in Annex I, Article 5 shall apply", Article 5 is not part of the annex.
 */
const ASCENDING_ONLY: Partial<Record<RefKind, readonly RefKind[]>> = { annex: ['article'] };

/** Id prefixes used by the adapters for outline nodes ("cpt-II", "tis-II.cpt-I.sct-3"). */
const DIVISION_PREFIX: Record<DivisionKind, string> = { title: 'tis', chapter: 'cpt', section: 'sct' };

// Unicode aware word boundaries: \b does not know accented letters, and "sub-paragraph 2" is not "paragraph 2".
const LEFT = String.raw`(?<![\p{L}\p{N}_-])`;
const RIGHT = String.raw`(?![\p{L}\p{N}_])`;
/** "(1)", "(a)", "(iv)" glued to a number: "Article 6(1)(a)". */
const SUB = String.raw`\((?:\d+[a-z]?|[a-z]{1,5})\)`;
/** "Article 5 000 EUR" and "5 %" are amounts, not references. */
const NOT_AMOUNT = String.raw`(?!\s?\d{3}(?!\d))(?!\s?%)`;

interface Engine {
  lexicon: Lexicon;
  head: RegExp;
  keywordAt: RegExp;
  keywordKinds: Map<string, { kind: RefKind; plural: boolean }>;
  space: RegExp;
  items: Record<RefKind, RegExp>;
  enumSeparator: RegExp;
  strictEnd: RegExp;
  forwardSeparator: RegExp;
  parentSeparator: RegExp;
  qualifier: RegExp;
  connector: RegExp;
  possessive: RegExp;
  bareAnnex: RegExp;
  acts: RegExp;
  thisAct: RegExp;
  amendTrigger: RegExp;
}

/**
 * Compiles a source in unicode mode. Every `\s` of the lexicons becomes "white space except line breaks":
 * adapters and the page linker both put a line break between two blocks of text, and a reference never runs
 * from one block into the next (a table header "Paragraph" above a cell "2" is not "Paragraph 2").
 * No-break spaces still match: EUR-Lex prints "Article&nbsp;28".
 */
function compile(source: string, flags: 'u' | 'gu' | 'yu'): RegExp {
  return new RegExp(source.replaceAll(String.raw`\s`, String.raw`[^\S\r\n]`), flags);
}

function keywordVariants(word: string): string[] {
  return [word, word.charAt(0).toUpperCase() + word.slice(1), word.toUpperCase()];
}

function buildEngine(lexicon: Lexicon): Engine {
  const keywordKinds = new Map<string, { kind: RefKind; plural: boolean }>();
  const words: string[] = [];
  for (const kind of KINDS) {
    const [singular, plural] = lexicon.keywords[kind];
    keywordKinds.set(singular, { kind, plural: false });
    keywordKinds.set(plural, { kind, plural: true });
    words.push(...keywordVariants(singular), ...keywordVariants(plural));
  }
  // Only with a dotted number, which is unique in a circular: "sub-section 4.3.2.3". "Sub-section 1" of a
  // regulation restarts in every section and must not be read as "Section 1".
  for (const singular of lexicon.subdivisions) {
    const plural = `${singular}s`;
    keywordKinds.set(singular, { kind: 'section', plural: false });
    keywordKinds.set(plural, { kind: 'section', plural: true });
    for (const word of [...keywordVariants(singular), ...keywordVariants(plural)]) {
      words.push(String.raw`${word}(?=\s+\d+\.\d)`);
    }
  }
  // Longest first, so that "articles" is never read as "article" followed by an "s".
  const keywords = words.sort((a, b) => b.length - a.length).join('|');

  const withSubs = (main: string): RegExp =>
    compile(`(?:(${main})((?:${SUB})*)|((?:${SUB})+))${RIGHT}${NOT_AMOUNT}`, 'yu');
  const plain = (main: string, tail = ''): RegExp => compile(`(${main})${tail}${RIGHT}${NOT_AMOUNT}`, 'yu');
  const items: Record<RefKind, RegExp> = {
    article: withSubs(lexicon.articleNumber),
    paragraph: withSubs(lexicon.paragraphNumber),
    point: plain(lexicon.pointLabel, `(?:${lexicon.subPoint})*`),
    annex: plain(lexicon.divisionNumber),
    chapter: plain(lexicon.divisionNumber),
    title: plain(lexicon.divisionNumber),
    section: plain(lexicon.sectionNumber),
    recital: plain(String.raw`\(?\d+\)?`),
  };

  const comma = String.raw`(?:\s*,)?\s+`;
  const { qualifiers } = lexicon;
  return {
    lexicon,
    head: compile(`${LEFT}(?:${keywords})${RIGHT}`, 'gu'),
    keywordAt: compile(`(?:${keywords})${RIGHT}`, 'yu'),
    keywordKinds,
    space: compile(String.raw`\s+`, 'yu'),
    items,
    // 1: closing conjunction, 2: range, 3: comma. The conjunction comes first because of ", and".
    enumSeparator: compile(
      String.raw`(\s*,?\s+(?:${lexicon.and})\s+)|(\s+(?:${lexicon.to})\s+|\s?\u2013\s?)|(\s*,\s*)`,
      'yu',
    ),
    strictEnd: compile(
      String.raw`(?=\s*(?:[,;:)\]\r\n\u2019\u00bb'"]|\.(?!\d)|$)|\s+(?:${lexicon.afterNumber})${RIGHT})`,
      'yu',
    ),
    forwardSeparator: compile(`${comma}(?:(?:${lexicon.filler})${comma})*`, 'yu'),
    parentSeparator: compile(`${comma}(?:${lexicon.parentLink})`, 'yu'),
    // Not through compile(): an act named on the next line still makes the reference external, the safe side.
    qualifier: new RegExp(
      `(?:${comma}(?:${lexicon.filler}|${lexicon.part}))*${comma}(?:(?<internal>${qualifiers.internal})|(?<thatUnit>${qualifiers.thatUnit})|${qualifiers.thatAct}|(?<backRef>${qualifiers.backRef})|${qualifiers.act}|${qualifiers.unknownAct}|(?<dangling>${qualifiers.dangling}))${RIGHT}`,
      'yu',
    ),
    connector: compile(lexicon.connector, 'u'),
    possessive: compile(lexicon.possessive, 'u'),
    bareAnnex: compile(lexicon.bareAnnex, 'u'),
    acts: compile(`${LEFT}(?:${lexicon.acts})${RIGHT}`, 'gu'),
    thisAct: compile(`${LEFT}(?:${lexicon.thisAct})${RIGHT}`, 'gu'),
    amendTrigger: compile(`${LEFT}(?:${lexicon.amendTrigger})${RIGHT}`, 'gu'),
  };
}

const ENGINES = new Map<RefLanguage, Engine>();

function engineFor(language: RefLanguage): Engine {
  let engine = ENGINES.get(language);
  if (!engine) {
    engine = buildEngine(LEXICONS[language]);
    ENGINES.set(language, engine);
  }
  return engine;
}

/** Runs a sticky expression at a given offset. */
function execAt(regex: RegExp, text: string, position: number): RegExpExecArray | null {
  regex.lastIndex = position;
  return regex.exec(text);
}

// ---------------------------------------------------------------------------------------------
// Parsing: parts, enumerations, chains
// ---------------------------------------------------------------------------------------------

interface Division {
  kind: DivisionKind;
  number: string;
}

/** What a reference names, level by level. */
interface Values {
  article?: string;
  paragraph?: string;
  point?: string;
  annex?: string;
  recital?: string;
  /** Outermost first: "Chapter V, Section II" gives [chapter V, section II]. */
  divisions?: Division[];
}

/** One element of an enumeration: "Articles 5" and "6" in "Articles 5 and 6". */
interface Item {
  start: number;
  end: number;
  values: Values;
  /** Number at the level of the keyword; empty for "(2)" in "Article 28(1) and (2)". */
  number: string;
  /** False for "(2)", which only restates a lower level. */
  main: boolean;
  /** Number of the item that closes the range opened by this one. */
  rangeEnd?: string;
}

/** A keyword and its enumeration: "Articles 5, 6 and 7". */
interface Part {
  kind: RefKind;
  plural: boolean;
  items: Item[];
  end: number;
}

interface Scan {
  text: string;
  engine: Engine;
}

function normalizeNumber(raw: string, lexicon: Lexicon): string {
  const value = raw.replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  return lexicon.aliases[value] ?? value;
}

function subLabels(subs: string | undefined): string[] {
  return Array.from((subs ?? '').matchAll(/\(([^)]+)\)/g), (match) => match[1] ?? '');
}

/** "28" with "(1)(a)": a numeric first level is a paragraph, a letter is a point. */
function valuesWithSubs(kind: 'article' | 'paragraph', number: string, subs: string[]): Values {
  const [first, second] = subs;
  if (kind === 'paragraph') return first === undefined ? { paragraph: number } : { paragraph: number, point: first };
  if (first === undefined) return { article: number };
  if (!/^\d/.test(first)) return { article: number, point: first };
  return second === undefined
    ? { article: number, paragraph: first }
    : { article: number, paragraph: first, point: second };
}

/** "(2)" after "Article 28(1)": restates the level that the previous element ended on. */
function valuesOfBareSubs(previous: Values, subs: string[]): Values | undefined {
  const [first, second] = subs;
  if (first === undefined) return undefined;
  const numeric = /^\d/.test(first);
  // "(b)" only continues an element that ended on a point, "(2)" one that ended on a paragraph or a point.
  // Otherwise it is a list label of the text: "(a) comply with Article 5(1) and (b) notify ...".
  if (
    previous.point === undefined &&
    (!numeric || previous.article === undefined || previous.paragraph === undefined)
  ) {
    return undefined;
  }
  const values: Values = { ...previous };
  const previousPointIsNumeric = previous.point !== undefined && /^\d/.test(previous.point);
  if (numeric && previous.paragraph !== undefined && !previousPointIsNumeric) {
    values.paragraph = first;
    delete values.point;
    if (second !== undefined) values.point = second;
  } else {
    values.point = first;
  }
  return values;
}

/** `previous` is the element before it in the enumeration, `strict` is set after a singular keyword. */
function parseItem(
  scan: Scan,
  kind: RefKind,
  position: number,
  previous: Item | undefined,
  strict: boolean,
): Item | undefined {
  const { engine, text } = scan;
  const match = execAt(engine.items[kind], text, position);
  if (!match) return undefined;
  const end = position + match[0].length;
  const main = match[1];
  if (main === undefined) {
    const values = previous ? valuesOfBareSubs(previous.values, subLabels(match[3])) : undefined;
    return values ? { start: position, end, values, number: '', main: false } : undefined;
  }
  // A bare number after "and" is only trusted after a plural keyword, or when what follows is harmless:
  // "paragraph 9 or 10, a summary" is an enumeration, "Article 5 and 12 months" is not.
  if (strict && previous && !execAt(engine.strictEnd, text, end)) return undefined;
  // "articles 11, paragraphe 4, et 24, paragraphe 5": a number with a paragraph of its own is an article.
  if (previous && kind === 'paragraph') {
    const separator = execAt(engine.forwardSeparator, text, end);
    const word = separator && execAt(engine.keywordAt, text, end + separator[0].length);
    if (word && engine.keywordKinds.get(word[0].toLowerCase())?.kind === 'paragraph') return undefined;
  }
  const number = normalizeNumber(main, engine.lexicon);
  let values: Values;
  if (kind === 'article' || kind === 'paragraph') values = valuesWithSubs(kind, number, subLabels(match[2]));
  else if (kind === 'point') values = { point: number };
  else if (kind === 'annex') values = { annex: number };
  else if (kind === 'recital') values = { recital: number };
  else values = { divisions: [{ kind, number }] };
  return { start: position, end, values, number, main: true };
}

function parsePart(scan: Scan, position: number): Part | undefined {
  const { engine, text } = scan;
  const keyword = execAt(engine.keywordAt, text, position);
  const info = keyword ? engine.keywordKinds.get(keyword[0].toLowerCase()) : undefined;
  if (!keyword || !info) return undefined;
  const { kind, plural } = info;
  const keywordEnd = position + keyword[0].length;
  const space = execAt(engine.space, text, keywordEnd);
  let first = space ? parseItem(scan, kind, keywordEnd + space[0].length, undefined, false) : undefined;
  if (!first) {
    // "the Annex" of an act with a single annex.
    const before = text.slice(Math.max(0, position - 8), keywordEnd);
    if (kind !== 'annex' || plural || !engine.bareAnnex.test(before)) return undefined;
    first = { start: position, end: keywordEnd, values: { annex: '' }, number: '', main: true };
  }
  first.start = position;

  const items = [first];
  let end = first.end;
  let cursor = first.end;
  let previous = first;
  // Elements after a comma only count once a conjunction or a range closes the list: in
  // "Article 4(1), point (36), of Directive ..., Article 3(1)" the commas do not enumerate anything.
  let pending: Item[] = [];
  for (;;) {
    const separator = execAt(engine.enumSeparator, text, cursor);
    if (!separator) break;
    const isRange = separator[2] !== undefined;
    if (isRange && !plural && separator[0].includes('\u2013')) break;
    const next = parseItem(scan, kind, cursor + separator[0].length, previous, !plural);
    if (!next) break;
    if (isRange && previous.main && next.main) previous.rangeEnd = next.number;
    if (isRange || separator[1] !== undefined) {
      items.push(...pending, next);
      pending = [];
      end = next.end;
    } else {
      pending.push(next);
    }
    previous = next;
    cursor = next.end;
  }
  return { kind, plural, items, end };
}

/** A reference being built: values are kept apart until the scope is settled. */
interface Draft {
  start: number;
  end: number;
  values: Values;
  /** Kind of the keyword that owns `rangeEnd`. */
  partKind: RefKind;
  rangeEnd?: string;
  scope: 'internal' | 'external';
  externalAct?: string;
  /** "of this Regulation" was printed. */
  explicit: boolean;
}

interface Chain {
  drafts: Draft[];
  /** "Articles ...": more numbers may follow the act that closes the first ones. */
  articles: boolean;
  start: number;
  end: number;
}

function mergeValues(context: Values, kind: RefKind, values: Values): Values {
  const merged: Values = { ...context, ...values };
  // "point (a), point (ii)": the reference stays on the outer point.
  if (kind === 'point' && context.point !== undefined) merged.point = context.point;
  if (context.divisions || values.divisions) {
    merged.divisions = [...(context.divisions ?? []), ...(values.divisions ?? [])];
  }
  return merged;
}

function parseChain(scan: Scan, position: number): Chain | undefined {
  const { engine, text } = scan;
  const head = parsePart(scan, position);
  if (!head) return undefined;

  // Descending: "Article 28(1), point (a)", "paragraph 1, second subparagraph, point (a)".
  const forward = [head];
  let end = head.end;
  for (;;) {
    const separator = execAt(engine.forwardSeparator, text, end);
    const part = separator ? parsePart(scan, end + separator[0].length) : undefined;
    const last = forward[forward.length - 1];
    if (!part || !last || !CHILDREN[last.kind].includes(part.kind)) break;
    forward.push(part);
    end = part.end;
  }

  // Ascending: "point (a) of Article 6(1)", "point 4 of Section A of Annex I". Each step up may itself go
  // down again, as long as it stays above what it contains: "point a) de l'article 6, paragraphe 1".
  const ancestors: Part[][] = [];
  let top = head.kind;
  let extendedEnd = end;
  for (;;) {
    const separator = execAt(engine.parentSeparator, text, end);
    const part = separator ? parsePart(scan, end + separator[0].length) : undefined;
    if (!part || !(CHILDREN[part.kind].includes(top) || ASCENDING_ONLY[part.kind]?.includes(top))) break;
    const group = [part];
    ancestors.push(group);
    end = part.end;
    extendedEnd = part.items[0]?.end ?? part.end;
    // "paragraph 1 of Articles 5 and 6": the first article owns the paragraph, the second stands alone.
    if (part.items.length > 1) break;
    for (;;) {
      const next = execAt(engine.forwardSeparator, text, end);
      const inner = next ? parsePart(scan, end + next[0].length) : undefined;
      const last = group[group.length - 1];
      if (!inner || !last || inner.items.length !== 1) break;
      if (!CHILDREN[last.kind].includes(inner.kind) || !CHILDREN[inner.kind].includes(top)) break;
      group.push(inner);
      end = inner.end;
      extendedEnd = end;
    }
    top = part.kind;
  }

  let context: Values = {};
  for (const part of [...ancestors].reverse().flat()) {
    const owner = part.items[0];
    if (owner) context = mergeValues(context, part.kind, owner.values);
  }

  // One draft per enumerated element. The last element of a part carries on into the next part:
  // "article 6, paragraphe 1, points a) et b)" gives "article 6, paragraphe 1, points a)" and "b)".
  const drafts: Draft[] = [];
  let carriedStart: number | undefined;
  forward.forEach((part, partIndex) => {
    const isLastPart = partIndex === forward.length - 1;
    part.items.forEach((item, itemIndex) => {
      const values = mergeValues(context, part.kind, item.values);
      const start = itemIndex === 0 && carriedStart !== undefined ? carriedStart : item.start;
      if (itemIndex === part.items.length - 1 && !isLastPart) {
        context = values;
        carriedStart = start;
        return;
      }
      drafts.push({
        start,
        end: item.end,
        values,
        partKind: part.kind,
        rangeEnd: item.rangeEnd,
        scope: 'internal',
        explicit: false,
      });
    });
  });
  // "articles 11, paragraphe 4, et 24-7, paragraphe 4": the plural goes on after the paragraph of the first one.
  while (head.plural && head.kind === 'article' && forward.length > 1 && ancestors.length === 0) {
    const separator = execAt(engine.enumSeparator, text, end);
    const item = separator?.[1] && parseItem(scan, 'article', end + separator[0].length, undefined, false);
    if (!item) break;
    const inner = execAt(engine.forwardSeparator, text, item.end);
    const part = inner ? parsePart(scan, item.end + inner[0].length) : undefined;
    const child = part && CHILDREN.article.includes(part.kind) ? part : undefined;
    if (!child && !execAt(engine.strictEnd, text, item.end)) break;
    const common = { scope: 'internal', explicit: false } as const;
    if (!child) drafts.push({ start: item.start, end: item.end, values: item.values, partKind: 'article', ...common });
    child?.items.forEach((own, at) => {
      const values = mergeValues(item.values, child.kind, own.values);
      const { rangeEnd } = own;
      drafts.push({
        start: at === 0 ? item.start : own.start,
        end: own.end,
        values,
        partKind: child.kind,
        ...(rangeEnd === undefined ? {} : { rangeEnd }),
        ...common,
      });
    });
    end = child?.end ?? item.end;
  }
  const lastDraft = drafts[drafts.length - 1];
  if (lastDraft && ancestors.length > 0) lastDraft.end = extendedEnd;
  const outermost = ancestors[ancestors.length - 1]?.[0];
  for (const item of outermost?.items.slice(1) ?? []) {
    const partKind = outermost?.kind ?? top;
    drafts.push({
      start: item.start,
      end: item.end,
      values: item.values,
      partKind,
      rangeEnd: item.rangeEnd,
      scope: 'internal',
      explicit: false,
    });
  }
  return { drafts, articles: head.plural && head.kind === 'article', start: position, end };
}

// ---------------------------------------------------------------------------------------------
// Acts named in the text, amending provisions
// ---------------------------------------------------------------------------------------------

interface ActMention {
  start: number;
  end: number;
  label: string;
  type?: ActType;
}

/** Act nouns in every supported language: the type must also be readable from a CELEX number or a title. */
const ACT_TYPE_WORDS: readonly (readonly [ActType, RegExp])[] = [
  ['regulation', /regulation|r[\u00e8e]glement|verordnung/i],
  ['directive', /directive|richtlinie/i],
  ['decision', /decision|d[\u00e9e]cision|beschluss/i],
  ['recommendation', /recomm[ae]ndation|empfehlung/i],
];

function actType(label: string): ActType | undefined {
  return ACT_TYPE_WORDS.find(([, pattern]) => pattern.test(label))?.[0];
}

function findActs(scan: Scan): ActMention[] {
  return Array.from(scan.text.matchAll(scan.engine.acts), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
    label: match[0],
    type: actType(match[0]),
  }));
}

/** Last mention that ends at or before `position`. Mentions are in text order: binary search, then walk back. */
function lastBefore<T extends { end: number }>(mentions: readonly T[], position: number, accept?: (m: T) => boolean) {
  let low = 0;
  let high = mentions.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if ((mentions[middle]?.end ?? Number.POSITIVE_INFINITY) <= position) low = middle + 1;
    else high = middle;
  }
  for (let index = low - 1; index >= 0; index--) {
    const mention = mentions[index];
    if (mention && (!accept || accept(mention))) return mention;
  }
  return undefined;
}

/** A stretch of text that rewrites another act: references in it belong to that act. */
interface AmendingContext {
  start: number;
  act?: string;
  /** Offset of the first quoted replacement text: before it, "of this Regulation" still means the act being read. */
  firstQuote: number;
}

/** Offset where the sentence holding `position` starts. */
function sentenceStart(text: string, position: number): number {
  for (let index = position - 1; index > 0; index--) {
    if (/\s/.test(text.charAt(index)) && '.;:'.includes(text.charAt(index - 1))) return index;
  }
  return 0;
}

function findAmendingContexts(scan: Scan, acts: () => ActMention[]): AmendingContext[] {
  const { engine, text } = scan;
  const contexts: AmendingContext[] = [];
  const quotes = /[\u2018\u201c\u00ab"]/g;
  let quotesLeft = true;
  let previousEnd = 0;
  for (const trigger of text.matchAll(engine.amendTrigger)) {
    // The amended act is the subject of the sentence: "Regulation (EU) No 648/2012 is amended as follows".
    // An act quoted inside the replacement text is never the subject: a sentence break separates them.
    const nearest = lastBefore(acts(), trigger.index);
    const gap = nearest ? text.slice(nearest.end, trigger.index) : '';
    const subject =
      nearest && nearest.start >= previousEnd && gap.length <= 120 && !/[.;:]/.test(gap) ? nearest : undefined;
    previousEnd = trigger.index + trigger[0].length;
    if (!subject && contexts.length > 0) continue;
    quotes.lastIndex = previousEnd;
    const quote: RegExpExecArray | null = quotesLeft ? quotes.exec(text) : null;
    quotesLeft = quote !== null;
    contexts.push({
      start: sentenceStart(text, subject?.start ?? trigger.index),
      act: subject?.label,
      firstQuote: quote?.index ?? Number.POSITIVE_INFINITY,
    });
  }
  return contexts;
}

// ---------------------------------------------------------------------------------------------
// findReferences
// ---------------------------------------------------------------------------------------------

function toReference(text: string, draft: Draft): DetectedReference {
  const { values } = draft;
  const division = values.divisions?.[values.divisions.length - 1];
  let kind: RefKind;
  let number: string | undefined;
  let within: string | undefined;
  // "Article 2 of Annex I" points at the annex: the articles of an annex are not units of the document.
  if (values.annex !== undefined) [kind, number] = ['annex', values.annex];
  else if (values.article !== undefined) kind = 'article';
  else if (division) {
    [kind, number] = [division.kind, division.number];
    const outer = (values.divisions ?? []).slice(0, -1);
    if (outer.length > 0) within = outer.map((d) => `${DIVISION_PREFIX[d.kind]}-${d.number}`).join('.');
  } else if (values.recital !== undefined) [kind, number] = ['recital', values.recital];
  else kind = values.paragraph !== undefined ? 'paragraph' : 'point';

  const reference: DetectedReference = {
    raw: text.slice(draft.start, draft.end),
    start: draft.start,
    end: draft.end,
    kind,
    scope: draft.scope,
  };
  if (values.article !== undefined) reference.article = values.article;
  if (values.paragraph !== undefined) reference.paragraph = values.paragraph;
  if (values.point !== undefined) reference.point = values.point;
  if (number !== undefined) reference.number = number;
  if (draft.scope === 'external' && draft.externalAct !== undefined) reference.externalAct = draft.externalAct;
  // A range of paragraphs inside an article is not a range of units.
  if (draft.rangeEnd !== undefined && draft.partKind === kind) reference.rangeTo = draft.rangeEnd;
  else if (
    draft.rangeEnd !== undefined &&
    (draft.partKind === 'point' || draft.partKind === 'paragraph') &&
    values[draft.partKind] !== undefined
  ) {
    reference.subRangeTo = draft.rangeEnd;
    reference.subRangeKind = draft.partKind;
  }
  if (within !== undefined) reference.within = within;
  return reference;
}

/** Attaches relative references to the unit, and the act, of the reference printed just before them. */
function inheritFrom(previous: Draft | undefined, drafts: readonly Draft[]): void {
  for (const draft of drafts) {
    // Nothing to attach to: the owner is unknown, so the reference must never be linked.
    draft.scope = previous?.scope ?? 'external';
    draft.externalAct = previous?.externalAct;
    if (!previous) continue;
    const ownPoint = draft.values.point;
    draft.values = { ...previous.values, ...draft.values };
    // The point of the previous reference is not a container.
    if (ownPoint === undefined) delete draft.values.point;
  }
}

/** Nature of what a reference names. Relative references ("paragraph 2") are a family of their own. */
function familyOf(values: Values): string {
  if (values.annex !== undefined) return 'annex';
  if (values.article !== undefined) return 'article';
  if (values.divisions) return 'division';
  return values.recital !== undefined ? 'recital' : 'relative';
}

function markExternal(drafts: readonly Draft[], act: string | undefined): void {
  for (const draft of drafts) {
    draft.scope = 'external';
    draft.externalAct = act;
  }
}

/**
 * Scans a text. Returns references in text order, non overlapping, with exact offsets:
 * `text.slice(ref.start, ref.end) === ref.raw`. No `targetId` yet, see `resolveReferences`.
 *
 * `kind` is the outermost level the reference names: "Article 28(1), point (a)" and "point (a) of Article 28(1)"
 * are both `article` references with `paragraph` and `point` filled. Pass the whole text of a unit when possible:
 * "thereof", "of that Directive" and amending provisions are understood from what comes before.
 */
export function findReferences(text: string, language: string): DetectedReference[] {
  const supported = refLanguage(language);
  if (!supported || text === '') return [];
  const engine = engineFor(supported);
  const scan: Scan = { text, engine };

  let actsCache: ActMention[] | undefined;
  const acts = (): ActMention[] => (actsCache ??= findActs(scan));
  let thisActCache: { end: number }[] | undefined;
  const thisActs = (): { end: number }[] =>
    (thisActCache ??= Array.from(text.matchAll(engine.thisAct), (match) => ({ end: match.index + match[0].length })));
  /** "thereof", "son article 5": the act named last, unless the act being read was named after it. */
  const markBackReference = (drafts: readonly Draft[], position: number): void => {
    const act = lastBefore(acts(), position);
    const own = lastBefore(thisActs(), position);
    if (own && (!act || own.end > act.end)) return;
    markExternal(drafts, act?.label);
  };

  const drafts: Draft[] = [];
  /** References still waiting for the qualifier that may close their enumeration: "Article 2 and Article 22 of ...". */
  let open: Draft[] = [];
  let openEnd = 0;
  let position = 0;
  for (;;) {
    engine.head.lastIndex = position;
    const head = engine.head.exec(text);
    if (!head) break;
    const chain = parseChain(scan, head.index);
    if (!chain || chain.drafts.length === 0) {
      position = head.index + head[0].length;
      continue;
    }
    if (open.length > 0 && !engine.connector.test(text.slice(openEnd, chain.start))) open = [];

    const previous = drafts[drafts.length - 1];
    // A closing act is shared with the references enumerated before it: "Article 2, point (10), and Article 22
    // of Directive 2013/34/EU", "l'article 5 et l'annexe I de la directive". Relative references stay out of it:
    // in "paragraph 1 and Article 22 of Directive 2013/34/EU", paragraph 1 belongs to the unit being read.
    const family = familyOf(chain.drafts[0]?.values ?? {});
    const shared = open.filter((draft) => familyOf(draft.values) !== 'relative');
    const closing = [...shared, ...chain.drafts];
    const qualifier = execAt(engine.qualifier, text, chain.end);
    const groups = qualifier?.groups ?? {};
    let closed = true;
    if (groups.act !== undefined || groups.unknownLabel !== undefined) {
      markExternal(closing, groups.act ?? groups.unknownLabel);
    } else if (groups.dangling !== undefined) {
      const from = chain.end + (qualifier?.[0].length ?? 0);
      const announced = acts().find((act) => act.start >= from && act.start - from <= 80);
      markExternal(closing, announced?.label);
    } else if (groups.thatLabel !== undefined) {
      const type = actType(groups.thatNoun ?? '');
      const named = lastBefore(acts(), chain.start, (act) => act.type !== undefined && act.type === type);
      markExternal(closing, named?.label ?? groups.thatLabel);
    } else if (groups.thatUnit !== undefined || (groups.backRef !== undefined && family === 'relative' && previous)) {
      // "paragraph 2 of that Article", "Article 24, with the exception of paragraph 5a thereof".
      inheritFrom(previous, chain.drafts);
    } else if (groups.backRef !== undefined) {
      markBackReference(closing, chain.start);
    } else if (groups.internal !== undefined) {
      for (const draft of chain.drafts) draft.explicit = true;
    } else if (engine.possessive.test(text.slice(Math.max(0, chain.start - 8), chain.start))) {
      markBackReference(chain.drafts, chain.start);
    } else {
      closed = false;
    }

    open = closed ? [] : [...open, ...chain.drafts];
    openEnd = chain.end;
    drafts.push(...chain.drafts);
    position = qualifier ? chain.end + qualifier[0].length : chain.end;

    // "Articles 36-2 LFS, 37-1(5) LFS and 24-7(4) LPS": each number comes with its own act.
    while (chain.articles && groups.act !== undefined) {
      const separator = execAt(engine.enumSeparator, text, position);
      const item = separator && parseItem(scan, 'article', position + separator[0].length, undefined, false);
      const own = item ? execAt(engine.qualifier, text, item.end) : null;
      if (!item || own?.groups?.act === undefined) break;
      const { start, end, values } = item;
      const draft: Draft = { start, end, values, partKind: 'article', scope: 'internal', explicit: false };
      markExternal([draft], own.groups.act);
      drafts.push(draft);
      position = item.end + own[0].length;
    }
  }

  if (drafts.length > 0) {
    // lastBefore compares `end`: a context applies from its start onwards.
    const contexts = findAmendingContexts(scan, acts).map((context) => ({ ...context, end: context.start }));
    for (const draft of drafts) {
      const context = lastBefore(contexts, draft.start);
      if (!context || draft.scope === 'external') continue;
      if (draft.explicit && draft.start < context.firstQuote) continue;
      draft.scope = 'external';
      draft.externalAct = context.act;
    }
  }

  return drafts.sort((a, b) => a.start - b.start).map((draft) => toReference(text, draft));
}

// ---------------------------------------------------------------------------------------------
// Resolution against a document
// ---------------------------------------------------------------------------------------------

interface IndexedNode {
  node: OutlineNode;
  parent?: IndexedNode;
}

interface DocumentIndex {
  units: Map<string, Article>;
  unitOrder: string[];
  /** "article:28" gives "art-28". Fallback for adapters that do not follow the `art-<number>` convention. */
  unitByKey: Map<string, string>;
  hasParagraphUnits: boolean;
  recitals: Map<string, string>;
  recitalOrder: string[];
  annexes: Map<string, string>;
  annexOrder: string[];
  nodes: IndexedNode[];
  ids: Set<string>;
  /** The act being read: year and number from its CELEX number, else the two numbers printed in its title. */
  self?: { type?: ActType; first: number; second: number; fromCelex: boolean };
  shortTitle?: string;
}

const INDEX_CACHE = new WeakMap<RegDocument, DocumentIndex>();

function numberKey(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

/** FR "27 octies" is EN "27g": the ids of the adapters follow the letter form. */
function latinToLetter(key: string): string | undefined {
  const match = /^(\d+(?:-\d+)?)([a-z]+)$/.exec(key);
  const index = match ? LATIN_SUFFIXES.indexOf(match[2] as (typeof LATIN_SUFFIXES)[number]) : -1;
  return match && index >= 0 ? `${match[1] ?? ''}${String.fromCharCode(97 + index)}` : undefined;
}

function romanValue(value: string): number | undefined {
  if (!/^[IVXLCDM]+$/i.test(value)) return undefined;
  const digits: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let total = 0;
  const letters = value.toUpperCase();
  for (let index = 0; index < letters.length; index++) {
    const current = digits[letters.charAt(index)] ?? 0;
    const next = digits[letters.charAt(index + 1)] ?? 0;
    total += current < next ? -current : current;
  }
  return total;
}

/** "II" equals "ii", and "2" when a text mixes roman and arabic numerals. */
function sameNumber(a: string, b: string): boolean {
  if (numberKey(a) === numberKey(b)) return true;
  const numeric = (value: string): number | undefined => (/^\d+$/.test(value) ? Number(value) : romanValue(value));
  const left = numeric(a);
  return left !== undefined && left === numeric(b);
}

function selfAct(document: RegDocument): DocumentIndex['self'] {
  const celex = /^[0-9A-Z](\d{4})([A-Z]{1,2})(\d{4})/.exec(document.celex ?? '');
  if (celex) {
    const letters: Record<string, ActType> = { R: 'regulation', L: 'directive', D: 'decision', H: 'recommendation' };
    return { type: letters[celex[2] ?? ''], first: Number(celex[1]), second: Number(celex[3]), fromCelex: true };
  }
  const printed = /(\d{1,4})\/(\d{1,4})/.exec(document.title);
  if (!printed) return undefined;
  const type = actType(document.title.slice(0, printed.index));
  return { type, first: Number(printed[1]), second: Number(printed[2]), fromCelex: false };
}

function indexDocument(document: RegDocument): DocumentIndex {
  const cached = INDEX_CACHE.get(document);
  if (cached) return cached;
  const nodes: IndexedNode[] = [];
  const walk = (list: OutlineNode[], parent?: IndexedNode): void => {
    for (const node of list) {
      const indexed: IndexedNode = { node, parent };
      nodes.push(indexed);
      walk(node.children, indexed);
    }
  };
  walk(document.outline);

  const index: DocumentIndex = {
    units: new Map(document.articles.map((unit) => [unit.id, unit])),
    unitOrder: document.articles.map((unit) => unit.id),
    unitByKey: new Map(),
    hasParagraphUnits: document.articles.some((unit) => unit.kind === 'paragraph'),
    recitals: new Map(document.recitals.map((recital) => [numberKey(recital.number), recital.id])),
    recitalOrder: document.recitals.map((recital) => recital.id),
    annexes: new Map(document.annexes.map((annex) => [numberKey(annex.number), annex.id])),
    annexOrder: document.annexes.map((annex) => annex.id),
    nodes,
    ids: new Set([
      ...document.articles.map((unit) => unit.id),
      ...document.recitals.map((recital) => recital.id),
      ...document.annexes.map((annex) => annex.id),
    ]),
    self: selfAct(document),
    shortTitle: document.shortTitle?.trim().toLowerCase(),
  };
  for (const unit of document.articles) {
    const key = `${unit.kind}:${numberKey(unit.number)}`;
    if (!index.unitByKey.has(key)) index.unitByKey.set(key, unit.id);
  }
  INDEX_CACHE.set(document, index);
  return index;
}

/** True when the "other act" of a reference is the document itself, as happens inside quoted amendments. */
function isSelfAct(act: string, index: DocumentIndex): boolean {
  const name = act.trim().toLowerCase();
  if (index.shortTitle && name.startsWith(index.shortTitle)) {
    if (name === index.shortTitle) return true;
    // "DORA Regulation" is DORA. "DORA Directive" and "DORA RTS" are not.
    const celex = actCelex(act);
    if (celex !== undefined && celex === actCelex(index.shortTitle)) return true;
  }
  const self = index.self;
  const pairs = Array.from(act.matchAll(/(\d{1,4})\/(\d{1,4})/g));
  const pair = pairs[0];
  // A list of acts ("Regulations (EU) No 1093/2010, (EU) No 1094/2010 and ...") is never the document.
  if (!self || !pair || pairs.length !== 1) return false;
  const type = actType(act);
  if (type !== undefined && self.type !== undefined && type !== self.type) return false;
  const [first, second] = [Number(pair[1]), Number(pair[2])];
  if (!self.fromCelex) return first === self.first && second === self.second;
  // CELEX gives year then number. Regulations before 2015 print number/year, acts before 1999 a two digit year.
  const isYear = (value: number): boolean => value === self.first || (value < 100 && value === self.first % 100);
  return (isYear(first) && second === self.second) || (first === self.second && isYear(second));
}

function findUnit(index: DocumentIndex, kind: Article['kind'], number: string): string | undefined {
  const key = numberKey(number);
  const keys = [key, latinToLetter(key)].filter((candidate): candidate is string => candidate !== undefined);
  for (const candidate of keys) {
    if (kind === 'article' && index.units.has(`art-${candidate}`)) return `art-${candidate}`;
    const byNumber = index.unitByKey.get(`${kind}:${candidate}`);
    if (byNumber) return byNumber;
  }
  return undefined;
}

/** "point 101" alone: a number, with no article or paragraph in front of it. */
function isPlainPoint(reference: DetectedReference): boolean {
  return (
    reference.kind === 'point' &&
    reference.article === undefined &&
    reference.paragraph === undefined &&
    /^\d+$/.test(reference.point ?? '')
  );
}

/**
 * A numbered paragraph or point. Some texts restart the numbering in each Part ("prt-II.pt-1"): the number
 * then means the one of the Part being read, and the first Part that has it only when that Part does not.
 */
function findParagraphUnit(index: DocumentIndex, number: string, unit: Article | undefined): string | undefined {
  const part = unit?.path[0];
  if (part !== undefined) {
    const key = numberKey(number);
    for (const id of index.unitOrder) {
      const candidate = index.units.get(id);
      if (candidate?.kind === 'paragraph' && candidate.path[0] === part && numberKey(candidate.number) === key) {
        return id;
      }
    }
  }
  return findUnit(index, 'paragraph', number);
}

function matchesDivision(node: OutlineNode, kind: DivisionKind, number: string): boolean {
  const segment = node.id.split('.').pop() ?? '';
  if (segment.toLowerCase() === `${DIVISION_PREFIX[kind]}-${number}`.toLowerCase()) return true;
  return node.kind === kind && node.number !== undefined && sameNumber(node.number, number);
}

/** "Section 4.3" may be printed "Sub-chapter 4.3" where it stands: a dotted number is enough to find it. */
function matchesDotted(node: OutlineNode, number: string): boolean {
  return number.includes('.') && node.number !== undefined && sameNumber(node.number, number);
}

function parseWithin(within: string | undefined): Division[] {
  const divisions: Division[] = [];
  for (const segment of (within ?? '').split('.')) {
    const match = /^([a-z]+)-(.+)$/.exec(segment);
    const kind = (Object.keys(DIVISION_PREFIX) as DivisionKind[]).find((k) => DIVISION_PREFIX[k] === match?.[1]);
    if (match && kind) divisions.push({ kind, number: match[2] ?? '' });
  }
  return divisions;
}

function findDivision(
  reference: DetectedReference,
  index: DocumentIndex,
  unit: Article | undefined,
  matches: (node: OutlineNode, kind: DivisionKind, number: string) => boolean = matchesDivision,
) {
  const kind = reference.kind as DivisionKind;
  const number = reference.number ?? '';
  const within = parseWithin(reference.within).reverse();
  const candidates = index.nodes.filter((candidate) => {
    if (!matches(candidate.node, kind, number)) return false;
    // "Chapter V, Section II": every named division must be an ancestor, innermost first.
    let ancestor = candidate.parent;
    for (const division of within) {
      while (ancestor && !matchesDivision(ancestor.node, division.kind, division.number)) ancestor = ancestor.parent;
      if (!ancestor) return false;
      ancestor = ancestor.parent;
    }
    return true;
  });
  if (candidates.length <= 1) return candidates[0]?.node.id;
  // "Section 3" exists in several chapters: the one next to the unit being read, or nothing.
  const path = unit?.path ?? [];
  for (let depth = path.length - 1; depth >= 0; depth--) {
    const near = candidates.find((c) => c.node.id === path[depth] || c.parent?.node.id === path[depth]);
    if (near) return near.node.id;
  }
  return undefined;
}

function findTarget(reference: DetectedReference, index: DocumentIndex, currentUnitId: string | undefined) {
  const unit = currentUnitId === undefined ? undefined : index.units.get(currentUnitId);
  switch (reference.kind) {
    case 'article':
      return reference.article === undefined ? undefined : findUnit(index, 'article', reference.article);
    case 'recital':
      return index.recitals.get(numberKey(reference.number ?? ''));
    case 'annex': {
      const number = reference.number ?? '';
      const byNumber = index.annexes.get(numberKey(number));
      if (byNumber) return byNumber;
      // "the Annex": only safe when the document has exactly one.
      if (number === '') return index.annexOrder.length === 1 ? index.annexOrder[0] : undefined;
      const numbers = Array.from(index.annexes.keys());
      const twin = numbers.find((candidate) => sameNumber(candidate, number));
      return twin === undefined ? undefined : index.annexes.get(twin);
    }
    case 'title':
    case 'chapter':
    case 'section':
      // Guidelines and standards have units called sections ("sec-3-2") rather than outline nodes.
      return (
        findDivision(reference, index, unit) ??
        (reference.kind === 'section'
          ? (findUnit(index, 'section', reference.number ?? '') ??
            findDivision(reference, index, unit, (node, _kind, number) => matchesDotted(node, number)))
          : undefined)
      );
    case 'paragraph':
    case 'point': {
      // Guidelines number their paragraphs through the whole document: "paragraph 25" is a unit of its own.
      if (reference.kind === 'paragraph' && index.hasParagraphUnits && reference.paragraph !== undefined) {
        return findParagraphUnit(index, reference.paragraph, unit);
      }
      // Circulars call them points: "point 101" is a unit too, "point (a)" stays inside the unit being read.
      if (index.hasParagraphUnits && isPlainPoint(reference)) {
        return findParagraphUnit(index, reference.point ?? '', unit);
      }
      // Relative reference: it points inside the unit being read.
      if (currentUnitId === undefined || !index.ids.has(currentUnitId)) return undefined;
      const numbered = (unit?.paragraphs ?? []).filter((paragraph) => paragraph.number !== undefined);
      const wanted = reference.paragraph;
      if (wanted !== undefined && numbered.length > 0 && !numbered.some((p) => sameNumber(p.number ?? '', wanted))) {
        return undefined;
      }
      return currentUnitId;
    }
  }
}

/**
 * Sets `targetId` on internal references that exist in the document. `currentUnitId` anchors relative
 * references ("paragraph 2", "point (a)") to the unit being read. Pure: returns new objects.
 *
 * External references are returned untouched, with one exception: when the "other act" is the document
 * itself (DORA quoted inside the acts it amends), the reference becomes internal.
 */
export function resolveReferences(
  references: Reference[],
  document: RegDocument,
  currentUnitId?: string,
): DetectedReference[] {
  const index = indexDocument(document);
  return references.map((reference) => {
    const resolved: DetectedReference = { ...reference };
    delete resolved.targetId;
    if (resolved.scope === 'external') {
      if (resolved.externalAct === undefined || !isSelfAct(resolved.externalAct, index)) return resolved;
      resolved.scope = 'internal';
      delete resolved.externalAct;
    }
    const target = findTarget(resolved, index, currentUnitId);
    if (target !== undefined) resolved.targetId = target;
    return resolved;
  });
}

// ---------------------------------------------------------------------------------------------
// Citation graph
// ---------------------------------------------------------------------------------------------

function between(order: readonly string[], from: string, to: string | undefined): string[] {
  const start = order.indexOf(from);
  const end = to === undefined ? -1 : order.indexOf(to);
  return start >= 0 && end > start ? order.slice(start, end + 1) : [from];
}

/** Every id a resolved reference stands for: a range counts for each unit in between. */
function expandTargets(reference: DetectedReference, index: DocumentIndex, unit: Article | undefined): string[] {
  const { targetId, rangeTo } = reference;
  if (targetId === undefined) return [];
  if (rangeTo === undefined) return [targetId];
  switch (reference.kind) {
    case 'article':
      return between(index.unitOrder, targetId, findUnit(index, 'article', rangeTo));
    case 'recital':
      return between(index.recitalOrder, targetId, index.recitals.get(numberKey(rangeTo)));
    case 'annex':
      return between(index.annexOrder, targetId, index.annexes.get(numberKey(rangeTo)));
    case 'paragraph':
      // Guidelines numbered by paragraph: "paragraphs 25 to 30" are units. A relative range stays one unit.
      if (!index.hasParagraphUnits || !index.units.has(targetId)) return [targetId];
      return between(index.unitOrder, targetId, findParagraphUnit(index, rangeTo, unit));
    case 'point':
      if (!isPlainPoint(reference) || !/^\d+$/.test(rangeTo) || !index.units.has(targetId)) return [targetId];
      return between(index.unitOrder, targetId, findParagraphUnit(index, rangeTo, unit));
    case 'title':
    case 'chapter':
    case 'section': {
      // Guidelines and standards whose units are sections: "sections 3 to 5" is a range of units.
      if (reference.kind === 'section' && index.units.has(targetId)) {
        return between(index.unitOrder, targetId, findUnit(index, 'section', rangeTo));
      }
      const first = index.nodes.find((candidate) => candidate.node.id === targetId);
      const last = findDivision({ ...reference, number: rangeTo }, index, unit);
      const siblings = first?.parent?.node.children ?? index.nodes.filter((n) => !n.parent).map((n) => n.node);
      return between(
        siblings.map((node) => node.id),
        targetId,
        last,
      );
    }
    default:
      return [targetId];
  }
}

/**
 * Every id a resolved reference stands for, exactly as `buildRefGraph` counts it on the incoming side: the
 * target alone for a plain reference, each unit in between for a range ("Articles 5 to 14" gives art-5 to
 * art-14), nothing when the reference did not resolve. A range whose end is not in the document counts for
 * its start only. `unitId` is the unit the reference was found in: it picks the right "Section 3" when
 * several chapters have one. Self citations are kept: filtering them out is up to the caller.
 */
export function referenceTargets(reference: DetectedReference, document: RegDocument, unitId?: string): string[] {
  const index = indexDocument(document);
  return expandTargets(reference, index, unitId === undefined ? undefined : index.units.get(unitId));
}

/**
 * Scans every unit of the document. `outgoing`: all references per unit (resolved). `incoming`: for each
 * target id, the units citing it (deduplicated, document order, self citations excluded). Ranges count for
 * every unit in between. Recitals and annexes are targets, never sources: the graph is keyed by unit id.
 */
export function buildRefGraph(document: RegDocument): RefGraph {
  const index = indexDocument(document);
  const outgoing: Record<string, Reference[]> = {};
  const citing = new Map<string, Set<string>>();
  for (const unit of document.articles) {
    const references = resolveReferences(findReferences(unit.text, document.language), document, unit.id);
    outgoing[unit.id] = references;
    for (const reference of references) {
      for (const target of expandTargets(reference, index, unit)) {
        if (target === unit.id) continue;
        const sources = citing.get(target) ?? new Set<string>();
        sources.add(unit.id);
        citing.set(target, sources);
      }
    }
  }
  const incoming: Record<string, string[]> = {};
  // Units are visited in document order, so each set already is in document order.
  for (const [target, sources] of citing) incoming[target] = Array.from(sources);
  return { outgoing, incoming };
}
