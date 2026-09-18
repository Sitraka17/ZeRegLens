# enisa.europa.eu: DOM ground truth for the ZeRegLens site adapter

Scouted on 2026-09-18. All 8 fixtures fetched with plain `curl` (HTTP 200, no bot challenge, no JS needed).
Counts below were computed with jsdom over the saved files, not estimated.

## 0. Honest summary (read this first)

**www.enisa.europa.eu does not publish legal text in HTML.** There are no articles, recitals, chapters, titles or annexes anywhere in the DOM. The site (Drupal 10, custom theme `enisaweb`, redesigned 2024) serves:

1. **Publication landing pages**: title + publication date + abstract + metadata list + links to the PDF (the report itself lives only in the PDF).
2. **Topic pages**: short editorial prose (paragraphs, bullet lists, an occasional h3, blockquote). Two different templates: node topics and taxonomy-term topics.
3. **News / press releases**, **listings** (publications, news, events), home, basic pages.

So for v1 the adapter should produce a "landing page" `RegDocument`: `title`, `language`, `abstract`, a flat list of body blocks (optionally grouped under the h2/h3 headings that exist), `metadata` (date, type, audience, topics), and `pdfLinks` (with language codes). `articles`, `recitals`, `chapters`, `annexes` must all be empty arrays. Do not try to fabricate structure out of bullet lists.

Every ground-truth table in section 9 therefore says: articles 0, recitals 0, chapters 0, annexes 0.

## 1. Platform facts

- Server-rendered Drupal. All content is in the raw HTML. A headless render of the NIS2 publication page was compared with the curl HTML: the content article is identical except for what scripts add (see pitfalls 8.6 to 8.8).
- `<html lang="en" dir="ltr" class="h-100">`. Response header `content-language: en`. The site is **English only**: no language switcher, no `link[rel=alternate][hreflang]`, every `hreflang` attribute in every fixture is `en`. `drupalSettings.path.currentLanguage` is `"en"`.
- No JSON-LD, no `og:` meta tags. `meta[name=description]` and `meta[name=keywords]` are **site-wide boilerplate, identical on every page**: never use them as the abstract.
- `document.title` is always `"<page title> | ENISA"`.
- Node pages have `<link rel="canonical">` and `<link rel="shortlink" href="https://www.enisa.europa.eu/node/<nid>">`. Taxonomy term pages and listings have **neither**.

## 2. URL patterns and `matches(url)`

Host: `www.enisa.europa.eu` (`https://enisa.europa.eu/...` answers 308 to `www`). Other subdomains (`certification.enisa.europa.eu`, `euvd.enisa.europa.eu`, `portal.cra-srp.enisa.europa.eu`, `videos.enisa.europa.eu`) are different applications and were NOT scouted: do not match them with this adapter.

| URL shape | Page type | Body class (the reliable discriminator) |
|---|---|---|
| `/publications/<slug>` | publication landing page | `page-node-type-publications` |
| `/<slug>` at root, e.g. `/enisa-nis360-2026` (verified) | ALSO a publication landing page | `page-node-type-publications` |
| `/topics/<a>/<b>/<slug>` (depth 3, sometimes 2) | topic node | `page-node-type-topics` |
| `/topics/<slug>` and `/topics/<a>/<b>` | topic as taxonomy term | `path-taxonomy` |
| `/news/<slug>` | news or press release | `page-node-type-news` |
| `/publications`, `/publications?f[0]=topics:528`, `?page=N` | listing | `path-publications` |
| `/` | home | `path-frontpage` |
| `/topics` (index), `/about-enisa/...` | basic page | `page-node-type-basic-page` |
| `/node/<nid>`, `/taxonomy/term/<tid>` | 301 to the alias | n/a |
| `/sites/default/files/...` | binary files (PDF, XLSX, ZIP, PNG) | n/a |

Recommendations:

- `matches(url)`: hostname `www.enisa.europa.eu` and pathname not starting with `/sites/`. URL paths alone CANNOT tell a document from a listing (root-level publication slugs exist, and `/topics/x` may be a term or a node). Decide the page type from the DOM:
  - `document.body.classList.contains('page-node-type-publications')` : publication
  - `... 'page-node-type-topics'` : topic node
  - `... 'path-taxonomy'` and `#block-enisaweb-content .taxonomy-term.vocabulary-topics` exists : topic term
  - `... 'page-node-type-news'` : news
  - anything else (`path-publications`, `path-frontpage`, `page-node-type-basic-page`, ...) : not a document, return null / unsupported.
- A second, equivalent signal for "is a single content page": `#block-enisaweb-content` exists. It is ABSENT on `/publications` listing (the view is rendered straight into the page template).
- Legacy URLs redirect (301) to new aliases, e.g. `/topics/cybersecurity-education/awareness-campaigns/network-and-information-systems-directive-2-nis2` to `/topics/awareness-and-cyber-hygiene/raising-awareness-campaigns/network-and-information-systems-directive-2-nis2`. Use `link[rel=canonical]` as the stable id when present, else `location.href`.

