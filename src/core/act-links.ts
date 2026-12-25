/**
 * Address of another act on EUR-Lex, from its name as a text prints it: "Regulation (EU) No 575/2013",
 * "directive 95/46/CE", "Verordnung (EU) 2022/2554", "DORA". Pure: no request, nothing to look up.
 *
 * Same rule as refs.ts for doubtful cases: a missing link is harmless, a wrong link misleads. A name that can
 * be read in two ways, a list of acts, a national law, a treaty or an unknown name gives nothing. The address
 * is built from the digits read in the name, never from the name itself.
 *
 * The link opens the ORIGINAL version, as published in the Official Journal, and not the consolidated text:
 * the address of a consolidated text holds its date, which a name does not give. The `legal-content/XX/TXT`
 * form with a CELEX number is the one the EUR-Lex adapter reads best: act, language and version are in it.
 *
 * The rules and the table below were checked on 2026-12-25 against the Publications Office
 * (publications.europa.eu): titles of about 75 000 acts for the numbering, the acts themselves for the anchors.
 * The source stays ASCII: accents are written as \u escapes.
 */
import type { Reference } from '@/core/model';

/** CELEX letters: regulation, directive, framework decision, decision, recommendation. */
type ActLetter = 'R' | 'L' | 'F' | 'D' | 'H';

const EUR_LEX = 'https://eur-lex.europa.eu/legal-content';

// ---------------------------------------------------------------------------------------------
// Acts known by an acronym
// ---------------------------------------------------------------------------------------------

/**
 * Acronyms known to refs.ts that name exactly one act in force, in capitals, without spaces or hyphens.
 *
 * Left out on purpose: CRD (also the Consumer Rights Directive), MiFID, AMLD and EMD without a number (they
 * also name acts that were repealed), AMLD3 (repealed), AMLD6 (used for two directives), UCITS and OPCVM (a
 * kind of fund, and several directives in turn), PSD3 and DSP3 (not adopted), TFEU, TEU, TFUE and TUE (one
 * CELEX number per version), LFS, LPS, LSF and LSP (Luxembourg laws).
 */
const ACRONYMS: Readonly<Record<string, string>> = {
  AIFMD: '32011L0061',
  AMLD4: '32015L0849',
  AMLR: '32024R1624',
  BRRD: '32014L0059',
  CRDIV: '32013L0036',
  CRR: '32013R0575',
  CSDR: '32014R0909',
  DORA: '32022R2554',
  DSGVO: '32016R0679',
  DSP2: '32015L2366',
  EIDAS: '32014R0910',
  EMD2: '32009L0110',
  EMIR: '32012R0648',
  GDPR: '32016R0679',
  IDD: '32016L0097',
  IORPII: '32016L2341',
  MICA: '32023R1114',
  MICAR: '32023R1114',
  MIFIDII: '32014L0065',
  MIFIR: '32014R0600',
  NIS2: '32022L2555',
  PSD2: '32015L2366',
  RGPD: '32016R0679',
  SFDR: '32019R2088',
  'SOLVABILIT\u00c4TII': '32009L0138',
  'SOLVABILIT\u00c9II': '32009L0138',
  SOLVENCYII: '32009L0138',
  SRI2: '32022L2555',
  SRMR: '32014R0806',
  SSMR: '32013R1024',
};

/**
 * Acts that amend another one. "Article 21c of CRD VI" is an article of the directive that CRD VI amends:
 * the act named opens, never one of its own articles.
 */
const AMENDING_ACRONYMS: Readonly<Record<string, string>> = {
  AMLD5: '32018L0843',
  CRDV: '32019L0878',
  CRDVI: '32024L1619',
  CSRD: '32022L2464',
};

/** "DORA", "DORA Regulation", "r\u00e8glement DORA", "NIS-2-Richtlinie". National laws ("BRRD Law") do not match. */
const CALLED =
  /^(?:(?<before>r\u00e8glement|directive) )?(?<name>[\p{L}\d][\p{L}\d -]*?)(?:[ -](?<after>regulation|directive|verordnung|richtlinie))?$/iu;

function acronymCelex(name: string): { celex: string; amending: boolean } | undefined {
  const { before, name: acronym = '', after } = CALLED.exec(name)?.groups ?? {};
  const key = acronym.replace(/[ -]/g, '').toUpperCase();
  const amending = Object.hasOwn(AMENDING_ACRONYMS, key);
  const celex = amending ? AMENDING_ACRONYMS[key] : Object.hasOwn(ACRONYMS, key) ? ACRONYMS[key] : undefined;
  if (celex === undefined || (before !== undefined && after !== undefined)) return undefined;
  // "directive DORA" names something else than the regulation.
  const noun = before ?? after;
  if (noun !== undefined && /^(?:reg|r\u00e8g|ver)/i.test(noun) !== (celex.charAt(5) === 'R')) return undefined;
  return { celex, amending };
}

// ---------------------------------------------------------------------------------------------
// Acts known by their number
// ---------------------------------------------------------------------------------------------

