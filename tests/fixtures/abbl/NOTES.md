# abbl.lu : DOM ground truth for the ZeRegLens site adapter

Scouted on 2026-09-18 from real pages. Every selector and count below was checked programmatically with jsdom against the fixtures in this folder (see `manifest.json`). Tailwind class lists are shortened with `...` in the excerpts; everything else is verbatim.

## 0. Honest summary (read this first)

- **abbl.lu does not publish legal text as HTML.** There are no articles, recitals, chapters, numbered paragraphs, lettered points or annexes anywhere on the site. All of these counts are 0 for every fixture, and the adapter should return empty arrays for them.
- What the site does serve, and what the adapter can parse:
  1. **Publication landing pages** (`/publications/<slug>/`): title, date, optional "Members only" badge, a one paragraph "Executive summary", and exactly one "Download PDF" link. The real document (position paper, consultation response, copy of an EU regulation, CSSF circular...) is the PDF. PDF parsing is out of scope for v1.
  2. **News articles** (`/<slug>/` at the site root): title, category, date, lead paragraph, then a body made of blocks with `h2` section headings, paragraphs and bullet lists. The best mapping to `RegDocument` is: sections = one per `h2`, no articles.
  3. **Listings** (`/professionals/publications/`, `/professionals/news/`): client-side rendered (Vue + Algolia InstantSearch). Not documents.
- The site is WordPress (Bedrock layout `/app/themes/abbl/`, Yoast SEO, Tailwind utility classes, Alpine.js, Swiper). Tailwind classes are NOT stable hooks. Stable hooks that exist: `body` classes, `main#main`, `data-summary-*` attributes, `a.download-publication`, `span[aria-label^="Category:"]`, slider ids, `.wysiwyg`.
- The site is **English only**. `/en/` and `/fr/` prefixes do not exist (`/fr/professionals/publications/` is a 404; `/fr/` and `/en/` get 301 redirected by WordPress slug guessing to unrelated posts). No `hreflang` alternates (0 on every fixture).
- No bot protection: plain curl with a browser user agent returns HTTP 200 for every page.

## 1. URL patterns

Host: `www.abbl.lu` (the bare `abbl.lu` should be accepted too). All URLs end with a trailing slash.

| URL shape | Page type | `body` class (reliable discriminator) | Adapter |
|---|---|---|---|
| `/publications/<slug>/` | publication landing page | `single-publication` (also `single`, `postid-NNNN`) | parse as document (abstract + PDF link) |
| `/<slug>/` (exactly one path segment, 384 of them in `post-sitemap.xml`) | news article | `single-post` (also `single`, `postid-NNNN`) | parse as document (sections) |
| `/professionals/publications/`, `/consumers/publications/` | publications listing | `page-template-template-publications-index` | reject |
| `/professionals/news/`, `/consumers/news/` | news listing | `page-template-template-news-index` | reject |
| `/` | home | `home` | reject |
| `/professionals/<slug>/`, `/consumers/<slug>/` | section and topic pages (example probed, no fixture: `/professionals/aml-cft-professional-conduct/`, body `page-template-default page`, also uses `[data-summary-content]` blocks, 7 blocks and 5 h2) | `page` | optional, same block parser as news; no date, no author |
| `/hot-topics/<slug>/` | hot topic dossier (probed, no fixture: body `single-hot-topic`, different layout, no `[data-summary-content]`) | `single-hot-topic` | reject in v1 |
| `/events/<slug>/`, `/topics/<slug>/`, `/people/<slug>/`, `/privacy-policy/`, `/legal-notice/`, `/cookie-policy/` | events, taxonomies, legal pages | various | reject |

`matches(url)` cannot separate a news article (`/<slug>/`) from a root level static page (`/privacy-policy/`) by URL alone. Recommended: `matches(url)` accepts `^https://(www\.)?abbl\.lu/publications/[^/]+/?$` and `^https://(www\.)?abbl\.lu/[^/]+/?$`, then `parseDocument` decides on the DOM:

```ts
const kind = body.classList.contains('single-publication') ? 'publication'
           : body.classList.contains('single-post') ? 'news'
           : null; // listing, home, static page: not a document
```

Secondary signals if body classes ever change: publication = `main#main a.download-publication` exists; news = `[data-summary-content]` exists AND `meta[property="article:published_time"]` exists (the meta is present on the 4 news fixtures, absent on the 3 publication and 2 listing fixtures); listing = `#publications-search-mount` or `#news-search-mount` exists.

## 2. Server rendered or client rendered

