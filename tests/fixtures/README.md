# Test fixtures

Real pages saved on 2026-09-18 from the six supported sites, so that the site adapters are tested
against the markup that users actually see. Nothing here is loaded by the extension itself.

| Folder    | Site                | Fetched with                                                        |
| --------- | ------------------- | ------------------------------------------------------------------- |
| `eurlex/` | eur-lex.europa.eu   | headless Chrome (EUR-Lex answers `curl` with an AWS WAF challenge)  |
| `cssf/`   | www.cssf.lu         | `curl`                                                              |
| `eba/`    | www.eba.europa.eu   | `curl`                                                              |
| `enisa/`  | www.enisa.europa.eu | `curl`                                                              |
| `abbl/`   | www.abbl.lu         | `curl`, plus headless Chrome where the page is completed by scripts |
| `bis/`    | www.bis.org         | `curl`, plus headless Chrome for the Basel Framework                |

Each folder holds:

- `manifest.json`: source URL, date and method for every file;
- `NOTES.md`: the DOM ground truth the adapter was written from (selectors, real excerpts, pitfalls,
  counts asserted by the tests). Read it before touching an adapter;
- the pages, byte for byte as fetched.

To refresh a fixture, fetch the URL listed in `manifest.json` again with the listed method
(`scripts/fetch-page.mjs` drives a local Chrome for the pages that need one), then update the counts in
the tests if the publisher changed the document.

## Copyright

These files are third-party content. They are **not** covered by the MIT licence of this repository and
remain the property of their respective publishers (European Union for EUR-Lex, EBA and ENISA pages;
CSSF; ABBL; Bank for International Settlements). They are kept here unmodified, for the sole purpose of
interoperability testing. EUR-Lex content is reusable under the conditions published at
https://eur-lex.europa.eu/content/legal-notice/legal-notice.html. If you are a rights holder and want a
file removed, open an issue.