/** Act nouns in English, French and German, singular only: "Regulations ..." opens a list of acts. */
const NOUNS: readonly (readonly [ActLetter, string])[] = [
  ['R', 'regulation|r\u00e8glement|(?:durchf\u00fchrungs)?verordnung'],
  ['L', '(?:durchf\u00fchrungs)?richtlinie|directive'],
  ['F', 'framework decision|d\u00e9cision-cadre|rahmenbeschluss'],
  ['D', 'decision|d\u00e9cision|(?:durchf\u00fchrungs)?beschluss|entscheidung'],
  ['H', 'recommendation|recommandation|empfehlung'],
];
const NOUN_LETTERS = NOUNS.map(([letter, words]) => [letter, new RegExp(`^(?:${words})$`, 'iu')] as const);

/** The treaty or policy field printed with the number, in the three languages. */
const FIELD = 'EU|UE|EC|CE|EG|EEC|CEE|EWG|ECSC|CECA|EGKS|CFSP|PESC|GASP|JHA|JAI|JI|Euratom';
/** "(EU)" and "(EU, Euratom)": since December 2009. */
const UNION = /\b(?:EU|UE)\b/i;
/** Before that, a regulation has its number first: "(EC) No 1060/2009", "(Euratom, EEC) No 2053/93". */
const COMMUNITY = /\b(?:EC|CE|EG|EEC|CEE|EWG|ECSC|CECA|EGKS)\b/i;

/**
 * A whole name, nothing before or after: "Commission Delegated Regulation (EU) 2024/1774", "r\u00e8glement
 * d'ex\u00e9cution (UE) 2018/151", "Delegierte Verordnung (EU) 2024/1774", "Directive 2013/34/EU".
 */
const NUMBERED = new RegExp(
  `^(?:(?:commission|council|implementing|delegated|delegierte[nrs]?) )*(?<noun>${NOUNS.map(([, words]) => words).join('|')})` +
    `(?: (?:d\u00e9l\u00e9gu\u00e9e?|d'ex\u00e9cution))?` +
    `(?: \\((?<label>(?:${FIELD})(?:, ?(?:${FIELD}))*)\\))?` +
    // "No", "n\u00b0", "n\u00ba" (the superscript of EUR-Lex), "Nr."
    `(?<numero> n(?:r| ?[o\u00b0\u00ba])\\.?)?` +
    ` ?(?<first>\\d{1,4})/(?<second>\\d{1,4})(?:/(?<suffix>${FIELD}))?$`,
  'iu',
);

interface ActNumber {
  year: number;
  number: number;
}

/** "2009" and "95", which is 1995: two digits were printed until the end of 1998. */
function yearOf(printed: string): number | undefined {
  const value = Number(printed);
  if (printed.length === 2) return value >= 52 && value <= 98 ? 1900 + value : undefined;
  return printed.length === 4 && value >= 1952 && value <= 2099 ? value : undefined;
}

/**
 * Regulations: number first until 2014 ("No 575/2013", "(EEC) No 1408/71"), year first since 2015 ("2022/2554").
 * The word "No" is often forgotten or added by mistake: it only settles what the digits leave open.
 */
function regulationNumber(first: string, second: string, field: string, hasNumero: boolean): ActNumber | undefined {
  const [firstYear, secondYear] = [yearOf(first), yearOf(second)];
  const union = UNION.test(field);
  // "Regulation No 2092/91" is of 1991 and "Regulation 2022/92" of 2022: without a label, the digits do not tell.
  if (field === '' && second.length === 2 && secondYear !== undefined) return undefined;
  const modern =
    first.length === 4 && firstYear !== undefined && firstYear >= 2015
      ? { year: firstYear, number: Number(second) }
      : undefined;
  const older =
    secondYear !== undefined && secondYear <= 2014 && (second.length === 4 || (field !== '' && !union))
      ? { year: secondYear, number: Number(first) }
      : undefined;
  if (!modern || !older) return modern ?? older;
  // "2016/2011", "2053/93": the numbers of a year stayed far below 2015 in the Union until 2014, not in the Community.
  if (union) return modern;
  return COMMUNITY.test(field) || hasNumero ? older : undefined;
}

/** "2006/1016/EC" is the highest number of a decision printed year first before 2015. */
const SHARED_DECISION_NUMBERS = 1016;

/**
 * Decisions, in the only cases where the name is enough.
 * - Until 2014, "No 1082/2013/EU", the form of the Parliament and the Council, above `SHARED_DECISION_NUMBERS`.
 *   Not "No 70/2008/EC": there is a "2008/70/EC" too, and one of them has a CELEX number its name does not tell.
 * - Since 2015, "(EU) 2021/914". Those of the European Central Bank kept a CELEX number of their own until 2019, so
 *   a decision of these years must be one that the Bank does not take: `othersOnly`.
 */