## 3. Main content container

**`#block-enisaweb-content`** (a `div.block.block-system.block-system-main-block`). Present on all node and term pages, absent on the listing.

Do NOT use `<main>` as the content scope:

- `main[role=main]` also contains the h1, the breadcrumb, the sidebar, and (on publications, news, term pages) the "Related content" tabs with 12 teaser cards.
- On topic NODE pages the `section.related-content-section` sits OUTSIDE `<main>` (next sibling), on publication pages it is a `div.related-content-section` INSIDE `<main>`. Inconsistent, so always scope to `#block-enisaweb-content` and you never see it.

The title is outside the container: `#block-enisaweb-page-title h1`.

Children of `#block-enisaweb-content` per type:

| Type | First element child |
|---|---|
| publication | `article.node.publication-content-wrapper.node--type-publications.node--view-mode-full` |
| news | `article.node-news-content` |
| topic node | `div.node-topic-content` |
| topic term | `div.views-element-container` > `div.view-taxonomy-term` > `div.view-header` > `div#taxonomy-term-<tid>.taxonomy-term.vocabulary-topics` |

## 4. Selector table (all selectors verified against the fixtures)

### 4.1 Common to every page

| What | Selector | Real excerpt |
|---|---|---|
| Title | `#block-enisaweb-page-title h1` (use `textContent.trim()`) | `<h1><span class="field field--name-title field--type-string field--label-hidden">NIS2 Technical Implementation Guidance</span>\n</h1>` |
| Title on term pages and listings (no span) | same selector | `<h1>Certification and Standards</h1>` |
| Language | `document.documentElement.lang` | `<html lang="en" dir="ltr" class="h-100">` |
| Breadcrumb | `ol.breadcrumb > li.breadcrumb-item` (last li is plain text, no `a`) | `<li class="breadcrumb-item">\n <a href="/publications" aria-label="Access to ">Publications</a>\n</li>` |
| Canonical URL | `link[rel=canonical]` (nodes only) | `<link rel="canonical" href="https://www.enisa.europa.eu/publications/nis2-technical-implementation-guidance" />` |
| Node id | `link[rel=shortlink]` (nodes only) | `<link rel="shortlink" href="https://www.enisa.europa.eu/node/19130" />` |
| Skip target anchor | `a#main-content` (empty, inside `div.main.container`) | `<a id="main-content" tabindex="-1"></a>` |
| Related content (EXCLUDE) | `.related-content-section`, tabs `#blocktabs-related_content` or `#blocktabs-related_content_taxonomy` | `<div id="blocktabs-related_content" class="blocktabs click default" >` |

Breadcrumb text is Title Cased by the theme ("State of Cybersecurity In The EU", "Cybersecurity Guide For SMEs - 12 Steps To Securing Your Business"): never use the last breadcrumb item as the title.

### 4.2 Publication landing page (`body.page-node-type-publications`)

Scope: `const art = document.querySelector('#block-enisaweb-content > article.node--type-publications')`.

