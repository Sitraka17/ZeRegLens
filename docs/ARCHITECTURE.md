# Architecture

ZeRegLens is a Manifest V3 browser extension built with
[WXT](https://wxt.dev) (Preact, TypeScript strict, Vitest). One code base
builds three targets: Chrome (140+), Edge (140+) and Firefox (142+).

## Extension entry points

```
background.ts       Service worker. Restricts storage.local to trusted
                    contexts (each time the worker starts, on install and
                    on startup). Enables the toolbar button and the side
                    panel on supported tabs only, and follows site access
                    changes (permissions.onAdded / onRemoved). On Firefox
                    without site access, keeps the button enabled so the
                    sidebar can ask for it. After a first installation only,
                    opens the welcome page, once (claimWelcomePage).

content.ts          Declared in the manifest on the six supported sites,
                    loaded with every page, idle until the panel asks.
                    Reads no extension storage. Hands each request to a
                    PageSession (src/content/session.ts), which parses the
                    DOM through the adapter registry, tracks the visible
                    unit and injects cross-reference links inside closed
                    shadow roots.

sidepanel/          Preact app (Chrome/Edge side panel, Firefox sidebar):
                    search field and results (search.tsx), outline with
                    recitals and annexes groups, article detail, AI
                    summary, glossary, references, export controls,
                    first-run notice, rating prompt (Chrome build only).
                    On a PDF: the offer to read it, the progress, the
                    reason of a failure. On a page of a supported site
                    where no article is found: the start screen, a list of
                    texts to open.

options/            Preact app: AI mode, remote endpoint and its activation
                    screen, preferences (summary language, CSV separator,
                    page links), cache management, About (version, source
                    code and privacy policy links).

welcome/            Preact page of the package, opened once after a first
                    installation: how to open the panel and pin the button,
                    and the list of the start screen. Loads no remote file.
```

## Data flow

```
  Page DOM
     |
     | adapter.parseDocument()
     v
  content.ts / PageSession                       PanelClient
  (reads no extension storage)                   (src/ui/panel-client.ts)
     |                                                |
     |<--- reglens:get-document {disclosureAccepted} -|
     |---------------- RegDocument ------------------>|
     |<--- port: scroll-to, set-page-links -----------|
     |---- port: visible-unit, reference-clicked, --->|
     |           document-changed                     v
                                                 usePanel()
                                                 (src/ui/use-panel.ts)
                                                  |            |
                                                  v            v
                                    sidepanel/main.tsx     AI provider
                                    outline, detail,       (local or remote)
                                    glossary, refs,            |
                                    export controls            v
                                                           summary cache
                                                           (storage.local,
                                                            SHA-256 keyed)
```

The protocol (`src/core/messages.ts`):

- `reglens:get-document` (runtime message, panel to content script) asks for
  the parsed document. It carries `disclosureAccepted`, read by the panel
  from storage. Only an explicit `true` lets the page be read: a request
  without it is answered `consent-required` and withdraws the links and the
  parsed document of an earlier positive request.
- A port opened with `tabs.connect` carries the rest. Panel to content:
  `scroll-to` and `set-page-links`. The panel sends `set-page-links` right
  after the port opens, and again on every toggle and settings change; no
  link is injected before it arrives, and the choice is forgotten when the
  last port disconnects. Content to panel: `visible-unit`,
  `reference-clicked` and `document-changed`. Malformed messages are
  dropped (`isPanelToContent`, `isGetDocumentRequest`).

A tab that shows a PDF has no content script to ask. The panel offers to read
the file, and does it itself on a click:

```
  click on "Read this PDF"
     |
     v
  PanelClient.readPdf()  ---- import() on demand ---->  src/pdf/open.ts
                                                            |
                             the site of the tab  <-- GET --+  download.ts
                                                            |
                                              pdf.js worker +  extract.ts
                                                            |
  usePanel() <------------- RegDocument (pdf set) ----------+  parse.ts
```

From there the panel works as on a web page, with these differences:
`RegDocument.pdf` holds the page and height of each entry; there is no port,
so no page links and no unit in view (the panel shows the entry chosen last);
`scrollTo` writes the place in the fragment of the tab's address. Chrome and
Edge get `#page=12&view=FitH,<pixels from the top>` followed by a reload, once
the tab has reported the new address; Firefox gets
`#page=12&zoom=page-width,0,<points from the bottom>` and moves by itself. A
search result goes to its passage: `RegDocument.pdf.passages` holds the page and
height of each paragraph, and of each line that opens another page. The last
five files stay in the memory of the panel, so that coming back to a tab
makes no new request.

The panel keeps summaries and the unit in view per document identity (tab
id and URL without the fragment): a summary that arrives after the reader
moved to another document is dropped. The view of a document is keyed by the
same address, so that another document starts with an empty search field.

What the panel shows follows `PanelState` (`src/ui/panel-client.ts`). Two
states look alike and are kept apart: `unsupported` is a page of another site,
`no-text` a page of a supported site that no adapter reads (home page, act
summary, search results). `no-text`, and a document without a single entry,
give the start screen, with neither outline nor export.

Chrome and Edge give each tab a panel of its own: it keeps the tab it was opened
for (`ownTabId`) and ignores the others, so that a search or a download goes on
while another tab is in front, and no page is read where no panel was opened.
The Firefox sidebar, one per window, follows the active tab. The sections that
the reader opened or closed are therefore in `storage.session`, which all these
panels share and which the browser empties when it closes.

`scrollTo` announces the chosen entry at once. Until the page reaches it, or for
1.5 s at most (`SCROLL_SETTLE_MS`), the entries that the page passes on the way
are ignored: pressing j three times moves by three articles.

## Core modules (src/core/)

| Module            | Responsibility                                                                                                                                                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| model.ts          | `RegDocument`, `Article`, `Paragraph`, `Recital`, `Annex`, `OutlineNode`, `Reference`, `RefGraph`, `PageKind`                                                                                                                             |
| refs.ts           | Cross-reference detection (EN/FR lexicons), ranges, resolution, graph builder, `referenceTargets`                                                                                                                                         |
| act-links.ts      | EUR-Lex address of an act from its printed name (`actUrl`, `referenceActUrl`), or nothing when the name does not tell which act it is                                                                                                     |
| search.ts         | `buildSearchIndex(document)` and `search(index, query)`: headings and text, references first (with or without the name of the open act), singular of a plural, excerpts with the offsets of the matches, paragraph or page of the passage |
| glossary.ts       | Term matching against `data/glossary.json` (EN/FR, elided French forms), `keyTermsByUnit` for exports                                                                                                                                     |
| export.ts         | CSV, TSV, Markdown, JSON (schema version 3), `citedByText` for the clipboard, with OWASP formula injection protection, CSV separator rules, export notices                                                                                |
| settings.ts       | `AiMode`, `RemoteConfig`, `RemoteConsent` (the activation record), normalisation, loopback and plain-http checks, `aiModePatch`, `forgetApiKeyPatch`                                                                                      |
| storage.ts        | Load/save/watch over `storage.local`, open sections in `storage.session`, `claimWelcomePage`, `restrictStorageToTrustedContexts`. Not imported by the content script                                                                      |
| consent.ts        | First-run disclosure version and acceptance check                                                                                                                                                                                         |
| messages.ts       | Typed message protocol between content script and panel, with runtime guards                                                                                                                                                              |
| review.ts         | Rating prompt: Chrome build only, counts days of use, snooze and end                                                                                                                                                                      |
| urls.ts           | URL utilities                                                                                                                                                                                                                             |
| browser-compat.ts | Feature detection for cross-browser differences (Firefox `sidebarAction`, `isFirefoxBuild`)                                                                                                                                               |

## Adapter registry (src/adapters/)

Each adapter implements (`src/adapters/types.ts`):

```ts
interface SiteAdapter {
  readonly id: SourceId;
  /** Exact host names served by this adapter. Must be a subset of SUPPORTED_HOSTS. */
  readonly hosts: readonly string[];
  /** True when the legal text is injected client-side after load: parsed again on change. */
  readonly clientRendered?: boolean;
  /** Cheap URL check, must not touch the DOM. */
  matches(url: URL): boolean;
  /** Parses the page into a RegDocument, from the DOM only. Must not throw or modify the DOM. */
  parseDocument(dom: Document, context?: ParseContext): RegDocument;
}
```

`ParseContext` carries the page URL and an optional `ElementSink` (a map
from item id to its DOM element) that the content script uses to scroll to
units, recitals, annexes and outline nodes, and to inject links. The
returned `RegDocument` holds no DOM nodes.

`index.ts` holds the registry and `findAdapter(url)`; `hosts.ts` is the
single list of supported hosts, which feeds `host_permissions`, the content
script `matches` and the registry. `dom-utils.ts` and `generic.ts` (a
heading-driven parser for landing pages and guidelines) are shared helpers.
Adapters are pure functions over the DOM: they do not fetch, store state or
modify the page. Recitals and annexes are parsed by the EUR-Lex adapter.

## Content script (src/content/)

| Module       | Responsibility                                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| session.ts   | `PageSession`: the disclosure gate, parse on request, ports, page links preference, teardown when the last panel leaves |
| linker.ts    | Wraps printed references in a host element whose closed shadow root holds the link; `remove()` restores every text node |
| tracker.ts   | `VisibleUnitTracker`: IntersectionObserver that reports the unit in view                                                |
| highlight.ts | Scrolls to an element and flashes a frame in its own closed shadow root                                                 |

## PDF files (src/pdf/)

| Module      | Responsibility                                                                                                                                                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| open.ts     | `openPdf(url)`: download, then read. Loaded on the first click with everything below                                                                                      |
| download.ts | The network call site for PDFs: checks the address, follows no redirect, sends no cookie, stops at the size limit                                                         |
| index.ts    | `readPdf(bytes)`: extraction, then parsing. Never throws, gives a `RegDocument` or a reason                                                                               |
| pdfjs.ts    | The only place that loads pdf.js (legacy build: the standard one fails on Chrome 140) and its packaged worker                                                             |
| extract.ts  | Text items, structure tags and bookmarks, from bytes                                                                                                                      |
| lines.ts    | Items to lines and paragraphs, with their places: running lines, page numbers, contents pages and footnotes removed                                                       |
| headings.ts | Headings, from the bookmarks when they match the printed text, from the typography otherwise                                                                              |
| parse.ts    | Lines to a `RegDocument`: numbered points (`pt-12`, or `prt-II.pt-1` when the numbering restarts), articles, recitals, annexes, sections. Pure: no pdf.js, DOM or network |
| limits.ts   | 15 MB, 500 pages                                                                                                                                                          |

## AI layer (src/ai/)

```
index.ts            createAi(settings) -> Ai object; output language, availability
                    and download for the same language pair as the summary
provider.ts         AiProvider interface, ProviderAvailability, AiError codes and
                    reasons, OUTPUT_LANGUAGES (en, fr, de)
local.ts            Built-in browser AI: Summarizer and Prompt API (Gemini Nano on
                    Chrome 138+; Edge 158+ developer preview behind edge://flags)
remote.ts           OpenAI-compatible and Anthropic endpoints (the network call
                    site of the AI layer); the activation gate runs before every request,
                    redirects are not followed
data-collection.ts  Firefox websiteContent data collection permission: request
                    and check
prompts.ts          System and user prompts, fixed AI disclaimer per language
chunking.ts         Splits long units on paragraph, sentence and list boundaries
summarize.ts        Provider-independent pipeline: split, map, reduce, clean up,
                    strip model disclaimers and the Edge invisible watermark
cache.ts            SHA-256 keyed summary cache in storage.local
```

The ESLint config bans `fetch`, `XMLHttpRequest`, `WebSocket` and
`EventSource` in every file except `src/ai/remote.ts` and
`src/pdf/download.ts`, which gets `fetch` only. The build smoke test
(`tests/build/smoke.test.ts`) checks the sources and the built bundles of the
three targets: the chunk of each of these two files holds one `fetch` call,
and no other code of the extension holds a network primitive. pdf.js is the
exception to look at: the library can load a file from an address. The test
checks that ZeRegLens only gives it bytes, that its worker is the file of the
npm package, byte for byte, and that its chunk holds exactly the network code
of the pinned version, so that an update has to be reviewed.

Edge 158+ inserts an invisible watermark (U+200B U+034F U+2060 U+200B) into
the output of its built-in model. `summarize.ts` and `export.ts` remove it;
the visible notice shown with every summary marks the text as AI-generated
instead.

## UI glue (src/ui/)

| Module          | Responsibility                                                                                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| panel-client.ts | Finds the tab of the panel, injects the content script when needed, sends document requests, holds the port, reads PDFs on a click and moves the PDF viewer |
| use-panel.ts    | Preact hook: view model of the panel (document identity, summaries, AI availability and download, export data)                                              |
| use-sections.ts | Which sections are open, shared by every panel of the session                                                                                               |
| start-texts.ts  | The texts suggested on the start screen and the welcome page, in the language of the interface when the publisher has it                                    |
| start-list.tsx  | The list of these texts, with its styles (`start-list.css`)                                                                                                 |

The view of the search is in `src/entrypoints/sidepanel/search.tsx`. The words
found are marked with elements built from the offsets that `search()` gives,
never with an HTML string. A result does what the entry of the outline does:
both go through `scrollTo` with the same target (`divisionTarget` for a
chapter), plus the paragraph or the place of the passage. The query stays in the
state of the component; the index is built once per document (`searchIndexOf`).

## i18n

`browser.i18n.getMessage` with a typed `t(key)` wrapper over the
`MessageKey` type that WXT generates from the English catalogue. Three
locales: EN (default), FR and DE. `tests/i18n/locales.test.ts` enforces key
parity, placeholders, store length limits (in code points), French spacing,
accents, the canonical disclaimers and a deny-list of wording the legal
review ruled out.

## Privacy invariants

1. By default, processing happens locally in the browser. Text reaches the
   network only through `src/ai/remote.ts`, and only when the user has
   chosen remote AI, configured an endpoint and a model, activated that
   exact origin and model and, on Firefox, granted the `websiteContent`
   data collection permission. Leaving remote mode ends the activation. The
   gate runs again before every request, so a summary in progress stops at
   its next request once the activation ends. The only other request is the
   download of the PDF shown in the tab, from its own site, by
   `src/pdf/download.ts`: on a click, on the six hosts only, without cookies or
   redirects. It sends no text.
2. The summary cache key is `sum:` followed by the first 32 hex characters
   of SHA-256 over (URL without fragment, unit id, output language,
   SHA-256 of the text, and the provider: `local`, or `remote` with a
   SHA-256 of the endpoint origin and model). The stored entry holds the
   bullets, the output language, the provider, the model, the number of
   parts and an eviction counter: no URL, title or timestamp. At most 400
   entries, least recently used first out.
3. No `tabs` permission: the browser hides the URL and title of tabs outside
   the six hosts.
4. Host permissions are limited to the six supported domains.
5. The content script reads no extension storage. On Chrome and Edge (140
   or later, the manifest minimum), `storage.local` is also restricted to
   trusted contexts (extension pages and the service worker); Firefox does
   not support that restriction on `storage.local`.
6. A search query is neither stored nor sent. The links to other pages are
   opened by the browser on a click; no code of the extension requests them.