| Content | In raw curl HTML | Needs JS |
|---|---|---|
| Publication page: h1, date, badge, executive summary, PDF link, related slider cards | yes | no |
| News page: h1, category, date, lead, all body blocks, author card, related slider cards | yes | no |
| News page: table of contents `ul[data-summary]` items | NO (empty `<ul data-summary></ul>`) | yes, filled at runtime |
| News page: anchor ids on section headings (`h2 > a[id]`) | NO | yes, injected at runtime |
| Listings: every card, the result count, filters, "Load more publications" | NO (empty `<div id="publications-search-mount"></div>`) | yes (Vue app, `data-v-app`, `.ais-*`) |
| Cookiebot dialog `#CybotCookiebotDialog` | no | yes, appended to `body` |

A content script runs in the rendered DOM, so it will normally see the runtime additions, but the adapter must work without them (script ordering is not guaranteed, and unit tests use the raw fixtures). Compare `news-one-year-into-dora.html` (raw) with `news-one-year-into-dora-rendered.html`.

## 3. Main container

`main#main` (exactly 1 per page, contains the only `h1` of the document). Direct children:

- Publication page: `div` (hero), `aside.bg-abbl-gradient-grain` (back link, share menu, executive summary, CTAs, AND the related slider), `aside` (newsletter form).
- News page: `div` (hero), `aside.bg-abbl-gradient-grain` (back link and share menu only), `section` (TOC, body blocks, author card, newsletter form), `aside` (related news slider).

`main#main` also contains noise that must be excluded: the related slider (`#home-publications-slider` or `#home-news-slider`, each card has an `h3`), the newsletter form (`#sb_form`, preceded by an `h2`), the share dropdown (`#share-dropdown-menu`). So never do `main.querySelectorAll('h2')` blindly: on the DORA news fixture that gives 7 h2 of which only 5 are content.

## 4. Selector table

### 4.1 Common to publication and news pages (hero)

| What | Selector | Notes |
|---|---|---|
| Title | `main#main h1` | Use the h1, not `<title>` (see pitfalls). |
| Hero block | `main#main > div:first-child` | Contains badges, h1, date, lead. |
| Category badge | `main#main > div:first-child span[aria-label^="Category:"]` | News pages: 1. Publication detail pages: 0 (category only appears on cards). Note the double space in the attribute value: `aria-label="Category:  Law, Tax, Compliance"`. Read `textContent`. |
| Members only flag | any `span` in the hero whose trimmed text is `Members only` | On the detail page this span has NO aria-label. On cards (slider, listing) it is `span[aria-label="Members only publication"]`. |
| Date | `main#main > div:first-child div.wysiwyg > p:first-child` | Text `Published on DD Month YYYY`, English month name, day zero padded on detail pages (`05 September 2025`). Regex: `/^Published on (\d{1,2}) ([A-Za-z]+) (\d{4})$/`. No `<time>` element anywhere (0 on all fixtures). |
| Lead paragraph | `main#main > div:first-child div.wysiwyg > p:nth-child(2)` | News: real text. Publications: present but EMPTY (`<p></p>`). |

```html
<div class="flex flex-wrap gap-4 mb-5">
  <span aria-label="Category:  Law, Tax, Compliance" class="inline-flex ... uppercase bg-white select-none">Law, Tax, Compliance</span>
</div>
<h1 class="max-w-[48rem] mt-5 first:mt-0 font-headings ... text-neon-green">One year into DORA: turning compliance into resilience</h1>
<div class="mt-5 max-w-[48rem] text-[0.9375rem] leading-normal text-white wysiwyg">
  <p class="text-[0.9375rem] text-white">Published on 26 November 2025</p>
  <p>On 26 November 2025, the ABBL and ALFI, in partnership with the CSSF, welcomed 300 professionals ...</p>
</div>
```

Members only badge on a publication detail page:

```html
<span class="inline-flex justify-center items-center h-[1.75rem] rounded-sm uppercase bg-white select-none px-3 font-bold text-[0.75rem]">Members only</span>
```

### 4.2 Publication page (`body.single-publication`)