| What | Selector (relative to `art`) | Real excerpt |
|---|---|---|
| Publication date | `p.publish-date span.date` (text, format `Month D, YYYY`) | `<p class="publish-date"><span class="label-detail">Publication date:</span><span class="date">June 26, 2025</span></p>` |
| Abstract | `.field--name-field-description` (children are `p`, may contain `<br>` and `<strong>`) | `<div class="clearfix text-formatted field field--name-field-description field--type-text-long field--label-hidden field__item"><p>This report provides technical guidance ...</p>\n</div>` |
| Free body (optional, absent in the threat landscape fixture) | `.field--name-body` | `<div class="clearfix text-formatted field field--name-body field--type-text-with-summary field--label-hidden field__item"><p><strong>Additional materials</strong></p>\n<p><a href="https://www.enisa.europa.eu/sites/default/files/2025-09/ENISA_..._version_1.2.xlsx">ENISA_..._version_1.2</a></p>\n</div>` |
| Primary PDF | `p.btn-download-file a` | `<p class="btn-download-file"><a href="/sites/default/files/2025-06/ENISA_Technical_implementation_guidance_on_cybersecurity_risk_management_measures_version_1.0.pdf" target="_blank" >Download</a></p>` |
| Cover (same PDF again) | `.publication-image > a` and its `img[alt]` | `<a href="/sites/default/files/2025-06/ENISA_...version_1.0.pdf" target="_blank" >\n <img src="/sites/default/files/2025-06/Screenshot%202025-06-26%20114127.png" alt="Cover of the publication titled ..." >` |
| Language versions of the PDF | `li.lang span.text a` (text = 2-letter upper-case code, href = PDF) | `<span class="text"><a href="/sites/default/files/all_files/ENISA%20Cybersecurity%20guide%20for%20SMEs_FR.pdf" target="_blank" >FR</a></span>` |
| Additional files (optional) | `.additional-materials ul.additional-files > li > a` (li class = file kind, e.g. `pdf`; label inside `span` ends with ` (mime/type)`) | `<li class="pdf">\n <a href="/sites/default/files/2025-10/ENISA%20Threat%20Landscape%202025%20Booklet.pdf" target="_blank"><span>ENISA Threat Landscape 2025 Booklet.pdf (application/pdf)</span></a>\n</li>` |
| Metadata list | `ul.publication-metadata-detail > li` : label = `:scope > span.label-detail`, values = `:scope > span.text` (one per value) | `<li><span class="label-detail">Publication type</span><span class="text">ENISA Reports</span></li>` |
| Topics (inside metadata) | `li.related-topics > ul > li > a` | `<li class="related-topics">\n <span class="label-detail">Topics</span>\n <ul>\n <li>\n <a href="/topics/cybersecurity-of-critical-sectors">\n Cybersecurity of Critical Sectors\n </a>` |
| Audience | first metadata `li` (label `Content written for`), one `span.text > a` per audience | `<span class="text">\n <a href="https://www.enisa.europa.eu/audience/private-sector">Private Sector</a>\n</span>` |
| Keywords (legacy pages only) | `p.key-search a.key` | `<a href="https://www.enisa.europa.eu/search?keys=SMEs" title="Search by this key"  class="key">SMEs</a>` |
| Headings that exist | `h2.publication-detail` ("Publication details"), `.additional-materials > h2` ("Additional materials"), plus any h3 inside the body field | `<h2 class="publication-detail">Publication details</h2>` |
| Share widget (EXCLUDE) | `.shareLinks` | `<span class="a2a_kit a2a_kit_size_24 addtoany_list" data-a2a-url="...">` |
| Back link (EXCLUDE) | `p.btn-back a` | `<p class="btn-back"><a href="https://www.enisa.europa.eu/publications">Back to all publications</a></p>` |

The metadata labels seen in all 3 publication fixtures, in order: `Content written for`, `Publication type`, `Topics`, `Language`.

### 4.3 Topic node (`body.page-node-type-topics`)

Scope: `#block-enisaweb-content > div.node-topic-content`.

| What | Selector | Real excerpt |
|---|---|---|
| Summary sentence | `.tax-description .quote-wrapper p` | `<div class="quote-wrapper">\n <p>NIS 2 strengthens cybersecurity across the EU by setting higher standards for essential services.</p>` |
| Body | `.tax-content > .field--name-body` | `<div class="clearfix text-formatted field field--name-body field--type-text-with-summary field--label-hidden field__item"><p>On 16 January 2023, the Directive (EU) 2022/2555 (known as NIS2) entered into force ...</p>\n<ul>\n<li>creating the necessary cyber crisis management structure (CyCLONe)</li>` |
| Header media | `.tax-video` : either `article.media img` (cover) or `iframe[src^="https://videos.enisa.europa.eu/"]` | `<iframe title="NIS2 - All you need to know" width="560" height="315" src="https://videos.enisa.europa.eu/videos/embed/d8a12055-..." ...>` |
| In-body heading (rare) | `.field--name-body h3` | `<h3>Download All Materials at Once</h3>` |
| Image cards in body | `.field--name-body ul.card-links > li` (each has `article.media` + a `p` caption) | `<ul class="card-links">\n<li>\n<article class="media media--type-image media--view-mode-default">` |
| Call-out | `.field--name-body blockquote` | `<blockquote><p><strong>NIS2 all you need to know - ENISA information campaign</strong><br><br>For detailed information ...` |
| Parent term | `.sidebar-first p.btn-back.back-to-tax a` (href is `/taxonomy/term/<tid>`, which 301s to the alias) | `<p class="btn-back back-to-tax"><a href="https://www.enisa.europa.eu/taxonomy/term/1286">Back to main topic</a></p>` |
| Sidebar subtopics | `#block-enisaweb-topictaxonomymenublock ul.submenu > li > a` (hrefs contain a double slash `eu//topics`) | `<a href="https://www.enisa.europa.eu//topics/state-of-cybersecurity-in-the-eu/cybersecurity-policies" hreflang="en">Cybersecurity policies</a>` |
| Sidebar sibling pages | `ul.more-content > li > a` | `<li><a href="/topics/state-of-cybersecurity-in-the-eu/cybersecurity-policies/policy-observatory" hreflang="en">Policy Observatory</a></li>` |

### 4.4 Topic term (`body.path-taxonomy`)

Scope: `#block-enisaweb-content .taxonomy-term.vocabulary-topics` (id `taxonomy-term-<tid>`).

