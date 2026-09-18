# bis.org: DOM ground truth for the ZeRegLens site adapter

Scouted on 2026-09-18. All selectors below were verified programmatically against the fixtures in this folder (real Chrome DOM, JavaScript disabled, via playwright-core). Nothing here is guessed. Counts at the end are machine-computed.

## 0. Headline findings (read this first)

1. **bis.org has been relaunched on Drupal (theme "bis", Radix/Bootstrap 5).** A JS-injected banner says "Welcome to the new BIS website". Every legacy URL 301-redirects to a new URL shape. The "two generations" of BCBS pages (`/publ/bcbs239.htm` and `/bcbs/publ/d516.htm`) no longer exist as distinct templates: both redirect to the SAME publication template under `/publications/...`. A content script will only ever see the new URLs.
2. **BCBS publications (BCBS 239, d516, d559, bcbs230, PFMI) are LANDING PAGES ONLY.** The HTML carries: title, sidebar metadata, an abstract (1 to 9 paragraphs), version-history tabs, related links, and a link to the PDF. The principles / legal text itself is ONLY in the PDF. There are no articles, recitals, chapters or annexes in the HTML. The adapter must return a RegDocument with metadata + abstract + PDF link and zero articles for these pages. PDF parsing is out of scope for v1.
3. **The Basel Framework IS real HTML legal text and it is fully SERVER-RENDERED.** No JSON injection, no client-side rendering. Raw curl HTML contains every paragraph. The content script does not need to wait for anything (run at `document_idle`, or even `document_end`). The only JS effect inside the legal text: footnote/FAQ citation anchors lose their `title` attribute (see section 8).
4. Basel Framework units: standard (OPE) > chapter (OPE10) > section heading (h4, unnumbered) > numbered paragraph (`10.1`, the "article equivalent") > points `(1)` > `(a)` > `(i)`. Point labels at levels 1 and 2 are **CSS counters, not in the DOM**. Level 3 is sometimes literal text in attribute-less DIVs. No recitals, no annexes.
5. curl works with a normal browser User-Agent (HTTP 200, no bot challenge, no cookie banner). Only one fixture used headless Chrome, on purpose, to document the post-JS state.

## 1. Fixtures

| File | Kind | Method |
|---|---|---|
| `bcbs239-publication-page.html` | publication landing page (priority document) | curl |
| `bcbs-d516-operational-resilience-publication-page.html` | publication landing page | curl |
| `bcbs-d559-bcbs239-progress-report-publication-page.html` | publication landing page, no version popovers | curl |
| `bcbs230-core-principles-consolidated-publication-page.html` | publication landing page, Status "Consolidated", alert note, UL in abstract, 4 popovers | curl |
| `cpmi-d101-pfmi-publication-page.html` | publication landing page, CPMI variant: no tabs, 4 sidebar fields, 35 PDF anchors | curl |
| `basel-framework-ope-10-chapter.html` | Basel Framework chapter (small) | curl |
| `basel-framework-ope-25-chapter.html` | Basel Framework chapter, raw HTML | curl |
| `basel-framework-ope-25-chapter-rendered.html` | same chapter, DOM after JS | headless-chrome |
| `basel-framework-cap-10-chapter.html` | Basel Framework chapter with 3 levels of points | curl |
| `basel-framework-ope-standard-all-chapters.html` | whole standard on one page (`?allChapters=true`) | curl |
| `basel-framework-ope-standard-listing.html` | standard listing (chapter cards, NO legal text), negative fixture | curl |

Total 2,759,804 bytes. See `manifest.json` for URLs.

## 2. URL patterns

All on host `www.bis.org` (also accept `bis.org`).

| Shape | What it is | Regulatory text in HTML? |
|---|---|---|
| `/committees/bcbs/basel-framework/standard/{std}/{NN}/inforce/{YYYY-MM-DD}/published/{YYYY-MM-DD}` | Basel Framework chapter, one specific version. `{std}` is 3 lowercase letters (`ope`, `cap`, `cre`...), `{NN}` is the chapter number | YES |
| `/committees/bcbs/basel-framework/standard/{std}?allChapters=true` | whole standard, all current chapters on one page | YES |
| `/committees/bcbs/basel-framework/standard/{std}` | standard listing page (chapter cards) | no |
| `/committees/bcbs/basel-framework` | framework home (14 standards accordion, time traveller form `input[name=ttdate]`) | no |
| `/committees/bcbs/basel-framework/timeline?standard={STD}&chapter={NN}` | version timeline | no |
| `/committees/bcbs/basel-framework/{nodeId}/chapter.pdf`, `/chapter-no-footnotes.pdf`, `/{STD}/standard.pdf`, `/{STD}/standard-no-footnotes.pdf`, `/basel-framework.pdf` | PDFs | n/a |
| `/publications/{slug}` | publication landing page. BCBS slugs look like `201301-guidelines-principles-...` (`YYYYMM-series-title`) but CPMI slugs have NO date prefix (`principles-financial-market-infrastructures`). Do NOT require the 6-digit prefix | landing page only |
| `/publications/{slug}.pdf` | the main PDF of that publication (same URL + `.pdf`) | n/a |
| `/committees/bcbs/publications`, `/publications`, `/publications/research/...` | listings / section pages (`body.node-type--page`) | no |
| `/media-releases/{YYYYMMDD}-{slug}` | press releases | no |

