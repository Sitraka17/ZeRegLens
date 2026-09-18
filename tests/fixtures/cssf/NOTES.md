# cssf.lu: DOM ground truth for the ZeRegLens site adapter

Scouted on 2026-09-18. All fixtures in this folder were fetched with plain `curl` (desktop Chrome user agent), HTTP 200 (one deliberate 404), no bot challenge, no client-side rendering needed. Every selector and count below was verified programmatically by loading the raw fixture HTML in Chrome with JavaScript disabled and the network blocked (equivalent to `new DOMParser().parseFromString(html, 'text/html')`). Machine-readable ground truth: `expected.json` (same folder). Fixture list: `manifest.json`.

## 0. The honest headline

**cssf.lu does not publish legal text as HTML.** Every regulatory "document" on the site (CSSF circular, CSSF regulation, annex, EU regulation, law, FAQ, form) is a WordPress landing page (custom post type `document`) that contains only metadata plus links to the real text:

- PDF files under `/wp-content/uploads/*.pdf` (CSSF circulars, consolidated CSSF regulations, annexes, FAQs),
- or external links to Legilux (`data.legilux.public.lu/eli/...`) for recent CSSF regulations,
- or external links to EUR-Lex (`eur-lex.europa.eu/legal-content/XX/TXT/?uri=CELEX:...`) for EU texts,
- occasionally `.docx` / `.xlsx` files (forms, supervisory disclosure data).

Consequences for `parseDocument(dom)` on this domain:

- articles = 0, recitals = 0, chapters = 0, annexes as HTML = 0 on every document page. There is nothing to segment. Do not try.
- What the adapter CAN extract reliably: title, subtitle (the "on ..." object of the text), category (circular / regulation / EU regulation / annex), document number (regex on the title), page language, published and updated dates, the list of resources (href, language, kind pdf/link/doc, size label), the related documents list (amending circulars, parent circular of an annex, amended EU acts), keywords, main topic(s), relevant entity types, the alternate language URL.
- Annexes are not sections of the page: an annex is either inside the PDF or is its own `/Document/` page with category "Annex to a CSSF circular" whose Related documents list points to the parent circular (fixture `annex-to-circular-cssf-22-822-en.html`).
- For EU texts (DORA and its RTS/ITS) the CSSF page is a pointer to EUR-Lex. The EUR-Lex adapter does the real parsing. The CSSF adapter should expose the EUR-Lex URL (and the CELEX id inside it) as the primary resource.

PDF parsing is out of scope for v1, so on cssf.lu the adapter output is a "document card" (metadata + resources), not a structured legal text.

## 1. URL patterns

Site is WordPress + Polylang. Languages: `en`, `fr` (some listing pages also `de`). Host is always `www.cssf.lu` (no apex content).

| Kind | Pattern | Example | Adapter action |
|---|---|---|---|
| Document page (the only parseable regulatory unit) | `^https://www\.cssf\.lu/(en|fr|de)/document/[^/]+/?$` with the `i` flag | `/en/Document/circular-cssf-20-750/`, `/fr/Document/circulaire-cssf-20-750/` | `matches` = true, parse |
| Library listing | `/en/regulatory-framework/`, `/en/regulatory-framework/page/N/`, `/fr/cadre-reglementaire/`, `/de/regulatorische-rahmenbedingungen/` | fixture `regulatory-framework-listing-en.html` | not a document |
| Topic / editorial page | `/en/<slug>/` (one path segment after the language) | `/en/ict-and-cyber-risk-for-dora-entities/`, FR `/fr/tic-et-cyber-risque-pour-les-entites-dora/` | not a document (optional: harvest document links) |
| News / communique post | `/en/YYYY/MM/<slug>/` | `/en/2024/12/dora-regulation-reminders-and-advice-on-preparedness/` | not scouted, not a regulatory text |
| Search | `/en/search/<term>?content_keyword=<id>` and `/en/search/<term>/` | | not a document |
| Files | `/wp-content/uploads/<name>.pdf` | `/wp-content/uploads/cssf20_750eng.pdf` | PDF, out of scope |

Facts checked live:

- The path segment is written `Document` (capital D) in every link the site emits, but `/en/document/...` (lowercase) also answers 200 with the same page. Make the regex case-insensitive.
- Without trailing slash the server answers 301 to the trailing-slash URL.
- EN and FR versions have DIFFERENT slugs and different WordPress post ids (`circular-cssf-20-750` postid 41692 vs `circulaire-cssf-20-750` postid 41689). Never derive the FR URL by swapping `/en/` for `/fr/`. Use `link[rel=alternate][hreflang]`.
- Slugs are not predictable (`cssf-regulation-n12-02-2`, `cssf-regulation-no-26-02-of-30-june-2026`). The guessed URL `/en/Document/cssf-regulation-no-12-02-of-14-december-2012/` is a 404 (kept as a negative fixture). The URL given in the brief `/en/digital-operational-resilience-act-dora/` is also a 404: the real DORA topic page is `/en/ict-and-cyber-risk-for-dora-entities/`.

