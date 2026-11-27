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
- **Cross-references** between articles, both cited and citing, detected in
  English and French texts. Ranges ("Articles 5 to 14", "Article 2(1),
  points (a) to (d)") count as one reference; references to other acts are
  listed separately. Optional clickable links in the page.
- **Glossary**: 68 terms from EU financial and cyber acts, found in each
  article (English and French texts). About half of the definitions are
  quoted word for word from the act that defines the term; the others are
  marked as summaries, general terms, authorities or act descriptions, with
  their reference.
- **AI summary** (optional, see below), with the model that produced it.
- **Export** to CSV, TSV, Markdown and JSON: one entry per article with its
  title, AI summary (if generated, with the AI summary notice), key terms,
  references and a link back to the article. Markdown and JSON exports
  record the export date and the ZeRegLens version.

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
  core/           document model, refs, glossary, export, settings, storage,
                  messages, review prompt
  entrypoints/    background, content, sidepanel, options
  i18n/           typed t() over browser.i18n
  ui/             panel client and the Preact hook behind the panel view
data/
  glossary.json   68 EN/FR entries with their legal references
public/
  _locales/       EN, FR and DE message catalogues
  icon/           extension icons
tests/
  adapters/       one suite per adapter, driven by real HTML fixtures
  ai/             providers, prompts, chunking, summary pipeline, cache
  build/          smoke test on the three built extensions
  content/        page session, linker, panel to page protocol
  core/           refs, glossary and its data, export, settings, storage, review
  entrypoints/    background and content script
  fixtures/       real pages downloaded from each domain
  helpers/        timing helper
  i18n/           locale parity, lengths, typography and wording tests
  ui/             panel view model, panel and settings views
```

## Permissions

See [docs/PERMISSIONS.md](docs/PERMISSIONS.md) for a line-by-line
justification of every permission requested.

## Privacy

See [docs/PRIVACY.md](docs/PRIVACY.md) (English, French, German).

## License

[MIT](LICENSE). Source code is available on GitHub. Security and compliance
depend on the specific deployment, configuration, and use.
