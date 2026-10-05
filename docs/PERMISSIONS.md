# Permissions

Every permission and host access requested by ZeRegLens is listed below
with its justification. No permission may be added without documenting it
here first.

## API permissions

| Permission                     | Why                                                                                                                                                                                                                                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sidePanel` (Chrome/Edge only) | Opens the reading panel next to the page. Firefox uses `sidebar_action` instead, which needs no extra permission.                                                                                                                                                                                                            |
| `storage`                      | Saves user settings (AI mode, preferences) and the summary cache in `storage.local`. Nothing is written to `storage.sync`: an API key must not travel through the browser vendor's sync service.                                                                                                                             |
| `scripting`                    | Injects the packaged content script into a supported tab that was already open before the extension was installed or updated, when the user opens the panel there (`src/ui/panel-client.ts`). Every other page of the six sites gets the content script from the manifest's `content_scripts`, loaded by the browser itself. |

## Permissions NOT requested

| Permission                             | Why it is absent                                                                                                                                                                                                                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tabs`                                 | Not needed: without it the browser hides the URL and title of every tab outside the six hosts below. `tabs.query` serves only to switch the toolbar button and the panel on or off per tab (service worker) and to find the active tab (panel); both see the URL of tabs on the six hosts only. |
| `activeTab`                            | Not needed: `scripting` with `host_permissions` is more explicit about which sites are accessed.                                                                                                                                                                                                |
| `webRequest` / `declarativeNetRequest` | The extension never intercepts, blocks or modifies network traffic.                                                                                                                                                                                                                             |
| `cookies`                              | The extension never reads or writes cookies.                                                                                                                                                                                                                                                    |
| `history` / `bookmarks`                | Not relevant to the extension's purpose.                                                                                                                                                                                                                                                        |

## Host permissions

Each domain corresponds to one site adapter (parser). The manifest
declares the content script (`content_scripts`, `run_at: document_idle`) on
these six domains and no other, so the browser loads it automatically with
every page of these sites. It stays idle: it reads nothing from the page
before the user has accepted the first-run notice and opened the panel, and
the only changes it makes to the page are the cross-reference links (the
"Page links" option turns them off) and a short frame around the section the
user jumps to. Host access also gives the service worker the URL of tabs on
these domains only: that is how it enables the toolbar button and the panel
there without the `tabs` permission.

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

## Firefox-specific

Firefox does not support the `sidePanel` API. The extension uses
`sidebar_action` instead, which is built-in to the browser and needs no
permission.

The `data_collection_permissions` block declares:

- `required: ["none"]` (nothing is collected by default)
- `optional: ["websiteContent"]` (article text is sent only when the user
  enables remote AI and grants explicit consent)