### Telling page kinds apart from the DOM (do this, the URL alone is not enough because of 404s)

All verified on the fixtures, classes are on `<body>`:

| Page kind | Reliable test | Also true |
|---|---|---|
| Document | `document.body.classList.contains('single-document')` | `h1.single-news__title` exists, `body` also has `single`, `document-template-default`, `postid-<n>` |
| Listing | `body.classList.contains('template-library-page-v2')` | `ul.library-table > li.library-element`, `h1.main-title`, `#content-library` |
| Topic page | `body.classList.contains('page')` and not the listing class | `h1.main-title`, `.content-section h2[data-intoc]` |
| 404 | `body.classList.contains('error404')` | `h1.main-title` text `404 Error: Page Not Found`, `<title>Page not found ...`, no canonical link, no hreflang alternates |

Real body tags:

```html
<body class="wp-singular document-template-default single single-document postid-41692 wp-theme-cssfresources circular-cssf-20-750 app-data index-data singular-data single-data single-document-data single-document-circular-cssf-20-750-data">
<body class="wp-singular page-template page-template-template-library-page-v2 template-library-page-v2 page page-id-37816 wp-theme-cssfresources regulatory-framework ...">
<body class="wp-singular page-template-default page page-id-92891 wp-theme-cssfresources ict-and-cyber-risk-for-dora-entities ...">
<body class="error404 wp-theme-cssfresources app-data index-data 404-data">
```

## 2. Main content container

Common skeleton on every page: `main.wrap[role=main] > div.content > div#content.main[tabindex=-1] > ...`.

Document page nesting (verified parent chain):

```
main.wrap > div.content > div#content.main > div.page-container > div.container > div.page-content
  ├─ div.article-container
  │    ├─ div.main-content
  │    │    ├─ div.content-header            (dates + share buttons)
  │    │    ├─ div.content-section           (category, h1, subtitle, optional free text, MAIN resources)
  │    │    └─ footer.content-footer         (keywords)
  │    └─ aside.page-sidebar.news-sidebar    (Main topic, Relevant for)
  └─ div.single-document-links.related-documents-container   (Related documents, OPTIONAL, sibling of .article-container)
```

- **Main container selector for a document page: `body.single-document main .page-content`** (it contains everything: header, content, keywords, sidebar, related documents).
- Core of the document (title + own resources): `body.single-document .main-content > .content-section`.
- Note that the Related documents box is NOT inside `.article-container` nor `.main-content`. Scope "own resources" vs "related resources" by container, never by a global `a.doc-link-title` query.

Children of `.content-section`, in order, on the 8 document fixtures: `div.main-category`, `h1.single-news__title`, `div.single-news__subtitle`, then zero or more free-text blocks (only bare `p` elements seen: 3 of the 8 document fixtures have exactly one, the other 5 have none), then `div.single-document-links.related-elements-container`.

## 3. Selector table (document pages)

All excerpts are real, whitespace collapsed, inline SVG bodies replaced by `<svg .../>`.

