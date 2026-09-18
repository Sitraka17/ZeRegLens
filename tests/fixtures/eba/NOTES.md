# eba.europa.eu: DOM ground truth for the ZeRegLens site adapter

Scouted on 2026-09-18. All 10 fixtures were fetched with plain `curl` (HTTP 200, no bot challenge, no WAF).
Counts below were computed programmatically with a real Chrome DOM (JavaScript disabled) over the raw curl HTML;
the machine-readable version is `expected-counts.json` in this folder.

## 0. The honest headline

**eba.europa.eu does not publish legal text in HTML.** Every page type is a Drupal 10 landing or navigation page:

| Page type | What it really contains |
|---|---|
| Regulatory product page (RTS, ITS, Guidelines) | title, status, short summary, phase timeline, **document cards linking to PDF / XLSX**, optional EUR-Lex link, press release teaser. Zero articles, zero recitals. |
| Interactive Single Rulebook (ISRB), legal act page | a **table of contents tree** (Part / Title / Chapter / Section / Article labels with headings). No article bodies. |
| ISRB article page | article number (h1), article heading ("Description"), a **deep link to EUR-Lex** (`#art_26`), and related RTS / ITS / GL / Q&A links grouped by paragraph number. **The article text itself is absent** from the body (checked in raw HTML and in the headless Chrome rendered DOM: identical text). The only trace is a one sentence stub in `meta[name=description]` on some article pages, see pitfall 15. |
| Single Rulebook Q&A page | the only page type with substantive regulatory prose in HTML: question, background, final answer as rich text inside a `dl.metadata`. |
| Topic / listing pages | Drupal views of teasers or a table. |

So for v1 the adapter should return: title, language, page type, status and dates, PDF links (with language codes for translations), EUR-Lex links, and, for ISRB TOC pages, the hierarchical structure with article numbers and headings. `articles[].paragraphs`, `recitals` and `annexes` bodies will always be empty on this domain. The ISRB article page gives a canonical EUR-Lex URL with an article anchor, which is the right hand-off to the EUR-Lex adapter.

## 1. Rendering, platform, language

- Drupal 10 (`<meta name="Generator" content="Drupal 10 (https://www.drupal.org)">`), theme `eba_theme`.
- **Fully server-rendered.** All content listed here is in the initial HTML. JavaScript only adds: class `js` on `<html>`, Matomo, the cookie banner, tab and collapse behaviour. `document_idle` is safe, no waiting or MutationObserver needed.
- Both `https://www.eba.europa.eu/...` and `https://eba.europa.eu/...` answer 200 (no redirect); `link[rel=canonical]` always points to `www`.
- Language: the site is **English only**. `<html lang="en" dir="ltr">`, response header `Content-Language: en`, and `drupalSettings.path.currentLanguage === "en"`. There is no language switcher and only one `link[rel=alternate][hreflang=en]`. Translations exist only as PDF links (see 4.6).
- Handy machine-readable block on every page:
  ```html
  <script type="application/json" data-drupal-selector="drupal-settings-json">{"path":{"baseUrl":"\/","pathPrefix":"","currentPath":"node\/16604","currentPathIsAdmin":false,"isFront":false,"currentLanguage":"en"}, ...}</script>
  ```
  `currentPath` is `node/<nid>` on document pages, `taxonomy/term/<tid>` on topic listings, and a plain path on view pages. On ISRB pages the nid equals the number in the URL (`.../interactive-single-rulebook/17736` has `node/17736`).

## 2. URL patterns and page type detection

`matches(url)`: host `eba.europa.eu` or `www.eba.europa.eu`. Do not rely on the path alone to classify; use the DOM discriminator column.

