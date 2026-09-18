# EUR-Lex (eur-lex.europa.eu): DOM ground truth for the ZeRegLens site adapter

Scouted on 2026-09-18 from real pages. Everything below was observed in the fixtures of this
directory (or, where stated, in a page fetched to the scratchpad and not kept). Counts were
computed programmatically with jsdom (`querySelectorAll`), never estimated. Machine-readable
ground truth: `expected-counts.json`. Fixture list: `manifest.json`.

Typography note: this file never contains the U+2014 character. Where the real markup contains
it (consolidated reference line, dash list labels) it is written as `[U+2014]` or `\u2014`.

---------------------------------------------------------------------------------------------

## 0. TL;DR for the adapter author

1. EUR-Lex serves real HTML legal text (not just PDF landing pages). The text is
   SERVER-RENDERED: it is in the raw HTML response, inline in the page, no iframe, no XHR.
2. There are FOUR markup generations. Detect the format first, then parse:
   - **A. OJ CONVEX** (almost everything, 2004 to today, including GDPR 2016, MiFID II 2014,
     EMD2 2009: EUR-Lex re-converted them in 2023-2025). Classes prefixed `oj-`, wrapper
     `div.eli-container`, ELI ids `art_1`, `rct_1`, `cpt_I`, `anx_I`.
   - **B. Consolidated** (CELEX starting with `0`). Totally different classes
     (`p.title-article-norm`, `div.norm`, `span.no-parag`, `div.grid-container.grid-list`),
     amendment markers, no recitals. It still has `div.eli-container` and `art_N` ids.
   - **C. Legacy OJ** (old acts never re-converted, e.g. Directive 98/26/EC). Same class names
     as A but WITHOUT the `oj-` prefix (`p.ti-art`, `p.normal`), NO `eli-container`, NO ids on
     articles or recitals, flat sibling structure.
   - **D. Multilingual display** (`/legal-content/EN-FR/TXT/...`). Flattened into
     `table#multilingualText`, plain text cells, zero structure. Do not try to parse structure
     in v1.
3. The same legal text appears inside two different page shells:
   - **Full page** (`/legal-content/EN/TXT/?uri=...`, `/ALL/`, and every `/eli/...` URL):
     site chrome, rich `<head>` metadata, text inside `#document1`.
   - **Standalone view** (`/legal-content/EN/TXT/HTML/?uri=...`): no chrome, almost no
     metadata, text directly under `<body>` in the raw HTML, then MOVED by page JS into
     `#docHtml` at jQuery ready time.
4. Never anchor on `#docHtml` or `#document1` alone. Anchor on `div.eli-container` (formats A
   and B), fall back for format C. Scope every query to the content root.
5. Count articles with `div.eli-subdivision[id^="art_"]` that have no `art_` ancestor. Do NOT
   count `p.oj-ti-art`: amending acts quote whole articles that reuse the same classes.
6. `html[lang]`, `meta[name="WT.z_usr_lan"]` and `link[rel=canonical]` describe the UI
   language, not the document language. Use `p.oj-hd-lg`, `#PP1Contents > div[lang]`,
   `p.reference` or the URL.

---------------------------------------------------------------------------------------------

## 1. Fetching facts

- `curl` gets `HTTP 202`, `Content-Length: 0`, header `x-amzn-waf-action: challenge`
  (AWS WAF via CloudFront). All fixtures were therefore fetched with headless Chrome
  (playwright-core driving the local Chrome). In a real browser the navigation chain is:
  `202 (challenge)` then automatic reload then `200` on the SAME URL. A content script can
  briefly run on the challenge interstitial: it has no `.eli-container`, no `#document1`;
  `parseDocument` must return "not a document" there and the adapter should retry after the
  reload.
- Server-rendered check: the raw 200 response body was captured inside Chrome before page JS
  ran (`emd2-32009l0110-en-standalone-raw-server-html.html`). It already contains all 24
  articles, all ids and classes. For the full page (ELI URL of DORA) the raw body contained
  64 `p.oj-ti-art` and `#document1`, same as the rendered DOM. JS only adds chrome:
  `#cookie-consent-banner`, `#globan`, analytics, the TOC.
- No iframe anywhere (`page.frames()` = main frame only).

---------------------------------------------------------------------------------------------

## 2. URL patterns

All on host `eur-lex.europa.eu`. Query parameter `uri` may be percent-encoded
(`CELEX%3A32022R2554`) and the scheme word may be lower case (`celex:`). Extra params are
common and harmless: `qid=`, `from=EN`, `toc=`, `print=true`.

| URL shape | What it is | Parse? |
|---|---|---|
| `/legal-content/{LG}/TXT/?uri=CELEX:{celex}` | Full page, "Text" tab | yes |
| `/legal-content/{LG}/ALL/?uri=CELEX:{celex}` | Full page, "Document information" tab. ALSO embeds the full text in `#document1` (verified on 32014L0065: panels PP_Dates, PP_Misc, PP_Proc, PP_Linked, PP_Class, PP2, PP3, PP4 Text) | yes |
| `/legal-content/{LG}/TXT/HTML/?uri=CELEX:{celex}` | Standalone HTML view | yes |
| `/legal-content/{LG}/AUTO/?uri=CELEX:{celex}` | Used by internal links (consolidated versions nav, cross references). Resolves to the best available format. Landing not verified | yes if DOM check passes |
| `/eli/{type}/{year}/{number}/oj` | ELI of the OJ version. NO redirect: the URL stays as is and serves the full page (HTTP 200, same DOM as `/legal-content/EN/TXT/`). UI and text language = browser/session default (EN in our run) | yes |
| `/eli/{type}/{year}/{number}/oj/{lng3}` | Same with ISO 639-3 language (`eng`, `fra`, `deu`). Verified `/eli/reg/2022/2554/oj/fra`: no redirect, text in FRENCH (`p.oj-hd-lg` = FR, "Article premier") inside an ENGLISH UI (`html lang="en"`, `WT.z_usr_lan=en`, canonical still `/oj/eng`) | yes |
| `/eli/{type}/{year}/{number}/{yyyy-mm-dd}[/{lng3}]` | ELI of a consolidated version (seen as canonical: `/eli/dir/2014/65/2026-06-06/eng`, `/eli/reg/2016/679/2016-05-04/eng`). Not fetched directly | yes if DOM check passes |
| `/eli/.../oj/{lng3}/pdf` | PDF (seen in `link[rel=alternate][type="application/pdf"]`) | no (PDF) |
| `/legal-content/{LG}/TXT/PDF/?uri=CELEX:{celex}` | PDF | no (PDF) |
| `/legal-content/{LG1}-{LG2}[-{LG3}]/TXT/?uri=CELEX:{celex}` | Multilingual display (2 or 3 languages side by side) | detect, degrade |
| `/legal-content/{LG}/TXT/?uri=OJ:L:2022:333:TOC` | Table of contents of an OJ issue (listing) | no |
| `/legal-content/{LG}/HIS/`, `/NIM/`, `/LSU/` `?uri=CELEX:...` | Procedure, national transposition, summary tabs | no |
| `/homepage.html`, `/search.html?...`, `/oj/direct-access.html`, `/browse/...`, `/collection/...`, `/content/...`, `/download-notice.html`, `/error/...`, `/protected/...` | Site pages, listings | no |

ELI `{type}` values seen: `reg`, `dir`, `reg_del` (delegated regulation 2024/1774). Expect also
`dec`, `reg_impl`, `dir_del`, `dir_impl`, `dec_del`, `dec_impl` (not observed in fixtures).

Suggested `matches(url)`: host equals `eur-lex.europa.eu` AND path matches
`^/legal-content/[A-Z]{2}(-[A-Z]{2}){0,2}/(TXT|ALL|AUTO)(/HTML)?/?$` OR `^/eli/`.
Then confirm on the DOM (URL alone cannot tell a text page from a "no HTML available" page):