| What | Selector | Real excerpt |
|---|---|---|
| Title | `h1.single-news__title` (exactly one `h1` per page) | `<h1 class="single-news__title">Circular CSSF 20/750 (as amended by Circulars CSSF 22/828, 25/881 and 26/915)</h1>` |
| Category / document type (localised) | `.content-section > .main-category` | `<div class="main-category"> CSSF circular </div>` (values seen: `CSSF circular`, `CSSF regulation`, `EU regulation`, `Annex to a CSSF circular`, FR: `Circulaire CSSF`, `Règlement CSSF`). Text has leading and trailing whitespace, trim it. |
| Subtitle / object of the text | `.content-section > .single-news__subtitle` (take `textContent`, it wraps one `p`) | `<div class="single-news__subtitle"> <p>on outsourcing arrangements</p> </div>` |
| Published date | `.single-news__top-meta > .single-news__date:not(.single-news__date--updated)` | `<div class="single-news__date"> <i class="far fa-calendar"></i> Published on 25 August 2020</div>` |
| Updated date (optional) | `.single-news__top-meta > .single-news__date--updated` | `<div class="single-news__date single-news__date--updated">Updated on 27 August 2026</div>` |
| Free text (optional) | `.content-section > p` (be liberal: any direct child that is not `.main-category`, `h1`, `.single-news__subtitle`, `.single-document-links`) | `<p><strong>Contact: </strong><br /> Questions and comments regarding the &#8220;PSP ICT Assessment&#8221; form: <a href="mailto:pspictassessment@cssf.lu">pspictassessment@cssf.lu</a></p>` |
| Main resources container | `.content-section > .single-document-links.related-elements-container` | contains `ul.related-documents > li.related-document.no-heading > div.related-elements` |
| One resource (one language version of the text) | `.related-elements-container .related-element` | `<div class="related-element file">` for uploaded files, `<div class="related-element link">` for external URLs |
| Resource link | `.related-element a.doc-link-title` | `<a class="doc-link-title" href="/wp-content/uploads/cssf20_750eng.pdf" target="_blank" rel="noopener noreferrer" title="Circular CSSF 20/750 (as amended by Circulars CSSF 22/828, 25/881 and 26/915) - PDF (238.54Kb) - 25 August 2020" >` |
| Resource kind | class on `a.doc-link-title > span.doc-details`: `pdf`, `link`, `doc` (topic page also has `file` meaning an in-site HTML page) | `<span class="doc-details pdf">`, `<span class="doc-details link">`, `<span class="doc-details doc">` |
| Resource label (kind + size) | `a.doc-link-title .doc-details__info` | `<span class="doc-details__info"> <span>PDF (238.54Kb)</span> </span>`, for external links `<span>Lien</span>` (FR resource) or `<span>Link</span>` (EN resource) |
| Resource language | flag SVG inside `.related-element > .related-element-lang` (see section 5, there is NO lang/hreflang attribute on document pages) | `<div class="related-element-lang"> <svg class="svg-inline--fa" role="img" aria-hidden="true" ... viewBox="0 0 640 480" width="19" height="14"> ... </svg> </div>` |
| Related documents box (optional) | `.single-document-links.related-documents-container` | `<h2 class="single-document-links__title"> <i class="fas fa-book"></i> Related documents </h2>` (FR: `Documents connexes`) |
| One related document | `.related-documents-container li.related-document` | `<li class="related-document ">` (note the trailing space in the class attribute, and note that the MAIN resources item is also an `li.related-document`, with the extra class `no-heading`) |
| Related: title + document page URL | `li.related-document h4.related-document-title > a` | `<h4 class="related-document-title"><a href="/en/Document/circular-cssf-26-915/">Circular CSSF 26/915</a></h4>` |
| Related: date(s) | `li.related-document p.related-document-date` | `<p class="related-document-date"> 27 November 2020 <span> - </span> Updated on 22 January 2024 </p>` (the ` - Updated on ...` part is optional) |
| Related: excerpt (optional) | `li.related-document p.related-document-excerpt` | `<p class="related-document-excerpt">amending Circular CSSF 20/750 on requirements regarding ...</p>` (absent on 1 of the 11 items in the 22/806 fixture) |
| Related: its resources | `li.related-document .related-elements .related-element a.doc-link-title` | same markup as main resources |
| Keywords | `footer.content-footer ul.keywords > li > a` | `<li> <a href="/en/search/Cybersecurity?content_keyword=2820">Cybersecurity</a> </li>` (heading is `<h3>Keywords</h3>`) |
| Main topic(s) (optional) | `aside .sidebar-block.themes ul.themes-list > li > a` | `<li> <a href="/en/financial-crime/">Financial crime</a> </li>` |
| Relevant for (optional) | `aside .sidebar-block.entities ul.entities-list > li` | `<li> <a href="/en/credit-institutions/">Credit institutions</a> </li>` |
| Canonical URL | `link[rel=canonical]` | `<link rel="canonical" href="https://www.cssf.lu/en/Document/circular-cssf-20-750/" />` |
| Other language version | `link[rel=alternate][hreflang]` | `<link rel="alternate" href="https://www.cssf.lu/fr/Document/circulaire-cssf-20-750/" hreflang="fr" />` |
| WordPress post id | regex `\bpostid-(\d+)\b` on `body.className` | `postid-41692` |

### Deriving the document number (from the h1 text, there is no dedicated element)

Regexes tested against all 54 distinct titles present in the fixtures (h1s, related titles, listing titles). They hit every numbered text and miss only genuinely unnumbered items (forms, commitment letters, disclosure spreadsheets):

```ts
const RE_CIRCULAR = /\bCircula(?:r|ire)\s+((?:CSSF|IML|BCL|CAA)(?:[-\s][A-Z]+)?)\s+(\d{2}\/\d{1,3})\b/; // "Circular CSSF 20/750", "Circulaire CSSF 20/750", "Circular IML 98/143", "Circular CSSF-CPDI 26/51", "Annex to Circular CSSF 22/822"
const RE_CSSF_REG = /\b(?:CSSF Regulation No|Règlement CSSF N°)\s*(\d{2}-\d{2})\b/;                     // "CSSF Regulation No 12-02", "Règlement CSSF N° 12-02"
const RE_EU_ACT   = /\b(Regulation|Directive|Règlement)\s+(?:d'exécution\s+|délégué\s+)?\((EU|EC|UE|CE)\)\s+(?:No\s+|n°\s*)?(\d{2,4}\/\d{1,4})\b/; // "Regulation (EU) 2022/2554", "Regulation (EU) No 909/2014", "Regulation (EC) No 1060/2009"
```

Take the FIRST match only: titles routinely contain other numbers in a suffix such as `(as amended by Circulars CSSF 22/828, 25/881 and 26/915)`. That suffix is the only amendment marker on the site (there are no inline amendment markers since there is no inline text). Other suffixes seen: `(consolidated version)`, `(version consolidée)`, `(only in French)`, `(uniquement en anglais)`.

### Dates

