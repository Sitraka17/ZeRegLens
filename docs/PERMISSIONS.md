# Permissions

Every permission and host access requested by ZeRegLens is listed below
with its justification. No permission may be added without documenting it
here first.

## API permissions

| Permission                     | Why                                                                                                                                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sidePanel` (Chrome/Edge only) | Opens the reading panel next to the page. Firefox uses `sidebar_action` instead, which needs no extra permission.                                                                                |
| `storage`                      | Saves user settings (AI mode, preferences) and the summary cache in `storage.local`. Nothing is written to `storage.sync`: an API key must not travel through the browser vendor's sync service. |
| `scripting`                    | Injects the content script into supported pages on demand, only when the user clicks the toolbar icon.                                                                                           |

## Permissions NOT requested

| Permission                             | Why it is absent                                                                                 |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `tabs`                                 | The extension never enumerates or reads the user's tabs.                                         |
| `activeTab`                            | Not needed: `scripting` with `host_permissions` is more explicit about which sites are accessed. |
| `webRequest` / `declarativeNetRequest` | The extension never intercepts, blocks or modifies network traffic.                              |
| `cookies`                              | The extension never reads or writes cookies.                                                     |
| `history` / `bookmarks`                | Not relevant to the extension's purpose.                                                         |

## Host permissions

Each domain corresponds to one site adapter (parser). The extension's
content script is injected only into pages on these domains, only when the
user activates the extension.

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
