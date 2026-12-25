# ZeRegLens

Navigation and reading aid for EU financial and cyber regulatory texts.
A browser extension for Chrome, Edge and Firefox that adds an outline,
cross-references, a glossary and optional AI summaries to the pages you
already read. By default, processing happens locally in your browser. Text
is sent only if you turn on remote AI, and only to the endpoint you choose.

Showcase page: [sitraka.lu/zereglens](https://sitraka.lu/zereglens/)

## What it does

Open a regulation on EUR-Lex, CSSF, EBA, ENISA, ABBL or BIS and click the
toolbar icon. A side panel (a sidebar on Firefox) appears with:

- **Outline** of the document: parts, titles, chapters, sections and
  articles. On EUR-Lex, recitals and annexes are listed in two groups at the
  end, collapsed until opened. Each entry scrolls the page to it.
- **Search** in the headings and the text of the document, recitals and
  annexes included. Results are grouped by kind, with the matching words
  marked, and open like the entries of the outline. `/` goes to the field,
  the arrow keys move in the results, Escape goes back to the list. A
  reference such as "28(3)" brings Article 28 first.
- **Cross-references** between articles, both cited and citing, detected in
  English and French texts. Ranges ("Articles 5 to 14", "Article 2(1),
  points (a) to (d)") count as one reference; references to other acts are
  listed separately, with a link to EUR-Lex when the name tells which act it
  is. The link opens the act as first published, not its consolidated version.
  The "Cited by" list has a Copy button. Optional clickable links in web
  pages.
- **Glossary**: 68 terms from EU financial and cyber acts, found in each
  article (English and French texts). About half of the definitions are
  quoted word for word from the act that defines the term; the others are
  marked as summaries, general terms, authorities or act descriptions, with
  their reference.
- **AI summary** (optional, see below), with the model that produced it.
- **Export** to CSV, TSV, Markdown and JSON: one entry per article with its
  title, AI summary (if generated, with the AI summary notice), key terms,
  references, the articles that cite it and a link back to the article. Markdown and JSON exports
  record the export date and the ZeRegLens version.
- **PDF files**: when the tab shows a PDF of one of these sites, the panel
  offers to read it. After you click **Read this PDF**, the features above
  work on its text, and each entry moves the PDF viewer of the browser to
  the right page. On a CSSF, EBA or BIS landing page, a button opens the PDF of the
  document. Limits: 15 MB and 500 pages; scanned files have no text to read.
  The text is rebuilt from the layout of the pages, so headings can be
  missed or cut, and the footnotes are left out: check the original.

On a page of these sites where the panel finds no articles, such as a home page
or a list of search results, it suggests a few texts to open. The same list is on a
page shown once, after the first installation.

The interface is available in English, French and German.

## Disclaimer

Navigation and reading aid only. Not legal advice. Verify all content
against official sources.

## AI providers

| Mode                | How it works                                                                                                                             | Where the article text goes                                                                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local** (default) | AI built into the browser: Gemini Nano on Chrome 138+; on Edge 158+, a developer preview behind `edge://flags`. Not available on Firefox | Processed locally, in your browser                                                                                                                                              |
| **Remote** (opt-in) | Endpoint you configure: OpenAI-compatible (Mistral, Ollama, LM Studio, vLLM...) or Anthropic                                             | Sent to the URL you typed, after explicit activation: article text, number and heading, start of the document title, summary instructions, model name and API key (in a header) |
| **Off**             | No AI                                                                                                                                    | No AI processing                                                                                                                                                                |

Every summary carries this notice: "AI-generated summary for reading
assistance only. Always verify against the original text. This does not
constitute legal advice or an official interpretation."

Remote mode requires an explicit activation for the exact endpoint origin
and model. Changing a remote AI field, switching back to local AI or
turning AI off ends the activation, and "Forget API key" erases the stored
key. A plain http endpoint on a host other than this computer gets an extra
warning. On Firefox, the activation also asks for the browser's optional
"website content" data collection permission, and the remote provider
refuses to send without it. These checks run before every request, so a
summary in progress stops at its next request when the activation ends.
Redirects from the endpoint are not followed. See
[PRIVACY.md](docs/PRIVACY.md).

Local AI on Chrome needs Chrome 138 or later on a desktop computer that
meets Google's hardware requirements for built-in AI; the panel offers a
**Download model** button the first time. Every feature other than
summaries works without AI.

## Network requests

The extension itself makes a request in two cases, each after a click of
yours:

- **Read this PDF** downloads the file shown in the tab once more, from the
  same publisher site, over https, without cookies. No other address is
  accepted and redirects are not followed. The file is then read in your
  browser and is not saved by the extension.
- **Summarize**, in Remote mode only, sends the article text to the endpoint
  you activated.

Everything else is the browser at work: the pages and links you open, the PDF viewer
(on Chrome and Edge, choosing an entry of a PDF reloads the tab at the right
page), and the download of the local AI model from its vendor.

## Install from source

Requires Node.js 22.12 or later.

```bash
npm ci
npm run build        # Chrome MV3
npm run build:edge   # Edge MV3
npm run build:firefox # Firefox MV3
npm run build:all    # the three targets
```

Load the unpacked extension from `.output/chrome-mv3` (or `edge-mv3`,
`firefox-mv3`) in your browser's developer mode. The Chrome and Edge builds
need version 140 or later, the Firefox build Firefox 142 or later.

## Development

```bash
npm run dev          # HMR on Chrome
npm run dev:edge
npm run dev:firefox
npm run check        # lint, typecheck, test, build:all, test:build
```

## Test

```bash
npm test             # unit tests (build smoke tests excluded)
npm run test:build   # smoke tests on the built extensions (after build:all)
npm run lint         # ESLint + Prettier
npm run typecheck    # wxt prepare, then TypeScript strict mode
```

Timing tests compare a median against a budget. Budgets are multiplied by
`PERF_BUDGET_FACTOR` (3 when `CI` is set, 1 otherwise): set it higher on a
slow machine.

## Project structure

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full map.

```
src/
  adapters/       one parser per supported site, registry, host list
  ai/             provider interface, local (browser built-in AI), remote,
                  chunking, summary pipeline, prompts, cache
  content/        page session, cross-reference linker, visible unit tracker
  core/           document model, refs, links to other acts, search, glossary,
                  export, settings, storage, messages, review prompt
  entrypoints/    background, content, sidepanel, options, welcome
  i18n/           typed t() over browser.i18n
  pdf/            PDF download, text extraction with pdf.js, parser
  ui/             panel client, the Preact hooks behind the panel view, and the
                  texts suggested on the start screen and the welcome page
data/
  glossary.json   68 EN/FR entries with their legal references
public/
  _locales/       EN, FR and DE message catalogues
  icon/           extension icons
  THIRD-PARTY-NOTICES.txt  licenses of the bundled software
tests/
  adapters/       one suite per adapter, driven by real HTML fixtures
  ai/             providers, prompts, chunking, summary pipeline, cache
  build/          smoke test on the three built extensions
  content/        page session, linker, panel to page protocol
  core/           refs, links to other acts, search, glossary and its data,
                  export, settings, storage, review
  entrypoints/    background and content script
  fixtures/       real pages downloaded from each domain
  helpers/        timing and contrast helpers
  i18n/           locale parity, lengths, typography, wording and store texts
  pdf/            PDF download, extraction and parser, on excerpts of circulars
  ui/             panel view model, panel, settings and welcome views,
                  color contrast
```

## Permissions

See [docs/PERMISSIONS.md](docs/PERMISSIONS.md) for a line-by-line
justification of every permission requested.

## Privacy

See [docs/PRIVACY.md](docs/PRIVACY.md) (English, French, German).

## License

[MIT](LICENSE). The extension bundles [pdf.js](https://github.com/mozilla/pdf.js)
(Mozilla, Apache License 2.0), core-js and Preact (MIT). The pdf.js worker includes a
Brotli decoder and qcms (MIT), and glue code for openjpeg (BSD) and jbig2 (Apache 2.0). Their licenses are in
[THIRD-PARTY-NOTICES.txt](public/THIRD-PARTY-NOTICES.txt), packaged with the
extension and linked from Settings. Source code is available on GitHub. Security and compliance
depend on the specific deployment, configuration, and use.