Legacy URLs (all 301, a content script never runs on them):
- `/publ/bcbs239.htm`, `/bcbs/publ/d516.htm`, `/cpmi/publ/d101.htm` go to `/publications/{slug}`.
- `/publ/bcbs239.pdf` and `/bcbs/publ/d516.pdf` ALSO go to the HTML landing page `/publications/{slug}` (not to a PDF).
- `/basel_framework/chapter/OPE/10.htm` (no query) goes to the STANDARD LISTING `/committees/bcbs/basel-framework/standard/ope` (not to a chapter).
- `/basel_framework/chapter/OPE/25.htm?inforce=20230101&published=20240705` goes to `/committees/bcbs/basel-framework/standard/ope/25/inforce/2023-01-01/published/2024-07-05`.
- `/basel_framework/` goes to `/committees/bcbs/basel-framework`; `/basel_framework/standard/OPE.htm` goes to `.../standard/ope`.

### Suggested `matches(url)`

```
host is www.bis.org or bis.org AND (
  path starts with /committees/bcbs/basel-framework/standard/
  OR path matches ^/publications/[^/]+$   (single segment, not ending in .pdf)
)
```

### Page kind detection (do this on the DOM, URL alone is not enough)

| Kind | Reliable DOM test (true in every fixture of that kind, false in all others) |
|---|---|
| publication landing page | `document.body.classList.contains('node-type--publication')` (also: `article[about^="/publications/"]` exists, `h1.hero-publication__heading` exists) |
| Basel Framework chapter | `body.classList.contains('node-type--baselframework')` and `.chapters-content` exists |
| Basel Framework all-chapters | `body.classList.contains('path-taxonomy')` and `.chapters-content` exists (2 blocks in the fixture) |
| Basel Framework standard listing (not a document) | `body.path-taxonomy` and NO `.chapters-content` |
| other listing / section page | `body.node-type--page` |

Body class examples: `node-57523 node-type--publication path-node language--en`, `node-81448 node-type--baselframework path-node language--en`, `path-taxonomy language--en`. The `node-NNNNN` number is the Drupal node id and equals the id used in the chapter PDF URL (`/committees/bcbs/basel-framework/81448/chapter.pdf`).

There is NO `<main>` element on any page. `<article>` exists ONLY on publication pages. The "Skip to main content" link targets `#main-content`, which does not exist in the DOM.

## 3. Publication landing page (BCBS 239 and friends)

**Main container:** `article[about]` (its `about` attribute is the canonical path, e.g. `/publications/201301-guidelines-...`). Fallback: `.block--system-main .block__content`.

`article` has exactly 4 element children in the 4 BCBS fixtures: hero (`div.single-component.mb-0`), version tabs section, metadata + abstract section (`section.container-layout--grid-4-1-7`), related section. The PFMI fixture has no tabs section and adds "Comments received" and "Additional files" sections.

### Selector table

| What | Selector | Real excerpt |
|---|---|---|
| Title | `article h1.hero-publication__heading` (only h1 on the page). Same string in `meta[name="citation_title"]` and `<title>` (no site suffix on publication pages) | `<h1 class="col-12 col-sm-7 hero-publication__heading display-6">Principles for effective risk data aggregation and risk reporting</h1>` |
| Authors (empty on committee papers) | `.hero-publication__authors` | `<div class="col-12 col-sm-7 hero-publication__authors"> </div>` |
| Publication date, ISO | `meta[name="citation_publication_date"]` (`content="2013-01-09"`); also `meta[property="article:published_time"]` | `<meta name="citation_publication_date" content="2013-01-09" />` |
| Metadata sidebar | `article .publication-sidebar` ; each field is `h6.publication-sidebar__heading` followed by its NEXT ELEMENT SIBLING | `<h6 class="publication-sidebar__heading">Series</h6> <div class="publication-sidebar__tags"> Guidelines </div>` |
| Plain-text fields (Type, Series, Date Published, Status) | sibling `div.publication-sidebar__tags`, trim + collapse whitespace | `<div class="publication-sidebar__tags"> 09 January 2013 </div>` |
| Badge fields (Sources, Topics) | sibling `div.publication-sidebar__topics span.badge` (one per value) | `<span class="badge d-inline-flex align-items-center bg-secondary basic-secondary"> BCBS </span>` |
| Abstract / summary | `article .text__component` (exactly 1 per fixture). Children are `p`, sometimes `ul`, `h3`, and `p.alert.alert-info` | `<div class="text__component"> <p>The financial crisis that began in 2007 revealed that many banks...` |
| "Integrated into Basel Framework" note | `article .text__component > p.alert.alert-info` (bcbs230 only) | `<p class="alert alert-info">Note: This standard has been integrated into the consolidated <a href="/basel_framework/">Basel Framework</a>.</p>` |
| Short description | `meta[name="description"]` / `meta[name="abstract"]` | see head |
| MAIN PDF link | `article .hero-publication__buttons a[href$=".pdf"]` and `article .publication-body__buttons a[href$=".pdf"]` (same href twice: dedupe). Absolute URL = page URL + `.pdf` | `<a class="btn btn--primary btn--size-large btn--inverted" href="https://www.bis.org/publications/201301-guidelines-...-risk-reporting.pdf" title="PDF (28 Pages)" aria-label="PDF (28 Pages)">` |
| PDF page count | regex `/\((\d+) Pages?\)/` on that anchor's `title` | `title="PDF (28 Pages)"` |
| Additional files (PFMI only) | section whose `h2` text is `Additional files`, then `.card-wrapper` each with `a.card-link[href$=".pdf"]` + `h5.card-heading` | `<a href="/publications/cpmi-paper/d101d.pdf" class="card-link"> ... <h5 class="card-heading">Cover note</h5>` |
| Comment letters (PFMI only, NOT the document) | section with `h2` = `Comments received`, `table.content-table a[href$=".pdf"]` | `<a href="https://www.bis.org/2026-07/apcsdg_1.pdf">Asia-Pacific Central Securities Depository Group</a>` |
| Version tabs | `article .tab-global__tab` (5 buttons: Previous version, Previous consultation, This version, Subsequent consultation, Subsequent version). `muted` class = no such version; `aria-selected="true"` = this one; otherwise it has `data-bs-content="#popover-content-N"` | `<button class="tab-global__tab " type="button" aria-controls="panel-2" data-bs-toggle="popover" data-bs-placement="bottom" data-bs-content="#popover-content-1">` |
| Linked versions | `article [id^="popover-content-"] a.card-link` (hidden `div.d-none`, present in raw HTML). `aria-controls="panel-N"` targets do NOT exist | `<div id='popover-content-1' class='d-none'> ... <a href="/publications/201206-consultation-principles-..." class="card-link">` |
| Related information | the `section` containing `h2.container-fluid__heading` with text `Related information`, then `a.card-link` + `h5.card-heading` | `<h2 class="container-fluid__heading">Related information</h2>` |
| Breadcrumb | `article ol.breadcrumb li.breadcrumb-item` (Home, Research & publications) | `<ol data-component-id="radix:breadcrumb" class="breadcrumb">` |

