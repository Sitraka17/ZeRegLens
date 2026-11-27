# Store screenshots of ZeRegLens 0.1.2

Real captures of ZeRegLens 0.1.2 on real pages, made on 2026-11-27. They
replace the five mock-ups at the root of `store-screenshots/`
(`screenshot-1.png` to `screenshot-5.png`), which show invented pages and
features that ZeRegLens does not have: do not upload those.

Every image is 1280x800, PNG, RGB without an alpha channel (24-bit), as the
Chrome Web Store requires.

- `en/`: five images for the English listing (also for the German listing,
  which has no set of its own).
- `fr/`: five images for the French listing.

The two sets tell the same story: the outline, the cross-references, the
glossary, a fourth example, the settings. The fourth example differs: a
second publisher in English (the EBA, `en/4`), a consolidated text in French
(`fr/4`), because the EBA page exists in English only (see `fr/4`).

## How they were made

- Extension: `npm run build` (Chrome target, version 0.1.2), loaded unpacked
  from `.output/chrome-mv3`. The panel images were shot with the work tree of
  2026-11-27 after three panel changes made for this set, all in the 0.1.2
  changelog: the panel title on up to two lines (with "Nº" kept on the line
  of its number), the EBA Q&A followed to its final answer and named once in
  the header, and the French consolidated texts read "Nº 575/2013". A 0.1.2
  package built without them shows a different header: build the store
  package from the same tree.
- Browser: Chrome for Testing 157.0.8103.78, headless, light theme, a fresh
  profile for each capture run, browser interface in English for `en/` and
  in French for `fr/`. The panel follows the language of the browser interface.
- Layout of the panel images: the page on the left (879x800), a 1 px
  separator in the border color of the panel (#d4d7de), the panel on the
  right (400x800), as Chrome lays out its side panel. The panel is the
  extension's own `sidepanel.html`, attached to the tab of the captured page.
- Settings page: shot as a user sees it in a normal 1280x800 window, at its
  normal size (no scaling, no compositing), scrolled to the top, in its
  default state. The window holds the title, AI provider, Preferences and
  Summary cache; the About section starts just below the fold. The disclaimer
  ("navigation and reading aid", "not legal advice") is in the footer of every
  panel image.
- AI state: the settings images show the default state, Local AI selected.
  For the panel images, AI was then turned off on that same settings page
  (a click on "AI is off", "IA désactivée"), so the header badge shows the
  neutral grey "AI is off" ("IA désactivée"). Reason: the capture browser has
  no built-in AI model, and in its default state the badge would read "AI
  unavailable" in red, which looks like a fault. The Google Chrome installed
  on the capture machine also reported its built-in AI as unavailable in a
  fresh profile. "Download model" was not clicked. No image shows an AI
  summary; a set with the green "Local AI" badge and a real summary needs a
  Chrome where Gemini Nano is ready.
- On the pages: the first-run notice of ZeRegLens was accepted. No cookie
  banner was accepted. On the EUR-Lex pages, the site's table-of-contents
  bar, which covers the bottom of the text at this width, was closed with its
  own close button; EUR-Lex then leaves a 2 px blue-grey rule at the bottom
  of the window (the line at the bottom of every EUR-Lex image is that rule).
  On the EBA page, the cookie banner was closed with "Accept only essential
  cookies", the site's refusal of non-essential cookies ("Accept all cookies"
  was not clicked). The EBA header hides when the page scrolls down and comes
  back when it scrolls up: the shot ends on a small upward wheel turn, so the
  header shows, as a reader sees it after scrolling back a little.
- Nothing was added: no text, frame, arrow, mock-up or browser chrome. The
  only actions are a reader's: scrolling, selecting a unit, opening or closing
  a section of the unit detail. Scroll positions were chosen so that no line
  of text is cut at the edge of the page or of a scroll area of the panel: at
  the top, no line box crosses the edge; at the bottom of the EUR-Lex pages,
  the last visible line ends at least 4 px above the rule, or lies wholly
  below it.

## English set (`en/`)

### `en/1-dora-outline.png`

- Page: <https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554>
- Captured: 2026-11-27
- Shows: DORA (Regulation (EU) 2022/2554) on EUR-Lex, from the heading of
  Chapter VIII "Delegated acts" and Article 57 "Exercise of the delegation"
  (paragraphs 1 to 6) down to the headings of Chapter IX, Section I and
  Article 58; the references of the text (Articles 31(6) and 43(2)) are
  underlined as page links. Panel: the header on two lines, "DORA REGULATION
  (EU) 2022/2554 OF" and "THE EUROPEAN PARLIAMENT AND OF...", and the "AI is
  off" badge; the Outline tab at its end: the last articles of Chapter VII
  (Articles 50 to 56), then Chapter VIII (Article 57) and Chapter IX with its
  two sections (Articles 58 to 64), Article 57 marked as the article in view,
  and the Recitals group (106 recitals, collapsed) after the last chapter.
  DORA has no annex, so there is no Annexes group on this act. Below the
  outline, the unit detail of Article 57 with AI summary and
  Cross-references (4) collapsed.

