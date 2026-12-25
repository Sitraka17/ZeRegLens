# Changelog

## 0.2.0 (2026-12-25)

ZeRegLens now reads PDF files, the only form in which many circulars are
published, and searches the text of a document. No new permission.

### Added

- **Read this PDF**: when the tab shows a PDF of a supported site, the panel
  says what it will do and shows a button. The click downloads the file once
  more from the same site, without cookies, and reads it in the browser. The
  outline, the numbered points, the cross-references, the glossary, the
  summaries and the exports then work as on a web page.
- Choosing an entry moves the PDF viewer of the browser to it. Each entry also
  shows its page number, and exports link to the page.
- On a CSSF, EBA or BIS landing page, buttons that open the PDF of the
  document, in the languages of the panel.
- Exports of a PDF say that the text was read from it, and give for each unit
  its page, the sections that hold it and, without a title, its first words. In
  CSV and TSV, the section and the page are two more columns.
- On a EUR-Lex PDF with parts that could not be recognised, a button that opens
  the web page of the act.
- Progress and a Cancel button while a file is downloaded and read, and a
  message for each problem: scanned file, file over 15 MB or 500 pages,
  password, damaged file, redirect, refusal of the site, no connection.
- **Search** above the outline, on web pages and on PDF files: words in the
  headings and the text, recitals and annexes included, without regard to
  accents or case. Results replace the list, grouped by kind, with the passage
  and the matching words marked and the total. A result opens like the entry of
  the outline, and goes to the paragraph or the page where the passage is. A
  reference such as "28(3)", with or without the name of the act, brings Article
  28 first, and a plural also finds the singular. On a landing page, the search
  says that the text is in the PDF. Keys: `/` goes to the field, the arrows move
  in the results, Escape goes back to the list. What is typed is neither saved
  nor sent.
- **Cited by**: a Copy button on the list of the units that cite the one being
  read, and the same list in every export: a last column `cited_by` in CSV and
  TSV, a "Cited by" line in Markdown, `citedBy` in JSON.
- **References to other EU acts are links** to EUR-Lex, in a new tab, when the
  printed name tells which act it is. They open the original version of the act,
  at the article cited when the page allows it. The others stay plain text.
  JSON exports carry the address (`externalActUrl`).
- **Start screen**: on a page of a supported site where the panel finds no
  articles (home page, summary of an act, list of results), it suggests seven
  texts to open, in the language of the interface when the publisher has it.
- A page shown once after a first installation, never after an update: how to
  open the panel, how to keep its button in view, and the same seven texts.
- Third-party notices, packaged with the extension and linked from Settings.
  pdf.js (Mozilla, Apache License 2.0) reads the PDF files.

### Changed

- The extension now has two places that can make a network request, instead of
  one: the remote AI provider, and the PDF download, which accepts the six
  supported sites only and follows no redirect. The privacy policy, the
  permissions page and the store texts say so.
- The package grows, because of pdf.js. It is loaded with the first PDF, not
  with the panel.
- JSON exports use schema version 3: `excerpt`, `path`, `page` and `citedBy`
  for each unit, `externalActUrl` for each reference, `pdfNotice` and the notice
  `pdf` for a document read from a PDF.
- When AI cannot run on this computer or in this browser, the AI summary section
  starts as one collapsed line instead of an explanation that filled the detail
  pane. The explanation is one click away, and the badge still says it.
- The sections that the reader opens or closes stay so for the other documents,
  until the browser closes.
- Choosing an annex or a recital shows it in the detail pane, instead of the
  article read before.
- On Chrome and Edge, a panel stays with the tab it was opened for. Switching
  tabs no longer reloads it, nor makes it read a page where the panel was never
  opened. The Firefox sidebar still follows the active tab.
- The TSV button has a shorter label in French and German, so that the four
  export buttons share one line.

### Fixed

- "point 101" in a text with numbered points now leads to point 101, instead of
  the point being read. When the numbering restarts in each Part, the number is
  looked up in the Part being read first.
- "sub-section 4.3.2.3" and "sub-chapter 4.3" now lead there, and so does
  "Section 3.4.2" when the text prints that heading without the word "Section".