Mapping to RegDocument for this kind: `title` = h1, `language` = `html[lang]`, `structure` = empty, `articles` = empty, `recitals` = empty, `annexes` = empty (optionally expose "Additional files" as attachments), `pdfLinks` = main PDF. The abstract is the only prose.

## 4. Basel Framework chapter page

**Main container:** `.chapters-content` (its only child is `div.field.field--name-field-chapter.field--items`, whose children are `div.field__item`, one per unit). Chapter metadata lives in the sibling `.card-summary` just above it. Both sit in `section.container-layout--gray-bg .col-md-7`.

There is NO `article` and NO `main`. The page is wrapped in the Basel Framework home shell: the single `h1` is always the generic `Basel Committee on Banking Supervision`, followed by "Basel Framework" intro, an Updates accordion, a left sidebar `#navigationAccordion` with links to all 124 chapters of all 14 standards, then, AFTER the legal text, static "Background", "Structure" (`#standardAccordion`) and "Navigating" sections. Ignore everything outside `.card-summary` and `.chapters-content`.

### Selector table

| What | Selector | Real excerpt |
|---|---|---|
| Chapter code | `.card-summary .card-summary__topics .badge` (trim) | `<span class="badge d-inline-flex align-items-center bg-white basic-white"> OPE10 </span>` |
| Chapter title | `.card-summary h3` (trim). Also `<title>` minus ` \| Bank for International Settlements`. NOT the h1 | `<h3> <span>Definitions and application</span> </h3>` |
| Chapter summary | `.card-summary .card-summary__description` | `<div class="card-summary__description fs-5"> <div data-component-id="radix:field" class="field field--name-body ..."><p>This chapter defines operational risk ...` |
| Effective date / last update / status | `.card-summary .card-highlighted__item`: label in `.card-highlighted__label` (`Effective as of:`, `Last update:`, `Status`), value in `.card-highlighted__value` or, for Status, in `.badge` | `<span class="card-highlighted__label">Effective as of:</span> <span class="card-highlighted__value">01 Jan 2023</span>` |
| Status values seen | `Current` (`bg-success`), `Forthcoming` (`bg-warning`, seen on the 2029 version of OPE10) | `<span class="badge d-inline-flex align-items-center bg-success basic-success"> Current </span>` |
| Other versions | `.card-summary a.btn-secondary` (`View future version - effective as of 01 Apr 2029`, `View current version`, `View all versions`) | `<a class="btn btn-secondary btn-sm me-2" href="/committees/bcbs/basel-framework/standard/ope/10/inforce/2029-04-01/published/2026-03-23">View future version` |
| PDF links | `.card-summary .card-summary__buttons a[href$=".pdf"]` (2: with and without FAQ/footnotes) | `<a class="btn btn--primary" href="/committees/bcbs/basel-framework/81448/chapter.pdf" title="PDF" aria-label="PDF">` and `href=".../81448/chapter-no-footnotes.pdf" title="PDF (no FAQ)"` |
| Parent standard (name + URL) | the `a.btn--link` in the `.single-component` just before `.card-summary` (use its `title`), or derive the code from the URL segment after `/standard/` uppercased | `<a class="btn btn--link btn--size-large" href="/committees/bcbs/basel-framework/standard/ope" title="Calculation of RWA for operational risk">` |
| Section TOC | `#sectionsAccordion .accordion-body a[href^="#bf-header-"]` | `<a href="#bf-header-85424">Definition of operational risk</a><br>` |
| Every unit (heading or paragraph), in document order | `.chapters-content .framework-paragraph[id]` | `<div id="10.1" class="framework-paragraph mb-5 pb-2">` |
| Section heading unit | unit whose id matches `^bf-header-\d+$`; it has ONE child, an `h4` | `<div id="bf-header-85424" class="framework-paragraph mb-5 pb-2"> <h4>Definition of operational risk</h4> </div>` |
| Numbered paragraph unit | unit whose id matches `^\d+\.\d+$`; children are `h5` (number) + `div.paragraph-body` | `<div id="10.1" class="framework-paragraph mb-5 pb-2"> <h5>10.1</h5> <div class="paragraph-body lh-base"> <p><span>Operational risk is defined as ...` |
| Paragraph number | `:scope > h5` text, always identical to the unit `id` (verified on all 4 chapter fixtures). Full citation = chapter code prefix + id, e.g. `OPE` + `25.10` = `OPE25.10` | `<h5>25.10</h5>` |
| Paragraph content | `:scope > .paragraph-body`. Direct children seen: `p`, `ol`, `table.bcbstable`, `div` (attribute-less wrapper around formulas or a table), `span.footnote__citations-wrapper` (paragraph-level FAQ markers), `details.footnote-details-list` (always the LAST child) | see below |
| Points level 1 | `.paragraph-body > ol > li` (label `(1)`, `(2)`... from CSS counter, NOT in DOM) | `<ol><li><span>the Business Indicator (BI) which is a financial-statement-based proxy for operational risk; </span> </li>` |
| Points level 2 | `.paragraph-body > ol > li > ol > li` (label `(a)`, `(b)`... CSS counter) | `<li><span>May be callable ... five years:</span> <ol><li><span>To exercise a call option a bank must receive prior supervisory approval; and</span> </li>` |
| Points level 3, variant A | `ol ol ol > li` (label `(i)` lower-roman CSS counter). Present in the theme CSS, not observed in these fixtures | n/a |
| Points level 3, variant B (observed in CAP10) | inside an `li`: attribute-less `div` with exactly 2 `div` children, first = literal label, second = content | `<div> <div>(i)</div> <div> <p><span>They replace the called instrument with capital of the same or better quality ...</span> ... </p> </div> </div>` |
| Content table | `.paragraph-body table.bcbstable` (Word-export style, inline styles, no `th`, caption is the first row; `ul`/`li` may appear inside cells) | `<table class="bcbstable" style="border-collapse: collapse;" cellspacing="0" cellpadding="0">` |
| Formula | `span.bcbsformula > img.bcbsformula` (external SVG, no alt text, no MathML: formula text is NOT extractable) | `<img src="/sites/default/files/committees/bcbs/basel-framework-images/OPE25_20220101_1.svg" height="20" width="118" class="bcbsformula" loading="lazy">` |
| Internal cross-reference | `.paragraph-body a[href*="/basel-framework/standard/"]`, hash = target paragraph id | `<a href="/committees/bcbs/basel-framework/standard/ope/25/inforce/2023-01-01/published/2024-07-05#25.14">OPE25.14</a>` |
| Footnote citation (inline) | `a.footnote__citation:not(.footnote-link--faq)`, wrapped in `span.footnote__citations-wrapper > sup` | `<span class="footnote__citations-wrapper"><sup><a class="footnote-link footnote__citation js-footnote-citation text-decoration-none" id="footnoteref-1-99Lhr..." title="Legal risk includes..." href="#footnote-1-99Lhr...">1</a></sup></span>` |
| FAQ citation | `a.footnote-link--faq` (text `FAQ1`, `FAQ2`...). Usually a direct child wrapper of `.paragraph-body` placed after the last `p`/`ol`/`table`, i.e. attached to the whole paragraph. Several are separated by `span.footnote__citation-separator` (`, `) | `<a class="footnote-link footnote-link--faq footnote__citation js-footnote-citation text-decoration-none" id="footnoteref-FAQ1-PHI_pU..." href="#footnote-FAQ1-PHI_pU...">FAQ1</a>` |
| Footnote + FAQ block of a paragraph | `.paragraph-body > details.footnote-details-list` (closed by default); `summary` text like `1 Footnote, 1 FAQ`, `3 FAQs`, `2 Footnotes, 4 FAQs` | `<details class="footnote-details-list js-form-wrapper form-wrapper details mb-3" data-component-id="radix:details"> <summary role="button" aria-expanded="false"> 1 Footnote, 1 FAQ </summary>` |
| Footnote rows | `details table.footnote-list:not(.faq-list) > tbody > tr`; number in `td.footnote-list-identifier` (contains a back-link `a[href^="#footnoteref-"]`), text in the 2nd `td` | `<tr id="footnote-3-KJ4Lgz..." class="odd"> <td class="footnote-list-identifier bg-transparent"><a href="#footnoteref-3-KJ4Lgz..." aria-label="Back to content">3</a></td> <td class="bg-transparent"><p>This treatment is not expected to apply ...</p></td>` |
| FAQ rows | `details table.faq-list > tbody > tr`; label `FAQn` is plain text in `td.footnote-list-identifier` (NO back-link); 2nd `td` holds 2 to 7 `p`: the FIRST `p` is the question, the remaining `p` are the answer | `<tr id="footnote-FAQ1-PHI_pU..." class="odd"> <td class="footnote-list-identifier bg-transparent">FAQ1</td> <td class="bg-transparent"><p>Should average annual operational risk losses be calculated net of recoveries?</p> <p>Yes. Consistent with <a href="...#25.25">OPE25.25</a>, ...</p></td>` |

