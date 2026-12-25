# Store screenshots of ZeRegLens 0.2.0

Real captures of ZeRegLens 0.2.0, made on 2026-12-25. They replace the 0.1.2
set (`store-screenshots/v0.1.2/`, kept as an archive), which shows a panel
without the search field, the PDF files and the other acts. The five mock-ups at
the root of `store-screenshots/` must not be uploaded either.

Every image is 1280x800, PNG, 24-bit RGB without an alpha channel.

- `en/`: five images for the English listing, and for the German listing, which
  has no set of its own.
- `fr/`: five images for the French listing.

## English set

| File                                     | Page                                    | Shows                                                                                                                                                                           |
| ---------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `1-cssf-circular-pdf.png`                | Circular CSSF 22/806, PDF file, page 28 | Point 77, "The outsourcing agreement shall set out", in the PDF viewer of the browser. Panel: the outline with page numbers, what point 77 cites, what cites it, the other acts |
| `2-dora-search.png`                      | DORA on EUR-Lex, Article 28(2) and (3)  | The search "register of information": 3 results, grouped by kind, the first one open and the page at the passage                                                                |
| `3-dora-article-28-cross-references.png` | DORA on EUR-Lex, start of Article 28    | "Cited by" with its Copy button (Articles 29, 31 and 42), then "Other acts". Links in the text of the page                                                                      |
| `4-nis2-article-23-glossary.png`         | NIS 2 on EUR-Lex, start of Article 23   | The glossary of the article: "incident" and "cyber threat" with their sources                                                                                                   |
| `5-settings.png`                         | Settings page, default state            | The AI provider (local, remote, off) and the preferences                                                                                                                        |

## French set

| File                                     | Page                                            | Shows                                                                                                                       |
| ---------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `1-cssf-circular-pdf.png`                | Circulaire CSSF 22/806, PDF file, page 30       | The same point 77 as in English                                                                                             |
| `2-dora-search.png`                      | DORA on EUR-Lex, article 28, paragraphs 2 and 3 | The search "registre d'informations": 5 results. Articles 11 and 39 hold the two words apart, so they come after Article 28 |
| `3-dora-article-28-cross-references.png` | DORA on EUR-Lex, start of Article 28            | The same as in English                                                                                                      |
| `4-dora-article-30-glossary.png`         | DORA on EUR-Lex, start of Article 30            | The glossary of the article "Principales dispositions contractuelles". Not NIS 2 as in English: see below                   |
| `5-settings.png`                         | Settings page, default state                    | The same as in English                                                                                                      |

## What differs from the plan, and why

- **No French NIS 2.** EUR-Lex answered the French page of NIS 2 with a robot
  check (one try, 2026-12-25). It was neither solved nor worked around, and no
  saved copy exists. The fourth French image shows DORA, Article 30, instead.
- **No link in the "Other acts" of image 3.** Article 28 of DORA names three
  regulations at once ("Regulations (EU) No 1093/2010, (EU) No 1094/2010 and
  (EU) No 1095/2010"). The panel makes a link only when a reference names one
  act, so the list is plain text here. Articles 19, 26 and 47 of DORA show the
  links with their arrow.

## How they were made

- Extension: the Chrome build of 0.2.0 of 2026-12-25, 14:34, loaded unpacked in
  Chrome for Testing 159.0.8154.112, headless, light theme, a fresh profile for
  each run, interface in English for `en/` and in French for `fr/`.
- Size: a display scale of 125 % (set in the browser, not an enlargement of the
  images), so that the text stays readable when a store shows them at half size.
- Layout: the page on the left (829 px), a line of 1 px in the border color of
  the panel, the panel on the right (450 px). The panel is the extension's own
  `sidepanel.html`, attached to the tab of the page. The two halves were captured
  one after the other and put side by side; the line covers the last pixel column
  of the page. Nothing was drawn, added or retouched. The settings page fills the
  window.
- Pages: no live page is in the images. Saved copies were served at their own
  address, so the panel reads them as it reads the site:
  - DORA in English: the page and the files that EUR-Lex sent on 2026-12-25;
  - DORA in French and NIS 2 in English: `tests/fixtures/eurlex/`, saved on
    2026-09-18, with the style sheets of EUR-Lex received on 2026-12-25. These
    copies hold the frame that a script of EUR-Lex puts around the text. It was
    taken out before serving, because the same script adds it again and the
    margins would be doubled. The text was not changed;
  - CSSF circular: the two files of the CSSF, saved on 2026-12-24, at
    `cssf22_806eng.pdf` and `cssf22_806.pdf`.
- Actions, all of them a reader's: "Read this PDF", a click on the point or the
  article, a search and a click on its first result, one section of the detail
  open and the others closed, scrolling. The thumbnails of the PDF viewer and the
  table of contents bar of EUR-Lex were closed (in French, with the function that
  its button calls). The scroll positions were chosen so that no line is cut in
  two at an edge.
- The first-run notice was accepted beforehand in the storage of the profile.
- AI was turned off on the settings page before the images of the panel (grey "AI
  is off" badge), because the capture browser has no built-in model. "Download
  model" was not clicked. No image shows an AI summary.
- No cookie banner, robot check, test address or personal data is in the images.

## Before reuse

A German set is missing. The cross-references are detected in English and French
texts only, and the glossary has no German entries, so it would show less.

These are Chrome captures: check them against the Firefox build before using them
on Firefox Add-ons. Capture again after any change to the panel or to the settings
page, and update this file.