```
isDocument = !!root.querySelector('div.eli-container, p.oj-doc-ti, p.doc-ti, p.title-doc-first')
isMultilingual = !!document.querySelector('table#multilingualText')
```

Listing/home/search pages have none of these. Pages whose `uri` is `OJ:...:TOC` are listings.

### CELEX, document type, language from the URL

- CELEX: `new URL(u).searchParams.get('uri')` then strip `/^celex:/i`. Regex for a CELEX:
  `^([0-9CE])(\d{4})([A-Z]{1,2})(\d{4})(R\(\d{2}\))?(?:-(\d{8}))?$`
  group 1 = sector (`3` legislation, `0` consolidated), group 3 = type letter
  (`R` regulation incl. delegated and implementing, `L` directive, `D` decision,
  `H` recommendation), group 6 = consolidation date. Examples seen: `32022R2554`,
  `32022L2555`, `32016R0679`, `02014L0065-20260606`, `02016R0679-20160504`, `32024R1774`,
  corrigenda `32014L0065R(01)`.
- ELI URLs carry no CELEX: type from the path (`reg`, `dir`, `reg_del`), year, number. CELEX
  must then come from the DOM (section 3), or be rebuilt: `3` + year + letter + number padded
  to 4 digits (`/eli/reg/2022/2554/oj` gives `32022R2554`; `reg_del` also maps to `R`).
- Language: path segment 2 of `/legal-content/{LG}/...` (2 letters, upper case) or the last ELI
  segment (3 letters: eng, fra, deu, ...). If the ELI has no language segment the server
  picks one, so read the DOM.

---------------------------------------------------------------------------------------------

## 3. Page shells and the main content container

### 3.1 Full page (`dora-32022r2554-en-full-page.html`, `gdpr-02016r0679-20160504-en-consolidated-full-page.html`)

Ancestor chain of Article 1 (identical for OJ and consolidated documents):

```
body > div.Wrapper.clearfix > div > div.left-right-padding > div#MainContent
 > div.row.row-offcanvas > div#documentView.col-md-9 > div.EurlexContent
 > div.panel-group[role=tablist] > div.panel.panel-default.PagePanel
 > div#PP4Contents.panel-collapse.collapse.in[role=tabpanel] > div#text.panel-body
 > div#textTabContent > div#document1.tabContent > div.tabContent > div[lang=""]
 > div.eli-container > div#enc_1.eli-subdivision > div#cpt_I > div#art_1.eli-subdivision
```

- Content root selector: `#document1` (fallback `#textTabContent`, `#text`). Inline, no iframe.
  The innermost wrapper `div[lang=""]` has an EMPTY lang attribute: useless.
- After the text: `a.linkToTop` ("Top"), still inside `#document1 > .tabContent`.
- Panels: `#PP1Contents` (title block, no heading), `#PP2` Languages and formats,
  `#PP3` Multilingual display (a POST form `form[name=multilingualForm]`), `#PP4` Text.
- Left sidebar: `#tocSidebar` with button `#tocBtn`. The TOC is generated ONLY ON CLICK
  (`generateTOC(false, ...)`), so it is absent from the initial DOM.
  `#consLegVersions nav.consLegNav a[data-celex]` lists the consolidated versions
  (`data-celex="02022R2554-20221227"`, href `/legal-content/EN/AUTO/?uri=CELEX:...`), plus
  `a#legalActLink.active` ("Legal act").
- Title block:

```html
<div id="PP1Contents"><div class="" lang="EN">
  <div id="translatedTitle" class="hidden">...</div>
  <p id="englishTitle" class="hidden">Regulation (EU) 2022/2554 of the European Parliament ...</p>
  <p id="title" class="title-bold">Regulation (EU) 2022/2554 of the European Parliament ...</p>
  <p id="originalTitle" class="hidden">...</p>
  <p>PE/41/2022/INIT</p>
  <p><em>OJ L 333, 27.12.2022, pp. 1-79 (BG, ES, CS, ...)</em></p>   <!-- the real page uses an en dash (U+2013) in "1-79" -->
  <p class="forceIndicator"><span><img class="forceIndicatorBullet" ...></span>In force</p>
  <p>ELI: <a class="underlineLink" href="http://data.europa.eu/eli/reg/2022/2554/oj">...</a></p>
```

  On a consolidated page `p#title` starts with "Consolidated text: " and the block also holds
  `div.consLegLinks > a[data-celex="32016R0679"]` ("Access initial legal act") and
  `#activeConsLeg` (date `04/05/2016`).
- `<head>` metadata (full page only):

| What | Selector | DORA value | Consolidated GDPR value |
|---|---|---|---|
| CELEX | `meta[name="WT.z_docID"]` @content | `32022R2554` | `02016R0679-20160504` |
| Type letter | `meta[name="WT.z_docType"]` | `R` (NIS2, MiFID II: `L`) | `R` |
| Sector | `meta[name="WT.z_docSector"]` | `3` | `0` |
| Title | `meta[name="WT.z_docTitle"]` | title in the DOCUMENT language | same |
| CELEX (RDFa) | `meta[property="eli:id_local"]` @content | `32022R2554` | `02016R0679-20160504` |
| Resource type | `meta[property="eli:type_document"]` @resource | `.../resource-type/REG` | `.../resource-type/CONS_TEXT` |
| Dates | `meta[property="eli:date_document"]`, `eli:date_publication`, `eli:first_date_entry_in_force` | `2022-12-14`, `2022-12-27`, `2023-01-16` | |
| In force | `meta[property="eli:in_force"]` @resource | `...#InForce-inForce` | |
| Canonical | `link[rel=canonical]` | `https://eur-lex.europa.eu/eli/reg/2022/2554/oj/eng` | `.../eli/reg/2016/679/2016-05-04/eng` |
| PDF | `link[rel=alternate][type="application/pdf"]` | `.../eli/reg/2022/2554/oj/eng/pdf` | `.../2016-05-04/eng/pdf` |
| UI language | `html[lang]`, `meta[name="WT.z_usr_lan"]` | `en` | `en` |

  The head holds about 640 RDFa `<meta>` tags (one `eli:title` per language, etc.). Always
  filter by `property` AND, for titles, by the `about` URL ending in the 3-letter language.
- `<title>`: `Regulation - 2022/2554 - EN - DORA - EUR-Lex`; consolidated:
  `EUR-Lex - 02016R0679-20160504 - EN - EUR-Lex`. Note: the French ELI page had title
  `Règlement - 2022/2554 - EN - EUR-Lex`: the `EN` in the title is the UI
  language, do not use it as the document language.

### 3.2 Standalone view (`*-standalone.html`)

Raw server HTML (`emd2-...-raw-server-html.html`):

```
body > table (OJ header) , hr.oj-separator , div.eli-container , hr.oj-doc-end , script x13
```

Rendered DOM after `$(document).ready(function(){generateTOC(true,'','Top','false'); ...})`:

```
body > div.Wrapper.clearfix > div.container-fluid > div.row.row-offcanvas
   > div#TOC.col-md-3 > div#TOCSidebarWrapper > div#TOCSidebarSA > div.tocWrapper > nav.toc-sidebar > ul#TOC_docHtml
   > div#docHtml.col-md-9 > (the original body children, MOVED not cloned)
```

Verified with a DOMContentLoaded probe on 32009L0110: at DCL `#docHtml` does not exist and
`body` has 17 children; after load `body` has 1 child, the SAME `#art_1` node is still
connected and now sits inside `#docHtml`. So element references survive, but any code that
walks `body > *` or relies on `#docHtml` is timing dependent.

- Content root: `document.querySelector('#docHtml') ?? document.body`, then look for
  `div.eli-container` inside it. Exclude `#TOC` (its links are `a[href="#art_1"]`,
  `a[href="#rct_12"]`, text like "recital 12", built from the ELI ids by
  `TOC_ELI_SUBDIVISIONS.js`; 190 links in DORA).