- Document page header, EN: `Published on 25 August 2020`, `Updated on 27 August 2026`. FR: `Publié le 25 août 2020`, `Mis à jour le 27 août 2026`. Regex `(\d{1,2})(?:er)?\s+(\S+)\s+(\d{4})` plus an EN/FR month table parsed all 14 date strings in the fixtures.
- Listing page uses another format: `Published on 15.09.2026` (dd.mm.yyyy).
- Topic page: `.single-news__date-wrap` with text `Last update: 11 February 2026`.
- There is no `<time>` element and no ISO date anywhere.
- EN and FR posts carry their own dates: Regulation 12-02 says `Updated on 26 August 2020` in EN and `Mis à jour le 24 août 2020` in FR.

## 4. Native anchor ids

- Document pages: none usable. The only ids inside `main` are `#content`, `#share-email`, `#share-linkedin`, `#share-facebook` and per-request random SVG ids `clipPath#flag-uk-a-<13 hex chars>` (they change on every fetch, never persist them).
- Topic pages: every section heading is `h2[id][data-intoc]` with a slug id that works as a URL fragment, for example `#ict-risk-management`. Plus `h2#contact.contact_section-title` (outside `.content-section`, inside `.contact_section`).

```html
<div class="text-heading"> <div class="sticker sticker-header"></div> <h2 id="digital-operational-resilience-for-the-financial-sector" data-intoc class="">Digital operational resilience for the financial sector</h2> </div>
```

## 5. Language detection

Page language (three concordant signals, all server-rendered):

1. `<html lang="en-GB">` / `<html lang="fr-FR">`. Take the first two letters.
2. URL prefix `/en/`, `/fr/`, `/de/`.
3. `ul.lang-switch li.current-lang a[lang]` (`<li class="lang-item lang-item-181 lang-item-en current-lang"><a lang="en-GB" hreflang="en-GB" href="/" aria-current="true">en</a></li>`). Absent on the 404 page.

Resource language on DOCUMENT pages (important, easy to get wrong): `a.doc-link-title` has no `hreflang` and no `lang`. The page language says nothing about the file language (the FR page and the EN page list the very same two PDFs, FR first, EN second). The only structural signal is the inline flag SVG in the sibling `.related-element-lang`:

- English: the SVG contains `<clipPath id="flag-uk-a-...">`. Test: `relatedElement.querySelector(':scope > .related-element-lang svg clipPath[id^="flag-uk"]') !== null`.
- French: no clipPath, three `path` elements with `fill="#fff"`, `fill="#00267f"`, `fill="#f31830"`:

```html
<svg class="svg-inline--fa" role="img" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="19" height="14"> <g fill-rule="evenodd" stroke-width="1pt"> <path fill="#fff" d="M0 0h640v480H0z"></path> <path fill="#00267f" d="M0 0h213.337v480H0z"></path> <path fill="#f31830" d="M426.662 0H640v480H426.662z"></path> </g> </svg>
```

- A German flag was not present in any fixture (the topic page has 14 EMPTY `div.related-element.de-link` placeholders, no German resource). Treat an unknown flag as language `undefined`, do not guess.

Secondary heuristics (use only as cross-checks): external-link label text `Lien` (FR) vs `Link` (EN) in `.doc-details__info`, `/legal-content/FR/` vs `/legal-content/EN/` in EUR-Lex hrefs, and the file name. The file name is NOT reliable: EN PDFs are named `cssf20_750eng.pdf`, `cssf22_822_eng.pdf`, `cssf22_822_annexe_eng_240626.pdf`, `FAQ_Circular_CSSF_on_outsourcing_arrangements_220422.pdf` (EN without any marker). The `title` attribute of the link starts with the title in the file's language (`Circulaire CSSF 20/750 ... - PDF (291.5Kb) - 25 August 2020`), the trailing date is in the page language.

On LISTING pages and in `li.library-item` blocks of topic pages the links DO carry `hreflang="fr"` / `hreflang="en"` (and classes `link-fr` / `link-en` on the listing). Different template, different rules.

## 6. PDF and resource link detection

- Own resources of the document: `.content-section > .related-elements-container a.doc-link-title`.
- PDF test: `/\.pdf(?:$|[?#])/i.test(href)` or `a.querySelector('.doc-details.pdf')`. Both agree on all fixtures. hrefs are root-relative (`/wp-content/uploads/cssf20_750.pdf`): resolve against `https://www.cssf.lu`.
- External legal text: `.related-element.link` + `.doc-details.link`, absolute hrefs. Hosts seen: `eur-lex.europa.eu`, `data.legilux.public.lu`.
- Word files: `.doc-details.doc` with `.docx` href (22/806 related forms). Listing also has `xls`.
- Size label is inside `.doc-details__info` as text `PDF (238.54Kb)`, `DOCX (136.22Kb)` (listing: `XLSX (10.52Kb)`). Regex `^([A-Z]+)\s*\(([\d.]+)\s*(Kb|Mb)\)$` fits every file label in the fixtures (only `Kb` was observed, `Mb` is an assumption). External links have the label `Lien` / `Link`, in-site pages on the topic page have `Page`.
- In all 8 document fixtures every `.related-element` holds exactly one `a.doc-link-title` (0 multi-link elements), but the markup (`div.related-element-items > span.related-element-item`) is clearly built for several items per language. Iterate, do not assume one.
- Outside `main` there is no PDF link and only one `/Document/` link (the language switcher pointing to the other language version).