| URL shape | Page type | DOM discriminator (reliable) |
|---|---|---|
| `/activities/single-rulebook/regulatory-activities/<topic>/<slug>` | regulatory product (RTS / ITS / GL) | `body.page-node-type-regulatory-activity`, `main article.node--type-regulatory-activity` |
| same + `?phase=consultation` or `?phase=consolidated` | same node, other phase body | same, check `nav.timeline li.timeline__item--current b` |
| same + `?version=2019#activity-versions` | same node, older version (seen as links, NOT fetched, unverified) | same |
| `/legacy/regulation-and-policy/regulatory-activities/<topic>/<slug>` | also a regulatory product node (checked in scratch: identical node type and markup) | same |
| `/regulation-and-policy/single-rulebook/interactive-single-rulebook/<nid>` | ISRB node: **either** a legal act TOC **or** an article / annex leaf, same URL shape | `body.page-node-type-isrb`; TOC if `#block-isrb-tree` exists, leaf if `article.node--type-isrb dl.metadata` exists |
| `/single-rule-book-qa/qna/view/publicId/<YYYY_NNNN>` | Q&A | `body.page-node-type-qa`, `article.node--type-qa` |
| `/regulation-and-policy/single-rulebook/interactive-single-rulebook` | listing (ISRB home) | `body.path-regulation-and-policy`, **no** `main article.node` |
| `/regulation-and-policy/single-rulebook/interactive-single-rulebook/search` | listing (search, not fetched) | no `main article.node` |
| `/regulation-and-policy/<topic>` | listing (taxonomy topic) | `body.path-taxonomy`, only `article.teaser` elements, no `article.node` |
| `/sites/default/files/YYYY-MM/<uuid>/<name>.pdf`, `/sites/default/files/document_library/...`, `/sites/default/documents/files/document_library/...` | binary files (PDF, XLSX), not HTML | n/a |

Rule of thumb: **document page = `main article.node.node--view-mode-full` exists** (class `node--type-<type>` gives the type). Listing or home page = it does not exist. Note that `article.teaser` also matches `main article`, so always qualify with `.node`.

## 3. Common skeleton (all pages)

```
body.path-node.page-node-type-<type>            (listings: body.path-taxonomy, body.path-regulation-and-policy)
  a.skip-link
  div.dialog-off-canvas-main-canvas > div.page
    header.site-header
    main[role=main].__inner-container
      a#main-content
      div.page__highlighted > #block-eba-theme-breadcrumbnavigationblock > nav.breadcrumb-sw
      div.page__content > div > #block-eba-theme-content > article.node.node--type-<type>.node--view-mode-full
    nav#block-eba-theme-footer > footer.site-footer
```

**Main content container selector: `main #block-eba-theme-content > article.node`** (short form `main article.node`). On ISRB TOC pages the tree lives in a sibling block: `main #block-isrb-tree`.

Title:
```html
<header class="node__header">
  <h1 class="page-title">
<span>Guidelines on ICT and security risk management</span>
  </h1>
</header>
```
Selector `main h1.page-title` (trim and collapse whitespace). On listing pages the h1 sits outside `#block-eba-theme-content` with parent `div` (no `header.node__header`). **Q&A pages have no h1 at all** (see 6). Fallback everywhere: `document.title` minus the suffix ` | European Banking Authority`, or `meta[property="og:title"]`.

Breadcrumb (inside `main`): `nav.breadcrumb-sw ol.breadcrumb-sw__list > li.breadcrumb-sw__item`; each item's label is its first child `a`, `span` (current or non-link level) or `button.breadcrumb-sw__item-title` (levels with a dropdown).

## 4. Regulatory product pages (`article.node--type-regulatory-activity`)

Fixtures: `rts-ict-risk-management-framework-en.html`, `guidelines-ict-security-risk-management-en.html`, `guidelines-ict-security-risk-management-consolidated-en.html`.

Direct children of the article: `header.node__header`, `section.box-data` (overall status), `div` (wrapper). Wrapper children: `section.rich-text`, `section#activity-versions`, `div.grid-with-sidebar` (`aside` with timeline + `div` with the phase body).