| What | Selector | Notes |
|---|---|---|
| Abstract heading | the `h2` in `main#main` whose text is `Executive summary` (it is the first h2 of main) | No id, no stable class. |
| Abstract body | `nextElementSibling` of that h2: `div.wysiwyg` | Plain `p` children. 1 paragraph on all 3 fixtures. Language of this text follows the document (French on the FR fixture). |
| PDF link | `main#main a.download-publication` | Exactly 1 on each publication fixture. Equivalent: `main#main a[href*="/newDocRequest/"]`. Text `Download PDF`, icon `i.fa-file-download`, `target="_blank"`, no `download` attribute. |
| CTA row | `a.cta_element` siblings of the PDF link | Always 3: `Download PDF`, `Contact us`, `Share on linkedin`. Only the first is a document. |
| Back link | `main#main > aside a` with text `Back to publications` | href `/professionals/publications/`. |
| Related cards (exclude) | `#home-publications-slider .swiper-slide` | 12 on each fixture; each card is an `a[href*="/publications/"]` with an `h3`. |

```html
<div class="mb-12">
  <h2 class="mb-4 text-[1.25rem] font-headings font-bold text-neon-green">Executive summary</h2>
  <div class="wysiwyg text-white">
    <p>The EU Digital Operational Resilience Act (DORA) harmonises cybersecurity and ICT risk management across the EU financial sector. ...</p>
  </div>
</div>
<div class="flex flex-col md:flex-row gap-3 ...">
  <a href="https://office-membernet.abbl.lu/newDocRequest/67SO723J5SKNG9784D69M6H4JH8M63R9/20250905_EU_DORARegulation342.pdf" target="_blank" class="cta_element inline-flex ... download-publication w-full md:w-auto px-5 mr-0 md:mr-auto outline-neon-green">
    <i class="far fa-file-download"></i>
    <span>Download PDF</span>
  </a>
  <a href="/professionals/contact" target="_self" class="cta_element ..."><span>Contact us</span></a>
  <a href="https://www.linkedin.com/sharing/share-offsite/?url=..." target="_blank" class="cta_element ..."><i class="far fa-share-nodes text-[1.25rem]"></i> <span>Share on linkedin</span></a>
</div>
```

PDF hosts (both observed, both end in `.pdf`, URL shape `/newDocRequest/<32 char token>/<filename>.pdf`):

- `https://office-membernet.abbl.lu/newDocRequest/...` on PUBLIC publications (no badge).
- `https://membernet.abbl.lu/newDocRequest/...` on MEMBERS ONLY publications (login wall expected; not tested, no login attempted).

No `/app/uploads/*.pdf` link was found on any fetched page.

### 4.3 News page (`body.single-post`)

| What | Selector | Notes |
|---|---|---|
| TOC wrapper | `[data-summary-container] details` | Collapsed `details` (no `open` attribute), `summary` text is `Summary`. |
| TOC list | `ul[data-summary]` | Empty in raw HTML. At runtime: `li > a[href="#<slug>"]`, one per non ignored h2. |
| Body container | `[data-summary-content]` | Exactly 1. |
| Blocks | `[data-summary-content] > *` | Mostly `div`, sometimes `section` (highlight block). Each block wraps `div.container > ...`. |
| Blocks excluded from the TOC | `[data-summary-content] > [data-summary-ignore]` | Highlight boxes and related publication cards. Their h2 never gets an anchor id. Still real content. |
| Section headings | `[data-summary-content] h2` | One per block at most; a block can have NO h2 (intro block of the Circular fixture). Bare `<h2>` with no class; sometimes `h2[data-section-id]` (pasted content). |
| Heading anchor id (runtime only) | `[data-summary-content] h2 > a[id]` | Empty `a` injected as FIRST child of the h2: `<h2><a id="what-to-expect-in-2026" style="position: absolute; transform: translateY(-140px);"></a>What to expect in 2026</h2>`. The id is on the child `a`, not on the h2. `h2.textContent` is unaffected. |
| Rich text | descendants of `.wysiwyg` inside a block: `p`, `ul > li`, `strong`, `em`, `a`, `img` | `.wysiwyg` elements can be NESTED (grid wrapper `div.grid.wysiwyg` > column `div.wysiwyg`), so iterate leaf elements (`p`, `li`, `h3`), not `.wysiwyg` containers, to avoid duplicated text. |
| Multi column block | `[data-summary-content] div.grid` | `lg:grid-cols-1` or `lg:grid-cols-2`; an image column is `div.wysiwyg > p > img`. |
| Related publication card | `[data-summary-content] article` | Inside a `[data-summary-ignore]` block: `article > ... h3` (publication title) + `a.cta_element[href*="/publications/"]` (text `See more`). This is the only path from a news article to a PDF: it links to the publication landing page, never to the PDF itself. |
| Author card | `main#main a[href*="author_full_name"]` then `parentElement.parentElement` | Inside that element the direct `p` children are: name, role, `Published on ...` (date repeated). Also `a[href^="mailto:"]`. |
| Related news (exclude) | `#home-news-slider .swiper-slide` | 6 on each fixture. |