- `<html>` has NO `lang` attribute. `<head>` has only: `meta[name="WT.z_usr_lan"]`
  (`EN`/`FR`, upper case here), `link[rel=canonical]`, and
  `<title>L_2022333EN.01000101.xml</title>` (a Formex file name: series `L`, year `2022`,
  OJ issue `333`, language `EN`, first page `0001`). Act-by-act OJ (2024):
  `L_202401774EN.000101.fmx.xml`. Consolidated:
  `Consolidated TEXT: 32014L0065 [U+2014] EN [U+2014] 06.06.2026`.
- NO `WT.z_docID`, NO eli metas, NO PDF links, NO title block. CELEX comes from the URL
  (or `p.reference` for consolidated texts, or rebuild from the canonical ELI).
- First comment in `<html>` tells the converter generation:
  `<!-- CONVEX # converter_version:9.15.0 # generated_on:20231208-0931 # ELI version:0.10 -->`
  (DORA EN, NIS2); `9.16.1 / 20240725 / ELI 0.2` (DORA FR); `9.16.1 / 20241211` (GDPR);
  `9.17.0 / 20250423` (EMD2 2009); `9.17.0 / 20260219`, no ELI version (MiFID II
  consolidated); `6.7 / 20151208`, no ELI version (legacy 98/26/EC).
  The stylesheet also tells the format: `css/oj/oj-convex.css` (A, C) vs
  `css/consleg/clg.css` (B).

### 3.3 Multilingual display (`dora-amending-directive-32022l2556-en-fr-bilingual.html`)

```
div#MainContent > div#MiddleColumn.row.row-offcanvas[role=main] > div.EurlexContent.col-md-12 > div
  > table#multilingualText.table-responsive > tbody > tr > td.multilingual-column[lang="EN"] + td.multilingual-column[lang="FR"]
```

```html
<tr><td lang="EN" class="multilingual-column" style="width:48%; margin-right:1%;">Article&nbsp;1</td>
    <td lang="FR" class="multilingual-column" style="width:48%;">Article premier</td></tr>
```

110 rows, 2 cells per row, ZERO element children inside the cells: every structural class,
id, link and table is gone; nested table cells are joined with ` | `
(`(1) | in the second subparagraph of paragraph 1, point (a) is replaced ...`). One row per
original block (`p` or top-level `table`). No `WT.z_docID`, no eli metas (canonical and PDF
alternate links are present). Recommendation for v1: detect `#multilingualText`, report
"multilingual view, open the single language view" and link to
`/legal-content/{LG1}/TXT/?uri=CELEX:{celex}`. A text heuristic (`/^Article\s+(\d+\w*|premier)$/`
on a cell) finds the 11 article rows in both columns but paragraphs and points are not
recoverable reliably.

---------------------------------------------------------------------------------------------

## 4. Format A: OJ CONVEX (`oj-` classes + ELI ids)

Fixtures: DORA EN/FR, NIS2, GDPR, DORA RTS 2024/1774, EMD2, DORA full page.

### 4.1 Skeleton

```
[content root]
  table                         OJ header (one row)
  hr.oj-separator
  div.eli-container
    div.eli-main-title#tit_1      p.oj-doc-ti x N
    div.eli-subdivision#pbl_1     preamble
      p.oj-normal                   "THE EUROPEAN PARLIAMENT AND THE COUNCIL OF THE EUROPEAN UNION,"
      div.eli-subdivision#cit_1..n  citations ("Having regard to ...")
      p.oj-normal                   "Whereas:"
      div.eli-subdivision#rct_1..n  recitals
      p.oj-normal                   "HAVE ADOPTED THIS REGULATION:"
    div.eli-subdivision#enc_1     enacting terms
      div#cpt_I                     chapter (NO class)
        p.oj-ti-section-1             "CHAPTER I"
        div.eli-title#cpt_I.tit_1 > p.oj-ti-section-2   chapter title
        div#cpt_II.sct_I              section (NO class), same two-part heading
          div.eli-subdivision#art_5     article
    div.eli-subdivision#fnp_1     final part > div.oj-final (closing formula, place/date, div.oj-signatory)
    hr.oj-note
    p.oj-note x N                 footnotes of the main act
  hr.oj-doc-sep                 (only when annexes follow)
  div#L_2022333EN.01014301      one wrapper per annex (id = Formex file name)
    div.eli-container#anx_I
  hr.oj-doc-end
```

Ids contain dots (`cpt_II.sct_I`, `art_1.tit_1`, `001.001`): in CSS use attribute selectors
(`[id="cpt_II.sct_I"]`) or `CSS.escape`, or `document.getElementById`.

### 4.2 Selector table