| What | Selector (relative to the article) | Real excerpt |
|---|---|---|
| Title | `:scope > header.node__header h1.page-title` | see 3 |
| Overall status | `:scope > section.box-data .box-data__items > li b` | `<li>Status: <b>Adopted and published in the Official Journal of the EU</b></li>` |
| Summary / abstract | `section.rich-text .field--name-text > p` | `<div class="field field--name-text field--type-text-long field--label-hidden field__item"><p>The Regulatory Technical Standards on ICT risk management framework identify ...</p></div>` |
| Legacy related links inside the summary | `section.rich-text .field--name-text .well` (`p.RelatedHeading` + `ul.RelatedList`) | `<div class="row"><div class="col-md-12"><div class="well"><p class="RelatedHeading">Links</p><ul class="RelatedList"><li><a href="/regulation-and-policy/...">...</a></li></ul></div></div></div>` |
| Version history | `#activity-versions .activity-versions__buttons`; previous versions: `.dropdown-menu a.dropdown-item` (href `?version=2019#activity-versions`) | `<span class="btn btn-outline-primary disabled">Previous versions</span>` when there are none |
| Phase timeline | `nav.timeline ol.timeline__items > li.timeline__item`; label in `b`; status text is the rest of the `a` text; modifiers `timeline__item--current`, `timeline__item--checked`; unavailable phases use `span` instead of `a` | `<li class="timeline__item timeline__item--current"><a href="..."><b>Final Report</b> In force</a></li>` |
| Phase title | `.grid-with-sidebar > div h2.mb-3` | `<h2 class="mb-3">Draft Regulatory Technical Standards on ICT risk management framework and ...</h2>` |
| Phase metadata (status, application date, compliance deadline) | `.grid-with-sidebar > div section.box-data .box-data__items > li`; dates in `time[datetime]` (ISO, UTC noon), visible text is DD/MM/YYYY | `<li>Application date: <b><time datetime="2024-07-15T12:00:00Z">15/07/2024</time></b></li>` |
| Documents heading | `h5` with text `Documents`, next sibling is the field wrapper | `<h5>Documents</h5><div class="field field--name-final-report-documents ... field__items">` |
| Document card | `section.card.document-download` | see 4.5 |
| EUR-Lex / OJ link | `h5` with text `Links` + `ul.list-unstyled.list-unstyled--with-gap a`, or simply `a[href*="eur-lex.europa.eu"]` scoped to the article | `<a href="https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32024R1774">Regulatory Technical Standards published in the Official Journal</a>` |
| Press release | `aside.page__section` (`h4` "Press release") `article.teaser` with `.teaser__title a` and `.teaser__metadata` (date as text, e.g. `17 January 2024`) | |
| Press contacts (noise) | `section.box-contacts` | ignore |

### 4.5 Document cards and PDF detection

```html
<section class="card document-download">
  <div class="card-body">
    <div class="document-download__item">
      <div class="document-download__document document-download__document--pdf">
        <h6>Draft RTS on ICT Risk Management Framework and on simplified ICT Risk Management Framework</h6>
        <p>(1.74 MB - PDF)</p>
      </div>
      <div class="document-download__download">
        <a class="btn btn-with-icon btn-link" href="/sites/default/files/2024-01/bf5a2976-.../JC%202023%2086%20-%20Final%20report%20...pdf">Download <svg ...></svg></a>
      </div>
    </div>
  </div>
</section>
```

- Card title: `.card-body > .document-download__item h6`. Size and type: the `p` text, regex `\(([\d.]+ (?:KB|MB)) - ([^)]+)\)`. Optional `span.document-download__document-updated b` holds a "Last update" date as text.
- Link: `.document-download__download a[href]`, always site-relative, usually percent-encoded. Resolve against `https://www.eba.europa.eu`.
- **Detect PDFs by href (`/\.pdf($|[?#])/i`) or by the `- PDF)` label, never by class**: the modifier `document-download__document--pdf` is also present on the XLSX "Compliance table" card.
- The Drupal field wrapper tells the phase: `field--name-final-report-documents`, `field--name-consolidated-documents`, and in the consultation phase the cards sit under `field--name-consultation-event` (seen in scratch on `?phase=consultation`, where cards are direct `section.card` children of `section.page__section`, not wrapped in `.field__item`).

### 4.6 Translations (language specific PDFs)