## 7. Listing page structure (`regulatory-framework-listing-en.html`), so the adapter can refuse it

```html
<ul class="library-table"> <li class="library-element"> <div class="library-element__content"> <div class="library-element__heading"> <p class="library-element__type"> CSSF circular </p> <p class="library-element__dates"> <span class="date--published">Published on 15.09.2026</span> </p> </div> <div class="library-element__main"> <h3 class="library-element__title"><a href="/en/Document/circular-cssf-26-916/">Circular CSSF 26/916</a></h3> <div class="library-element__subtitle"><p>Application of the Guidelines ...</p> </div> </div> </div> <div class="library-element__resources-wrap" aria-label="Document links"> <div id="fr-resources-128629" class="library-element__resources resources-fr "> ... <a class="library-element__link link-fr pdf" href="/wp-content/uploads/cssf26_916.pdf" hreflang="fr" target="_blank" rel="noopener noreferrer" title="Circulaire CSSF 26/916 - PDF (200.21Kb) - 15 September 2026">
```

- Item: `ul.library-table > li.library-element`. Title + document URL: `h3.library-element__title > a`. Type: `p.library-element__type`. Dates: `.library-element__dates .date--published`, optional `.date--updated` (then also `span.date-sep`). Resources: `a.library-element__link` with `hreflang` and a kind class (`pdf`, `link`, `xls`). The numeric part of `id="fr-resources-128629"` is the WordPress post id of the document.
- Total: `.results-count h2.documents-count` = `1496 Result(s)`, also in `<title>`. Pagination: `/en/regulatory-framework/page/N/` via `nav.prev-next-links-wrap a` and two `select` elements with `option[data-href]` (75 pages, so 150 options). Filters: `#sidebar-filters input[type=checkbox]` named `content_theme`, `entity_type`, `content_type`.
- The listing has no `.single-news__title`, no `.related-element`, no `a.doc-link-title`.

## 8. Topic page structure (`topic-ict-cyber-risk-dora-en.html`)

Container: `main .page-wrapper`, content in `.article-container > .content-section`. Flat sequence of direct children of `.content-section` (51 of them): `div.quick-links`, then repeating groups of `div.text-heading` (wrapping the `h2[id][data-intoc]`), `div.text_content` (WYSIWYG HTML: `p`, `ul`, `a`, `img`, `strong`), optional `ul.files-links-table` (inline document list), optional `div.accordion.supporting_documents`.

Accordion: `div.accordion.supporting_documents > div.beefup.example-opensingle > h3.beefup__head + div.beefup__body`. The body holds `ul.files-links-table > li.related-document` (same markup as Related documents on document pages) or `ul.publications > li.library-item.publication-item.(document|post)`.

```html
<div class="accordion supporting_documents"> <div class="beefup example-opensingle"> <h3 class="beefup__head">Laws, regulations and directives</h3> <div class="beefup__body"> <ul class="files-links-table"> <li class="related-document "> <div class="related-document-info"> <p class="related-document-date"> 27 December 2022 </p> <h4 class="related-document-title"><a href="/en/Document/regulation-eu-2022-2554-...-of-14-december-2022/">Regulation (EU) 2022/2554 ...</a></h4>
```

`li.library-item` variant (links DO have hreflang here, wrapper `.related-element` has no `file`/`link` class, or has `fr-link` / `en-link` / `de-link` for in-site posts):

```html
<li class="library-item publication-item document"> <div class="library-item__heading"> <span class="library-item__date library-item__date--publish"> 25 June 2024 </span> <h3 class="library-item__title"><a href="/en/Document/commission-delegated-regulation-eu-2024-1772-of-13-march-2024/">Commission Delegated Regulation (EU) 2024/1772 of 13 March 2024</a></h3> <div class="library-item__excerpt"> <span class="subtitle">supplementing Regulation (EU) 2022/2554 ...</span> </div> </div> <div class="library-item__content-type"> RTS </div> <div class="library-item__doc-links related-elements"> <div class="related-element"> <div class="related-element-lang"> <svg .../> </div> <div class="related-element-items"> <span class="related-element-item"> <a class="doc-link-title" href="https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=OJ:L_202401772" hreflang="fr" ...>
```

The topic page is editorial guidance written by the CSSF, not a legal text: no articles, no numbered paragraphs. If the product wants it at all, model it as sections (h2) with prose and document lists.

## 9. Variations between fixtures (document pages)