- "paragraph 25" is listed with the label of that paragraph, without repeating
  the number.
- References to Luxembourg laws are recognised by their abbreviations (LFS,
  LPS, LSF, LSP) and keep the full name of the law: "Article 61(1) of the BRRD
  Law", not "of BRRD". A point or an annex of such a law no longer links to the
  text being read.
- "articles 11, paragraphe 4, et 24-7, paragraphe 4" gives two articles, and
  "paragraphe 2bis" is read.
- Pressing j or k several times quickly moves by as many articles, without
  waiting for the page to finish scrolling, and the focus stays on the selected
  row.
- On the home page of a supported site, the panel no longer asks to go to a
  supported site, nor shows "No articles found" above empty exports.
- In the outline, choosing a chapter whose articles are all in its sections now
  goes to the first of them.
- In the detail pane, a long title no longer cuts "Article 47" in two lines.

### Known limits

- The text is rebuilt from the layout of the pages: a heading can be missed,
  and old files without bookmarks give a poor outline. Footnotes are left out.
  Some files hold words cut by spaces, which stay as they are.
- The panel cannot follow the scrolling of the PDF viewer.
- A link to another act opens it as first published, not its consolidated
  version.

## 0.1.2 (2026-11-27)

ZeRegLens is a navigation and reading aid for EU regulatory texts, not legal
advice. This release follows a full audit of the extension and of its
public texts.

### Wording and legal review

- New extension description in EN, FR and DE, within the 132-character store
  limit and with no absolute privacy claim: "Navigation and reading aid for
  EU regulatory texts: outline, cross-references, glossary, export.
  Processed locally by default." (FR: "Aide à la lecture des textes
  réglementaires de l'UE : plan, renvois, glossaire, export. Traitement
  local par défaut.")
- Firefox and Edge builds use a short name of 45 characters at most
  ("ZeRegLens: read DORA, NIS2 and CSSF texts"), also used as the Firefox
  sidebar title. The Chrome name no longer promises local AI on every
  device: "ZeRegLens: read DORA, NIS2 and CSSF texts, local AI if
  available".
- The remote AI activation screen now lists exactly what is sent to the
  endpoint (the article text, its number and heading, the beginning of the
  document title, the summary instructions, the model name and the API key
  in a request header), says that the server also receives connection data
  such as the IP address, and that switching back to local AI or turning AI
  off ends the activation. The local mode is labeled "Local AI". The
  first-run notice and the activation button say "activate", like the rest
  of the activation texts.
- The Firefox texts use Firefox's own words for the "website content" data
  collection permission, in EN, FR and DE.
- The privacy policy, the store texts and the panel no longer make absolute
  claims: the developer collects no data through the extension; the store
  texts say the extension contains no analytics or telemetry and that the
  developer has no server that receives data from it; the cache key is
  described as not readable, not as irreversible. "Regulation" is no longer
  used in FR and DE for every regulatory text.
- The disclaimer appended to every AI summary is now the same text as the
  one shown in the panel, word for word, in EN, FR and DE.

### Added

- **Recitals and annexes** in the outline: two groups at the end, collapsed
  until opened; each entry scrolls the page to it. Filled on EUR-Lex, the
  only adapter that parses them. Earlier versions parsed them without
  showing them.
- **Download model** button, in the panel header and in the summary section,
  with the download progress.
- A translated explanation, with a way forward (download the model, open
  Settings, choose English as the summary language...), for every reason AI
  is unavailable and for every summary error. The technical detail is
  available in a collapsed line. Retry buttons for a failed summary and for
  a page that could not be read.
- Under each summary, the model that produced it and whether it is local AI
  in your browser or remote AI, a note when it comes from the cache, and a
  Regenerate button.
- Settings: "Forget API key" button, Page links checkbox, extension version,
  links to the source code and to the privacy policy, a "Saved" status per
  section, and a page title. Every text is translated into EN, FR and DE.
- A link to the privacy policy under the first-run notice.
- A warning on the activation screen when the endpoint uses plain http on a
  host other than this computer. Plain http stays accepted for company
  networks.