Inside the same card, `div.card-footer.document-download__footer` has a Bootstrap collapse:
```html
<button class="btn btn-with-icon btn-link" type="button" data-bs-toggle="collapse" data-bs-target="#document-download--2006785528" aria-expanded="false">Other languages (23) ...</button>
<div class="collapse document-download__collapse" id="document-download--2006785528">
  <div class="card card-body">
    <div class="document-download__item document-download__item--no-icon">
      <div class="document-download__document document-download__document--pdf">
        <p><span class="badge badge--langcode">bg</span><b>Български</b> (203.53 KB - PDF)</p></div>
      <div class="document-download__download">
        <a class="btn btn-with-icon btn-sm btn-link" href="/sites/default/files/2025-03/.../GLs%20on%20ICT%20risk%20and%20security_BG.pdf">Download ...</a>
      </div>
    </div>
```
- Selector: `.document-download__collapse .document-download__item`; language code = `span.badge--langcode` text (ISO 639-1, lower case); language name = the following `b`.
- The main (English) item of a card is `.card-body > .document-download__item` (no badge). Translation items have no `h6`.
- The collapse id is a random number and differs between cards, do not hard-code it.

### 4.7 Variation between phases of the same node

| | default (Final Report) | `?phase=consolidated` | `?phase=consultation` (scratch only) |
|---|---|---|---|
| Phase `h2.mb-3` | yes | **no** | yes, inside `.field--name-consultation-event .field__item` |
| Phase `section.box-data` | Status, Application date, Compliance deadline | none | Status, Deadline (plain text `11 SEPTEMBER 2023`, no `time` element) |
| Documents wrapper | `field--name-final-report-documents` | `div.warning` + `field--name-consolidated-documents`, no `h5` | `section.page__section` with bare cards |
| Press release aside | yes (`field--name-final-report-news`) | no | "News item" aside |

`link[rel=canonical]` is identical for all phases (query string dropped), so use `location.search` if the phase matters.

## 5. Interactive Single Rulebook (`article.node--type-isrb`)

### 5.1 Legal act TOC page (fixtures `isrb-dora-toc-en.html`, `isrb-crr-toc-en.html`)

The article holds only the h1 and an empty `div.node__content`. The structure is in a Drupal view:

```
#block-isrb-tree .view-isrb-tree > .view-content > ul > li        (top level: CHAPTER or PART or ANNEX)
  li > div.views-field.views-field-isrb-tree-item > span.field-content > div.isrb-tree-item > div.contextual-region   (label)
  li > ul > li ...                                                  (children, up to 6 levels deep in CRR)
```

Structural node (plain text, no link):
```html
<li><div class="views-field views-field-isrb-tree-item"><span class="field-content"><div class="isrb-tree-item position-relative mb-2 ms-3">
  <div class="contextual-region">
    CHAPTER II: ICT risk management
  </div>
</div></span></div>       <ul><li>...
```
Article leaf (link + optional icons):
```html
<a href="/regulation-and-policy/single-rulebook/interactive-single-rulebook/17736" hreflang="en">Article 15: Further harmonisation of ICT risk management tools, methods, processes and policies</a><img src="/modules/custom/eba_isrb/assets/images/icon_rts.gif" alt="" />
<img src="/modules/custom/eba_isrb/assets/images/icon_qa.gif" alt="" />
```

How to derive things:
- Label of an `li`: `li.querySelector(':scope > .views-field-isrb-tree-item .contextual-region').textContent`, whitespace collapsed. Always `"<Kind> <number>: <heading>"`.
- Kind by label prefix: `PART`, `TITLE`, `CHAPTER`, `Section`, `Sub-Section`, `Article`, `ANNEX` (these are the only prefixes in both fixtures). There are no classes or data attributes that encode the level; hierarchy = `ul` nesting.
- Article number and heading: `/^Article (\d+ ?[a-z]*): (.+)$/`. Allow an optional space before the letter suffix (real label: `Article 519 e: Operational risk`). Every article label in both fixtures has a heading after the colon.
- Children: `:scope > ul > li`. Leaves (articles, annexes) have an `a[href]`; containers never do.
- Icons `icon_qa.gif`, `icon_rts.gif`, `icon_its.gif`, `icon_gl.gif` (file name of `img[src]`, `alt` is empty) flag related content on the leaf page.
- No native anchor ids in the tree. The only stable identifier of an article is its ISRB node id in the href.
- There are no recitals on the ISRB. Annexes appear only as top-level linked leaves (CRR: 4).