Simple block:

```html
<div data-summary-content>
  <div class="my-12 first:mt-12 last:mb-24">
    <div class="container max-lg:w-full ... mx-auto">
      <div class="wysiwyg text-[1.125rem]">
        <h2>A sector moving from obligation to transformation</h2>
        <p data-start="855" data-end="1154">Opening the session, <strong data-start="876" data-end="895">Andrey Martovoy</strong> (ABBL) and ...</p>
        <ul>
          <li data-start="..." data-end="...">DORA is driving <strong ...>tangible organisational uplift</strong>, particularly in ...</li>
        </ul>
```

Ignored highlight block (heading and body live in two sibling `.wysiwyg` divs):

```html
<div class="my-12 first:mt-12 last:mb-24" data-summary-ignore>
  <div class="container ...">
    <div class="mb-6 wysiwyg">
      <h2>The ABBL’s continued commitment</h2>
    </div>
    <div class="px-5 py-4 rounded bg-light-blue wysiwyg wysiwyg--yellow">
      <p data-start="4653" data-end="5005">As DORA continues to evolve, ...</p>
```

Related publication card block:

```html
<div class="my-12 first:mt-12 last:mb-24" data-summary-ignore>
  ...
  <div class="wysiwyg mb-9"><h2>Access the presentation (members only)</h2></div>
  <ul>
    <li>
      <article class="lg:flex items-center gap-4 py-8 px-7 rounded-lg bg-light-blue">
        ...
        <h3 class="font-headings text-[1.125rem] font-bold">Governance for Payment and E-money Institutions – CSSF Circular 26/906</h3>
        ...
        <a href="https://www.abbl.lu/professionals/publications/" class="block ... !underline">&gt; See all publications</a>
        <a href="https://www.abbl.lu/publications/governance-for-payment-and-e-money-institutions-cssf-circular-26-906/" class="cta_element ...">See more</a>
```

Highlight `section` block with INVALID nesting in the source (`<p><h2>`):

```html
<section class="my-12 lg:my-20">
  <div class="container ...">
    <div class="px-6 lg:px-20 py-8 lg:py-13 rounded-lg text-[1.125rem] bg-navy-blue wysiwyg wysiwyg--blue">
      <p><h2 data-section-id="mf4fwi" data-start="14643" data-end="14677">Looking ahead to implementation</h2>
      <p data-start="14679" data-end="14780">A final point repeatedly emphasised ...</p>
```

Author card:

```html
<p class="text-[1.125rem] font-bold text-neon-green">Andrey Martovoy</p>
<p class="text-[1.125rem] text-white">Senior Adviser - Innovation &amp; Digital, ABBL</p>
<p class="mt-5 text-[0.75rem] text-white">Published on 26 November 2025</p>
...
<a href="https://www.abbl.lu/professionals/news/?abbl_posts_post%5Bmenu%5D%5Bauthor_full_name%5D=Andrey+Martovoy" class="block lg:ml-8 text-white !underline">See all articles by Andrey Martovoy</a>
```

Runtime TOC (rendered fixture only):

```html
<ul data-summary=""><li><a href="#a-sector-moving-from-obligation-to-transformation">A sector moving from obligation to transformation</a></li>...</ul>
```

### 4.4 Listing (rendered only, for contrast)

| What | Selector | Notes |
|---|---|---|
| Mount point | `#publications-search-mount` (news: `#news-search-mount`) | Empty in raw HTML; `[data-v-app]` once mounted. |
| Cards | `#publications-search-mount .ais-InfiniteHits a[href*="/publications/"]` | 15 per page load; `h3` title, `span[aria-label^="Category:"]`, optional `span[aria-label="Members only publication"]`, `p` with `Published on 8 September 2026` (day NOT zero padded here), abstract `p`, fake `<button href=...>See more</button>`. |
| Result count | `.ais-Stats` | Text `Publications found 424`. |
| Load more | the only `button` in `.ais-InfiniteHits` that is not inside a card `a` | Text `Load more publications`. |

## 5. Deriving the RegDocument fields