### `en/2-dora-article-28-cross-references.png`

- Page: <https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554>
- Captured: 2026-11-27
- Shows: Article 28 of DORA, "General principles", from its heading to the
  first line of the last subparagraph of paragraph 3 ("Financial entities
  shall make available to the competent authority, upon its request, the
  full register of information or, as requested,"), with its page links
  underlined (Article 6(1), Article 16(1), Article 6(9)). The heading starts
  27 px below the top edge: on this page, every position between 6 px and
  27 px cuts the last line under the EUR-Lex rule. Panel: the header on two
  lines as in `en/1`; the Articles tab with Article 28 selected (Articles 28
  to 34 listed); in the unit detail, AI summary and Glossary (15 terms)
  collapsed, Cross-references (10) open: "Cites" lists Articles 4(2), 6(1),
  6(9), 16(1) and 29 with their headings, and "Cited by" starts with
  Articles 29, 31 and 42 (the other two are further down the scroll area).

### `en/3-nis2-article-glossary.png`

- Page: <https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022L2555>
- Captured: 2026-11-27
- Shows: the NIS 2 Directive (Directive (EU) 2022/2555) on EUR-Lex, Article
  23 "Reporting obligations" from its heading to paragraph 4, point (c): the
  notification of significant incidents, the early warning within 24 hours
  and the incident notification within 72 hours. Its page links are
  underlined (paragraph 4, paragraph 3, paragraph 1). Panel: the header on
  two lines, "NIS2 DIRECTIVE (EU) 2022/2555 OF" and "THE EUROPEAN PARLIAMENT
  AND OF...", and the "AI is off" badge; the Articles tab with Articles 20 to
  26, Article 23 selected; in the unit detail, AI summary collapsed and
  Glossary (5 terms) open: incident and cyber threat in full, each with its
  sources (NIS 2, Art. 6(6); Regulation (EU) 2019/881, Art. 2(8), NIS 2, Art.
  6(10) and DORA, Art. 3(12)), then the first four lines of European Union
  Agency for Cybersecurity. Competent authority, cloud services and the
  collapsed Cross-references (11) are further down the scroll area.

### `en/4-eba-qa-dora-glossary.png`

- Page: <https://www.eba.europa.eu/single-rule-book-qa/qna/view/publicId/2024_7178>
- Captured: 2026-11-27
- Shows: a second publisher, the European Banking Authority: the Single
  Rulebook Q&A 2024_7178 "Elaboration on the meaning of a separated and
  dedicated network for ICT asset administration", a final answer on DORA.
  The site's header (EBA logo, Menu) is at the top; below it, the "Final
  answer" row of the Q&A with its three paragraphs in full: DORA and its
  technical standards are principle-based and technology-agnostic; a
  logical or physical separation, or both, may or may not meet the
  requirement of a separate and dedicated network for the administration of
  ICT assets (RTS on ICT risk management, Article 13(c)); the example of an
  administrative network, ending on Article 8(2)(b) and Recital 10. Then the
  "Status: Final Q&A" row. The underlined "Delegated regulation - EU -
  2024/1774 - EN - EUR-Lex" is the site's own link, not a ZeRegLens page
  link (the answer cites no part of its own page, so ZeRegLens adds none
  here). The empty column under "Final answer" is the site's own layout: the
  Q&A is a table of labels (left) and values (right). Panel: the header on
  two lines, "Q&A 2024_7178 Elaboration on the" and "meaning of a separated
  and dedicated...", and the "AI is off" badge; no notice (the full question
  and answer are in the HTML of the page, so there is no "Landing page"
  notice); the Outline tab with the five parts of the Q&A, "§: Q&A details",
  "§ 1: Question", "§ 2: Background on the question", "§ 3: Final answer"
  and "§ 4: Disclaimer", § 3 marked as the part in view. The Q&A has only
  these five parts, so about 85 px of the list stays empty below them. Unit
  detail of § 3 "Final answer": AI summary collapsed, Glossary (6) open: DORA
  and financial entity in full, then the first two lines of ICT risk; ICT,
  regulatory technical standards and ICT risk management framework are
  further down the scroll area. This part has no cross-references, so the
  detail has no Cross-references section.
