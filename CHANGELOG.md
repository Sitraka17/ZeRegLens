# Changelog

## 0.1.0 (2026-09-18)

Initial release.

### Features

- **Six site adapters**: EUR-Lex (Official Journal, consolidated texts), CSSF, EBA (including Interactive Single Rulebook), ENISA, ABBL, BIS (BCBS, Basel Framework)
- **Document outline** with articles, recitals, chapters, sections
- **Cross-reference detection** (EN and FR) with citation graph (cited / cited by)
- **Glossary** with 100+ terms sourced from the acts, matched per article
- **AI summaries**: local via Chrome Built-in AI (Gemini Nano), optional remote (OpenAI-compatible, Anthropic) with explicit per-endpoint consent
- **Export** to CSV, TSV (clipboard), Markdown and JSON with OWASP formula injection protection
- **Locales**: English and French
- **Privacy by design**: no data leaves the device by default, SHA-256 keyed cache, no tabs permission, no analytics
- **Targets**: Chrome MV3, Edge MV3, Firefox MV3