- **title**: `main#main h1` text.
- **language**: see section 6.
- **structure (titles, chapters, sections)**: none on publication pages. On news pages build a flat list of sections from `[data-summary-content] > *` in document order: for each block, heading = its `h2` text (may be absent, then attach the content to an untitled intro section), content = its `p` and `li` leaf elements (skip empty `p`, keep `li` as list items). There is no deeper hierarchy: `h3` only appears inside related publication cards (1 occurrence across the news fixtures), `h4` never.
- **articles, recitals, annexes, numbered paragraphs, lettered points**: do not exist on this domain. Return empty arrays. Do not try to detect "Article N" inside the prose: mentions such as "AMLR Article 75" are references to external law, not units of this page.
- **pseudo headings**: a sub heading may be encoded as a paragraph fully wrapped in a `strong` (`<p><strong>Further information</strong></p>` in the key milestone fixture). This is NOT a safe heuristic: in the same fixture 3 paragraphs are fully wrapped in `strong` and 2 of them are ordinary sentences in bold. Treat them as paragraphs.
- **section anchors**: use `h2 > a[id]` when present (runtime). When absent, the slug can be recomputed. Observed rule: lowercase, punctuation removed, spaces to hyphens (the typographic apostrophe, colons and commas are dropped: `ABBL’s role in ...` gives `abbls-role-in-...`, `Central administration in Luxembourg: substance ...` gives `central-administration-in-luxembourg-substance-...`), then spaces to hyphens. Verified on 13 headings across two rendered pages; headings inside `[data-summary-ignore]` get no id.
- **dates**: prefer the visible `Published on` text. `meta[property="article:published_time"]` exists only on news pages, and the JSON-LD `datePublished` is a UTC timestamp that is often `T23:00:00+00:00` of the PREVIOUS day for publications (`2025-09-04T23:00:00+00:00` for a page that displays `05 September 2025`), while on news pages the same `T23:00` pattern matches the displayed day (`2025-11-26T23:00:00+00:00` displays `26 November 2025`). Do not derive the date from metadata.
- **PDF links**: `main#main a.download-publication` (publication pages only). News pages have 0 PDF links on all fixtures; they link to publication landing pages or to external regulators (`https://www.cssf.lu/fr/Document/circulaire-cssf-26-906/`, not a `.pdf` URL). A generic fallback `main#main a[href$=".pdf"]` is safe, but scope it to `main#main` and exclude the sliders.
- **abstract**: publication = paragraphs of the `div.wysiwyg` after the `Executive summary` h2; news = hero lead paragraph.
- **access restriction**: `membersOnly = true` when the hero has the `Members only` span; then the PDF host is `membernet.abbl.lu`.

## 6. Language detection

- `<html lang="en-US">` on every page, `og:locale` is `en_US`, JSON-LD `inLanguage` is `en-US`. Map to `en`.
- This describes the PAGE CHROME only. The French factsheet fixture is still `lang="en-US"` although its executive summary and PDF are French. The document language is not exposed anywhere in the detail page DOM (the `publication languages` taxonomy, values english, french, german, exists only in the sitemap, not on the page, and not in the listing filters).
- Weak hint available: slug or title suffix. In `publication-sitemap.xml` (450 URLs) the slug ends with `-fr` 36 times, `-en` 33, `-de` 13, `-lu` 3, `-eng` 2, no suffix 363. Treat it as a hint for the PDF language, never as the page language.

## 7. Variations between fixtures

| Aspect | publication pages | news, simple (DORA, key milestone) | news, rich (Circular governance) |
|---|---|---|---|
| Category badge in hero | none | 1 | 1 |
| Members only badge | optional | never seen | never seen |
| Lead paragraph | empty `p` | text | text, DUPLICATED as the first body block |
| Body | 1 abstract paragraph | blocks `div > div.container > div.wysiwyg` | blocks `div > div.container > div > div.grid.wysiwyg > div.wysiwyg` (1 or 2 columns), plus `section` highlight block |
| h2 parent | n/a | `div.wysiwyg` | `div.wysiwyg.wysiwyg--with-margins`, `div.wysiwyg.mb-9`, or the highlight `div.wysiwyg--blue` |
| `<title>` equals `h1 + " | ABBL"` | yes | yes | NO (custom Yoast title, two phrases) |
| Images in body | none | none | 3 (`p > img.alignleft.wp-image-NNNN`) |
| External regulator links | none | key milestone: 2 links to cssf.lu | none |

## 8. Pitfalls

