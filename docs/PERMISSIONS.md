# Permissions

Every permission and host access requested by ZeRegLens is listed below
with its justification. No permission may be added without documenting it
here first. `tests/build/smoke.test.ts` checks the built manifests of the
three targets against this set.

## API permissions

| Permission                     | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sidePanel` (Chrome/Edge only) | Opens the reading panel next to the page. Firefox uses `sidebar_action` instead, which needs no extra permission.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `storage`                      | Saves in `storage.local`: the user settings (AI mode, preferences and, when remote AI is set up, the endpoint, model, API key and the activation given for them), the first-run choice, the summary cache, a mark that the welcome page has been opened (`welcomeShown`) and, on the Chrome build only, a local count of the days the panel was used and the user's answer to the rating prompt (no page, URL or document is recorded). In `storage.session`, which the browser keeps in memory and empties when it closes: which sections of the panel the user opened or closed. Nothing is written to `storage.sync`: an API key must not travel through the browser vendor's sync service. On Chrome and Edge, `storage.local` is restricted to the extension's own pages and service worker (`storage.local.setAccessLevel`, `TRUSTED_CONTEXTS`, accepted on `local` from version 140, the manifest minimum). |
| `scripting`                    | Injects the packaged content script into a supported tab that was already open before the extension was installed or updated, when the user opens the panel there (`src/ui/panel-client.ts`). Every other page of the six sites gets the content script from the manifest's `content_scripts`, loaded by the browser itself.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## Permissions NOT requested

| Permission                             | Why it is absent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tabs`                                 | Not needed: without it the browser hides the URL and title of every tab outside the six hosts below. `tabs.query` serves only to switch the toolbar button and the panel on or off per tab (service worker, at install, at startup and when site access changes) and, when the panel opens, to find the tab it belongs to; both see the URL of tabs on the six hosts only. On Chrome and Edge the panel then stays on that tab, which it reads again with `tabs.get`; the Firefox sidebar, one per window, follows the active tab. For a PDF, the panel also calls `tabs.update` and `tabs.reload` on its tab, to open the file from a landing page and to move the PDF viewer, and `tabs.update` to open a text chosen on the start screen; none of them needs the permission. `tabs.create` opens the packaged welcome page, once, after a first installation. |
| `activeTab`                            | Not needed: `scripting` with `host_permissions` is more explicit about which sites are accessed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `webRequest` / `declarativeNetRequest` | The extension does not intercept, block or modify network traffic.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `cookies`                              | The extension does not read or write cookies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `history` / `bookmarks`                | Not relevant to the extension's purpose.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Host permissions

Each domain corresponds to one site adapter (parser). The manifest
declares the content script (`content_scripts`, `run_at: document_idle`) on
these six domains and no other, so the browser loads it automatically with
every page of these sites. It stays idle: it reads nothing from the page
until a document request from the side panel says that the user has
accepted the first-run notice, and the only changes it makes to the page
are the cross-reference links (the "Page links" option turns them off; no
link is injected before the panel has sent that choice) and a short frame
around the section the user jumps to. The content script reads no extension
storage on any browser: the panel sends it the first-run choice and the
page links choice. Host access also gives the service worker the URL of
tabs on these domains only: that is how it enables the toolbar button and
the panel there without the `tabs` permission.

The toolbar button stays limited to these sites. After a first installation
(never after an update), the service worker opens one page of the package,
`welcome.html`, which says how to open the panel and links to a few texts of
these sites. A mark in `storage.local` keeps it from opening again. It loads no
remote file and reads no web page.

Host access has one more use, since 0.2.0: it lets the panel download the PDF
that the tab shows, when the user clicks "Read this PDF" (see below). It is
the same six hosts: no permission was added.

| Host                            | Content parsed                                       |
| ------------------------------- | ---------------------------------------------------- |
| `https://eur-lex.europa.eu/*`   | EU Official Journal, consolidated texts              |
| `https://www.cssf.lu/*`         | CSSF circulars and regulations                       |
| `https://www.eba.europa.eu/*`   | EBA guidelines, regulatory products, Single Rulebook |
| `https://www.enisa.europa.eu/*` | ENISA publications and topic pages                   |
| `https://www.abbl.lu/*`         | ABBL publications and articles                       |
| `https://www.bis.org/*`         | BIS/BCBS publications and Basel Framework            |