| Element | Selector (relative to content root) | Real excerpt |
|---|---|---|
| OJ header (classic, until Sept 2023) | `p.oj-hd-date`, `p.oj-hd-lg`, `p.oj-hd-ti`, `p.oj-hd-oj` | `<td><p class="oj-hd-date">27.12.2022</p></td><td><p class="oj-hd-lg">EN</p></td><td><p class="oj-hd-ti">Official Journal of the European Union</p></td><td><p class="oj-hd-oj">L 333/1</p></td>` |
| OJ header (act-by-act, from Oct 2023) | `p.oj-hd-ti`, `p.oj-hd-lg`, `p.oj-hd-coll`, `p.oj-hd-uniq`, `p.oj-hd-date`; NO `p.oj-hd-oj`; two header tables, first has `<img alt="European flag">` | `<p class="oj-hd-lg">EN</p><p class="oj-hd-coll">L series</p>` ... `<p class="oj-hd-uniq">2024/1774</p>` ... `<p class="oj-hd-date">25.6.2024</p>` |
| Document title | `div.eli-main-title > p.oj-doc-ti` (join with space). Part 1 = type + number + author, part 2 = date, part 3 = subject, optional last = "(Text with EEA relevance)" | `<div class="eli-main-title" id="tit_1"><p class="oj-doc-ti" id="d1e40-1-1">REGULATION (EU) 2022/2554 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL</p><p class="oj-doc-ti">of 14 December 2022</p>...` |
| Preamble | `div.eli-subdivision#pbl_1` | see skeleton |
| Citation | `div.eli-subdivision[id^="cit_"]` | `<div class="eli-subdivision" id="cit_4"><p class="oj-normal">Having regard to the opinion of the European Central Bank&nbsp;<a id="ntc1-L_2022333EN.01000101-E0001" href="#ntr1-L_2022333EN.01000101-E0001">(<span class="oj-super oj-note-tag">1</span>)</a>,</p></div>` |
| Recital | `div.eli-subdivision[id^="rct_"]`; number = first `td` text `(12)` (parentheses in EN and FR), text = second `td` (one or more `p.oj-normal`, may hold nested point tables) | `<div class="eli-subdivision" id="rct_1"><table ...><col width="4%"><col width="96%"><tbody><tr><td valign="top"><p class="oj-normal">(1)</p></td><td valign="top"><p class="oj-normal">In the digital age, ...</p></td></tr></tbody></table></div>` |
| Enacting terms | `div.eli-subdivision#enc_1` | |
| Division (part/title/chapter/section) | `div[id]` whose LAST dot segment starts with `prt_`? (not observed), `tis_` (Title), `cpt_` (Chapter), `sct_` (Section). No class on these divs. Nesting is real DOM nesting and is mirrored in the id: `tis_II.cpt_I.sct_3` | `<div id="cpt_II"><p id="d1e2058-1-1" class="oj-ti-section-1"><span class="oj-italic">CHAPTER II</span></p><div class="eli-title" id="cpt_II.tit_1"><p id="L_2022333EN.01000101-d-002" class="oj-ti-section-2"><span class="oj-bold"><span class="oj-italic">ICT risk management</span></span></p></div><div id="cpt_II.sct_I"><p id="d1e2069-1-1" class="oj-ti-section-1"><span class="oj-expanded">Section I</span></p><div class="eli-subdivision" id="art_5">` |
| Division number label | `:scope > p.oj-ti-section-1` ("CHAPTER II", "Section I", "TITLE I", FR "CHAPITRE II") | same class for every level: tell levels apart by the id prefix, not the class |
| Division title | `:scope > div.eli-title > p.oj-ti-section-2`. OPTIONAL: DORA `cpt_II.sct_I`, `cpt_II.sct_II`, `cpt_IX.sct_I` and RTS `tis_II.cpt_I.sct_1`, `sct_2`, `sct_8` have no title | |
| Article | `div.eli-subdivision[id^="art_"]` with `!el.parentElement.closest('[id^="art_"]')` | `<div class="eli-subdivision" id="art_1"><p id="d1e1086-1-1" class="oj-ti-art">Article&nbsp;1</p><div class="eli-title" id="art_1.tit_1"><p class="oj-sti-art">Subject matter</p></div><div id="001.001"><p class="oj-normal">1.&nbsp;&nbsp;&nbsp;In order to achieve ...</p>` |
| Article number | `:scope > p.oj-ti-art` text, NBSP between word and number. Prefer the id: `art_5` gives `5`, `art_16a` gives `16a`. FR text for article 1 is `Article premier` (id still `art_1`) | |
| Article heading | `:scope > div.eli-title > p.oj-sti-art` (id `art_N.tit_1`) | |
| Numbered paragraph | DIRECT child `div` of the article with id `^\d{3}[A-Z]*\.\d{3}$` = article(3 digits).paragraph(3 digits): `005.002` = Article 5(2). No class. Number is ALSO inline at the start of the first `p.oj-normal`: `1.` + 3 NBSP (`/^(\d+[a-z]?)\.\u00a0+/`) | `<div id="005.001"><p class="oj-normal">1.&nbsp;&nbsp;&nbsp;Financial entities shall have in place ...</p></div>` |
| Subparagraphs | further `p.oj-normal` children INSIDE the same paragraph div (DORA 28(3) has 5) | |
| Unnumbered article body | when the article has a single paragraph there is NO paragraph div: `p.oj-normal` and point `table`s are direct children of the article (DORA: 13 such articles, e.g. `art_3` Definitions = 1 `p.oj-normal` + 65 tables; `art_64` = 2 `p.oj-normal`) | |
| Point (a), (1), (i), dash | a 2-column layout `table` (NO class, `col width="4%"` + `col width="96%"`), ONE ROW PER TABLE, one table per point; label = first `td`, body = second `td`; sub-points are nested tables inside the second `td` | `<table width="100%" border="0" cellspacing="0" cellpadding="0"><colgroup><col width="4%"><col width="96%"></colgroup><tbody><tr><td valign="top"><p class="oj-normal">(a)</p></td><td valign="top"><p class="oj-normal">requirements applicable to financial entities in relation to:</p><table ...>(i) ...` |
| Point label shapes | EN: `(a)` `(1)` `(i)` and U+2014 for dash lists; EMD2 definitions use `1.`. FR: `a)` `1)` `i)` (NO opening parenthesis). Quoted amendments: label starts with a quote: EN `'(a)` (U+2018), FR `«a)` | |
| Real data table | `table.oj-table` with `tr.oj-table`, `td.oj-table`, cells `p.oj-tbl-hdr` (header) and `p.oj-tbl-txt`; cells may contain layout point tables | `<table ... class="oj-table"><tbody><tr class="oj-table"><td valign="top" class="oj-table"><p class="oj-tbl-hdr">Sector</p></td>` |
| Footnote call | `a[id^="ntc"]` (href `#ntr...`), text `(` + `span.oj-super.oj-note-tag` + `)` | see Citation row |
| Footnote body | `p.oj-note` after `hr.oj-note`; first child `a[id^="ntr"]` links back; ids `ntr1-L_2022333EN.01000101-E0001` | `<p class="oj-note"><a id="ntr1-..." href="#ntc1-...">(<span class="oj-super">1</span>)</a>&nbsp;&nbsp;OJ C 343, 26.8.2021, p. 1.</p>` |
| Quoted footnote (inside an amending article) | `a.oj-quotation[id^="ntr*"]` inside a `p.oj-note` that lives INSIDE the article body; call `a[id^="ntc*"]` | `<a id="ntr*4-L_2022333EN.01000101-E0043" href="#ntc*4-..." class="oj-quotation">(<span class="oj-super">*4</span>)</a>` |
| Final part | `div.eli-subdivision#fnp_1 > div.oj-final` with `p.oj-normal` ("Done at Strasbourg, ...") and `div.oj-signatory > p.oj-signatory` | |
| Annex | `div.eli-container[id^="anx_"]` (id `anx_I`, `anx_II`), each wrapped in `div[id^="L_"]` preceded by `hr.oj-doc-sep`; SIBLINGS of the main `div.eli-container`, not inside it | `<div id="L_2022333EN.01014301"><div class="eli-container" id="anx_I"><p class="oj-doc-ti" id="d1e32-143-1">ANNEX I</p><p class="oj-doc-ti">SECTORS OF HIGH CRITICALITY</p><table ... class="oj-table">` |
| Annex heading | first `p.oj-doc-ti` = "ANNEX I", second = title. Annex footnotes: own `hr.oj-note` + `p.oj-note` INSIDE the annex container (numbering restarts, ids carry the annex file name) | |
| Inline styling | `span.oj-italic`, `span.oj-bold`, `span.oj-expanded`, `span.oj-super` | |
| Cross-reference link | `a[href*="/legal-content/"][href*="/AUTO/?uri="]`, mostly in footnotes | `<a href="./../../../../legal-content/EN/AUTO/?uri=OJ:L:2022:333:TOC">OJ L 333, 27.12.2022, p. 1</a>` |

Main `div.eli-container` = `root.querySelector('div.eli-container:not([id])')` (annex
containers carry an id). NIS2 has 4 `div.eli-container` in total (1 main + 3 annexes).

### 4.3 Native anchors usable in URLs

`#tit_1`, `#pbl_1`, `#cit_N`, `#rct_N`, `#enc_1`, `#cpt_II`, `#cpt_II.sct_I`, `#tis_II.cpt_I.sct_3`,
`#art_N`, `#art_N.tit_1`, `#NNN.PPP` (paragraph), `#fnp_1`, `#anx_I`, `#ntrN-...` (footnote).
They work on the full page, the ELI URL and the standalone view
(`https://eur-lex.europa.eu/eli/reg/2022/2554/oj#art_5`). Other ids (`d1e1086-1-1`,
`L_2022333EN.01000101-d-002`) are converter generated and differ per language version: do not
persist them. Points have NO id.

### 4.4 EN vs FR (same ids, same classes, same counts)

| | EN | FR |
|---|---|---|
| `#art_1 > p.oj-ti-art` | `Article 1` | `Article premier` |
| chapter label | `CHAPTER II` | `CHAPITRE II` |
| section label | `Section I` | `Section I` |
| point labels | `(a)` `(1)` `(i)` | `a)` `1)` `i)` |
| recital labels | `(1)` | `(1)` |
| preamble markers | `Whereas:` / `HAVE ADOPTED THIS REGULATION:` | `considérant ce qui suit:` / `ONT ADOPTÉ LE PRÉSENT RÈGLEMENT:` |
| quotes in definitions | U+2018 / U+2019 | `«` / `»` |
| `p.oj-hd-lg` | `EN` | `FR` |

Conclusion: never parse numbers from localized words; use ids.

---------------------------------------------------------------------------------------------

## 5. Format B: consolidated texts (CELEX `0...`)

Fixtures: `mifid2-02014l0065-20260606-en-consolidated-standalone.html`,
`gdpr-02016r0679-20160504-en-consolidated-full-page.html`.

### 5.1 Skeleton