- Why this page: the set needed a publisher other than EUR-Lex, with its
  text in the HTML of the page. The candidates, checked on 2026-11-27:
  - EBA Single Rulebook Q&A (used): the question, its background and the
    final answer are HTML text; the panel lists them as parts, follows the
    page to the answer and finds glossary terms in it.
  - CSSF (the earlier `en/3` and `fr/3`, replaced): circulars are published
    as PDF only; the circular pages are landing pages (`src/adapters/cssf.ts`:
    "The CSSF never publishes legal text as HTML"). The panel showed the
    "Landing page" notice and the sections of that page ("Keywords",
    "Relevant for"), which look like sections of the circular and are not.
  - BIS Basel Framework (the earlier `en/4`, replaced): the chapter text is
    HTML, but the image of OPE25 at paragraph 25.11 showed bare paragraph
    numbers (25.1 to 25.12) in the outline, an empty left column on the page
    and the site's two floating buttons (beta information, which has no
    close control, and back to top) over the page. Not shot again at 25.1:
    the EBA Q&A shows more of the panel.
  - EBA Interactive Single Rulebook, article pages (CRR Articles 4 and 92):
    each page holds only the article number, its heading, a link to EUR-Lex
    and a link to the Q&A; the panel shows the article under its divisions,
    one Q&A group and the notice "Landing page: the document itself is only
    published as PDF."
  - ENISA publication pages (NIS2 Technical Implementation Guidance, Threat
    Landscape, guide for SMEs): landing pages of a PDF (Abstract, Additional
    materials, Publication details), with the same notice.
  - ABBL: not shot. `src/adapters/abbl.ts` reads every ABBL page as a landing
    page (the site never publishes legal text as HTML): publication pages
    hold an executive summary and a PDF link, news pages are the
    association's commentary, not a regulatory text.

### `en/5-settings.png`

- Page: the settings page of the extension (`options.html`), default state
- Captured: 2026-11-27
- Shows: "ZeRegLens settings" at its normal size in a 1280x800 window,
  scrolled to the top: AI provider (Local AI selected, Remote AI, AI is off,
  each with its description), Preferences (summary language, CSV separator,
  page links) and Summary cache with its "Clear cache" button. About
  ZeRegLens, with the disclaimers and the version, is just below the fold.

## French set (`fr/`)

### `fr/1-dora-outline.png`

- Page: <https://eur-lex.europa.eu/legal-content/FR/TXT/HTML/?uri=CELEX:32022R2554>
- Captured: 2026-11-27
- Shows: the French text of DORA, from the heading of Chapitre VIII "Actes
  délégués" and Article 57 "Exercice de la délégation" (paragraphs 1 to 6)
  down to the headings of Chapitre IX, Section I and Article 58, with the
  page links ("article 31, paragraphe 6", "article 43, paragraphe 2").
  Panel in French: the header on two lines, "DORA RÈGLEMENT (UE)" and
  "2022/2554 DU PARLEMENT...", and the "IA désactivée" badge; the Plan tab
  at its end: the last articles of Chapitre VII (Articles 50 to 56), then
  Chapitre VIII (Article 57) and Chapitre IX with Section I (Article 58) and
  Section II "Modifications" (Articles 59 to 64, the amended acts written
  with the French "nº"), Article 57 marked, the Considérants group (106,
  collapsed), the unit detail of Article 57 (Résumé IA and Renvois (4)
  collapsed), and the Export row on one line.

### `fr/2-dora-article-28-cross-references.png`

- Page: <https://eur-lex.europa.eu/legal-content/FR/TXT/HTML/?uri=CELEX:32022R2554>
- Captured: 2026-11-27
- Shows: Article 28, "Principes généraux", from its heading to the end of
  the third subparagraph of paragraph 3 ("... les services et fonctions de
  TIC qui sont fournis."), with its page links underlined ("article 6,
  paragraphe 1", "article 16, paragraphe 1", "article 6, paragraphe 9").
  Panel: the header on two lines as in `fr/1`; the Articles tab with Article
  28 selected (Articles 28 to 34 listed); Résumé IA and Glossaire (15)
  collapsed, Renvois (10) open with "Cite" (Articles 4(2), 6(1), 6(9), 16(1)
  and 29, each with its heading) and the start of "Cité par" (Articles 29
  and 31; the other three are further down the scroll area).

### `fr/3-nis2-article-glossary.png`

- Page: <https://eur-lex.europa.eu/legal-content/FR/TXT/HTML/?uri=CELEX:32022L2555>
- Captured: 2026-11-27
- Shows: the French text of the NIS 2 Directive on EUR-Lex, Article 7
  "Stratégie nationale en matière de cybersécurité" from its heading to
  paragraph 2, point b), with its page links underlined ("annexes I et II",
  "paragraphe 2"). Panel in French: the header on two lines, "NIS2 DIRECTIVE
  (UE)" and "2022/2555 DU PARLEMENT...", and the "IA désactivée" badge; the
  Articles tab with Articles 4 to 10, Article 7 selected; in the unit
  detail, Résumé IA collapsed and Glossaire (6 termes) open: cybersécurité
  and autorité compétente in full, each with its sources, then the first
  four lines of incident. Partage d'informations, TIC, Agence de l'Union
  européenne pour la cybersécurité and the collapsed Renvois (5) are further
  down the scroll area.