Bare domains (e.g. `cssf.lu`) redirect to `www.cssf.lu`, so only the
canonical `www.` host is declared: least privilege.

The service worker listens to `permissions.onAdded` and
`permissions.onRemoved`, so the toolbar button follows a change of site
access without waiting for the next navigation. On Chrome and Edge, site
access is managed from the browser's extensions menu or the extension's
details page.

## PDF files

The browser's PDF viewer gives an extension no access to the text, so the
panel has to get the file itself. `src/pdf/download.ts` does it, under these
conditions:

- only after a click on "Read this PDF" (or "Retry"), once the first-run
  notice is accepted. The screen with the button says what will happen and
  names the site;
- one GET request for the address shown in the tab, over https, on one of the
  six hosts, default port. Any other address is refused before the request;
- redirects are not followed, whatever their target: the reading stops and
  the panel says so;
- no cookie, no referrer, no body, no copy in the browser's cache
  (`credentials: 'omit'`, `referrerPolicy: 'no-referrer'`,
  `cache: 'no-store'`);
- the transfer stops at 15 MB. Files over 500 pages are not read.

The file is read in the panel by the packaged pdf.js, which receives bytes and
never an address. The text stays in the memory of the panel (the last five
files) and is gone when the panel closes; it is not written to
`storage.local`.

To show an entry, the panel changes the fragment of the tab's address
(`#page=12...`). On Chrome and Edge it then reloads the tab, because their
viewer reads the fragment only when it loads: the browser may ask the site for
the file again, as with any reload.

## Links

A reference to another EU act is a normal link to EUR-Lex, opened by the
browser in a new tab (`rel="noopener noreferrer"`), as are the texts of the
welcome page. On the start screen, a click opens the text in the current tab.
None of this needs a permission, and the extension requests nothing itself.

## Remote AI endpoint

The optional remote AI endpoint is not a host permission: the user types
its URL in Settings, and `src/ai/remote.ts` (with `src/pdf/download.ts`, one
of the two files allowed to make a network request) sends to it only after the
user has activated that exact origin and model on the activation screen, and, on Firefox, granted the
data collection permission described below. These checks run again before
every request, so a long article split into several requests stops at the
next one when the activation ends. Redirects from the endpoint are not
followed.

## Firefox-specific

Firefox does not support the `sidePanel` API. The extension uses
`sidebar_action` instead, which is built into the browser and needs no
permission. The Firefox build requires Firefox 142 or later.

### Site access

Firefox lets users withhold or withdraw site access (about:addons,
ZeRegLens, Permissions and data tab). The browser then hides the URL of
every tab, so the toolbar button stays enabled on every tab and the sidebar
shows a screen that asks for site access ("Grant permission"). Granting it
from that screen reloads the panel at once. Turning the six sites back on in
about:addons also takes effect at once for the toolbar button, without
waiting for the next navigation.

### Data collection permissions

The `data_collection_permissions` block declares:

- `required: ["none"]`: by default, nothing is collected, and processing
  happens locally in the browser. The download of a PDF does not change this:
  the site only gets the address it has just served to the tab, and the text
  read from the file is not sent, unless the user summarizes it with the remote
  AI they activated.
- `optional: ["websiteContent"]`: the text of the article to summarize is
  sent to the remote AI endpoint the user typed. Two steps are needed
  before anything is sent:
  1. the activation screen in Settings, which names the exact origin and
     model;
  2. the browser's own prompt: the activation button calls
     `permissions.request({ data_collection: ["websiteContent"] })` as the
     first statement of its click handler. The activation is saved only if
     the user allows it.

`authenticationInfo` is not declared: the API key the user may type is
their own credential for the endpoint they typed, sent only to that
endpoint in a request header (`src/ai/remote.ts`), and disclosed in the AMO
description and in PRIVACY.md. The Chrome Web Store form asks what the
extension handles, wherever it goes: there, "Authentication information" is
ticked (`docs/STORE_LISTING.md`, Data usage).

The remote provider checks the permission again before every request (each
part of a long article, and the merge) and refuses to send when it is
missing. The user can withdraw it at any time in about:addons (Permissions
and data tab, where Firefox labels it "Share website content with extension
developer", although the text goes to the endpoint the user configured, not
to the developer); the settings page then shows that the activation must be
renewed, and the panel explains why remote AI is blocked. If the user
allows it again in about:addons, summaries resume for the endpoint and
model that were activated.