```
[content root]
  p.reference                   "02014L0065 [U+2014] EN [U+2014] 06.06.2026 [U+2014] 014.001"
  hr.separator
  p.disclaimer                  "This text is meant purely as a documentation tool ..."
  table                         basic act: td > p.arrow "►B" , td > p.title-doc-first x N, p.title-doc-last, p.title-doc-oj-reference
  p.hd-modifiers "Amended by:"  + table (p.arrow "►M1", p.title-fam-member-star > a, p.toc-1, p.toc-2)
  p.hd-modifiers "Corrected by:" + table (p.arrow "►C1", p.title-fam-member)
  hr.separator
  div.eli-container
    p.arrow                       "▼B" marker
    div.eli-main-title#tit_1      p.title-doc-first x N + p.title-doc-last
    div.eli-subdivision#enc_1
      div#tis_I                     p.title-division-1 "TITLE I" + p.title-division-2 (title, NOT wrapped in div.eli-title)
        div.eli-subdivision#art_1
      p.title-division-1            "FINAL PROVISIONS" (unnumbered: NO wrapper div, NO id;
      div.eli-subdivision#art_90     the 8 following articles are direct children of enc_1)
    div.eli-subdivision#fnp_1     (GDPR consolidated only)
    div#anx_I ... div#anx_IV      annexes INSIDE the main eli-container, NO class
  hr.separator-short
  p.footnote x N
```

NO preamble: no `#pbl_1`, no citations, no recitals (0 in both fixtures). The adapter must not
treat "0 recitals" as an error for CELEX sector 0. The title appears TWICE (header table and
`div.eli-main-title`): read `div.eli-main-title`.

### 5.2 Selector table

| Element | Selector | Real excerpt |
|---|---|---|
| Reference line | `p.reference`, regex `/^(\d{5}[A-Z]{1,2}\d{4})\s\u2014\s([A-Z]{2})\s\u2014\s(\d{2})\.(\d{2})\.(\d{4})\s\u2014\s(\d{3}\.\d{3})/` gives CELEX base, LANGUAGE, consolidation date, version | `<p class="reference">02014L0065 [U+2014] EN [U+2014] 06.06.2026 [U+2014] 014.001</p>` |
| Title | `div.eli-main-title > p.title-doc-first, div.eli-main-title > p.title-doc-last` | `<p class="title-doc-first" id="id-dab1360c-...">DIRECTIVE 2014/65/EU OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL</p>` |
| Amending acts list | `p.title-fam-member-star > a[title]`, `p.title-fam-member > a[title]` (title attr = CELEX); 16 in MiFID II, 1 in GDPR | `<p class="title-fam-member-star" id="id-3736..."><a href="./../../../../legal-content/EN/AUTO/?uri=celex:32014R0909" ... title="32014R0909">REGULATION (EU) No 909/2014 ...</a></p>` |
| Division | same id scheme as format A: `div[id]` last segment `tis_`, `cpt_`, `sct_` | `<div id="tis_I"><p class="title-division-1" id="id-6511...">TITLE I</p><p class="title-division-2" id="id-8e3f..."><span class="boldface">SCOPE AND DEFINITIONS</span></p>` |
| Division label / title | `:scope > p.title-division-1` / `:scope > p.title-division-2` (no `div.eli-title` at division level) | |
| Article | `div.eli-subdivision[id^="art_"]` (ids keep the ORIGINAL numbering with gaps and letters: `art_16a`, `art_29a`, `art_51a`, `art_87a`, `art_89a`, `art_95a`; deleted articles 50, 59 to 66, 91 are simply absent) | `<div class="eli-subdivision" id="art_1"><p class="title-article-norm" id="id-dcb8...">Article 1</p><div class="eli-title" id="art_1.tit_1"><p class="stitle-article-norm">Scope</p></div>` |
| Article number | `:scope > p.title-article-norm` (sometimes NBSP, sometimes plain space) or the id | |
| Article heading | `:scope > div.eli-title > p` (ANY class: MiFID II `art_51a` uses `p.norm` instead of `p.stitle-article-norm`, so 93 articles but only 92 `p.stitle-article-norm`) | `<div class="eli-title" id="art_51a.tit_1"><p class="norm">Specific conditions for the admission of shares to trading</p></div>` |
| Numbered paragraph | DIRECT child `div.norm` of the article that has `:scope > span.no-parag`; number = span text (`1.` + 2 NBSP); body = `:scope > div.norm.inline-element`. NO id on paragraphs | `<div class="norm"><span class="no-parag">1.&nbsp;&nbsp;</span><div class="norm inline-element">This Directive shall apply to ...</div></div>` |
| Paragraph body variants | single block: text directly in `div.norm.inline-element`; with points: `div.norm.inline-element > p.norm.inline-element` (intro) + `div.grid-container.grid-list` x N | |
| Subparagraph 2+ | NOT inside the paragraph div: a `p.norm` (or `div.grid-container`) that is a DIRECT child of the article, FOLLOWING the paragraph's `div.norm`. Attach it to the preceding numbered paragraph. GDPR Art 6: `div.norm`(1.) , `p.norm` ("Point (f) of the first subparagraph ...") , `div.norm`(2.) ... | |
| Unnumbered article body | `p.norm` + `div.grid-container.grid-list` direct children of the article (GDPR `art_4`: 1 `p.norm` + 26 lists) | |
| Point | `div.grid-container.grid-list`; label = `:scope > div.list.grid-list-column-1 > span` (`(a)` + NBSP); body = `:scope > div.grid-list-column-2` (children: `p.norm`, nested `div.grid-container.grid-list`, `p.modref`, sometimes `table`) | `<div class="grid-container grid-list"><div class="list grid-list-column-1"><span>(a)&nbsp;</span></div><div class="grid-list-column-2"><p class="norm">authorisation and operating conditions for investment firms;</p></div></div>` |
| Block amendment marker | `p.modref` (before the changed block) containing `a[href*="uri=celex:"]` with `title="32019L2177: REPLACED"` (`REPLACED`, `INSERTED`, `DELETED`, or CELEX only for a return to the basic act) + `a.anchorarrow` | `<p class="modref"><a href="./../../../../legal-content/EN/AUTO/?uri=celex:32019L2177" onclick="window.open(this.href,'_blank'); return false;" title="32019L2177: REPLACED">▼M6</a><a class="anchorarrow" id="M6-1" href="#M6-2"><i class="fa fa-arrow-down" title="NEXT" ...></i></a></p>` |
| Deleted block | `p.modref` whose text ends with a run of U+2014 characters (`▼M6 [U+2014 x5]`) | |
| Header / first marker | `p.arrow` (text `►B`, `►M1`, `►C1` in the header tables, `▼B` at the start of the text) | |
| Inline amendment marker | opening `span > a > span.boldface` with text `►M3` + `a.anchorarrow`, closing `span.boldface` with text ` ◄ ` | `Before <span><a href="...celex:32016L1034" ... title="32016L1034: REPLACED"><span class="boldface">►M3</span></a><a class="anchorarrow" id="M3-5" href="#M3-6">...</a></span>&nbsp; 3 March 2020 <span class="boldface">&nbsp;◄ </span> the Commission shall` |
| Marker navigation anchors | `a.anchorarrow[id]`, ids `B-0`, `M6-1`, `C1-0` (family + running index); last of a family has `i.fa.fa-circle[title="LAST"]` instead of `i.fa.fa-arrow-down[title="NEXT"]` | |
| Footnote call | `a[id^="src.E"]` (href `#E0001`) containing `span.superscript`, surrounded by literal parentheses in the text | `(<a href="#E0001" id="src.E0001"><span class="superscript">1</span></a>)` |
| Footnote body | `p.footnote` after `hr.separator-short`, first `a[id^="E"]` links back | `<p class="footnote">(<a href="#src.E0001" id="E0001"><span class="superscript">1</span></a>)&nbsp;Regulation (EU) No 909/2014 ...</p>` |
| Annex | `div[id^="anx_"]` (NO class) INSIDE `div.eli-container`; starts with `p`, `hr.separator-annex`, `p`; heading `p.title-annex-1` ("ANNEX I"), then `p.title-gr-seq-level-1` / `-2` / `-3` group headings | `<p class="title-annex-1" id="id-...">ANNEX I</p><p class="title-gr-seq-level-1" id="id-...">LISTS OF SERVICES AND ACTIVITIES AND FINANCIAL INSTRUMENTS</p>` |
| Data table | `table.borderOj` with `p.tbl-norm`, `p.tbl-left`; correlation table in `div.centered`, cells `p.normal` | |
| Quoted article heading inside an amending article | `p.stitle-article-quoted` | `<p class="stitle-article-quoted">'<span class="norm">Conditions for managing EU AIFs ...</span>';</p>` |
| Inline styling | `span.boldface`, `span.italics`, `span.expanded`, `span.superscript` | |