1. **No legal structure.** Do not invent articles. The value of this adapter is metadata, abstract, sections of commentary and the PDF link.
2. **Tailwind classes are not selectors.** They contain `[`, `]`, `:`, `/`, `.` and change with every theme build (asset hashes like `app-qD-7lx_Q.js`). Use the hooks in section 4.
3. **`membernet` substring trap.** Every page has 4 header links to `https://membernet.abbl.lu` (login, desktop and mobile navigation are both in the DOM, 101 links in `header`). Detect PDFs with `/newDocRequest/` or `.download-publication`, scoped to `main#main`. `a[href*="membernet.abbl.lu"]` returns 4 on non publication pages and 5 on publication pages.
4. **Related sliders live inside `main#main`** and contain `h3` titles, `Published on`-less dates, category badges, `Members only` badges and fake buttons `<button href="...">Download PDF</button>` (a `button` with an `href` attribute, not a link, and it points to a landing page, not a PDF). Exclude `#home-publications-slider` and `#home-news-slider` before any text or link extraction. On the rendered page Swiper adds a generated id such as `swiper-wrapper-554667de10a6852f3`.
5. **Invalid HTML `<p><h2>...`** in the highlight block: a spec compliant parser (browser, jsdom) closes the `p` first, producing empty `p` elements. The Circular fixture has 50 `p` in the body with a spec compliant parser, 45 with text, 3 that only hold an `img`, 2 empty. Filter on trimmed text. Counts from a non HTML5 parser will differ.
6. **Pasted editor artefacts**: `data-start` / `data-end` attributes on `p`, `li`, `strong`, `h2` (87 elements in the Circular fixture, 52 in DORA, 23 in key milestone). Values are NOT unique (the same `data-start="2961"` appears on 3 paragraphs) and are not anchors. Also inline `style="font-family: ..."`, nested `strong > span > strong`, and `&nbsp;`. Normalise whitespace (including U+00A0) and ignore these attributes.
7. **Nested `.wysiwyg`** containers: querying `.wysiwyg` and concatenating text duplicates content. Iterate leaf elements.
8. **Blocks without h2** and **h2 inside `[data-summary-ignore]`**: the runtime TOC skips the latter (DORA: 5 h2, 4 in TOC; Circular: 10 h2, 9 in TOC). Decide explicitly whether ignored blocks are sections. Recommended: keep them as sections (they contain real text such as the ABBL position), flagged `inToc: false`.
9. **Lead paragraph duplicated** as first body paragraph (Circular fixture, identical text). Deduplicate by normalised text.
10. **`<title>` is not the title** on pages with a custom Yoast title (Circular fixture: `Key takeways ... | ABBL Circular 26/906: strengthening governance ...`). Always use the h1. The h1 itself can contain editorial typos ("takeways"): do not "fix" it.
11. **JSON-LD is misleading**: `Article.author.name` is the WordPress account (`VOUS Agency`, `laurence.dhaeyere`), not the displayed author; `articleSection` is `["No category"]`; `wordCount` is 8 to 19 because the body lives in custom fields. Publication pages only have `WebPage`, no `Article`. Use the DOM, not the JSON-LD.
12. **Date formats**: detail pages zero pad the day (`01 November 2021`), listing cards do not (`8 September 2026`). Dates are repeated in the author card on news pages (2 `Published on` paragraphs in main; take the hero one).
13. **Cookiebot**: `#CybotCookiebotDialog` is appended to `body` (outside `main`) some time after load. It has no h1 to h4, 20 links, and was present in one rendered fixture and absent in the other (timing). Scoping to `main#main` is enough. The adapter must never click it.
14. **Runtime timing**: the TOC and heading anchors are added by the theme bundle after `DOMContentLoaded`. If the content script runs at `document_idle` they are normally there; do not depend on them. The `details` TOC is closed by default.
15. **Trailing "More on this topic" content is time dependent** on the live site (latest items); the fixture counts below are only valid for the frozen fixtures.
16. **French or German documents** behind an English page (section 6).
17. **Fuzzy redirects**: unknown paths such as `/fr/` are 301 redirected to a random post by WordPress. Never build language variant URLs.

## 9. Ground truth counts per fixture (computed with jsdom, spec compliant parsing)

Valid for ALL 9 fixtures: `html[lang]` = `en-US`; `main#main` = 1; `h1` in document = 1; articles = 0; recitals = 0; chapters = 0; annexes = 0; `table` in main content = 0; `ol` in body = 0; `time` elements = 0; `link[hreflang]` = 0.