### Deriving number / heading / paragraphs / points (algorithm)

1. Iterate `.chapters-content .framework-paragraph[id]` in document order.
2. `^bf-header-\d+$` = new section: title = `h4` text. Sections are flat (one level, always `h4`, never numbered). Paragraphs that follow belong to it until the next heading.
3. `^\d+\.\d+$` = a numbered paragraph (the article-equivalent unit). `number` = id. It has NO heading of its own (RegDocument article heading = empty, or reuse the current section title). Chapter number = part before the dot.
4. For the paragraph text: clone `.paragraph-body`, remove `details.footnote-details-list` and every `.footnote__citations-wrapper`, then read `textContent`. Intro text = direct `p` children before the `ol`. Text is wrapped in bare `<span>` elements; whitespace around the removed citation needs collapsing.
5. Points: walk `ol > li`. Generate labels yourself: depth 0 = `(1)`,`(2)`...; depth 1 = `(a)`,`(b)`...; depth 2 = `(i)`,`(ii)`.... (theme CSS: `.paragraph-body ol>li::before{content:"(" counter(bcbs-item,decimal) ")"}`, `ol ol>li::before{...lower-alpha}`, `ol ol ol>li::before{...lower-roman}`; no `type`/`start` attributes are used anywhere). Inside an `li`, also look for variant B: a `div` without attributes whose first child `div` has no element children and matches `/^\([a-z0-9]+\)$/i`: that text IS the label and the second child `div` is the content.
6. Footnotes and FAQs of a paragraph: read the rows of its own `details` block. Map a citation to its row through `href="#footnote-..."` = row `id`.