Clean text extraction for format B: clone the node, remove `p.modref`, `p.arrow`,
`a.anchorarrow`, and every `span.boldface` (and the `a` that wraps it) whose trimmed text
matches `/^[►▼◄]\s*[A-Z]?\d*$/` (`►M3`, `◄`). Do NOT remove every
`span.boldface`: division titles are `p.title-division-2 > span.boldface`.
`p[id^="id-"]` ids are random UUIDs: do not persist.

Native anchors: `#art_N`, `#art_Na`, `#art_N.tit_1`, `#tis_II.cpt_II.sct_1`, `#anx_I`, `#enc_1`,
`#tit_1`, `#E0001`. No paragraph ids, no recital ids.

---------------------------------------------------------------------------------------------

## 6. Format C: legacy OJ (`sfd-31998l0026-en-standalone-legacy-format.html`)

`<!-- CONVEX # converter_version:6.7 # generated_on:20151208-1438 -->`. No `div.eli-container`,
no `eli-subdivision`, no `art_`/`rct_` ids. Everything is a FLAT list of siblings under the
content root (`#docHtml` or `body`):

```
table (p.hd-date, p.hd-lg, p.hd-ti, p.hd-oj) , hr.separator ,
p.doc-ti x3 , p.normal (institution, citations) , table x23 (recitals) , p.normal "HAVE ADOPTED THIS DIRECTIVE:" ,
p.ti-section-1 "SECTION I" , p.ti-section-2 > span.bold , p.ti-art "Article 1" , p.normal / table ... ,
div.final (p.normal + div.signatory > p.signatory) , hr.note , p.note x6 , hr.doc-end
```

| Element | Selector | Notes |
|---|---|---|
| Title | `p.doc-ti` (3 here) | |
| Language | `p.hd-lg` | |
| Article start | `p.ti-art` (`<p id="d1e273-45-1" class="ti-art">Article 1</p>`) | body = following siblings until next `p.ti-art`, `p.ti-section-1`, `div.final` or `hr.note`. No `p.sti-art` in this act (articles have no headings); expect `p.sti-art` in other legacy acts (not observed) |
| Numbered paragraph | `p.normal` whose text matches `/^\d+\.\u00a0+/` (10 here) | no wrapper |
| Point | same 4%/96% one-row layout `table` as format A, cells `p.normal` | |
| Recital | top-level `table` before the first division whose first cell matches `/^\(\d+\)$/` (23 here, text starts with "Whereas") | |
| Division | `p.ti-section-1` + `p.ti-section-2` siblings, no wrapper | |
| Footnotes | `a[id^="ntc"]` calls (`span.super`), `p.note` bodies after `hr.note` | same id scheme as format A |

Same class names as format A minus the `oj-` prefix, so a helper
`cls = (name) => [`p.oj-${name}`, `p.${name}`]` covers leaf elements; the structural walk is
different (sibling grouping instead of container divs). No native anchors except footnotes.

---------------------------------------------------------------------------------------------

## 7. Language detection (document language, not UI language)

Priority order:
1. `p.oj-hd-lg` / `p.hd-lg` text inside the content root (`EN`, `FR`): formats A and C.
2. `p.reference` second field: format B.
3. Full page: `#PP1Contents > div[lang]` (`EN`, `FR`; verified `FR` on the French ELI page while
   `html[lang]` was `en`), or `form[name=multilingualForm] input[name=from]` @value.
4. Standalone `<title>`: `/^L_\d+([A-Z]{2})\./`.
5. URL: `/legal-content/{LG}/` or ELI suffix (`eng`, `fra`, ...).

Do NOT use: `html[lang]` (UI language; absent in standalone), `meta[name="WT.z_usr_lan"]` (UI
language on the full page), `link[rel=canonical]` (said `/oj/eng` on the FR standalone page and
on the French ELI page), the `EN` inside the full page `<title>`.

---------------------------------------------------------------------------------------------

## 8. PDF link detection

- Full page: `a[href*="/TXT/PDF/"]` inside `ul.PubFormatPDF` (24 links, one per language):

```html
<a href="./../../../legal-content/EN/TXT/PDF/?uri=CELEX:32022R2554" id="format_language_table_PDF_EN"
   class="piwik_download" title="PDF English" lang="en" hreflang="en" onclick="...">
```

  Pick `a#format_language_table_PDF_{LG}` for the document language. Hrefs are RELATIVE
  (`./../../../legal-content/...`): resolve with `new URL(a.getAttribute('href'), location.href)`
  or read `a.href`. Also `link[rel=alternate][type="application/pdf"]` (ELI PDF URL; its
  language segment follows the UI language, not the document).
  Same panel: `ul.PubFormatHTML a#format_language_table_HTML_{LG}` (standalone HTML view),
  `ul.PubFormatOJ a#format_language_table_digital_sign_act_{LG}` (OJ issue), `ul.PubFormatVIEW`
  (language switch).
- Standalone view and multilingual view: NO PDF link in the DOM (0 matches). Build it:
  `https://eur-lex.europa.eu/legal-content/{LG}/TXT/PDF/?uri=CELEX:{celex}`.

---------------------------------------------------------------------------------------------

## 9. Pitfalls

1. **Quoted articles in amending provisions reuse article classes.** Observed on the original
   MiFID II page (32014L0065, fetched to the scratchpad, not kept as a fixture): 102
   `p.oj-ti-art` but 97 real articles; the 5 extra are `Article 13a` to `13e` quoted inside
   `#art_91`, wrapped in `div#013A` etc. Always select `div.eli-subdivision[id^="art_"]` without
   an `art_` ancestor; never `p.oj-ti-art` globally.
2. **Quoted paragraphs get paragraph-like ids.** DORA has 267 `div` ids shaped `NNN.PPP` but
   only 254 are real paragraphs; the other 13 are quoted paragraphs inside amending Articles
   59 to 63, nested in point tables (`div#027H.005` inside `#art_62 > table > ... > td`, text
   starts with a quote: `'5.   A CTP shall ...`). Only take DIRECT children of the article.
   Same in consolidated MiFID II: 402 `span.no-parag`, 400 direct.
3. **Layout tables everywhere.** DORA: 553 `table` elements, 0 real tables. A point is a
   one-row two-cell table (4% / 96%); nesting depth follows point depth. Real tables carry
   `class="oj-table"` (A) or `class="borderOj"` (B). Real tables can contain layout tables
   (NIS2 annex cells). Use `:scope >` child combinators, never descendant selectors, when
   walking points.
4. **Footnotes inside the body.** `p.oj-note` is not only at the end: quoted footnotes
   (`a.oj-quotation`, ids `ntr*N`) sit inside amending articles (DORA: 4), and each annex has
   its own `hr.oj-note` block. DORA: 43 footnote bodies, 44 calls (one footnote is called
   twice). Footnote calls are inline `a` elements in the middle of sentences: strip
   `a[id^="ntc"]`, `a[id^="src.E"]` (and the parentheses around the latter) for clean text.
5. **Missing headings.** Sections may have no title (DORA `cpt_II.sct_I`), legacy articles
   have no heading, a consolidated heading may use `p.norm` (MiFID II `art_51a`).