### 5.2 Article / annex leaf page (fixtures `isrb-dora-article-15-en.html`, `isrb-crr-article-26-en.html`)

```html
<article class="node node--type-isrb node--view-mode-full">
  <header class="node__header"><h1 class="page-title"><span>Article 15</span></h1></header>
  <div class="node__content">
    <dl class="metadata metadata--large">
      <dt class="metadata__term">Description</dt>
      <dd class="metadata__definition"><div class="field field--name-isrb-description ... field__item">Further harmonisation of ICT risk management tools, methods, processes and policies</div></dd>
      <dt class="metadata__term">Links</dt>
      <dd class="metadata__definition"><ul class="list-unstyled"><li><a href="/regulation-and-policy/.../17736#eba_anchor_rts"><div class="field field--name-isrb-reference-type ...">Draft Regulatory Technical Standards</div></a></li>...</ul></dd>
      <dt class="metadata__term">Source</dt>
      <dd class="metadata__definition"><div><img width="20" src="/themes/eba_theme/globals/icons/op.svg" alt="" />
<a href="https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A02022R2554-20221227#art_15" target="_blank">EUR-Lex</a></div></dd>
    </dl>
    <div class="isrb-related-content-sections"> ... </div>
```

| What | Selector | Notes |
|---|---|---|
| Article number | `h1.page-title` text, e.g. `Article 15` | `document.title` is `Article 15 \| European Banking Authority`, it does NOT name the legal act |
| Article heading | `.field--name-isrb-description` | |
| Legal act + hierarchy | breadcrumb items after "Interactive Single Rulebook": item 3 is an `a` to the TOC (act name + TOC nid), then `span` items for each level (`PART TWO`, `TITLE I`, `CHAPTER 2`, `Section 1`), last `span` = article | level labels are truncated (number only, no heading; DORA even shows a bare `Section`) |
| EUR-Lex deep link | `dl.metadata a[href*="eur-lex.europa.eu"]` | consolidated CELEX (`02022R2554-20221227`) plus fragment `#art_<n>`; this is where the legal text lives |
| Related content group | `.isrb-related-content-sections > .isrb-related-content-section-group` with modifier `--rts`, `--its`, `--gl`, `--qa` (all four verified) separated by `hr` | group label: `.field--name-isrb-reference-type` (`Draft Regulatory Technical Standards`, `Draft Implementing Technical Standards`, `Guidelines`, `Question & Answers`) |
| One row per paragraph | `:scope > section.grid` inside a group; paragraph = `span.paragraph-number` text (`4`, `All`, ...); links = `ul.list-unstyled > li > a` | the "Paragraph" and "Links" column headers (`p > strong`) only exist in the first row of each group |
| Native anchors | `a#eba_anchor_rts`, `a#eba_anchor_its`, `a#eba_anchor_gl`, `a#eba_anchor_qa` (empty `a` elements, present only when the group exists) | the only usable URL fragments on the site |
| Q&A links | `a[href^="/single-rule-book-qa/qna/view/publicId/"]`, text = `<id> <subject>` | |

There are **no** paragraph, point or recital elements to extract: count of legal text paragraphs is 0 by construction.

## 6. Q&A pages (`article.node--type-qa`, fixture `qna-2024-7178-dora-en.html`)

Article children: `dl.metadata.metadata--large` then `div.alert.alert-info` (disclaimer with `h3.h6`). **No h1, no header.** Title = `.field--name-qa-question-id` + `.field--name-qa-subject-matter` (or the last breadcrumb `span`, or `document.title`).

Walk `dl.metadata > dt.metadata__term` and take `nextElementSibling` (`dd.metadata__definition`). 17 terms in the fixture, in this order: Question ID, Legal act, Topic, Article, Paragraph, Subparagraph, COM Delegated or Implementing Acts/RTS/ITS/GLs/Recommendations, Article/Paragraph, Type of submitter, Subject matter, Question, Background on the question, Submission date, Final publishing date, Final answer, Status, Answer prepared by.

