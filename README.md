# ZeRegLens

Sovereign reading assistant for EU financial and cyber regulatory texts.
A browser extension that adds structure, cross-references, a glossary and
optional AI summaries to the pages you already read, without sending
anything to any server by default.

## What it does

Open a regulation on EUR-Lex, CSSF, EBA, ENISA, ABBL or BIS and click the
toolbar icon. A side panel appears with:

- **Outline** of the document (articles, recitals, chapters)
- **Cross-references** between articles, both cited and citing
- **Glossary** terms detected in each article, with definitions sourced from the acts themselves
- **AI summary** (optional, see below)
- **Export** to CSV, TSV, Markdown and JSON

## Supported sites

| Domain              | Content                                          |
| ------------------- | ------------------------------------------------ |
| eur-lex.europa.eu   | Official Journal, consolidated texts             |
| www.cssf.lu         | Circulars, regulations (EN/FR)                   |
| www.eba.europa.eu   | Guidelines, regulatory products, Single Rulebook |
| www.enisa.europa.eu | Publications, topic pages                        |
| www.abbl.lu         | Publications, articles                           |
| www.bis.org         | BCBS publications, Basel Framework               |

## AI providers

| Mode                | How it works                                           | Data sent                                                       |
| ------------------- | ------------------------------------------------------ | --------------------------------------------------------------- |
| **Local** (default) | Chrome Built-in AI / Gemini Nano                       | Nothing leaves the device                                       |
| **Remote** (opt-in) | Endpoint you configure (Mistral, Ollama, Anthropic...) | Article text only, to the URL you typed, after explicit consent |
| **Off**             | No AI at all                                           | Nothing                                                         |

Remote mode requires explicit per-endpoint, per-model consent. Changing the
endpoint or model resets the consent. See [PRIVACY.md](docs/PRIVACY.md).

## Install from source

```bash
npm ci
npm run build        # Chrome MV3
npm run build:edge   # Edge MV3
npm run build:firefox # Firefox MV3
```

Load the unpacked extension from `.output/chrome-mv3` (or the corresponding
directory for Edge/Firefox) in your browser's developer mode.

## Development

```bash
npm run dev          # HMR on Chrome
npm run dev:edge
npm run dev:firefox
npm run check        # lint + typecheck + test + build
```

## Test

```bash
npm test             # 1100+ unit and build smoke tests
npm run lint         # ESLint + Prettier
npm run typecheck    # TypeScript strict mode
```

## Project structure

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full map.

```
src/
  adapters/       one parser per supported site
  ai/             provider interface, local (Gemini Nano), remote, cache
  core/           document model, refs, glossary, export, settings, storage
  entrypoints/    background, content, sidepanel, options
  i18n/           typed t() over chrome.i18n
  ui/             Preact hooks bridging the panel client to the view
data/
  glossary.json   EN/FR term definitions sourced from the acts
public/
  _locales/       EN and FR message catalogues
  icon/           extension icons
tests/
  adapters/       one suite per adapter, driven by real HTML fixtures
  build/          smoke test on the unpacked build output
  core/           refs, glossary, export, settings
  fixtures/       real pages downloaded from each domain
  i18n/           locale key parity and format tests
```

## Permissions

See [docs/PERMISSIONS.md](docs/PERMISSIONS.md) for a line-by-line
justification of every permission requested.

## Privacy

See [docs/PRIVACY.md](docs/PRIVACY.md).

## Licence

[MIT](LICENSE)