6. **Unnumbered divisions in consolidated texts.** MiFID II "FINAL PROVISIONS" is a bare
   `p.title-division-1` child of `#enc_1` with no wrapper div and no id; articles 90 to 97
   (8 of them) are direct children of `#enc_1`. 20 `p.title-division-1` vs 19 wrapper divs.
   Build the hierarchy by walking children in order, not only by `div[id]`.
7. **Numbering gaps and letters.** Consolidated MiFID II: 93 articles, last is `art_97`;
   ids `art_16a` etc. Title V is gone (`tis_IV` is followed by `tis_VI`). Never assume
   consecutive numbers.
8. **Section numerals differ per act.** DORA `cpt_II.sct_I` (roman), GDPR `cpt_III.sct_1`
   (arabic): ids mirror the printed label.
9. **Ids with dots** need attribute selectors or `getElementById`.
10. **NBSP.** `Article&nbsp;1`, `1.&nbsp;&nbsp;&nbsp;text`, `(a)&nbsp;`. Normalize
    `/[\s\u00a0]+/g` before matching.
11. **`#docHtml` timing** (section 3.2): absent at `document_end`, present after jQuery ready.
    Run at `document_idle` and still fall back to `body`. Nodes are moved, not cloned.
12. **Standalone TOC injection**: `#TOC` is injected by JS and duplicates labels ("recital 12",
    "Article 5"); scope queries to the content root. Full page TOC only exists after the user
    clicks `#tocBtn` (it is then injected into `#tocSidebar`).
13. **Cookie banner / chrome**: `#cookie-consent-banner` and `#globan` are injected by JS on the
    full page only; they are outside `#document1` and do not affect parsing.
14. **WAF interstitial**: first navigation answer is a 202 challenge, then reload.
15. **Huge `<head>`** on the full page (about 640 metas): use precise attribute selectors.
16. **Consolidated texts have no recitals and carry a legal disclaimer** (`p.disclaimer`:
    documentation tool, no legal effect). Worth surfacing in the UI.
17. **Multilingual view** has no structure (section 3.3).
18. Not observed, so untested: documents with no HTML version (PDF only landing), parts
    (`prt_`), subsections, `oj-ti-grseq-*` group headings in OJ annexes, images/formulas,
    3-language display, `/AUTO/` landing, corrigendum pages (`R(01)`).

---------------------------------------------------------------------------------------------

## 10. Ground-truth counts per fixture (assert these in unit tests)

Definitions: articles = top-level `div.eli-subdivision[id^="art_"]` (legacy: `p.ti-art`);
paragraphs = numbered paragraph containers that are direct children of a top-level article;
recitals = `div.eli-subdivision[id^="rct_"]`; citations = `[id^="cit_"]`; divisions = `div[id]`
by last id segment; annexes = `[id^="anx_"]`; footnotes = `p.oj-note, p.note, p.footnote`.
Full detail (per-division article counts, division headings, spot checks): `expected-counts.json`.

| Fixture | Format | Lang | Articles | Recitals | Citations | Titles | Chapters | Sections | Annexes | Paragraphs | Footnotes | Tables |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dora-32022r2554-en-full-page | A | EN | 64 | 106 | 6 | 0 | 9 | 6 | 0 | 254 | 43 | 553 |
| dora-32022r2554-en-standalone | A | EN | 64 | 106 | 6 | 0 | 9 | 6 | 0 | 254 | 43 | 553 |
| dora-32022r2554-fr-standalone | A | FR | 64 | 106 | 6 | 0 | 9 | 6 | 0 | 254 | 43 | 553 |
| nis2-32022l2555-en-standalone | A | EN | 46 | 144 | 7 | 0 | 9 | 0 | 3 | 189 | 60 | 504 (3 `table.oj-table`) |
| gdpr-32016r0679-en-standalone | A | EN | 99 | 173 | 6 | 0 | 11 | 15 | 0 | 372 | 21 | 563 |
| dora-rts-32024r1774-en-standalone | A (act-by-act header) | EN | 42 | 30 | 2 | 4 | 9 | 8 | 0 | 100 | 12 | 436 |
| emd2-32009l0110-en-standalone (and raw twin) | A | EN | 24 | 28 | 5 | 4 | 0 | 0 | 0 | 55 | 11 | 65 |
| mifid2-02014l0065-20260606-en-consolidated-standalone | B | EN | 93 | 0 | 0 | 6 | 7 | 6 | 4 | 400 | 20 | 11 (5 `table.borderOj`) |
| gdpr-02016r0679-20160504-en-consolidated-full-page | B | EN | 99 | 0 | 0 | 0 | 11 | 15 | 0 | 372 | 3 | 2 |
| sfd-31998l0026-en-standalone-legacy-format | C | EN | 14 | 23 (heuristic) | n/a | 0 | 0 | 5 (`p.ti-section-1`) | 0 | 10 (heuristic) | 6 | 53 |
| dora-amending-directive-32022l2556-en-fr-bilingual | D | EN+FR | 11 article rows per column | n/a | n/a | n/a | n/a | n/a | n/a | n/a | n/a | 110 rows x 2 cells |

### DORA (all three DORA fixtures, texts localized in FR)

- Title parts (4): `REGULATION (EU) 2022/2554 OF THE EUROPEAN PARLIAMENT AND OF THE COUNCIL` /
  `of 14 December 2022` / `on digital operational resilience for the financial sector and amending Regulations (EC) No 1060/2009, (EU) No 648/2012, (EU) No 600/2014, (EU) No 909/2014 and (EU) 2016/1011` /
  `(Text with EEA relevance)`. FR part 1: `RÈGLEMENT (UE) 2022/2554 DU PARLEMENT EUROPÉEN ET DU CONSEIL`.
- First article: `art_1`, "Article 1" (FR "Article premier"), heading "Subject matter" (FR "Objet").
  Last: `art_64`, "Entry into force and application" (FR "Entrée en vigueur et application").
- Chapters: `cpt_I` .. `cpt_IX`. Sections: `cpt_II.sct_I`, `cpt_II.sct_II`, `cpt_V.sct_I`,
  `cpt_V.sct_II`, `cpt_IX.sct_I`, `cpt_IX.sct_II`. Without title: `cpt_II.sct_I`,
  `cpt_II.sct_II`, `cpt_IX.sct_I`. `p.oj-ti-section-1` = 15, `p.oj-ti-section-2` = 12.
- Articles per parent division: cpt_I 4, cpt_II.sct_I 1, cpt_II.sct_II 11, cpt_III 7, cpt_IV 4,
  cpt_V.sct_I 3, cpt_V.sct_II 14, cpt_VI 1, cpt_VII 11, cpt_VIII 1, cpt_IX.sct_I 1,
  cpt_IX.sct_II 6 (sum 64).
- Chapter titles: I General provisions; II ICT risk management; III ICT-related incident
  management, classification and reporting; IV Digital operational resilience testing;
  V Managing of ICT third-party risk; VI Information-sharing arrangements; VII Competent
  authorities; VIII Delegated acts; IX Transitional and final provisions. Section titles:
  V.I "Key principles for a sound management of ICT third-party risk", V.II "Oversight
  Framework of critical ICT third-party service providers", IX.II "Amendments".
- Spot checks: `art_1` 3 paragraphs (`001.001`..`001.003`), paragraph 1 has 4 top-level points,
  point (a) holds 6 nested tables. `art_2` 4 paragraphs, points per paragraph 21,0,6,0.
  `art_3` (Definitions) 0 numbered paragraphs, 1 intro `p.oj-normal`, 65 top-level points, first
  label `(1)` (FR `1)`). `art_5` points 0,9,0,0. `art_28` 10 paragraphs, points
  2,0,0,5,0,0,4,3,0,0, subparagraphs 1,1,5,1,1,2,1,5,2,3. `art_62` 0 paragraphs, 3 top-level
  points, contains quoted `div#027H.005`. `art_64` 2 plain `p.oj-normal`.
  13 articles have no numbered paragraph. 267 paragraph-shaped ids in total (254 real).
- Recital 1 starts "(1) In the digital age, information and communication techno";
  recital 106 starts "(106) The European Data Protection Supervisor was consulted".