| What | Selector | Real excerpt |
|---|---|---|
| Wrapper | `div.taxonomy-term.vocabulary-topics` | `<div id="taxonomy-term-525" class="taxonomy-term vocabulary-topics">` |
| Summary sentence | `.quote-wrapper p` | `<p>Certification helps vendors and providers showcase the cybersecurity of their solutions.</p>` |
| Body (DIFFERENT FIELD NAME) | `.tax-content > .field--name-field-body` | `<div class="clearfix text-formatted field field--name-field-body field--type-text-with-summary field--label-hidden field__item"><p>Certification is a tool allowing product vendors ...` |
| Further links | `ul.further-info > li > a` | `<ul class="further-info">\n<li>&nbsp;<a href="https://certification.enisa.europa.eu/browse-topic/becoming-cab_en">How to become auditors for certification</a><br>&nbsp;</li>` |
| Main wrapper class differs | `main > div.main.container.container-taxonomy` | `<div class="main container container-taxonomy">` |

A body selector that works for both topic templates and for news and publications: `#block-enisaweb-content :is(.field--name-body, .field--name-field-body)`.

### 4.5 News (`body.page-node-type-news`)

Scope: `#block-enisaweb-content > article.node-news-content`.

| What | Selector | Real excerpt |
|---|---|---|
| Type and date | `p.events-metadata span.type`, `p.events-metadata span.date` | `<span class="type">Press Release</span> \n<span class="date">Jun 26,2025</span>` |
| Lead | `.quote-wrapper` (use `textContent`, see pitfall 8.4) | `<div class="quote-wrapper">\n <p><p>The EU Agency for Cybersecurity (ENISA) publishes a technical guideline ...</p>\n</p>` |
| Body | `.news-content .body > .field--name-body` | `<div class="body">\n<div class="clearfix text-formatted field field--name-body ...` |
| Pseudo-heading inside body | `p > strong` as the only child (no real heading element) | `<p><strong>Linking NIS2 security measures to the European Cybersecurity Skills Framework&nbsp;</strong></p>` |
| Further links | `ul.further-info > li > a` | `<li><a href="/publications/nis2-technical-implementation-guidance" data-entity-type="node" data-entity-uuid="76ded351-..." data-entity-substitution="canonical" title="NIS2 Technical Implementation Guidance">Implementation Guidance (and excel file ...)</a></li>` |
| Right column (metadata, EXCLUDE from body) | `.news-metadata` : `.contact h2`, `.related-topics h2 + ul.item-list > li > a`, `.audience span a` | `<div class="related-topics">\n <h2>Related topics</h2>\n <ul class="item-list">` |

### 4.6 Listing (`body.path-publications`), for rejection tests and link discovery only

| What | Selector | Real excerpt |
|---|---|---|
| Featured cards | `.item-card.enisa-card` (title `h3 a`, PDF `span.download a`) | `<span class="download"><a href="/sites/default/files/2026-05/ENISA%20NIS360%202026.pdf " title='Download file: ENISA NIS360 '>Download</a></span>` |
| List rows | `.publications-list .publications-item` (title `.publication-content h3 a`, date `time[datetime]`, teaser `.content`) | `<h3><a href="/publications/enisa-secure-by-design-and-default-playbook " aria-label=" ENISA Secure by Design and Default Playbook ">ENISA Secure by Design and Default Playbook </a></h3>` |
| Anchor id | `h2#contentList` | `<h2  id="contentList">All publications</h2>` |
| Facets | `.block-facets li.facet-item a` (`data-drupal-facet-item-value`, `data-drupal-facet-item-count`) | `<a href="/publications?f%5B0%5D=type%3A515" rel="nofollow" data-drupal-facet-item-id="type-515" ... data-drupal-facet-item-count="539" ...>` |
| Pager | `nav.pager ul.pagination > li.page-item a.page-link` (relative hrefs `?page=N`) | `<a href="?page=1" title="Go to page 2" class="page-link">` |

## 5. Deriving "articles", numbering, paragraphs, points