### publication-eu-dora-regulation.html
- body classes include `single-publication`, `postid-8635`; canonical `https://www.abbl.lu/publications/eu-dora-regulation/`
- h1: `EU DORA Regulation`; `<title>`: `EU DORA Regulation | ABBL`
- date text: `Published on 05 September 2025`; membersOnly: false; hero badges: 0; lead paragraph: empty
- executive summary: 1 `p`, 387 characters, starts `The EU Digital Operational Resilience Act (DORA) harmonises`, ends `l system stability and digital security.`
- PDF links (`main#main a.download-publication`): 1, href `https://office-membernet.abbl.lu/newDocRequest/67SO723J5SKNG9784D69M6H4JH8M63R9/20250905_EU_DORARegulation342.pdf`
- `a.cta_element` in the CTA row: 3; `a[href*="membernet.abbl.lu"]` in whole document: 5
- h2 in main: 3 (`Executive summary`, `More on this topic`, newsletter heading); sections to return: 0
- `#home-publications-slider .swiper-slide`: 12 (2 with Members only badge); first card h3 `ABBL Payments Versioning Document`
- `[data-summary-content]`: 0; `meta[property="article:published_time"]`: 0

### publication-abbl-position-paper-aml-package.html
- body classes include `single-publication`, `postid-8715`
- h1: `ABBL Position Paper AML package`
- date text: `Published on 01 November 2021`; membersOnly: true (hero span text `Members only`, no aria-label); category badges: 0
- executive summary: 1 `p`, 278 characters, starts `Published in November 2021, this ABBL position paper sets ou`, ends `ligence, data retention and supervision.`
- PDF links: 1, href `https://membernet.abbl.lu/newDocRequest/76MN7JR853Q753JK5FD4HCPE565MB77N/20211101_ABBL_PositionPaper_AMLpackage422.pdf`
- slider slides: 12 (6 with Members only badge); sections: 0

### publication-abbl-rse-factsheet-3-regulatory-context-fr.html
- body classes include `single-publication`, `postid-8596`
- h1: `ABBL RSE Factsheet 3-The regulatory context-FR`
- `html[lang]`: `en-US` although the summary is French
- date text: `Published on 27 December 2021`; membersOnly: true
- executive summary: 1 `p`, 336 characters, starts `La « Fiche RSE 3 – Contexte réglementaire » publiée par l’AB`
- PDF links: 1, href `https://membernet.abbl.lu/newDocRequest/J585JJ6SH7P759R762NFB8P67FM47B9C/20211227_ABBL_RSE_Factsheet_3TheregulatorycontextFR303.pdf`
- slider slides: 12; sections: 0

### news-one-year-into-dora.html (raw)
- body classes include `single-post`, `postid-8994`
- h1: `One year into DORA: turning compliance into resilience`
- category: `Law, Tax, Compliance`; date text: `Published on 26 November 2025`; `Published on` paragraphs in main: 2 (hero + author card)
- lead paragraph starts `On 26 November 2025, the ABBL and ALFI, in partnership with the CSSF`
- blocks (`[data-summary-content] > *`): 5 (5 `div`, 0 `section`); ignored blocks: 1
- h2 in body: 5; h2 outside ignored blocks: 4
- first h2: `A sector moving from obligation to transformation`; last h2: `The ABBL’s continued commitment` (in the ignored block); last non ignored h2: `Resilience as a shared responsibility`
- h3: 0; `p`: 16 (all non empty); `ul`: 3; `li`: 9; `img`: 0; `strong`: 27; `em`: 2; `a[href]` in body: 1 (`mailto:member-relations@abbl.lu`)
- per block (h2 / p / li): block 1 `A sector moving...` 4 / 3; block 2 `Supervisory insights...` 4 / 2; block 3 `What to expect in 2026` 1 / 4; block 4 `Resilience as a shared responsibility` 3 / 0; block 5 (ignored) 4 / 0
- TOC items: 0; `h2 > a[id]`: 0
- author: `Andrey Martovoy`, role `Senior Adviser - Innovation & Digital, ABBL`
- PDF links: 0; `#home-news-slider .swiper-slide`: 6; `#CybotCookiebotDialog`: 0

### news-one-year-into-dora-rendered.html (same page after JS)
- identical body counts: blocks 5, h2 5, `p` 16, `ul` 3, `li` 9
- TOC items (`ul[data-summary] > li > a[href^="#"]`): 4, hrefs `#a-sector-moving-from-obligation-to-transformation`, `#supervisory-insights-from-guidance-to-intensified-supervision`, `#what-to-expect-in-2026`, `#resilience-as-a-shared-responsibility`
- `[data-summary-content] h2 > a[id]`: 4 (same slugs); the 5th h2 (ignored block) has no anchor
- `h2.textContent` of the first heading is still exactly `A sector moving from obligation to transformation`
- `#CybotCookiebotDialog`: 1 (child of `body`, outside `main`, 0 headings inside)