- Footnotes: 43 `p.oj-note` (39 `ntrN` + 4 quoted `ntr*N`), 44 calls. Full page only: 24 PDF
  links, `WT.z_docID` = `32022R2554`, `WT.z_docType` = `R`, `WT.z_docSector` = `3`.
- Full page only: 1 consolidated version listed (`a[data-celex="02022R2554-20221227"]`, flagged
  "Does not concern your User interface language").

### NIS2

- First `art_1` "Subject matter", last `art_46` "Addressees". Chapters `cpt_I`..`cpt_IX`, all
  titled (upper case titles, e.g. "GENERAL PROVISIONS"), no sections. Articles per chapter:
  6,7,6,6,3,2,7,2,7. `art_6` Definitions: 41 top-level points. `art_21`: 5 paragraphs, points
  0,10,0,0,0.
- Annexes: `anx_I` "ANNEX I / SECTORS OF HIGH CRITICALITY" (1 `table.oj-table`, 23 own
  footnotes), `anx_II` "ANNEX II / OTHER CRITICAL SECTORS" (5 own footnotes), `anx_III`
  "ANNEX III / CORRELATION TABLE" (76 `tr.oj-table`). 4 `div.eli-container`, 3 `hr.oj-note`,
  3 `hr.oj-doc-sep`. Footnotes 60 = 32 main + 23 + 5.

### GDPR (OJ) vs GDPR (consolidated)

- Both: 99 articles, `art_1` "Subject-matter and objectives", `art_99` "Entry into force and
  application", 11 chapters, 15 sections (`cpt_III.sct_1`..`5`, `cpt_IV.sct_1`..`5`,
  `cpt_VI.sct_1`..`2`, `cpt_VII.sct_1`..`3`), 372 numbered paragraphs, 17 articles without
  numbered paragraphs, `art_4` Definitions 26 top-level points, `art_6` 4 paragraphs.
- OJ: 173 recitals, 6 citations, 21 footnotes, 26 + 26 division heading paragraphs.
- Consolidated: 0 recitals, 3 footnotes, 22 `p.modref`, 3 `p.arrow`, 27 `a.anchorarrow`
  (families B 13, C1 14), `p.reference` = `02016R0679 [U+2014] EN [U+2014] 04.05.2016 [U+2014] 000.002`,
  `WT.z_docID` = `02016R0679-20160504`, `WT.z_docSector` = `0`, has `#fnp_1`.
  In `art_6` the subparagraphs after paragraphs 1 and 3 are `p.norm` direct children of the
  article (2 of them), whereas in the OJ version they are inside `div#006.001` / `div#006.003`.

### MiFID II consolidated 06.06.2026

- `p.reference` = `02014L0065 [U+2014] EN [U+2014] 06.06.2026 [U+2014] 014.001`. Title parts (5), last two
  `(recast)` and `(Text with EEA relevance)`.
- 93 articles: ids 1..16, 16a, 17..29, 29a, 30..49, 51, 51a, 52..58, 67..87, 87a, 88, 89, 89a,
  90, 92..95, 95a, 96, 97. First "Scope", last `art_97` "Addressees".
- Titles `tis_I tis_II tis_III tis_IV tis_VI tis_VII` (no V); chapters `tis_II.cpt_I`..`IV`,
  `tis_VI.cpt_I`..`III`; sections `tis_II.cpt_II.sct_1`..`4`, `tis_II.cpt_IV.sct_1`..`2`.
  Articles per parent: tis_I 4, tis_II.cpt_I 17, tis_II.cpt_II.sct_1 3, sct_2 8, sct_3 2,
  sct_4 1, tis_II.cpt_III 5, tis_II.cpt_IV.sct_1 4, sct_2 1, tis_III 13, tis_IV 2,
  tis_VI.cpt_I 12, cpt_II 10, cpt_III 1, tis_VII 2, enc_1 (FINAL PROVISIONS) 8.
- 400 numbered paragraphs (402 `span.no-parag`), 17 articles without numbered paragraphs,
  `art_1` 6 paragraphs and 4 direct `p.modref`, `art_4` 2 paragraphs.
- Markers: 198 `p.modref`, 18 `p.arrow`, 233 `a.anchorarrow`; families B 87, M1 4, M2 2, M3 11,
  M4 7, M5 2, M6 19, M7 2, M8 25, M9 3, M10 11, M11 2, M12 40, M13 13, C1 2, C3 3; `p.modref`
  link titles: REPLACED 59, INSERTED 37, DELETED 17, plain CELEX 85. 16 amending/correcting
  acts listed in the header.
- 4 annexes `anx_I`..`anx_IV` (headings ANNEX I "LISTS OF SERVICES AND ACTIVITIES AND FINANCIAL
  INSTRUMENTS", ANNEX II "PROFESSIONAL CLIENTS FOR THE PURPOSE OF THIS DIRECTIVE", ANNEX III
  "PART A", ANNEX IV "Correlation table referred in Article 94"); 20 footnotes.

### DORA RTS 2024/1774

- Canonical `https://eur-lex.europa.eu/eli/reg_del/2024/1774/oj/eng`, `<title>`
  `L_202401774EN.000101.fmx.xml`, header `p.oj-hd-uniq` = `2024/1774`, `p.oj-hd-date` = `25.6.2024`.
- 42 articles (`art_1` "Overall risk profile and complexity", `art_42` "Entry into force"),
  30 recitals, 2 citations, titles `tis_I`..`tis_IV`, 9 chapters (`tis_II.cpt_I`..`V`,
  `tis_III.cpt_I`..`IV`), 8 sections (`tis_II.cpt_I.sct_1`..`8`; without title: sct_1, sct_2,
  sct_8), 100 paragraphs, 11 articles without numbered paragraphs, 12 footnotes.

### EMD2 2009/110/EC (rendered and raw twin give identical counts)

- 24 articles (`art_1` "Subject matter and scope", `art_24` "Addressees"), 28 recitals,
  5 citations, titles `tis_I`..`tis_IV` with 2, 7, 4, 11 articles, 55 paragraphs, 11 footnotes.
  `art_2` Definitions: 4 points labelled `1.` to `4.` (label shape differs from `(1)`).
- Raw twin: `#docHtml` and `#TOC` absent, `div.eli-container` is a direct child of `body`.

### Settlement Finality Directive 98/26/EC (legacy)

- 14 `p.ti-art` ("Article 1" .. "Article 14"), 0 `p.sti-art`, 5 `p.ti-section-1`
  ("SECTION I".."SECTION V") with titles SCOPE AND DEFINITIONS / NETTING AND TRANSFER ORDERS /
  PROVISIONS CONCERNING INSOLVENCY PROCEEDINGS / INSULATION OF THE RIGHTS OF HOLDERS OF
  COLLATERAL SECURITY FROM THE EFFECTS OF THE INSOLVENCY OF THE PROVIDER / FINAL PROVISIONS,
  23 recital tables, 3 `p.doc-ti`, 6 `p.note`, 0 `div.eli-container`, 0 ids starting with `art_`.

---------------------------------------------------------------------------------------------

## 11. How the counts were produced

Scripts (jsdom 29.1.1, node 25.8.1) live in the session scratchpad
`scratchpad/scout-eurlex/`: `counts.mjs` (per fixture totals), `spot.mjs` (per article spot
checks), `classes.mjs`, `ids.mjs`, `skeleton.mjs`, `fetch2.mjs` (headless Chrome fetch with
navigation chain + raw body capture), `timing.mjs` (DOMContentLoaded probe). Total fixture
size: about 6.8 MB for 12 HTML files. Page navigations made to eur-lex.europa.eu: 17 (plus 1 blocked curl), sequential,
with pauses. Pages fetched only for analysis and NOT kept as fixtures: 32014L0065 /ALL/ page
(1.8 MB), /eli/reg/2022/2554/oj and /eli/reg/2022/2554/oj/fra (1 MB each).