Not applicable. There is no numbering of any kind in the DOM (no article numbers, no numbered paragraphs, no lettered points, no `ol` at all in any fixture's content block). What the adapter can legitimately derive:

- **Blocks**: iterate `bodyField.children` in order. Observed child tags across all fixtures: `p`, `ul`, `ul.card-links`, `ul.further-info`, `h3`, `blockquote`. Never `ol`, never `table`, never `h2`, never `h4` inside a body field in these fixtures (they may exist elsewhere: handle generically, but do not assume).
- **Sections**: if `h2`/`h3` exist inside the body field, group following siblings under them. In the fixtures only `h3` occurs (SME guide: 2, both with empty sections; NIS2 campaign: 1).
- **List items**: `ul > li` text. Items in `ul.card-links` are image cards whose text is a `p` caption ("Topic 1: What You Need to Know").
- References to legal acts appear only as inline prose ("Directive (EU) 2022/2555", "Commission Implementing Regulation (EU) 2024/2690"). There is no link to EUR-Lex in any fixture.

## 6. Native anchor ids

There are **no content-level ids**. Inside `#block-enisaweb-content` the only ids are `block-enisaweb-addtoanysharebuttons` (share widget, publications and news) and `taxonomy-term-<tid>` (term pages). Page-level ids that do exist and are stable: `#main-content` (empty `a`), `#block-enisaweb-page-title`, `#block-enisaweb-breadcrumbs`, `#block-enisaweb-content`, `#contentList` (listing only), `#blocktabs-related_content-1|2|3` or `#blocktabs-related_content_taxonomy-1|2|3` (related tabs). Headings have no ids, so deep links to a section are impossible natively: the extension must generate its own anchors.

## 7. Language and PDF detection

Language of the PAGE: `document.documentElement.lang` = `en` on every fixture. No translations of the HTML exist.

Language of the PDFs: `li.lang span.text a`. Text content is the upper-case EU language code (`EN`, `FR`, `GA`, ...), href is the file. Single-language publications still have the `li.lang` row with one `EN` link, and that link equals the primary download.

PDF link detection, in priority order, all scoped to the publication `article`:

1. `p.btn-download-file a` : the primary document (always exactly 1 in the fixtures).
2. `li.lang span.text a` : per-language versions (1 to 24).
3. `.additional-materials ul.additional-files > li > a` : companion files, kind in the `li` class.
4. Any other `a[href]` in `.field--name-body` / `.field--name-field-description` whose pathname contains `/sites/default/files/` : editor-inserted files. These may be non-PDF (`.xlsx` in the NIS2 guidance fixture, `.zip` in the campaign topic fixture) and may be absolute URLs.

Rules: test the extension on the URL pathname after `trim()` and after decoding (`%20` is common in file names); dedupe by resolved absolute URL (the primary PDF appears 3 times: cover link, Download button, language link). File path generations: `/sites/default/files/YYYY-MM/<name>` (2024 onward), `/sites/default/files/publications/<name>` and `/sites/default/files/all_files/<name>` (migrated legacy content). All PDF links have `target="_blank"` and no `type` attribute: do not rely on `type="application/pdf"`.

## 8. Pitfalls

1. **`.field--name-body` matches 10 elements per page**, 9 of them in the mega menu and the footer (custom blocks like `#block-enisaweb-topics`, `#block-enisaweb-copyrightfooter`). Always prefix with `#block-enisaweb-content`. Scoped, it matches exactly 0 or 1.
2. **`.node__content` never matches.** The template emits `<div class="row"  class="node__content">` (duplicate attribute): HTML parsers keep the first, so the class list is just `row`.
3. **`article` is not a document marker.** Media images render as `article.media` (9 inside the campaign topic body, 10 inside the listing, 1 cover on the NIS2 topic). Use `#block-enisaweb-content > article` for publications and news; topic pages have no top-level article at all.
4. **Invalid nested `<p><p>` in the news lead** (`.quote-wrapper`). After parsing there are 3 `p` elements, 2 of them empty. Read `.quote-wrapper` `textContent` or filter empty paragraphs. Topic pages do not have this bug (1 `p`).
5. **Trailing spaces in `href` attributes on the listing** (26 anchors, e.g. `"/publications/nis-investments-2025 "`). `a.href` normalises it, `getAttribute('href')` does not: always `trim()`. Also double slashes in sidebar hrefs (`https://www.enisa.europa.eu//topics/...`) and one relative legacy link without a leading slash (`href="enisa-report-cybersecurity-for-smes"` in the SME fixture, resolves against `/publications/`). Resolve with `new URL(href.trim(), document.baseURI)`.
6. **Cookie banner is injected client-side** by the EU Webtools Cookie Consent Kit (`<script type="application/json">{"utility":"cck","url":"/about-enisa/cookies"}</script>` + `https://webtools.europa.eu/load.js`). Not in the curl HTML. In the rendered DOM it is the FIRST child of `body`: `div#cookie-consent-banner.wt-cck--banner` containing links `a[href="#accept"]` and `a[href="#refuse"]` and an inline `<style class="wt-noconflict">`. Webtools also appends `div.analytics.wt.wt-analytics`. None of this is inside `#block-enisaweb-content`, so container scoping is enough.
7. **AddToAny rewrites the share widget at runtime**: the empty `<a class="a2a_button_facebook"></a>` become `<a ... href="/#facebook" rel="nofollow noopener">` with SVG spans, inside the publication/news article. Exclude `.shareLinks` (or `.a2a_kit`) before collecting links or text. A `div#addtoany` and `div#drupal-live-announce` are appended to `body`.
8. **Related-content tabs**: jQuery UI tabs add `ui-tabs` classes and set `style="display: none;"` + `aria-hidden="true"` on panels 2 and 3 at runtime. All 3 panels are in the server HTML. They contain h3 headings, `time` elements and (on the listing) PDF links: another reason to scope to `#block-enisaweb-content`. `html` gains class `js` at runtime; the body class string has triple spaces in the raw HTML (`"path-node page-node-type-publications   d-flex ..."`), so use `classList`, not string equality.
9. **Dates are inconsistent**: publication page `June 26, 2025` (plain text, no `time` element); news page `Jun 26,2025` (no space after the comma); teaser cards `<time datetime="2025-06-25T17:53:59+03:00">25 June, 2025</time>`. The listing `datetime` for the NIS2 guidance is 2025-06-25 while the landing page says June 26, 2025: they are different fields (created vs publication date).
10. **Breadcrumb last item is Title Cased**, and `meta[name=description]` is generic: the only trustworthy title is the h1, the only abstract is `.field--name-field-description` (publications) or `.quote-wrapper` (topics, news).
11. **Empty residue from the migration**: the SME guide body has `<h3>Translations</h3>` and `<h3>Video Trailer&nbsp;</h3>` with nothing under them and a trailing `<p>&nbsp;</p>`; cover `alt=""`. Drop empty sections and whitespace-only paragraphs (`&nbsp;` is U+00A0, so trim with a regex that covers it).
12. **Optional blocks**: `.field--name-body` is absent on the threat landscape publication; `.additional-materials` is absent on the other two; `p.key-search` exists only on the legacy page; topic pages may have an iframe or an image or (not seen) nothing in `.tax-video`; the related tab list has 1, 2 or 3 tabs.
13. `ckeditor_accordion` frontend JS is loaded on every page (`/modules/contrib/ckeditor_accordion/js/accordion.frontend.min.js`), so some body fields elsewhere on the site probably contain `dl.ckeditor-accordion` blocks. NONE of the fixtures contains one: this markup is unverified, treat it generically (dt = heading, dd = content) only after capturing a real example.
14. No tables, no footnotes, no amendment markers anywhere in the fixtures.
15. No client-side rendering timing issue for content: `document_idle` is fine. Only the items in 6 to 8 arrive late.

## 9. Ground-truth counts per fixture (assert these in unit tests)

For EVERY fixture: **articles = 0, recitals = 0, chapters = 0, titles = 0, sections (legal) = 0, annexes = 0**, `ol` in content block = 0, `table` in content block = 0, `html[lang]` = `en`.

"In content" means inside `#block-enisaweb-content`. "Body field" means `#block-enisaweb-content :is(.field--name-body, .field--name-field-body)`.

### 9.1 publication-nis2-technical-implementation-guidance.html (53 970 bytes)

| Assertion | Value |
|---|---|
| body classes include | `path-node`, `page-node-type-publications` |
| h1 text | `NIS2 Technical Implementation Guidance` |
| document.title | `NIS2 Technical Implementation Guidance \| ENISA` |
| canonical | `https://www.enisa.europa.eu/publications/nis2-technical-implementation-guidance` |
| shortlink | `https://www.enisa.europa.eu/node/19130` |
| breadcrumb items | 3 (`Home`, `Publications`, `NIS2 Technical Implementation Guidance`) |
| publication date text | `June 26, 2025` |
| abstract paragraphs (`:scope > p`) | 1, text length 504, starts `This report provides technical guidance to support the implementation of the NIS` |
| body field children | 2 (`p`, `p`), text length 86, first p text `Additional materials`, 1 link |
| primary PDF href | `/sites/default/files/2025-06/ENISA_Technical_implementation_guidance_on_cybersecurity_risk_management_measures_version_1.0.pdf` |
| PDF anchors in article / distinct hrefs | 3 / 1 |
| PDF anchors in whole document | 3 |
| non-PDF file links in article | 1 (`https://www.enisa.europa.eu/sites/default/files/2025-09/ENISA_Technical_Implementation_Guidance_Mapping_table_version_1.2.xlsx`) |
| language links | 1 (`EN`) |
| additional files (`ul.additional-files > li`) | 0 |
| keywords (`p.key-search a.key`) | 0 |
| metadata `li` count and labels | 4: `Content written for` [Private Sector], `Publication type` [ENISA Reports], `Topics` [Cybersecurity of Critical Sectors], `Language` [EN] |
| headings in content | 1: `h2.publication-detail` "Publication details" |
| in content: p / ul / li / img / a[href] | 6 / 2 / 5 / 1 / 7 |
| `.field--name-body` in whole document / scoped | 10 / 1 |
| `.node__content` matches | 0 |
| related section | `div.related-content-section`, inside `main`; tabs 3 (Publications, Events, News); cards 4 + 4 + 4 |

### 9.2 publication-enisa-threat-landscape-2025.html (53 003 bytes)

| Assertion | Value |
|---|---|
| h1 text | `ENISA Threat Landscape 2025` |
| canonical / shortlink | `https://www.enisa.europa.eu/publications/enisa-threat-landscape-2025` / `.../node/19313` |
| publication date text | `October 1, 2025` |
| abstract paragraphs | 2 (second is a revision notice starting with `<strong>Revision Notice`), text length 458 |
| body field present | no (0 matches scoped) |
| primary PDF href | `/sites/default/files/2026-01/ENISA%20Threat%20Landscape%202025_v1.2.pdf` |
| PDF anchors in article / distinct hrefs | 4 / 2 |
| additional files | 1: li class `pdf`, href `/sites/default/files/2025-10/ENISA%20Threat%20Landscape%202025%20Booklet.pdf`, text `ENISA Threat Landscape 2025 Booklet.pdf (application/pdf)` |
| language links | 1 (`EN`) |
| metadata | 4 items; `Content written for` has 2 values [National / EU authorities, Private Sector]; Topics [Cyber Threats] |
| headings in content | 2: `h2` "Additional materials", `h2.publication-detail` "Publication details" |
| in content: p / ul / li / a[href] | 5 / 3 / 6 / 8 |
| cover img alt | `ENISA Threat Lansdscape 2025 cover` (typo is in the source) |

### 9.3 publication-cybersecurity-guide-for-smes-multilingual.html (59 532 bytes)

| Assertion | Value |
|---|---|
| h1 text | `Cybersecurity guide for SMEs - 12 steps to securing your business` |
| canonical / shortlink | `https://www.enisa.europa.eu/publications/cybersecurity-guide-for-smes` / `.../node/10560` |
| last breadcrumb item (Title Cased, differs from h1) | `Cybersecurity Guide For SMEs - 12 Steps To Securing Your Business` |
| publication date text | `June 28, 2021` |
| abstract paragraphs | 1, text length 603 |
| body field children | 4 (`p`, `h3`, `h3`, `p`), text length 156, 1 link (relative href `enisa-report-cybersecurity-for-smes`) |
| h3 in body | 2: `Translations`, `Video Trailer` (both followed by no content; the last `p` is `&nbsp;` only) |
| primary PDF href | `/sites/default/files/publications/ENISA%20Cybersecurity%20guide%20for%20SMEs-online-single_page.pdf` |
| language links | 24, in order: BG CS DA DE EL EN ES ET FI FR GA HR HU IT LT LV MT NL PL PT RO SK SL SV |
| first / last language href | `.../all_files/ENISA%20Cybersecurity%20guide%20for%20SMEs_BG.pdf` / `.../all_files/ENISA%20Cybersecurity%20guide%20for%20SMEs_SV.pdf` |
| PDF anchors in article / distinct hrefs | 26 / 24 |
| additional files | 0 |
| keywords | 1 (`SMEs`) |
| cover img alt | empty string |
| headings in content (document order) | `h3` Translations, `h3` Video Trailer, `h2.publication-detail` Publication details |
| in content: p / ul / li / a[href] | 7 / 2 / 5 / 31 |

### 9.4 topic-nis-directive-2.html (47 083 bytes)

| Assertion | Value |
|---|---|
| body classes include | `path-node`, `page-node-type-topics` |
| h1 text | `NIS Directive 2` |
| canonical / shortlink | `https://www.enisa.europa.eu/topics/state-of-cybersecurity-in-the-eu/cybersecurity-policies/nis-directive-2` / `.../node/19012` |
| breadcrumb items | 5 (`Home`, `Topics`, `State of Cybersecurity In The EU`, `Cybersecurity Policies`, `NIS Directive 2`) |
| summary (`.quote-wrapper p`) | 1 p: `NIS 2 strengthens cybersecurity across the EU by setting higher standards for essential services.` |
| body field children | 10: p, ul, p, ul, p, p, ul, p, p, blockquote (6 p, 3 ul, 1 blockquote) |
| body li count | 14 (5 + 5 + 4) |
| body text length / links | 2707 / 1 |
| body first p starts | `On 16 January 2023, the Directive (EU) 2022/2555 (known as NIS2) entered into fo` |
| headings in content | 0 |
| PDF links in content | 0 |
| header media | 1 `img` (cover), 0 iframe |
| back link href | `https://www.enisa.europa.eu/taxonomy/term/1286` |
| sidebar subtopics / sibling pages | 2 / 2 (`NIS Directive 2`, `Policy Observatory`) |
| related section | `section.related-content-section`, OUTSIDE `main`; tabs 2 (Events, News); cards: 0 publications, 1 event, 2 news |

### 9.5 topic-nis2-awareness-campaign.html (50 781 bytes)

| Assertion | Value |
|---|---|
| h1 text | `Network and Information Systems Directive 2 (NIS2)` |
| canonical | `https://www.enisa.europa.eu/topics/awareness-and-cyber-hygiene/raising-awareness-campaigns/network-and-information-systems-directive-2-nis2` (shortlink node/19033) |
| breadcrumb items | 5 |
| summary | `Understanding the NIS2 Directive: Strengthening Cybersecurity Across the EU` |
| body field children | 7: p, p, p, ul.card-links, h3, blockquote, p |
| `ul.card-links > li` / `article.media` in body / img in body | 9 / 9 / 9 |
| first / last card caption | `Topic 1: What You Need to Know` / `Topic 9: Implementing Act` |
| h3 in body | 1: `Download All Materials at Once` |
| file links in body | 1: `/sites/default/files/2024-11/ENISA_NIS2_What%20you%20need%20to%20know.zip` (ZIP, not PDF) |
| PDF links in content | 0 |
| header media | 1 iframe `https://videos.enisa.europa.eu/videos/embed/d8a12055-c314-4ceb-8732-b6f31225f55b`, 0 cover img |
| body text length | 1486 |
| sidebar subtopics / sibling pages | 1 / 6 |
| related section | outside `main`; tabs 1 (News); 3 news cards |

### 9.6 topic-term-certification-and-standards.html (53 898 bytes)

| Assertion | Value |
|---|---|
| body classes include | `path-taxonomy` (and NOT `path-node`) |
| h1 text | `Certification and Standards` (no `span.field--name-title` inside the h1) |
| canonical / shortlink | none / none |
| breadcrumb items | 3 |
| wrapper | `div#taxonomy-term-525.taxonomy-term.vocabulary-topics` |
| `.field--name-body` scoped / `.field--name-field-body` scoped | 0 / 1 |
| summary | `Certification helps vendors and providers showcase the cybersecurity of their solutions.` |
| body field children | 6: p x5, ul.further-info x1 (1 li, 1 link to `https://certification.enisa.europa.eu/browse-topic/becoming-cab_en`) |
| body text length | 3408 |
| headings in content | 0 |
| header media | 1 iframe `https://videos.enisa.europa.eu/videos/embed/ac3c843d-b29e-4ed0-ba5f-8ee48b4be2ec` |
| sidebar sibling pages | 1 (`Standards`); subtopics block absent; back link absent |
| related section | `section.related-content-section`, inside `main`; tabs ids use `blocktabs-related_content_taxonomy-N`; cards 4 + 4 + 4 |

### 9.7 listing-publications.html (78 333 bytes): must be REJECTED as a document

| Assertion | Value |
|---|---|
| body classes include | `path-publications` (no `path-node`) |
| `#block-enisaweb-content` | absent |
| h1 text | `Publications` |
| canonical / shortlink | none / none |
| h2 in main | 4: `Featured publications`, `All publications` (id `contentList`), `By topics`, `By type` |
| featured cards `.item-card.enisa-card` | 3, each with a `.download a` PDF link |
| list rows `.publications-item` | 10, none with a PDF link, all 10 with `time[datetime]` |
| first / last row title | `ENISA Secure by Design and Default Playbook` / `ENISA Technology and Innovation Radar Methodology` |
| first row raw href (note the trailing space) | `"/publications/enisa-secure-by-design-and-default-playbook "` |
| anchors in main whose raw href ends with whitespace | 26 |
| PDF anchors in whole document | 3 |
| facet items | 19 (By topics) + 2 (By type: `ENISA Reports` count 539, `Corporate documents` count 15) |
| pager `li` items / last page href | 12 / `?page=58` |
| `article` elements | 10 (all `article.media` thumbnails) |

### 9.8 news-supporting-nis2-implementation.html (60 802 bytes)

| Assertion | Value |
|---|---|
| body classes include | `path-node`, `page-node-type-news` |
| h1 text | `Supporting NIS2 implementation through actionable guidance` |
| canonical / shortlink | `https://www.enisa.europa.eu/news/supporting-nis2-implementation-through-actionable-guidance` / `.../node/19133` |
| type / date text | `Press Release` / `Jun 26,2025` |
| lead `.quote-wrapper p` elements / non-empty | 3 / 1 |
| body field children | 10: p, blockquote, p, p, ul, p, p, p, p, ul.further-info (7 p, 1 blockquote, 1 ul, 1 ul.further-info) |
| body li count | 21 (13 requirement bullets + 8 further-info links) |
| body links / text length | 10 / 3768 |
| headings in content | 2, both in the metadata column: `h2` Contact, `h2` Related topics |
| related topics | 3 (`Cybersecurity of Critical Sectors`, `Skills development`, `Cybersecurity policies`) |
| audience | 2 (`National / EU authorities`, `Private Sector`) |
| PDF links in content | 0 |
| `article` elements in document | 2 (the news article + 1 `article.media` image) |

## 10. How these counts were produced

jsdom 29.1.1 over the saved files, scripts kept in the session scratchpad (`scout-enisa/truth.mjs`, `extra.mjs`, `diffrender.mjs`). "PDF anchor" means `a[href]` whose trimmed href matches `/\.pdf(\?|#|$)/i`. Text lengths are `textContent` with whitespace runs collapsed to one space and trimmed.
