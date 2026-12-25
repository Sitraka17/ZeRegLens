import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const LOCALES_DIR = resolve(__dirname, '../../public/_locales');
const EM_DASH = String.fromCharCode(0x2014);
const REQUIRED_LOCALES = ['de', 'en', 'fr'];

interface MessageEntry {
  message: string;
  description?: string;
}
type Messages = Record<string, MessageEntry>;

function loadLocale(language: string): Messages {
  return JSON.parse(readFileSync(resolve(LOCALES_DIR, language, 'messages.json'), 'utf8')) as Messages;
}

function localeNames(): string[] {
  return readdirSync(LOCALES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

/** Length as the stores count it: Unicode code points (same as `[...text].length`), not UTF-16 units. */
function codePoints(text: string): number {
  return Array.from(text).length;
}

/** Placeholders of a message, sorted, with their repetitions: ["$1", "$2"]. */
function placeholders(text: string | undefined): string[] {
  return (text?.match(/\$\d+/g) ?? []).sort();
}

/**
 * Store limits. Chrome Web Store: name 75, summary 132. Firefox Add-ons and Edge Add-ons: name 45.
 * The Chrome build uses extName, the Firefox and Edge builds use extNameShort.
 */
const LENGTH_LIMITS: Record<string, number> = { extName: 75, extNameShort: 45, extDescription: 132 };

/**
 * Whole words only. `\b` is ASCII-only in JavaScript: "Paramètres" would match a bare `\btres\b`,
 * so the boundaries are Unicode letters here.
 */
function words(...list: string[]): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join('|')})(?![\\p{L}\\p{N}])`, 'iu');
}

/**
 * Regressions already seen, or likely: missing accents and umlauts, ASCII ellipsis where the
 * locale uses "…". A guard on known patterns, not a spell checker. Applied to messages only.
 */
const DENY_LIST: Record<string, RegExp[]> = {
  fr: [
    / a le trouver/,
    / a la lecture/,
    /\.\.\./,
    words('parametres', 'reglementaires?', 'reglementation', 'resumes?', 'resumer', 'telecharger', 'telechargement'),
    words('modele', 'defaut', 'desactiv\\p{L}*', 'verifiez', 'genere', 'detecter', 'integree', 'numero', 'intitule'),
    words('requetes?', 'en-tete', 'deja', 'tres', 'etre', 'apres', 'donnees', 'cle', 'chiffree', 'confidentialite'),
    words('echeant', 'cite par', 'a propos'),
  ],
  de: [
    /\.\.\./,
    words('nutzlich', 'fur', 'uber', 'gerat', 'moglich', 'verfugbar', 'unterstutzt\\p{L}*', 'offnen', 'zuruck\\p{L}*'),
    words('ausdrucklich', 'schlussel', 'standardmassig', 'uberschrift', 'uberprufen', 'lauft', 'benotigt'),
    words('konnen', 'mussen', 'fugt', 'auszuge', 'ubersicht', 'unverschlusselt', 'vertrauenswurdig\\p{L}*'),
    words('datenschutzerklarung', 'ausserdem', 'verlasst'),
  ],
};

/**
 * Wording the legal review (September) rules out of user-facing text: absolute privacy claims,
 * "sovereign", "consent" for the remote activation, and the modal-verb feature that does not exist.
 */
const LEGAL_DENY_LIST: Record<string, RegExp[]> = {
  en: [
    /\bnever (sent|transmitted|leaves?)\b/i,
    /\bno (other )?data (is|are) (sent|transmitted)\b/i,
    /\bnothing leaves\b/i,
    /\bstays? (on (the )?device|local)\b/i,
    /\b(never|does not|doesn't|do not|don't) leaves? (your|the) (browser|device|computer)\b/i,
    /\bconsent/i,
    /\bsovereign/i,
    /\bmodal verbs?\b/i,
  ],
  fr: [
    /\bjamais (envoy|transmis)/i,
    /\baucune (autre )?donnée n'est (envoyée|transmise)/i,
    /\brien ne quitte\b/i,
    /\bne quitte(nt)? (jamais|pas) (votre|le|la|l')/i,
    /\b(IA|traitement) (reste )?sur l'appareil/i,
    /\bconsentement/i,
    /\bsouverain/i,
    /\bverbes? moda(l|ux)\b/i,
  ],
  de: [
    /\bniemals (gesendet|übermittelt)/i,
    /\bkeine (anderen )?daten werden (gesendet|übermittelt)/i,
    /\bnichts verlässt\b/i,
    /\bverlässt (niemals|nie|nicht) (Ihren|den|das)/i,
    /\b(KI|bleibt) auf dem Gerät/i,
    /\b(einwilligung|zustimmung)/i,
    /souverän/i,
    /\bModalverb/i,
  ],
};

/**
 * Canonical disclaimers. Exports and other screens reuse them word for word, so a change here must be
 * deliberate (and reviewed by legal).
 */
const CANONICAL: Record<string, Record<string, string>> = {
  summaryDisclaimer: {
    en: 'AI-generated summary for reading assistance only. Always verify against the original text. This does not constitute legal advice or an official interpretation.',
    fr: 'Résumé généré par IA, fourni uniquement comme aide à la lecture. Vérifiez toujours avec le texte original. Ceci ne constitue ni un avis juridique ni une interprétation officielle.',
    de: 'KI-generierte Zusammenfassung, nur als Lesehilfe. Überprüfen Sie immer den Originaltext. Dies stellt keine Rechtsberatung oder offizielle Auslegung dar.',
  },
  panelFooterDisclaimer: {
    en: 'Navigation and reading aid only. Not legal advice. Verify all content against official sources.',
    fr: "Outil de navigation et d'aide à la lecture uniquement. Ne constitue pas un avis juridique. Vérifiez avec les sources officielles.",
    de: 'Nur Navigations- und Lesehilfe. Keine Rechtsberatung. Überprüfen Sie alle Inhalte anhand offizieller Quellen.',
  },
};

describe('locale files', () => {
  const locales = localeNames();
  const loaded = Object.fromEntries(locales.map((name) => [name, loadLocale(name)]));
  const en = loaded.en ?? {};
  const enKeys = Object.keys(en).sort();

  it('has EN, FR and DE', () => {
    for (const language of REQUIRED_LOCALES) expect(locales).toContain(language);
  });

  it.each(locales)('%s has the same keys as EN', (language) => {
    const keys = Object.keys(loaded[language] ?? {}).sort();
    expect(keys).toEqual(enKeys);
  });

  it.each(REQUIRED_LOCALES)('%s has a non-empty message for every EN key', (language) => {
    for (const key of enKeys) {
      const entry = loaded[language]?.[key];
      expect(typeof entry?.message, `${language}/${key}`).toBe('string');
      expect(entry?.message.trim(), `${language}/${key}`).not.toBe('');
    }
  });

  it.each(locales)('%s has no empty messages', (language) => {
    for (const [key, entry] of Object.entries(loaded[language] ?? {})) {
      expect(entry.message.trim(), `${language}/${key}`).not.toBe('');
    }
  });

  it.each(locales)('%s has a description on every key', (language) => {
    for (const [key, entry] of Object.entries(loaded[language] ?? {})) {
      expect(typeof entry.description, `${language}/${key}`).toBe('string');
      expect(entry.description?.trim(), `${language}/${key}`).not.toBe('');
    }
  });

  it.each(locales)('%s uses the same $n placeholders as EN', (language) => {
    if (language === 'en') return;
    for (const [key, enEntry] of Object.entries(en)) {
      expect(placeholders(loaded[language]?.[key]?.message), `${language}/${key}`).toEqual(
        placeholders(enEntry.message),
      );
    }
  });

  it('numbers the EN placeholders from $1 without gaps', () => {
    for (const [key, entry] of Object.entries(en)) {
      const numbers = [...new Set(placeholders(entry.message).map((p) => Number(p.slice(1))))].sort((a, b) => a - b);
      expect(numbers, key).toEqual(numbers.map((_, index) => index + 1));
    }
  });

  it('keeps the remote activation placeholders: $1 = origin, $2 = model, once each', () => {
    for (const key of ['remoteConsentBody', 'remoteConsentGranted']) {
      expect(placeholders(en[key]?.message), key).toEqual(['$1', '$2']);
    }
  });

  it('never uses the em dash', () => {
    for (const language of locales) {
      const raw = readFileSync(resolve(LOCALES_DIR, language, 'messages.json'), 'utf8');
      expect(raw, language).not.toContain(EM_DASH);
    }
  });

  describe('store limits', () => {
    it.each(locales)('%s keeps extName, extNameShort and extDescription within the store limits', (language) => {
      for (const [key, max] of Object.entries(LENGTH_LIMITS)) {
        const message = loaded[language]?.[key]?.message ?? '';
        expect(message, `${language}/${key}`).not.toBe('');
        expect(codePoints(message), `${language}/${key}: "${message}"`).toBeLessThanOrEqual(max);
      }
    });

    it.each(locales)('%s respects every "(N characters max" hint of the EN descriptions', (language) => {
      for (const [key, enEntry] of Object.entries(en)) {
        const hint = /\((\d+) characters max/.exec(enEntry.description ?? '');
        if (!hint) continue;
        const message = loaded[language]?.[key]?.message ?? '';
        expect(codePoints(message), `${language}/${key}: "${message}"`).toBeLessThanOrEqual(Number(hint[1]));
      }
    });

    it('states the same limits in the EN descriptions as the stores', () => {
      for (const [key, max] of Object.entries(LENGTH_LIMITS)) {
        expect(en[key]?.description, key).toContain(`(${max} characters max`);
      }
    });

    it.each(locales)('%s starts both extension names with the product name', (language) => {
      expect(loaded[language]?.extName?.message, language).toMatch(/^ZeRegLens\b/);
      expect(loaded[language]?.extNameShort?.message, language).toMatch(/^ZeRegLens\b/);
    });
  });

  describe('wording', () => {
    it.each(Object.keys(DENY_LIST))('%s has none of the known spelling regressions', (language) => {
      for (const [key, entry] of Object.entries(loaded[language] ?? {})) {
        for (const pattern of DENY_LIST[language] ?? []) {
          expect(entry.message, `${language}/${key} matches ${pattern}`).not.toMatch(pattern);
        }
      }
    });

    it('puts a space before ":", ";", "?" and "!" in French', () => {
      // A letter, digit or closing bracket glued to the mark. URLs ("https://") and ports (":11434") are allowed.
      const glued = /[\p{L}\p{N})\]»][:;?!](?![/\d])/u;
      for (const [key, entry] of Object.entries(loaded.fr ?? {})) {
        expect(entry.message, `fr/${key}`).not.toMatch(glued);
      }
    });

    it('uses a no-break space before ":", ";", "?", "!" and inside « » in French, so the mark never starts a line', () => {
      // Only a plain ASCII space before a high mark, or after «, fails: "https://", ":11434" and "(;)" pass.
      // The store name and summary keep plain spaces: they are pasted into the store dashboards, whose
      // search and typography are the store's.
      const storeKeys = new Set(['extName', 'extNameShort', 'extDescription']);
      for (const [key, entry] of Object.entries(loaded.fr ?? {})) {
        if (storeKeys.has(key)) continue;
        expect(entry.message, `fr/${key}`).not.toMatch(/ [:;?!»]|« /u);
      }
    });

    it.each(Object.keys(LEGAL_DENY_LIST))('%s avoids the wording ruled out by the legal review', (language) => {
      for (const [key, entry] of Object.entries(loaded[language] ?? {})) {
        for (const pattern of LEGAL_DENY_LIST[language] ?? []) {
          expect(entry.message, `${language}/${key} matches ${pattern}`).not.toMatch(pattern);
        }
      }
    });

    it.each(Object.keys(CANONICAL))('keeps the canonical %s word for word', (key) => {
      for (const language of REQUIRED_LOCALES) {
        expect(loaded[language]?.[key]?.message, `${language}/${key}`).toBe(CANONICAL[key]?.[language]);
      }
    });

    it.each([
      ['en', /\bby default\b/i],
      ['fr', /\bpar défaut/i],
      ['de', /\bstandardmäßig\b/i],
    ] as const)('%s manifest description qualifies local processing with "by default"', (language, byDefault) => {
      expect(loaded[language]?.extDescription?.message).toMatch(byDefault);
    });

    it('lists in the remote activation text what the request carries', () => {
      const body = en.remoteConsentBody?.message ?? '';
      for (const item of [
        'article text',
        'number and heading',
        'document title',
        'model name',
        'API key',
        'request header',
        'page URL',
        'browsing history',
        'IP address',
        'privacy policy',
        'ends this activation',
      ]) {
        expect(body, item).toContain(item);
      }
    });
  });
});

/**
 * docs/STORE_LISTING.md holds copies of the store name and summary, pasted by hand into the store
 * dashboards. They must stay word for word what the manifest ships.
 */
describe('store listing', () => {
  const listing = readFileSync(resolve(__dirname, '../../docs/STORE_LISTING.md'), 'utf8');

  for (const language of REQUIRED_LOCALES) {
    it(`copies the ${language.toUpperCase()} name and summary word for word`, () => {
      const messages = loadLocale(language);
      for (const key of ['extName', 'extNameShort', 'extDescription']) {
        const message = messages[key]?.message ?? '';
        expect(message, key).not.toBe('');
        expect(listing.includes(message), `${language} ${key}: ${message}`).toBe(true);
      }
    });
  }

  /** Store, language and text of each description. */
  const descriptions = listing
    .split(/^## /m)
    .slice(1)
    .flatMap((store) =>
      store
        .split(/^### /m)
        .filter((part) => part.startsWith('Description ('))
        .map((part) => ({
          store: store.slice(0, store.indexOf('\n')),
          language: part.slice(13, 15),
          text: part.slice(part.indexOf('\n')).trim(),
        })),
    );

  it('has a description per store and language', () => {
    expect(descriptions.map(({ store, language }) => `${store.split(' ')[0]} ${language}`)).toEqual(
      ['Chrome', 'Edge', 'Firefox'].flatMap((store) => ['EN', 'FR', 'DE'].map((language) => `${store} ${language}`)),
    );
  });

  it('keeps each description within the limit of its store', () => {
    const limits: Record<string, number> = { Chrome: 16_000, Edge: 10_000, Firefox: 15_000 };
    for (const { store, language, text } of descriptions) {
      expect(codePoints(text), `${store} ${language}`).toBeLessThanOrEqual(limits[store.split(' ')[0] ?? ''] ?? 0);
      expect(codePoints(text), `${store} ${language}`).toBeGreaterThan(250);
    }
  });

  it('lists neither acts nor publisher sites in a description: a store takes that for keyword spam', () => {
    const sites = /EUR-Lex|CSSF|EBA|ENISA|ABBL|BIS|BCBS/g;
    const acts = words(
      'DORA',
      'NIS ?-?2',
      'GDPR',
      'RGPD',
      'DSGVO',
      'MiFID\\p{L}*',
      'MiCAR?',
      'CRR',
      'CRD',
      'PSD ?2',
      'AI Act',
    );
    for (const { store, language, text } of descriptions) {
      expect([...new Set(text.match(sites))], `${store} ${language}`).toEqual(['EUR-Lex']);
      expect(text, `${store} ${language}`).not.toMatch(acts);
    }
  });

  it('keeps in every description what the reader has to know', () => {
    const needed: Record<string, RegExp[]> = {
      EN: [
        /not legal advice/i,
        /by default/i,
        /IP address/,
        /neither saved nor sent/,
        /Read this PDF/,
        /articles that cite it/,
      ],
      FR: [
        /pas un avis juridique/,
        /par défaut/i,
        /adresse IP/,
        /ni enregistré ni envoyé/,
        /Lire ce PDF/,
        /articles qui le citent/,
      ],
      DE: [
        /Keine Rechtsberatung/,
        /Standardmäßig/,
        /IP-Adresse/,
        /weder gespeichert noch gesendet/,
        /Diese PDF lesen/,
        /Artikeln, die ihn zitieren/,
      ],
    };
    for (const { store, language, text } of descriptions) {
      for (const pattern of needed[language] ?? []) expect(text, `${store} ${language}`).toMatch(pattern);
    }
  });
});