| Fixture | Category | Free text | Main resources | Updated date | Related box | themes | entities |
|---|---|---|---|---|---|---|---|
| circular-cssf-20-750-en | CSSF circular | 1 `p` (Contact, mailto link) | 2 PDF (fr, en) | yes | 3 docs, 6 links, 6 PDF | 0 | 6 |
| circular-cssf-20-750-fr | Circulaire CSSF | 1 `p` | same 2 PDF (fr, en) | yes | 3 docs, 6 links, 6 PDF | 0 | 6 |
| circular-cssf-22-806-en | CSSF circular | 1 `p` (in-site link) | 2 PDF (fr, en) | yes | 11 docs, 18 links, 16 PDF + 2 DOCX | 0 | 16 |
| cssf-regulation-12-02-en | CSSF regulation | none | 2 PDF (fr, en) | yes | 4 docs, 5 links, 4 PDF + 1 Legilux link | 1 | 11 |
| cssf-regulation-12-02-fr | Règlement CSSF | none | same 2 PDF | yes (different day than EN) | 4 docs, 5 links | 1 | 11 |
| cssf-regulation-26-02-link-only-en | CSSF regulation | none | 1 external link (fr, Legilux ELI), 0 PDF | NO | NO box at all | 0 | 2 |
| eu-regulation-2022-2554-dora-en | EU regulation | none | 2 external links (fr, en, EUR-Lex), 0 PDF | NO | 5 docs, 10 links, 0 PDF | 1 | 10 |
| annex-to-circular-cssf-22-822-en | Annex to a CSSF circular | none | 2 PDF (fr, en) | yes | 1 doc (parent circular), 2 PDF | 0 | 0 (block absent) |

Optional blocks therefore are: updated date, free text, Related documents container, `.sidebar-block.themes`, `.sidebar-block.entities`, related excerpt. Order of resources is FR first then EN whenever both exist, on EN pages too. Never pick "the first PDF" as the text in the reader's language.

All fixtures are from the single current theme generation (`wp-theme-cssfresources`, assets under `/wp-content/themes/cssf/dist/`). Old documents (IML 1995, Regulation 2012) are served by the same template as 2026 ones, there is no legacy HTML format on this site.

## 10. Pitfalls

1. **No HTML legal text.** Do not search for "Article N" in the page. Any hit would be a false positive coming from a title or subtitle (example in the listing: `Part 3 ... (Article 32 of Directive (EU) 2019/2034) (2025)`).
2. **Cookie banner and cookie modal are in the static HTML of every page**, as direct children of `body`, outside `main`: `div#cookie-banner[role=dialog]` and `div#cookie-modal-wrapper` (28 elements match `[id*=cookie], [class*=cookie]` on 10 fixtures, 29 on `cssf-regulation-12-02-en.html`). The modal contains **3 `<table>` elements** (cookie inventory) and its own `h2`/`h3` headings. `document.querySelectorAll('table')` returns 3 on every page while `main table` returns 0. Always scope queries to `main` (or `#content`). In a live browser on first visit the banner is `display:flex`, `body` gets the class `overflow-hidden`, and `div#overlay.overlay` is active. This does not change the content DOM. The extension must not click the banner.
3. **Client-side rendering: none for content.** Compared raw curl HTML with the DOM after JS in headless Chrome: the content is identical. JS only does cosmetic rewrites, relevant if the adapter runs on the live DOM:
   - Font Awesome replaces each `<i class="far fa-calendar"></i>` with an inline `<svg>` followed by an HTML comment holding the original tag. `textContent` is unaffected (comments are not included). Do not select on `i.fa-*`.
   - `<html>` gains `class="fontawesome-i2svg-active fontawesome-i2svg-complete"`.
   - Topic pages: `ul.summary-list` is EMPTY in the raw HTML and is filled by JS from `h2[data-intoc]` (8 entries live, including Contact). Build the table of contents from the `h2` elements, not from `.summary-list`. The accordion script wraps each `h3.beefup__head` text in a `<button aria-controls="accN">` and sets `hidden="hidden" style="display: none;"` on each `div.beefup__body`. **Use `textContent`, never `innerText`**, or all accordion content disappears on the live page.
   - No timing issue: everything is in the initial HTML, `document_idle` is more than enough, no MutationObserver needed.
4. **Inline SVG noise.** Each resource link embeds 2 PDF icon SVGs (`svg.default`, `svg.hover` with `style="display:none"`) and each resource a flag SVG. They have no text content, but `innerHTML` based excerpts get huge. The flag clipPath ids are random per response, so two fetches of the same page are not byte-identical.
5. **`li.related-document` is used for both** the document's own resources (`li.related-document.no-heading` inside `.related-elements-container`) and the related documents (inside `.related-documents-container`). A global count of `li.related-document` is related count + 1.
6. **`<meta name="Description">` is a generic site-wide sentence**, identical on every page. No Open Graph tags, no JSON-LD, no `<time>`, no `rel=shortlink`. `<title>` is `<h1 text> – CSSF` (en dash, U+2013, as separator).
7. **Whitespace.** Almost every text node is padded with newlines and indentation. Normalise with `replace(/\s+/g, ' ').trim()`. Titles can contain `&nbsp;` (U+00A0), seen inside `title` attributes (`14&nbsp;December 2022`).
8. **Class attribute quirks.** `class="related-document "` (trailing space), `class="library-element__resources resources-en  show "`. Use `classList` / CSS selectors, never string equality on `className`.
9. **Footnotes, nested tables, amendment markers inside text:** not applicable, they live in the PDFs.
10. **FR and EN pages are independent posts**: different slug, post id, update date, and sometimes different title suffix (`CSSF Regulation No 20-05 (only in French)` vs `Règlement CSSF N° 20-05`). A document may exist in one site language only, check `link[rel=alternate]` instead of assuming.
11. **404 pages are themed and match the URL pattern.** Check `body.error404` (or absence of `body.single-document`) before parsing.
12. **Share links** in `.social-share` contain the title and URL inside `href`/`onClick`. Exclude `.social-share` when collecting links.