### Native anchor ids

- Paragraphs: `id="10.1"`, `id="25.35"`. Stable across versions of a chapter. Deep link = chapter URL + `#25.14` (BIS uses this form itself for cross-references).
- Section headings: `id="bf-header-85424"`. NOT stable: the same heading is `bf-header-85521` in the 2029 version of OPE10. Do not persist them.
- Footnote / FAQ rows: `id="footnote-{n}-{hash}"` and `id="footnote-FAQ{n}-{hash}"`; citations: `id="footnoteref-{n}-{hash}"`.
- All-chapters view: each chapter wrapper is `div#node-{nodeId}`.
- Ids start with a digit and contain a dot: `document.querySelector('#10.1')` THROWS. Use `document.getElementById('10.1')`, `[id="10.1"]` or `CSS.escape`.

## 5. All-chapters view and listing page

All-chapters (`?allChapters=true`, `body.path-taxonomy`):

```
div.framework-paragraph            <- OUTER WRAPPER, has NO id, holds <h4>Chapters</h4>
  div.single-component
    div#node-81448
      div.chapter-header  > span.badge ("OPE10") + span ("Definitions and application")
      div.chapter-body.text__component > p   (chapter summary)
      div.chapters-content.mt-3 > div.field > div.field__item > div#10.1.framework-paragraph ...
  div.single-component
    div#node-81449 ...
```

- Chapters: `div[id^="node-"]` that has a `:scope > .chapter-header`. Code = `.chapter-header .badge`, title = `.chapter-header > span:not(.badge)`.
- Units inside each chapter use exactly the same markup as a chapter page. Paragraph ids stay unique across the page (`10.x` vs `25.x`, 0 duplicates). Footnote NUMBERS restart in each chapter (two footnotes labelled `1`), row ids stay unique.
- `.card-summary` here describes the STANDARD: badge `OPE`, `h3` = standard title (plain text, no inner span), highlighted items `Effective as of:`, `Next version`, `Status`; PDFs `/committees/bcbs/basel-framework/OPE/standard.pdf` and `/OPE/standard-no-footnotes.pdf`.
- `#sectionsAccordion` lists chapters (`<strong><a href="#node-81448">OPE10: Definitions and application</a></strong>`) and sections (14 links in the fixture = 2 chapters + 12 sections).
- The canonical link drops the query string (`.../standard/ope`), so use `location.search` to tell it from the listing, or simply test for `.chapters-content`.

Listing page (same URL without the query): same `.card-summary`, then ONE `div.framework-paragraph` (no id) with `<h4>Chapters</h4>` and one `.card-wrapper` per chapter (code in `.card-header .badge`, title in `h5.card-heading`, link in `a.card-link`, summary in `.card-description`). Zero `.chapters-content`. Treat as "not a document".

## 6. Language

- `<html lang="en" dir="ltr">` on every page. Also `body.language--en` and `meta[name="dcterms.language"]` (`en`, absent on `path-taxonomy` pages).
- Only `hreflang="en"` alternates exist. No translated HTML was found on the new site. Use `document.documentElement.lang`, default `en`.

## 7. PDF link detection

- Publication pages: MAIN document = `a[href$=".pdf"]` inside `.hero-publication__buttons` or `.publication-body__buttons` (2 anchors, 1 distinct href, absolute URL, label `PDF (N Pages)`). Do NOT use `article a[href$=".pdf"]`: on the PFMI fixture that returns 35 anchors (29 comment letters + 4 additional files + 2 main).
- Framework pages: `.card-summary .card-summary__buttons a[href$=".pdf"]`, 2 anchors, RELATIVE hrefs (resolve against `location.origin`), labels `PDF` and `PDF (no FAQ)`.
- Whole framework: `/committees/bcbs/basel-framework/basel-framework.pdf` (linked from the shell, not chapter-specific: ignore).

## 8. Raw HTML vs rendered DOM (JS effects)

Compared `basel-framework-ope-25-chapter.html` (curl) with `...-rendered.html` (headless Chrome), and did the same for BCBS 239:

