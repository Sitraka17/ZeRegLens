# PDF fixtures

Text items of a few pages of three PDF files published by the CSSF, as `src/pdf/extract.ts` returned them.
The PDF files themselves are not in the repository. `manifest.json` gives the address, date, SHA-256 and the
pages kept of each file.

| File                           | What it tests                                                                                    |
| ------------------------------ | ------------------------------------------------------------------------------------------------ |
| `circular-cssf-24-847-en.json` | Points 1 to 28, bookmarks, contents page with structure tags, footnotes, Annex I not bookmarked  |
| `circular-cssf-24-847-fr.json` | The same pages in French. Some point numbers sit 3 pt above their text                           |
| `circular-cssf-12-552-en.json` | Numbering that restarts in Part II, contents pages with wrapped entries, header at the page foot |

An item is `[text, x, y, width, size, font, role?]`: PDF points from the bottom left corner, font as an index,
role from the structure tags of the file (`table`, `contents` or `note`). `load.ts` turns them back into
objects. Pages keep their printed number, bookmarks to a page left out are removed.

To refresh a fixture, download the file again, run `extractPdf` on it and keep the same pages, then update the
counts in the tests if the publisher changed the document.

## Copyright

These excerpts are third-party content. As stated in `tests/fixtures/README.md`, they are **not** covered by
the MIT licence of this repository and remain the property of the CSSF. They are kept for the sole purpose of
interoperability testing. If you are a rights holder and want a file removed, open an issue.
