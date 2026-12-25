/**
 * The texts offered where there is nothing to read yet: the start screen of the panel and the welcome page.
 *
 * Every address was opened or resolved on 2026-12-25: the CSSF and EBA pages in a browser with the extension,
 * the EUR-Lex acts through publications.europa.eu in the three languages (EUR-Lex answered automated requests
 * with a robot check). tests/ui/start-texts.test.ts checks that an adapter reads each address.
 */
import { t, type MessageKey, type UiLanguage } from '@/i18n';

export interface StartText {
  /** As the text is usually called: "DORA", "CSSF 22/806". */
  name: string;
  /** What it is about, in the language of the interface. */
  about: string;
  /** The site that publishes it. */
  publisher: string;
  url: string;
  /** Language of the page: the one of the interface when the publisher has it, English otherwise. */
  language: UiLanguage;
}

interface Entry {
  /** A number or a name that is the same in the three languages, or the message that holds it. */
  name: string | { key: MessageKey };
  about: MessageKey;
  publisher: string;
  urls: { en: string } & Partial<Record<UiLanguage, string>>;
}

const eurLex = (celex: string): Entry['urls'] => {
  const url = (language: string) => `https://eur-lex.europa.eu/legal-content/${language}/TXT/?uri=CELEX:${celex}`;
  return { en: url('EN'), fr: url('FR'), de: url('DE') };
};

const ENTRIES: readonly Entry[] = [
  { name: 'DORA', about: 'startAboutDora', publisher: 'EUR-Lex', urls: eurLex('32022R2554') },
  { name: { key: 'startNameNis2' }, about: 'startAboutNis2', publisher: 'EUR-Lex', urls: eurLex('32022L2555') },
  { name: { key: 'startNameAiAct' }, about: 'startAboutAiAct', publisher: 'EUR-Lex', urls: eurLex('32024R1689') },
  { name: { key: 'startNameGdpr' }, about: 'startAboutGdpr', publisher: 'EUR-Lex', urls: eurLex('32016R0679') },
  {
    name: 'CSSF 22/806',
    about: 'startAboutOutsourcing',
    publisher: 'CSSF',
    urls: {
      en: 'https://www.cssf.lu/en/Document/circular-cssf-22-806/',
      fr: 'https://www.cssf.lu/fr/Document/circulaire-cssf-22-806/',
    },
  },
  {
    name: 'CSSF 20/750',
    about: 'startAboutIctRisk',
    publisher: 'CSSF',
    urls: {
      en: 'https://www.cssf.lu/en/Document/circular-cssf-20-750/',
      fr: 'https://www.cssf.lu/fr/Document/circulaire-cssf-20-750/',
    },
  },
  {
    name: 'EBA/GL/2019/04',
    about: 'startAboutIctRiskGuidelines',
    publisher: 'EBA',
    urls: {
      // The consolidated phase: the plain address offers the report that amended the guidelines, not the guidelines.
      en: 'https://www.eba.europa.eu/activities/single-rulebook/regulatory-activities/internal-governance/guidelines-ict-and-security-risk-management?phase=consolidated',
    },
  },
];

/** The list in the language of the interface. */
export function startTexts(language: UiLanguage): StartText[] {
  return ENTRIES.map(({ name, about, publisher, urls }) => {
    const own = urls[language];
    return {
      name: typeof name === 'string' ? name : t(name.key),
      about: t(about),
      publisher,
      url: own ?? urls.en,
      language: own === undefined ? 'en' : language,
    };
  });
}