- `.chapters-content` innerHTML is identical except for the 21 citation anchors: JS (Drupal behaviour `bis-footnote-anchor bis-footnote-popover`) REMOVES the `title` attribute (which holds the full footnote/FAQ text in raw HTML) and adds `data-once="bis-footnote-anchor bis-footnote-popover"`. Never read footnote text from `title`: read it from the `tr#footnote-...` row, which exists in both states.
- The `article` of BCBS 239 is byte-identical in both states after whitespace normalisation.
- JS appends to `body`: `div#betaBannerFull.fixed-bottom` ("Welcome to the new BIS website..."), `div#betaBannerPanel`, a `div.button` holding `button#betaBanner` (aria-label "Beta website information"), and on framework pages `div#lg-container-1.lg-container` (lightGallery). All outside the content containers.
- Hovering a citation will make Bootstrap append a `.popover` element to `body` (not captured in the fixture). Ignore anything outside the containers.
- No cookie / consent banner exists in either state (searched for cookie, consent, onetrust, eu-cookie in ids and classes: 0 hits). Analytics is Matomo cloud, loaded without a banner.
- Conclusion: no MutationObserver, no waiting. Parse once when the content script starts.

## 9. Pitfalls

1. `.framework-paragraph` is NOT only a legal unit: the listing page and the all-chapters page use an id-less `div.framework-paragraph` as a plain wrapper (in all-chapters it WRAPS all real units, so `closest('.framework-paragraph')` from a unit's parent finds it). Always use `.chapters-content .framework-paragraph[id]`.
2. `.publication-sidebar` is reused on framework pages for unrelated columns (4 occurrences on the framework shell). Scope it: `article .publication-sidebar`.
3. `h1` on framework pages is the generic committee name, not the document title.
4. Point labels `(1)`, `(a)` are CSS-generated: `textContent` has no labels. Third level may be literal text in DIVs (CAP10: 15 of them). Support both.
5. `details` blocks are closed: `innerText` returns nothing for hidden content in some engines. Use `textContent`.
6. Footnote/FAQ text lives INSIDE `.paragraph-body` (in `details`), and footnote `td` elements contain `p`. A naive `.paragraph-body p` selector mixes footnote and FAQ text into the paragraph (OPE25: 205 `p` under paragraph bodies, only 38 are direct children). Remove `details` first, and exclude `table` descendants when collecting prose.
7. FAQ labels restart in every paragraph (`FAQ1` appears 8 times in OPE25). Key FAQs by row `id` or by (paragraph id, label). Footnote numbers run per chapter.
8. "First `p` is the FAQ question" holds for 69 of 69 FAQ rows structurally, but only 67 end with `?` (CAP10 FAQ18 and FAQ22 of their paragraphs do not). Do not test for the question mark.
9. Nested tables are not present in the fixtures, but `table.bcbstable` cells contain `p`, `ul`, `li` with heavy inline styles, `colspan`/`rowspan`, and no `th`. The table title ("Business Indicator definitions ... Table 1") is the first `tr`. Footnote tables (`table.footnote-list`) are also tables inside the paragraph body: exclude them by class.
10. Invalid nested anchors in the source (`a.card-link` containing another `a`) are split by the HTML parser: the listing fixture has 2 chapter cards in source but 12 `a.card-link` in the DOM. Count `.card-wrapper`, not anchors. Same on publication pages ("You might also be interested in" cards yield duplicate hrefs).
11. Publication slugs do not always start with `YYYYMM-`. Sidebar fields vary (6 on BCBS pages, 4 on PFMI: no Status, no Topics). Version tabs may be absent entirely.
12. Links inside abstracts still use legacy URLs (`/publ/bcbs222.htm`, `/basel_framework/`): they work through redirects, do not rewrite them.
13. No amendment markers (`ins`, `del`, change classes) exist in chapter text: 0 found. Versioning is done by whole-chapter URLs (`inforce` / `published` dates), with Status `Current` or `Forthcoming`.
14. The site is new (beta banner): class names come from a Bootstrap/Radix theme and may still move. The most semantic hooks are `node-type--*` body classes, `.chapters-content`, `.framework-paragraph[id]`, `.paragraph-body`, `.footnote-list`, `.faq-list`, `.hero-publication__heading`, `.publication-sidebar__heading`.
15. `https://www.bis.org/publications/bcbs-publications` (redirect target of the legacy `/bcbs/publications.htm`) answered HTTP 403 with a "Page not found" body during scouting. The working listing is `/committees/bcbs/publications`.

## 10. Ground-truth counts (machine-computed, assert these in unit tests)

Common to all 11 fixtures: `html[lang] = "en"`, exactly 1 `h1`, no `main` element.

### Publication landing pages (articles = 0, recitals = 0, chapters = 0, annexes = 0 for all)

| Fixture | h1 / title | citation date | Sidebar fields | Series | Status | Sources | Topics | Abstract children | Abstract `p` | Abstract links | Main PDF (distinct / anchors) | PDF label | All PDF anchors in article | Tabs (muted/linked/selected) | Popover links | Related information links |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| bcbs239-publication-page | Principles for effective risk data aggregation and risk reporting | 2013-01-09 | 6 | Guidelines | Current | BCBS | Operational risk; Governance; Macroprudential / systemic importance | `p p p` | 3 | 2 | 1 / 2 | PDF (28 Pages) | 2 | 3 / 1 / 1 | 1 | 2 |
| bcbs-d516-operational-resilience-publication-page | Principles for operational resilience | 2021-03-31 | 6 | Guidelines | Current | BCBS | Operational risk | `p` | 1 | 1 | 1 / 2 | PDF (12 Pages) | 2 | 3 / 1 / 1 | 1 | 1 |
| bcbs-d559-bcbs239-progress-report-publication-page | Progress in adopting the Principles for effective risk data aggregation and risk reporting | 2023-11-28 | 6 | Implementation reports | Current | BCBS | Operational risk; Governance; Macroprudential / systemic importance | `p p p p` | 4 | 0 | 1 / 2 | PDF (21 Pages) | 2 | 4 / 0 / 1 | 0 | 1 |
| bcbs230-core-principles-consolidated-publication-page | Core principles for effective banking supervision | 2012-09-14 | 6 | Standards | Consolidated | BCBS | Basel core principles | `p.alert.alert-info p p p ul p p p p p` | 9 | 5 | 1 / 2 | PDF (85 Pages) | 2 | 0 / 4 / 1 | 6 | 2 |
| cpmi-d101-pfmi-publication-page | Principles for financial market infrastructures | 2012-04-16 | 4 (Type, Series, Date Published, Sources) | CPMI Papers 101 | (absent) | CPMI | (absent) | `h3 p p p p h3 p h3 p p` | 7 | 6 | 1 / 2 | PDF (188 Pages) | 35 | no tabs | 0 | 1 |

Main PDF hrefs:
- bcbs239: `https://www.bis.org/publications/201301-guidelines-principles-effective-risk-data-aggregation-and-risk-reporting.pdf`
- d516: `https://www.bis.org/publications/202103-guidelines-principles-operational-resilience.pdf`
- d559: `https://www.bis.org/publications/202311-implementation-reports-progress-adopting-principles-effective-risk-data-aggregation-and-risk-reporting.pdf`
- bcbs230: `https://www.bis.org/publications/201209-standards-core-principles-effective-banking-supervision.pdf`
- PFMI: `https://www.bis.org/publications/principles-financial-market-infrastructures.pdf`

PFMI extras: `h2` list = `Comments received`, `Additional files`, `Related information`; 29 comment PDFs in 29 table rows; 4 additional files (`d101d.pdf` Cover note, `d101e.pdf` Summary note, `d101b.pdf` Assessment methodology..., `d101c.pdf` Disclosure framework...); 3 `h3` in the abstract.

Abstract first words: bcbs239 `The financial crisis that began in 2007 revealed that many b`; d516 `With this document, the Basel Committee seeks to promote a p`; bcbs230 `Note: This standard has been integrated into the consolidate`.

All 5: `body.node-type--publication`, `article[about]` present, 1 `.text__component`, 0 `.framework-paragraph`.

### Basel Framework fixtures

| Metric | ope-10-chapter | ope-25-chapter (raw) | ope-25-chapter-rendered | cap-10-chapter | ope-standard-all-chapters | ope-standard-listing |
|---|---|---|---|---|---|---|
| body class kind | node-type--baselframework | node-type--baselframework | node-type--baselframework | node-type--baselframework | path-taxonomy | path-taxonomy |
| Drupal node id | 81448 | 81449 | 81449 | 81572 | n/a | n/a |
| code (`.card-summary` badge) | OPE10 | OPE25 | OPE25 | CAP10 | OPE | OPE |
| title (`.card-summary h3`) | Definitions and application | Standardised approach | Standardised approach | Definition of eligible capital | Calculation of RWA for operational risk | Calculation of RWA for operational risk |
| Effective as of | 01 Jan 2023 | 01 Jan 2023 | 01 Jan 2023 | 15 Dec 2019 | 01 Jan 2023 | 01 Jan 2023 |
| Last update (or Next version) | 05 Jul 2024 | 05 Jul 2024 | 05 Jul 2024 | 05 Jun 2020 | Next version 01 Jan 2027 | Next version 01 Jan 2027 |
| Status | Current | Current | Current | Current | Current | Current |
| `.chapters-content` blocks (chapters) | 1 | 1 | 1 | 1 | 2 | 0 |
| `.framework-paragraph` total / without id | 9 / 0 | 44 / 0 | 44 / 0 | 32 / 0 | 54 / 1 | 1 / 1 |
| numbered paragraphs (article equivalents) | 6 | 35 | 35 | 26 | 41 | 0 |
| first / last paragraph id | 10.1 / 10.6 | 25.1 / 25.35 | 25.1 / 25.35 | 10.1 / 10.26 | 10.1 / 25.35 | n/a |
| section headings (`bf-header-*`, all `h4`) | 3 | 9 | 9 | 6 | 12 | 0 |
| first section heading | bf-header-85424 Definition of operational risk | bf-header-85433 Introduction | same | bf-header-89540 Components of capital | bf-header-85424 Definition of operational risk | n/a |
| last section heading | bf-header-85429 Application of the standardised approach within a banking group | bf-header-85475 Disclosure | same | bf-header-89564 Minority interest (ie non-controlling interest) and other capital issued out of consolidated subsidiaries that is held by third parties | bf-header-85475 Disclosure | n/a |
| `#sectionsAccordion` links | 3 | 9 | 9 | 6 | 14 | 0 |
| `ol` depth 0 / depth 1 (outside tables and details) | 1 / 0 | 3 / 0 | 3 / 0 | 12 / 11 | 4 / 0 | 0 |
| `li` depth 0 / depth 1 | 11 / 0 | 11 / 0 | 11 / 0 | 73 / 29 | 22 / 0 | 0 |
| literal-label DIV points (level 3) | 0 | 0 | 0 | 15 (in 10.11 and 10.16) | 0 | 0 |
| `ul` outside tables | 0 | 0 | 0 | 0 | 0 | 0 |
| `details.footnote-details-list` blocks | 3 | 12 | 12 | 13 | 15 | 0 |
| footnote rows = footnote citations | 1 | 7 | 7 | 17 | 8 | 0 |
| FAQ rows = FAQ citations | 3 | 14 | 14 | 52 | 17 | 0 |
| citations with `title` attr / with `data-once` | 4 / 0 | 21 / 0 | 0 / 21 | 69 / 0 | 25 / 0 | 0 |
| `table.bcbstable` | 1 | 2 | 2 | 0 | 3 | 0 |
| `img.bcbsformula` | 0 | 6 | 6 | 0 | 6 | 0 |
| internal cross-reference links | 0 | 11 | 11 | 85 | 11 | 0 |
| `#betaBannerFull` present | no | no | YES | no | no | no |
| recitals / annexes | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| PDF links in `.card-summary__buttons` | 2 | 2 | 2 | 2 | 2 | 2 |

In every chapter fixture: `h5` text equals the unit id for 100% of paragraphs, duplicate ids = 0, `details` is always the last child of its `.paragraph-body`.

PDF hrefs: OPE10 `/committees/bcbs/basel-framework/81448/chapter.pdf` + `/81448/chapter-no-footnotes.pdf`; OPE25 `/81449/...`; CAP10 `/81572/...`; standard pages `/committees/bcbs/basel-framework/OPE/standard.pdf` + `/OPE/standard-no-footnotes.pdf`.

All-chapters wrappers: `node-81448` = `OPE10` / `Definitions and application`; `node-81449` = `OPE25` / `Standardised approach`.

Listing page: 2 `.card-wrapper` chapter cards inside the id-less `.framework-paragraph` (OPE10 Definitions and application, OPE25 Standardised approach), 12 `a.card-link` in the parsed DOM (parser artefact), sidebar `#navigationAccordion` = 14 standards and 124 chapter links.

Paragraph-level ground truth (text after removing `details` and `.footnote__citations-wrapper`, whitespace collapsed):

| Fixture | Paragraph | Intro starts with | Level-1 points | Level-2 points | Level-3 literal points | Clean text length |
|---|---|---|---|---|---|---|
| ope-10 | 10.1 | `Operational risk is defined as the risk of loss resulting from inadequate or failed intern` | 0 | 0 | 0 | 230 |
| ope-10 | 10.3 | `The following profit and loss items do not contribute to any of the items of the BI:` | 11 (first: `Income and expenses from insurance or reinsurance businesses.`) | 0 | 0 | 1401 |
| ope-10 | 10.6 | `In case a subsidiary of a bank belonging to bucket 2 or higher does not meet the qualitati` | 0 | 0 | 0 | 368 |
| ope-25 | 25.1 | `The standardised approach methodology is based on the following components:` | 3 (first: `the Business Indicator (BI) which is a financial-statement-based proxy`) | 0 | 0 | 443 |
| ope-25 | 25.26 | `The following items must be included in the gross loss computation of the loss data set:` | 5 | 0 | 0 | 1411 |
| ope-25 | 25.35 | `All banks with a BI greater than €1bn, or which use internal loss data in the calculation ` | 0 | 0 | 0 | 614 |
| cap-10 | 10.1 | `Regulatory capital consists of three categories, each governed by a single set of criteria` | 3 (first: `Common Equity Tier 1 (going-concern capital)`) | 0 | 0 | 296 |
| cap-10 | 10.11 | `The following criteria must be met or exceeded for an instrument issued by the bank to be ` | 16 | 12 | 9 | 6697 |
| cap-10 | 10.16 | `The objective of Tier 2 is to provide loss absorption on a gone-concern basis. Based on th` | 10 | 9 | 6 | 4814 |
| cap-10 | 10.26 | `Where capital has been issued to third parties out of an SPV, none of this capital can be ` | 0 | 0 | 0 | 974 |

Paragraphs with a top-level `ol`: OPE10 = 10.3; OPE25 = 25.1, 25.26, 25.27; CAP10 = 10.1, 10.6, 10.8, 10.9, 10.11, 10.12, 10.14, 10.16, 10.20, 10.21, 10.23, 10.25.

OPE25 `details` summaries, in order: 25.5 `1 Footnote`; 25.7 `1 Footnote`; 25.10 `1 Footnote, 1 FAQ`; 25.17 `1 FAQ`; 25.18 `3 FAQs`; 25.19 `1 Footnote`; 25.24 `1 Footnote`; 25.26 `2 Footnotes, 4 FAQs`; 25.29 `1 FAQ`; 25.30 `2 FAQs`; 25.33 `1 FAQ`; 25.34 `1 FAQ`. Formula images are in 25.2, 25.4, 25.5, 25.8; tables in 25.7 (6 rows) and 25.17 (23 rows).

## 11. How the counts were produced

Each fixture was loaded with `page.setContent(html)` in headless Chrome with JavaScript disabled and offline (so the DOM is exactly what the HTML parser builds from the saved bytes), then queried with `querySelectorAll`. Scripts are in the session scratchpad (`scout-bis/q.mjs`, `counts.js`, `t*.js`), not in the repo.