- Why Article 7 and not Article 23 as in English: in the French glossary,
  the definition of cybermenace (the second term of Article 23) breaks its
  line before a semicolon at this panel width, so a line of the panel would
  start with ";". The French definitions use a plain space before ";"
  instead of a no-break space. Once that is fixed, Article 23 can be shot in
  French too.

### `fr/4-eurlex-crr-consolidated-outline.png`

- Page: <https://eur-lex.europa.eu/legal-content/FR/TXT/HTML/?uri=CELEX:02013R0575-20260626>
- Captured: 2026-11-27
- Shows: a consolidated text on EUR-Lex, the French text of the Capital
  Requirements Regulation (règlement (UE) nº 575/2013, CRR) in its version
  of 26 June 2026, the current consolidated version on the capture date
  (EUR-Lex also lists a future one, dated 1 January 2027). The page starts at
  the heading of Chapitre 1 "Niveau de fonds propres requis" (in Troisième
  partie, Titre I), then Section 1 "Exigences de fonds propres applicables
  aux établissements" (letter-spaced: EUR-Lex's own typesetting of this
  heading in the French consolidated text) and Article 92 "Exigences de
  fonds propres": paragraph 1 with the 4,5 %, 6 % and 8 % capital ratios and
  the 3 % leverage ratio, paragraph 1 bis and its three subparagraphs on the
  leverage ratio buffer of the EISm (G-SIIs), then paragraph 2 and its point
  a) in full. The blue markers (▼M8, ▼B) are EUR-Lex's own marks of the
  amending act and of the basic act. Page links underlined: "articles 93
  et 94", "paragraphe 1, point d)", "article 429, paragraphe 4". Panel in
  French: the header on two lines, "CRR RÈGLEMENT (UE)" and "Nº 575/2013 DU
  PARLEMENT...", and the "IA désactivée" badge; the notice "Texte
  consolidé, outil de documentation sans effet juridique."; the Plan tab
  from "TROISIÈME PARTIE EXIGENCES DE FONDS PROPRES" down to Section 1,
  Article 92 marked as the article in view, then Articles 92 bis, 92 ter and
  93; in the unit detail of Article 92, Résumé IA and Glossaire (1)
  collapsed, Renvois (65) open: "Cite" with Titre I, Chapitre 1, Articles 93
  and 94, Titre II, Titre II, Chapitre 3, Articles 221 and 258 (the first
  line of its heading), each with its heading. The rest of the 65 references
  (further citations, "Cité par" and "Autres actes") is further down the
  scroll area.
- Why this page and not a second publisher, as in `en/4`: the EBA Q&A page
  exists in English only (its only language alternate is English), and a
  French panel next to an English page would mix two languages in one image.
  The other candidates are rejected for the reasons given under `en/4`. The
  fourth French image therefore shows another kind of EUR-Lex text, a
  consolidated text, which EUR-Lex publishes in French.

### `fr/5-settings.png`

- Page: the settings page of the extension (`options.html`), default state
- Captured: 2026-11-27
- Shows: "Paramètres de ZeRegLens" at its normal size in a 1280x800 window,
  scrolled to the top: Fournisseur d'IA (IA locale selected, IA distante, IA
  désactivée), Préférences (CSV separator "point-virgule", the French
  default) and Cache des résumés with its "Vider le cache" button. À propos
  de ZeRegLens is just below the fold. (Named `fr/4-settings.png` before
  the consolidated text became the fourth French image; the image itself
  is unchanged.)

## Before reuse

These are Chrome captures. Edge shows the same panel. Firefox shows it as a
sidebar and has no built-in AI: check the images against the Firefox build
before using them on AMO. Capture again after any change to the panel, the
settings page or the supported pages, and update this file.