## 11. Ground-truth counts per fixture (computed, see `expected.json`)

For every fixture: `articles = 0`, `recitals = 0`, `chapters = 0`, `annexes as HTML = 0`, `document.querySelectorAll('table').length = 3` (cookie modal), `document.querySelectorAll('main table').length = 0`, exactly one `h1`.

### Document fixtures

| Fixture | html lang | postId | h1 | category | published / updated (raw text) | main links (lang kind href) | related docs | related links (PDF) | first / last related title | keywords | themes | entities | `a.doc-link-title` total | `a[href$=".pdf" i]` total |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| circular-cssf-20-750-en.html | en-GB | 41692 | Circular CSSF 20/750 (as amended by Circulars CSSF 22/828, 25/881 and 26/915) | CSSF circular | Published on 25 August 2020 / Updated on 27 August 2026 | fr pdf `/wp-content/uploads/cssf20_750.pdf`; en pdf `/wp-content/uploads/cssf20_750eng.pdf` | 3 | 6 (6) | Circular CSSF 26/915 / Circular CSSF 22/828 | 10 | 0 | 6 | 8 | 8 |
| circular-cssf-20-750-fr.html | fr-FR | 41689 | Circulaire CSSF 20/750 (telle que modifiée par les circulaires CSSF 22/828, CSSF 25/881 et CSSF 26/915) | Circulaire CSSF | Publié le 25 août 2020 / Mis à jour le 27 août 2026 | same two hrefs, fr then en | 3 | 6 (6) | Circulaire CSSF 26/915 / Circulaire CSSF 22/828 | 10 | 0 | 6 | 8 | 8 |
| circular-cssf-22-806-en.html | en-GB | 69331 | Circular CSSF 22/806 (as amended by Circulars CSSF 25/883 and CSSF 26/915) | CSSF circular | Published on 22 April 2022 / Updated on 27 August 2026 | fr pdf `/wp-content/uploads/cssf22_806.pdf`; en pdf `/wp-content/uploads/cssf22_806eng.pdf` | 11 | 18 (16) | Circular CSSF 26/915 / CSSF FAQ – Circular CSSF 22/806 on outsourcing arrangements | 5 | 0 | 16 | 20 | 18 |
| cssf-regulation-12-02-en.html | en-GB | 12794 | CSSF Regulation No 12-02 (consolidated version) | CSSF regulation | Published on 14 December 2012 / Updated on 26 August 2020 | fr pdf `/wp-content/uploads/RCSSF_No12-02.pdf`; en pdf `/wp-content/uploads/RCSSF_No12-02eng.pdf` | 4 | 5 (4) | Commitment Letter - IFM confirmation of AML/CFT compliance for distribution channels / Circular CSSF 13/556 | 2 | 1 (Financial crime) | 11 | 7 | 6 |
| cssf-regulation-12-02-fr.html | fr-FR | 12796 | Règlement CSSF N° 12-02 (version consolidée) | Règlement CSSF | Publié le 14 décembre 2012 / Mis à jour le 24 août 2020 | same two hrefs, fr then en | 4 | 5 (4) | Lettre d'engagement - Confirmation du fonds concernant la conformité LBC/FT des canaux de distribution (uniquement en anglais) / Circulaire CSSF 13/556 | 2 | 1 (Criminalité financière) | 11 | 7 | 6 |
| cssf-regulation-26-02-link-only-en.html | en-GB | 126801 | CSSF Regulation No 26-02 of 30 June 2026 (only in French) | CSSF regulation | Published on 30 June 2026 / (none) | fr link `https://data.legilux.public.lu/eli/etat/leg/rcsf/2026/06/30/a311/jo` | 0 (container absent) | 0 (0) | null / null | 1 | 0 | 2 | 1 | 0 |
| eu-regulation-2022-2554-dora-en.html | en-GB | 92906 | Regulation (EU) 2022/2554 of the European Parliament and of the Council of 14 December 2022 | EU regulation | Published on 27 December 2022 / (none) | fr link `https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32022R2554`; en link `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32022R2554` | 5 | 10 (0) | Regulation (EU) 2016/1011 of the European Parliament and of the Council of 8 June 2016 / Regulation (EC) No 1060/2009 of the European Parliament and of the Council of 16 September 2009 | 3 | 1 | 10 | 12 | 0 |
| annex-to-circular-cssf-22-822-en.html | en-GB | 126500 | Annex to Circular CSSF 22/822 | Annex to a CSSF circular | Published on 22 June 2026 / Updated on 25 June 2026 | fr pdf `/wp-content/uploads/cssf22_822_annexe_240626.pdf`; en pdf `/wp-content/uploads/cssf22_822_annexe_eng_240626.pdf` | 1 | 2 (2) | Circular CSSF 22/822 / Circular CSSF 22/822 | 3 | 0 | 0 | 4 | 4 |