- Exports:
  - the key terms column now lists the glossary terms found in each article
    (it was always empty);
  - the summary column is named `ai_summary` / `résumé_ia` /
    `KI_Zusammenfassung`, and each summary in CSV and TSV ends with the AI
    summary notice; the French key terms column is `termes_clés`;
  - Markdown exports carry the export date and the ZeRegLens version, a
    "Consolidated text, documentation tool without legal effect." line for
    consolidated texts, an "AI summary" label on each summary, the AI
    summary disclaimer when summaries are included, and end with the reading
    aid notice;
  - JSON exports use schema version 2: `exportedAt`, `generator`,
    `summaryNotice` (when a summary is included), `notice` (the reading aid
    notice, always), `document.consolidated`, `document.notices`, and
    `summaryProvider` / `summaryModel` / `summaryEndpoint` per unit;
  - a range is printed as one reference ("Articles 5 to 14", "Article 2(1),
    points (a) to (d)"), a nested division is named with its chapter
    ("Chapter V, Section II"), and external articles in German exports read
    "Artikel".
- The cross-references of an article in the panel are built from the same
  data as the exports: ranges, names of the cited acts, no self-citation, the
  heading of a cited division, and a translated "Other acts" heading.
- A remote summary names the endpoint that received the text, next to the
  model.
- German documents: a note says that the glossary definitions are in English
  (there is no German glossary yet).
- A keyboard hint in the panel footer: j / k or the arrow keys move to the
  next or previous article.

### Changed

- Leaving remote AI ends its activation: coming back to it shows the warning
  again.
- Rating prompt: Chrome build only (Firefox and Edge builds neither show it
  nor count anything). It counts at most one day of use per calendar day.
  "Not now" asks again once, after 10 more days of use; a second "Not now"
  or "Rate it" ends it. The broken Edge review link was removed.
- The summary cache key now includes the provider (and, for remote AI, the
  endpoint origin and the model), so a summary written by one provider is
  not served for another.
- AI availability and the model download are checked for the same languages
  as the summary itself (for example a French document with the "auto"
  summary language).
- The automatic CSV separator is a semicolon for French and German, a comma
  otherwise. The CSV separator chosen in Settings is now applied.
- Glossary data reviewed against the official texts: 33 definitions are
  quoted word for word from the act that defines the term; the other entries
  are marked as summaries, general terms, authorities or act descriptions,
  each with a numbered reference. Wrong citations were corrected (for
  example ICT, ESAs, ICT risk as adopted, lead overseer, RTS and ITS). Some
  terms now use the acts' own wording ("security of network and information
  systems", "cloud services", "ICT concentration risk"); the old forms stay
  as aliases. The panel no longer repeats the source when the definition
  already cites it (at its end, or by the act number for the six acts).
- The glossary recognizes French elided forms written with a typographic
  apostrophe ("l’autorité compétente").
- Local AI messages refer to "the browser" instead of Chrome. Edge 158+ is
  supported through its developer preview of the same APIs (edge://flags).
- Minimum Chrome and Edge version raised to 140, the first version that lets
  an extension restrict `storage.local` to trusted contexts.
- The AI badge is neutral, not red, for a setup step still to take (remote
  AI not configured or not activated, no built-in AI in the browser). While
  the model downloads it shows a short label, so the document title stays
  readable.
- With AI turned off, the summary section starts collapsed and shows only
  the explanation and Open Settings. A text too long for the model offers
  Open Settings next to Retry.
- French: a no-break space before ":", ";", "?" and "!" and inside « » in
  the interface and the Markdown export, and "Article 3 : Définitions" in
  the panel and the page link tooltips of French documents.
- The panel title takes up to two lines, so that the act number stays
  visible next to the AI badge and the Settings link, which are wider in
  French and German ("RÈGLEMENT (UE) 2022/..." on one line before). "Nº"
  and "No" stay on the line of the number that follows them. The full
  title is still in the tooltip.

### Fixed

- German summaries are cached and read back (they were missed and evicted
  first).
- Summaries and the article in view belong to one document: after switching
  tabs or documents, the previous act's summary no longer shows, and a late
  result is dropped.
- A same-page anchor (a footnote call, a table of contents link) no longer
  reloads the panel, which kept closing the open groups and sections.
- Ranges of points ("Article 2(1), points (a) to (d)") are no longer split
  into their two ends, in the panel and in the exports.
- An EUR-Lex error page for a CELEX number no longer shows as that act
  ("DORA", consolidated, with no text).
- The outline list and the footer stay on screen on a short window when a
  summary is open; the article in view stays visible in the list when the
  detail below it grows, and the detail heading stays in view.
- While a model download runs, switching to remote AI or to another
  summary language shows the real state of that choice.
- The panel checks the AI availability once per document instead of twice.
- The page links choice is kept across tab switches and reloads, and a
  change made in another window is applied.
- Retrying after an error works; a cache read or write that fails no longer
  leaves an article stuck in "Summarizing".
- The panel ignores tabs activated in another window.
- Firefox: with site access withheld, the toolbar button opens the sidebar
  so that access can be granted there, and the button follows grants and
  revocations at once.
- Edge: the invisible watermark characters that Edge's built-in model
  inserts are removed from summaries and exports; the visible AI-generated
  notice is kept.
- Settings: text fields are saved 500 ms after the last keystroke, writes no
  longer overwrite a change made by the panel meanwhile, and the cache count
  is updated after clearing.
- The panel header no longer repeats a short title that the title already
  contains ("OPE25 OPE25 Standardised approach" on BIS, "CSSF 22/806
  Circular CSSF 22/806" on CSSF): the short title is highlighted where it
  stands.
- French texts: the superscript "o" of "numéro" on EUR-Lex
  (n<sup>o</sup> 1060/2009) is read as "nº", no longer as "no", in the
  outline, the panel and the exports. The French consolidated texts write
  it with a space before it (N <sup>o</sup> 575/2013): it now reads
  "Nº 575/2013" instead of "N o 575/2013", in the title and in the text,
  and a reference to another act keeps its number ("règlement (UE)
  nº 648/2012", not "règlement").
- EBA Single Rulebook Q&A: the panel follows the page to the question, the
  background and the final answer; it stayed on "Q&A details", whose list
  also holds them. The header names the Q&A number once ("Q&A 2024_7178
  Elaboration on ...", not "Q&A 2024_7178 2024_7178 Elaboration on ...").
- The Export row fits on one line at the default panel width in French and
  German; the French landing-page notice is shorter and fits on one line.

### Security and privacy

- `storage.local` is restricted to trusted contexts (extension pages and the
  service worker) on Chrome and Edge. The content script no longer reads
  settings or the first-run choice from storage on any browser: the panel
  sends them.
- Firefox: the activation button requests the optional `websiteContent`
  data collection permission; the activation is saved only if it is granted,
  and the remote provider refuses to send without it. An answer that comes
  after the API key or the provider type was changed stores no activation.
- The remote activation, the endpoint, the key and (Firefox) the permission
  are checked again before every request, not once per summary: a long
  summary in progress stops at its next request when the user switches back
  to local AI, forgets the key or withdraws the permission, and the panel
  cancels it at once.
- Remote requests do not follow redirects: the user is asked to enter the
  final URL.

### Accessibility

- Screen-reader announcements for summarizing, summary ready, model
  downloaded and copy, and alerts for errors.
- Headings (the document title, the article in view, one per section) and a
  main landmark in the panel; the AI provider section of Settings is named.
- The outline and the article list are one Tab stop each; the arrow keys
  move between articles and the focus follows. The focus no longer falls
  back to the page after Summarize, Regenerate, Retry, Download model or
  "Not now".
- A blocked Summarize button stays focusable and says why it is blocked; the
  Page links toggle has a description; hover states keep a 4.5:1 contrast.
- The article in view is marked with `aria-current`; the tabs follow the
  standard keyboard pattern (arrow keys, Home, End); the j/k shortcuts
  ignore modifier keys and form fields; section headers are buttons.
- The panel and the settings page set their language; regulation text,
  references and summaries carry the language of the document.
- Settings: contrast raised to WCAG AA in light and dark themes, visible
  focus rings, AI mode choice grouped as a labeled fieldset.

### Tooling

- `npm test` runs the unit tests; `npm run test:build` runs the build smoke
  tests; `npm run check` runs lint, typecheck, test, build of the three
  targets and the build smoke tests.
- The build smoke test covers Chrome, Edge and Firefox: version, per-target
  name, locales, referenced files, Firefox settings, permission set, and that
  only the remote provider's chunk contains a network primitive.
- Vite's modulepreload polyfill is no longer bundled.
- Timing tests use the median of several runs; budgets scale with
  `PERF_BUDGET_FACTOR` (x3 on CI).
- CI: Node 24, current actions, a pinned runner, one zip step, `web-ext
lint`, a check of the sources archive, and a fixed artifact upload.
- The sources archive is built from an allowlist: internal notes, store
  mock-ups and test fixtures are left out.
- Locale tests check store lengths, placeholders, French spacing, accents,
  the canonical disclaimers and the wording ruled out by the legal review,
  and that docs/STORE_LISTING.md copies the store names and summaries word
  for word. A lint rule rejects hard-coded UI text.

### Documentation

- README, architecture, permissions and store listing describe 0.1.2. The
  privacy policy is now also available in German.

### Upgrade notes

- Summaries cached by 0.1.1 are not reused: each article is summarized once
  more, and the old entries are evicted over time.
- The rating counter of 0.1.1 counted panel refreshes, not days of use: it
  restarts at 0, so upgraded users are not prompted at once. A 0.1.1 "Rate
  it" or "Not now" is kept.

## 0.1.1 (2026-09-27)

### Added

- Optional rating prompt in the side panel after 5 panel opens, with "Rate
  it" and "Not now" (either one ended the prompt).
- Footer in the side panel: "Navigation and reading aid only. Not legal
  advice. Verify all content against official sources."
- About section in Settings: ZeRegLens is a free, open-source navigation and
  reading aid that does not provide legal advice, compliance assessments or
  official interpretation; source code on GitHub; security and compliance
  depend on the deployment, configuration and use.

### Changed

- AI summary disclaimer: "AI-generated summary for reading assistance only.
  Always verify against the original text. This does not constitute legal
  advice or an official interpretation."
- Extension description reworded as a "local-first reading assistant", in
  EN, FR and DE.
- First-run notice: "By default, all processing is performed locally in your
  browser."
- Settings: the AI mode descriptions and the remote AI activation screen are
  translated into EN, FR and DE.

### Documentation (2026-10-05, no change to the extension)

- Store listing: permissions described as declared in the manifest, privacy
  tab answers, small promo tile, and a review of every claim against what
  0.1.1 does.
- Privacy policy: contact address and publisher.

## 0.1.0 (2026-09-18)

Initial release.

_Entry corrected on 2026-11-27: the glossary had 68 terms, German was
included, the remote AI step is an activation, recitals were parsed but
not shown in the outline before 0.1.2, and the "Privacy by design" label
was dropped._

### Features

- **Six site adapters**: EUR-Lex (Official Journal, consolidated texts), CSSF, EBA (including Interactive Single Rulebook), ENISA, ABBL, BIS (BCBS, Basel Framework)
- **Document outline** with parts, titles, chapters, sections and articles
- **Cross-reference detection** (EN and FR) with citation graph (cited / cited by)
- **Glossary** of 68 terms (EN/FR) with their legal references, matched per article
- **AI summaries**: local via Chrome Built-in AI (Gemini Nano), optional remote (OpenAI-compatible, Anthropic) behind an explicit activation step bound to the endpoint origin and model
- **Export** to CSV, TSV (clipboard), Markdown and JSON with OWASP formula injection protection
- **Locales**: English, French and German
- **Local processing**: processed locally by default, no network request in the default configuration, SHA-256 keyed cache, no tabs permission, no analytics
- **Targets**: Chrome MV3, Edge MV3, Firefox MV3