### news-circular-26-906-governance-framework.html
- body classes include `single-post`, `postid-9793`
- h1: `Key takeways from ABBL/CSSF conference on Circular 26/906: what the new governance framework means for payment and e-money institutions` (the typo is in the source); `<title>` differs from `h1 + " | ABBL"`
- category: `Digital, Innovation, Payments`; date text: `Published on 25 March 2026`
- blocks: 11 (10 `div` + 1 `section`, the section is last); ignored blocks: 1 (the 10th)
- h2 in body: 10; outside ignored blocks: 9; h2 with `data-section-id`: 9; block 1 has no h2
- first h2: `A timely discussion for Luxembourg’s payments sector`; last h2: `Looking ahead to implementation` (inside the `section` block); ignored h2: `Access the presentation (members only)`
- h3: 1 (`Governance for Payment and E-money Institutions – CSSF Circular 26/906`, inside `article`); `article`: 1; `div.grid`: 10
- `p`: 50 with a spec compliant parser (45 with text, 3 image only, 2 empty); `ul`: 1; `li`: 1; `img`: 3
- `a[href]` in body: 3 (`/professionals/member-ecosystem/`, `/professionals/publications/`, `/publications/governance-for-payment-and-e-money-institutions-cssf-circular-26-906/`)
- PDF links: 0; elements with `data-start`: 87
- author: `Galina Miroshnichenko`; slider slides: 6
- (live rendered check, no fixture saved: the runtime TOC had 9 entries, first `#a-timely-discussion-for-luxembourgs-payments-sector`, last `#looking-ahead-to-implementation`)

### news-cssf-circular-26-906-key-milestone.html
- body classes include `single-post`, `postid-8966`
- h1: `CSSF Circular 26/906: a key milestone for PI and EMI governance`
- category: `Law, Tax, Compliance`; date text: `Published on 20 January 2026`
- blocks: 2; ignored blocks: 0; h2: 2 (`Key takeaways`, `ABBL advocacy`); h3: 0
- `p`: 4; `ul`: 2; `li`: 6 (4 in block 1, 2 in block 2); `img`: 0; `strong`: 13
- `a[href]` in body: 2, both external: `https://www.cssf.lu/fr/Document/circulaire-cssf-26-906/` (text `CSSF Circular 26/906`) and a `https://www.cssf.lu/fr/2026/01/nouvelle-circulaire-cssf-26-906-...` press release
- paragraphs fully wrapped in a single `strong`: 3 (2 bold sentences + the pseudo heading `Further information`, which is the last `p` before the second `ul`)
- PDF links: 0; author: `Galina Miroshnichenko`; slider slides: 6

### listing-publications.html (raw)
- body classes include `page-template-template-publications-index`, `page-id-128`
- h1: `Publications`; `#publications-search-mount`: 1 with 0 children; cards: 0; h3 in main: 0
- must be rejected by the adapter (not `single-publication`, not `single-post`)

### listing-publications-rendered.html
- `#publications-search-mount[data-v-app]`: 1; cards (`.ais-InfiniteHits a[href*="/publications/"]`): 15 (15 distinct hrefs); card `h3`: 15; category badges: 15; Members only cards: 1
- `.ais-Stats` text: `Publications found 424`; topic `select` options: 11; load more button text: `Load more publications`
- first card h3: `UEL press release announces the appointment of Charlotte Junck as Director, published on 15 September 2026`; last card h3: `ABBL Response to the EBA Discussion Paper on Credit Risk Framework Simplification`
- `Published on` paragraphs in main: 15 (all from cards); `a.download-publication`: 0; PDF links: 0
- must be rejected by the adapter

## 10. How the fixtures were obtained

- curl with a Chrome user agent: HTTP 200 on every request, no challenge. Used for all raw fixtures.
- headless Chrome (`pwfetch/fetch.mjs`, rendered DOM after `load`) for the two `-rendered` fixtures, to capture what JavaScript adds.
- Discovery: `https://www.abbl.lu/sitemap_index.xml` (Yoast): `publication-sitemap.xml` (450 URLs), `post-sitemap.xml` (384), `page-sitemap.xml` (128), `event-sitemap.xml`, `hot-topic-sitemap.xml` (5).
- Total size of the 9 fixtures: 2 479 768 bytes. Files are byte identical to what was fetched.