function decisionNumber(
  first: string,
  second: string,
  { field, hasNumero, othersOnly }: { field: string; hasNumero: boolean; othersOnly: boolean },
): ActNumber | undefined {
  const [firstYear, secondYear] = [yearOf(first), yearOf(second)];
  if (hasNumero) {
    const number = Number(first);
    const known = second.length === 4 && secondYear !== undefined && secondYear >= 1993 && secondYear <= 2014;
    return known && number > SHARED_DECISION_NUMBERS && (UNION.test(field) || COMMUNITY.test(field))
      ? { year: secondYear, number }
      : undefined;
  }
  if (field === '' || first.length !== 4 || firstYear === undefined) return undefined;
  return firstYear >= (othersOnly ? 2015 : 2020) ? { year: firstYear, number: Number(second) } : undefined;
}

/** Names of decisions that the European Central Bank does not take, "(CFSP)" ones included. */
const NOT_OF_THE_BANK = /commission|council|implementing|ex\u00e9cution|durchf\u00fchrung|\((?:CFSP|PESC|GASP)\)/i;

function numberedCelex(name: string): string | undefined {
  const { noun = '', label, numero, first = '', second = '', suffix } = NUMBERED.exec(name)?.groups ?? {};
  const letter = NOUN_LETTERS.find(([, word]) => word.test(noun))?.[0];
  // "2023/0210 (COD)" is the file of a proposal: no act has a number that starts with 0.
  if (letter === undefined || first.startsWith('0') || second.startsWith('0')) return undefined;

  const field = label ?? suffix ?? '';
  const hasNumero = numero !== undefined;
  let act: ActNumber | undefined;
  if (letter === 'R') act = regulationNumber(first, second, field, hasNumero);
  else if (letter === 'D') {
    act = decisionNumber(first, second, { field, hasNumero, othersOnly: NOT_OF_THE_BANK.test(name) });
  } else {
    // Always year first: "2013/34/EU", "95/46/EC", "(EU) 2022/2555".
    // "Directive 65/2014/EU" has its numbers swapped: neither 1965 nor 2014 is certain, so no link.
    const year = first.length === 2 && second.length === 4 && yearOf(second) !== undefined ? undefined : yearOf(first);
    if (year !== undefined && (letter === 'L' || field !== '')) act = { year, number: Number(second) };
  }
  return act && `3${act.year}${letter}${String(act.number).padStart(4, '0')}`;
}

// ---------------------------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------------------------

/** One space between words, a straight apostrophe, and a hyphen that is a hyphen. */
function tidy(name: string): string {
  return name
    .replace(/\s+/g, ' ')
    .replace(/\u2019/g, "'")
    .replace(/[\u2010\u2011]/g, '-')
    .trim();
}

/** CELEX number of the original version of an act, from its printed name. Undefined when it is not certain. */
export function actCelex(name: string): string | undefined {
  const printed = tidy(name);
  return numberedCelex(printed) ?? acronymCelex(printed)?.celex;
}

/** EUR-Lex has every act in these languages. Any other one gives the English page. */
function pageLanguage(language: string): 'EN' | 'FR' | 'DE' {
  const primary = language.slice(0, 2).toLowerCase();
  return primary === 'fr' ? 'FR' : primary === 'de' ? 'DE' : 'EN';
}

/**
 * Oldest acts whose page has an anchor for each article (`art_28`). EUR-Lex has converted them year by year,
 * backwards: the 60 acts checked from 2005 on had one, those before 2005 mostly had none.
 */
const FIRST_YEAR_WITH_ANCHORS = 2005;

/**
 * Address of an act on EUR-Lex, in the language of the document (`language`: "en", "fr", "de"), or undefined when
 * the name does not tell which act it is. With `article`, the address opens that article when the page has an
 * anchor for it, and the act otherwise. "16a" gives the act: a later act inserted it, so the original version
 * that opens does not have it.
 */
export function actUrl(name: string, language: string, article?: string): string | undefined {
  const printed = tidy(name);
  const numbered = numberedCelex(printed);
  const called = numbered === undefined ? acronymCelex(printed) : undefined;
  const celex = numbered ?? called?.celex;
  if (celex === undefined) return undefined;
  const anchored =
    article !== undefined &&
    /^[1-9]\d{0,2}$/.test(article) &&
    called?.amending !== true &&
    Number(celex.slice(1, 5)) >= FIRST_YEAR_WITH_ANCHORS;
  return `${EUR_LEX}/${pageLanguage(language)}/TXT/?uri=CELEX:${celex}${anchored ? `#art_${article}` : ''}`;
}

/** Address of what a reference to another act names. Undefined for an internal reference or an uncertain act. */
export function referenceActUrl(
  reference: Pick<Reference, 'scope' | 'kind' | 'article' | 'externalAct'>,
  language: string,
): string | undefined {
  if (reference.scope !== 'external' || reference.externalAct === undefined) return undefined;
  // "Article 2 of the Annex to Recommendation 2003/361/EC" is not Article 2 of the act.
  const article = reference.kind === 'article' ? reference.article : undefined;
  return actUrl(reference.externalAct, language, article);
}