```html
<dt class="metadata__term">Final answer</dt>
<dd class="metadata__definition">
  <div class="field field--name-qa-final-answer field--type-text-long field--label-hidden field__item"><p>DORA regulation and the corresponding technical standards are principle-based ( <a href="https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32024R1774">...</a>) ...</p><p>...</p><p>...</p></div>
</dd>
```
- Field classes: `field--name-qa-question-id`, `-qa-legal-article`, `-qa-legal-paragraph`, `-qa-legal-subparagraph`, `-qa-article-paragraph`, `-qa-submitter-type`, `-qa-subject-matter`, `-qa-question`, `-qa-question-background`, `-qa-final-publishing-date`, `-qa-final-answer`, `-qa-status`, `-qa-answer-source`.
- **Four `dd` have no field wrapper** (plain text or bare `time`): Legal act, Topic, COM Delegated..., Submission date. So key on the `dt` text, not only on field classes.
- Rich text fields hold `p`, `em`, `br`, `a`; dates are `time[datetime]` with DD/MM/YYYY text.
- Terms are optional in general (a Q&A without a level 2 reference will miss some), so do not assert a fixed count outside this fixture.

## 7. Listing pages (for `isDocumentPage() === false`)

- ISRB home: `h1.page-title` directly under `.page__content > div`, body text in `.field--name-body`, then `div.isrb-tabs` (Table of contents / Search) and a view table `.view-isrb table.cols-3` with columns `td.views-field-isrb-description` (official act title), `td.views-field-title a` (ISRB TOC link), `td.views-field-isbr-eur-lex-reference a` (EUR-Lex; note the site's own typo `isbr`).
- Topic page: `h1.page-title > .field--name-name`, description in `.field--name-description` (also with a legacy `.well` block of PDF and EUR-Lex links), then `section.tabs` groups: `h2.tabs__title`, tab headers `h3.tabs__tab-title[aria-controls]`, panels `div.tabs__tab-panel[aria-hidden]`, each a Drupal view with an exposed filter `form.views-exposed-form` and `div.views-row > article.teaser`:
  ```html
  <article class="teaser">
    <div class="teaser__metadata"><div class="field field--name-regular-activity-status ...">Final draft RTS/ITS adopted by the EBA and submitted to the European Commission</div></div>
    <h4 class="h5 teaser__title"><a href="/activities/single-rulebook/regulatory-activities/operational-resilience/..."><span>Joint Regulatory Technical Standards on ...</span></a></h4>
  </article>
  ```
  For publications (opinions, reports) the teaser link goes **straight to a PDF or XLSX** and `.teaser__metadata` is a date string.

## 8. Pitfalls

1. **No legal text anywhere.** Do not try to find articles, paragraphs, points or recitals; return empty arrays and surface the EUR-Lex link and the PDFs.
2. **Breadcrumb is inside `main` and carries huge dropdown panels** (`div.breadcrumb-sw__item-panel`, dozens of links to other topics and other regulatory products, all in the DOM with `aria-hidden="true"`). Any `main a[href]` scan is polluted. Scope every query to `main article.node` (or `#block-isrb-tree`).
3. `article.teaser` (press release, listing rows) also matches `article`. Use `article.node`.
4. The `--pdf` class modifier is on non-PDF documents too (XLSX). Trust the href extension or the `(size - TYPE)` text.
5. Translations sit in a Bootstrap `.collapse` (display none) and non-active tab panels are `aria-hidden="true"`: `innerText` returns nothing for them, use `textContent`.
6. Hrefs are site-relative; most are percent-encoded but legacy ones contain raw spaces (`/sites/default/documents/files/document_library/About Us/...pdf`). Use `new URL(href, location.origin)`. Three file path generations coexist (see section 2).
7. Whitespace: every text node is padded with newlines and indentation (Twig output). Always `replace(/\s+/g, ' ').trim()`. Some texts end with `&nbsp;`.
8. ISRB data quality: real labels include `Section: I`, `Section: 2`, `Section I: Section I` (DORA) and `Article 519 e: ...` (CRR). Parse tolerantly, keep the raw label.
9. ISRB TOC and ISRB leaf share URL shape, body class and node type. Distinguish by `#block-isrb-tree` versus `dl.metadata`.
10. ISRB leaf `document.title` and h1 are just `Article 26`: take the legal act name from breadcrumb item 3.
11. An ISRB related group can exist with a paragraph number and **zero links** (CRR Article 26, RTS group, paragraph 4).
12. Q&A pages have no h1. Phase `?phase=consolidated` pages have no phase h2.
13. `Compliance deadline:` can be present with an empty `<b></b>` (RTS fixture). Dates: prefer `time[datetime]`; consultation deadlines are plain upper-case text.
14. Cookie banner: injected by JS as `div#cookie-consent-banner.wt-cck--banner`, **first child of `body`, outside `main`**, so it never pollutes content queries. It is not in the raw HTML (fixtures do not contain it); only the config `<script type="application/json">{"utility":"cck","url":"/cookie-policy-for-eba-official-website"}</script>` is. Do not click it.
15. No JSON-LD and no ELI metadata on any fixture. `og:type` is `article` on all node pages (including ISRB TOC pages) and `website` on both listings (weak signal). `meta[name=description]` is present on only 2 of 10 fixtures: the topic listing (start of the topic description) and `isrb-crr-article-26-en.html`, where it leaks a **truncated stub of the legal text** that is not rendered anywhere in the body: `content="1. Common Equity Tier 1 items of institutions consist of the following:(a) capital instruments, provided that the conditions laid down in Article 28 or, where applicable, Article 29 are met;"`. The DORA article fixture has no such meta. Do not treat this as the article text (one sentence, no structure, possibly an outdated consolidation); at most use it as a preview string.
16. `link[rel=canonical]` drops `?phase=` and `?version=`.
17. No amendment markers, footnotes or nested tables exist on these pages (the only table is the ISRB home view).

## 9. Ground truth counts per fixture (assertable, all computed, see `expected-counts.json`)

**rts-ict-risk-management-framework-en.html** (regulatory-activity, `node/16604`)
- h1: `Regulatory Technical Standards on ICT risk management framework and on simplified ICT risk management framework`
- overall status: `Adopted and published in the Official Journal of the EU`; summary paragraphs: 1; legacy `.well` blocks: 0; previous versions: none
- timeline: 3 items (Consultation: checked, linked; Final Report: current, linked; Consolidated Document: not linked)
- phase title: `Draft Regulatory Technical Standards on ICT risk management framework and on simplified ICT risk management framework`
- phase meta: 3 items (`Status: In force`, `Application date: 15/07/2024` with datetime `2024-07-15T12:00:00Z`, empty `Compliance deadline:`)
- document cards: 1; document items: 1; translations: 0; PDF links in article: 1; non-PDF file links: 0
- EUR-Lex links: 1 (`https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A32024R1774`); press teasers: 1
- articles: 0, recitals: 0, chapters: 0, annexes: 0

**guidelines-ict-security-risk-management-en.html** (regulatory-activity, `node/11318`)
- h1: `Guidelines on ICT and security risk management`; overall status: `Final and translated into the EU official languages`
- summary paragraphs: 1; legacy `.well` blocks: 1; previous versions: `2017`, `2019`
- timeline: 3 items, current = `Final Report`; phase title: `Final report on Guidelines amending Guidelines on ICT risk and security management`
- phase meta: `Status: Applicable`, application date and compliance deadline both `2025-05-20T12:00:00Z`
- document cards: 2 (`Final report on amending Guidelines on ICT risk and security management`, `Compliance table`)
- document items total: 25; translation items: 23 (codes `bg,cs,da,de,el,es,et,fi,fr,ga,hr,hu,it,lt,lv,mt,nl,pl,pt,ro,sk,sl,sv`)
- PDF links: 24; non-PDF file links: 1 (`xlsx`); EUR-Lex links: 0; press teasers: 1
- articles: 0, recitals: 0, annexes: 0

**guidelines-ict-security-risk-management-consolidated-en.html** (same node, `?phase=consolidated`)
- timeline current = `Consolidated Document`; phase title: none; phase meta: 0 items; `div.warning` present
- document cards: 1 (`Consolidated version of EBA ameding Guidelines on ICT and security risk management`, typo is in the source); PDF links: 1; press teasers: 0
- field names: `field--name-text`, `field--name-consolidated-documents`

**isrb-dora-toc-en.html** (isrb TOC, `node/17716`)
- h1: `Digital operational resilience Regulation (DORA)`
- tree `li` items: 79; links: 64; top-level items: 9; max depth: 3
- chapters: 9; sections: 6; articles: 64; parts, titles, sub-sections, annexes: 0; recitals: 0
- first label: `CHAPTER I: General provisions`; first article: `Article 1: Subject matter`; last article: `Article 64: Entry into force and application`
- icons: `icon_qa.gif` 11, `icon_rts.gif` 8, `icon_its.gif` 1

**isrb-crr-toc-en.html** (isrb TOC, `node/12674`)
- h1: `Capital Requirements Regulation (CRR)`
- tree `li` items: 955; links: 761; top-level items: 15 (11 parts + 4 annexes); max depth: 6
- parts: 11; titles: 22; chapters: 37; sections: 81; sub-sections: 43; articles: 757; annexes: 4
- articles with a letter suffix: 264 (one of them written `Article 519 e`)
- first article: `Article 1: Scope`; last article: `Article 521: Entry into force and date of application`
- icons: `icon_qa.gif` 277, `icon_rts.gif` 45, `icon_gl.gif` 30, `icon_its.gif` 10

**isrb-dora-article-15-en.html** (isrb leaf, `node/17736`)
- h1: `Article 15`; description: `Further harmonisation of ICT risk management tools, methods, processes and policies`
- metadata terms: 3 (`Description`, `Links`, `Source`); EUR-Lex source: `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A02022R2554-20221227#art_15`
- breadcrumb: 6 items (`Home`, `Interactive Single Rulebook`, `Digital operational resilience Regulation (DORA)`, `CHAPTER II`, `Section`, `Article 15`)
- related groups: 2 (`rts`: paragraph `4`, 1 link; `qa`: paragraph `All`, 1 link); Q&A links: 1; anchors: `eba_anchor_rts`, `eba_anchor_qa`
- legal text paragraphs: 0

**isrb-crr-article-26-en.html** (isrb leaf, `node/16124`)
- h1: `Article 26`; description: `Common Equity Tier 1 items`
- EUR-Lex source: `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX%3A02013R0575-20260626#art_26`
- breadcrumb: 8 items (..., `Capital Requirements Regulation (CRR)`, `PART TWO`, `TITLE I`, `CHAPTER 2`, `Section 1`, `Article 26`)
- related groups: 2 (`qa`: paragraph `2` with 16 links, paragraph `3` with 1 link; `rts`: paragraph `4` with 0 links); related sections total: 3; Q&A links: 17
- legal text paragraphs: 0

**qna-2024-7178-dora-en.html** (qa, `node/17235`)
- h1: none; question id `2024_7178`; subject matter: `Elaboration on the meaning of a separated and dedicated network for ICT asset administration`
- metadata terms: 17; article `13`, paragraph `1`, subparagraph `(c)`; status `Final Q&A`
- question paragraphs: 1; background paragraphs: 1; final answer paragraphs: 3; EUR-Lex links in answer: 1
- `time[datetime]`: `2024-08-19T13:46:19Z`, `2025-07-25T10:46:22Z`; disclaimer present

**isrb-home-listing-en.html** (listing)
- no `main article.node`; h1: `Interactive Single Rulebook`; table rows: 13; ISRB TOC links: 13; EUR-Lex links in main: 14; first row act: `Digital operational resilience Regulation (DORA)`; last: `Investment Firms Directive (IFD)`

**topic-operational-resilience-listing-en.html** (listing, `taxonomy/term/210`)
- no `main article.node`; h1: `Operational resilience`; tab groups: 2; tab panels: 6 (teasers 10, 10, 4, 4, 3, 8); `article.teaser`: 39 (20 to regulatory product pages, 19 direct file links)

## 10. Not covered (be aware)

- `?version=<year>` variants, the ISRB search page, press release and publication node types, consultation event pages: seen only as links, not fetched.
- `?phase=consultation` and a `/legacy/...` regulatory product page were inspected in scratch only (not saved as fixtures); findings are folded into sections 2 and 4.7.
- An ISRB annex leaf page was not fetched; it is assumed (not verified) to use the same leaf template as articles.