Subtitles (exact, after whitespace normalisation):

- 20/750 EN: `Requirements regarding information and communication technology (ICT) and security risk management`
- 20/750 FR: `Exigences en matière de gestion des risques liés aux technologies de l’information et de la communication et à la sécurité` (typographic apostrophe U+2019)
- 22/806 EN: `on outsourcing arrangements`
- 12-02 EN: `of 14 December 2012 on the fight against money laundering and terrorist financing`
- 12-02 FR: `du 14 décembre 2012 relatif à la lutte contre le blanchiment et contre le financement du terrorisme`
- 26-02 EN: `on the setting of the countercyclical buffer rate for the third quarter of 2026`
- DORA EN: `on digital operational resilience for the financial sector and amending Regulations (EC) No 1060/2009, (EU) No 648/2012, (EU) No 600/2014, (EU) No 909/2014 and (EU) 2016/1011 (Text with EEA relevance)`

Expected document numbers from the regexes of section 3: `CSSF 20/750`, `CSSF 20/750`, `CSSF 22/806`, `12-02`, `12-02`, `26-02`, `(EU) 2022/2554`, `CSSF 22/822` (the annex resolves to its parent circular number, combine with the category to know it is an annex).

hreflang alternates: every document fixture has exactly 2 (`fr`, `en`). The listing has 3 (`fr`, `en`, `de`). The 404 page has 0 and no canonical.

### Listing fixture `regulatory-framework-listing-en.html`

- `li.library-element`: 20. Types: CSSF circular 4, EU regulation 2, CSSF regulation 1, Supervisory disclosure document 12, Annex to a CSSF circular 1.
- First item: `Circular CSSF 26/916` -> `/en/Document/circular-cssf-26-916/`. Last item: `Annex to Circular CSSF 22/822`.
- `a.library-element__link`: 27 (hreflang fr 8, en 19, de 0; kind pdf 10, link 5, xls 12). `a[href$=".pdf" i]`: 10.
- Items with `.date--updated`: 1. Distinct `/Document/` hrefs: 20.
- `.results-count .documents-count` text: `1496 Result(s)`. `select option[data-href]`: 150. Filter checkboxes: 75.
- `a.doc-link-title`: 0, `.related-element`: 0, `h1.single-news__title`: 0, `h1.main-title` text `Regulatory framework`.

### Topic fixture `topic-ict-cyber-risk-dora-en.html`

- `h1.main-title`: `ICT and cyber risk – for DORA entities` (en dash U+2013). `.single-news__date-wrap`: `Last update: 11 February 2026`.
- `.content-section h2[data-intoc]`: 7. First id `digital-operational-resilience-for-the-financial-sector`, last id `additional-ict-related-requirements-for-payment-service-providers-psps`. `main h2[id]`: 8 (adds `contact`).
- `.content-section > .text_content`: 20. `.accordion.supporting_documents`: 10. `.beefup` / `h3.beefup__head`: 29 (Laws, regulations and directives 8, Publications 5, Useful links 5, Circulars 4, Guidance 4, Forms 2, Other reference texts 1).
- `ul.files-links-table`: 24. `li.related-document`: 37. `li.library-item`: 23 (document 9, post 14; 16 inside `ul.publications`, 7 inside top-level `ul.files-links-table`).
- `.related-element` by exact class: `related-element link` 34, `related-element file` 29, `related-element fr-link` 14, `related-element en-link` 14, `related-element de-link` 14 (all empty), bare `related-element` 10.
- `a.doc-link-title`: 94, of which with `hreflang`: 10. `a[href$=".pdf" i]`: 35. Distinct `/Document/` hrefs in `main`: 38.
- `ul.summary-list > li` in raw HTML: 0 (8 after JS). Keywords 4, themes 1, entities 9.

### 404 fixture `document-url-404-not-found-en.html`

- `body.error404` true, `body.single-document` false, `h1.main-title` = `404 Error: Page Not Found`, `document.title` = `Page not found – CSSF`, no `link[rel=canonical]`, 0 hreflang alternates, 0 `a.doc-link-title`, `ul.lang-switch li.current-lang` absent. Expected adapter result: `null` / not a document.

## 12. How this was verified

Scripts (scratchpad, not part of the repo): Playwright core driving the local Chrome with `javaScriptEnabled: false`, `offline: true`, `page.setContent(rawFixtureHtml)`, then `querySelectorAll` with exactly the selectors quoted above. The raw-vs-rendered comparison used a separate headless fetch of two pages (not saved as fixtures). Page requests made to cssf.lu in total: 18 (16 curl, 2 headless Chrome for the comparison), all public pages, sequential with pauses.
