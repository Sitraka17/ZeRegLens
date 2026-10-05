# Store listing

## Chrome Web Store / Edge Add-ons

### Name

ZeRegLens

### Short description (132 chars)

Local-first reading assistant for EU regulatory texts. Outline, cross-references, glossary and local AI summaries. No data sent.

### Description

ZeRegLens is a reading assistant for EU regulatory texts. It adds a side panel to your browser that parses the regulation you are reading and gives you a navigable outline, bidirectional cross-references, a glossary of legal terms, AI-powered summaries, and structured export.

By default, all processing runs locally in your browser. No account is needed.


HOW IT WORKS

Open a regulation on one of the six supported publishing platforms, then click the toolbar icon. A side panel appears with the full reading toolkit. The extension detects the document structure automatically.


DOCUMENT OUTLINE

The extension parses the page and builds a hierarchical outline of the regulation: titles, chapters, sections, articles, and recitals. Click any heading to scroll the page to that section. A marker shows which section is currently visible.


CROSS-REFERENCES

Regulatory articles constantly reference other articles. ZeRegLens detects these references in both English and French and builds a two-way graph. For each article, you see which articles it cites and which articles cite it. Clickable links are injected into the page text so you can jump to any referenced article.


GLOSSARY

The extension ships with a built-in glossary of 68 legal terms drawn from EU financial and cybersecurity acts. For the article you are reading, the panel lists every glossary term found in its text, with its definition and its legal source. Matching is precise: longest match wins, acronyms are case-sensitive, and matches respect word boundaries.

The glossary covers texts in English and French.


AI SUMMARIES

ZeRegLens can generate a plain-language summary of any article. By default, summaries are produced locally using Chrome Built-in AI (Gemini Nano), meaning the text never leaves your computer and no API key is needed.

Summaries keep the modal verbs of the text: binding obligations ("shall"), permissions ("may") and recommendations ("should") carry distinct legal weight in regulatory texts.

An optional remote mode lets you connect your own AI endpoint. Remote AI requires explicit consent on a screen that names the exact server and model. Only the article you summarise is sent (its text, number and heading, and the start of the document title); the page URL, browsing history, and identity are never transmitted.

Summaries are cached locally under SHA-256 hashed keys. You can clear the cache at any time.


EXPORT

You can export the panel data in four formats: CSV, TSV (copied to the clipboard), Markdown and JSON. There is one entry per article: its number and title, the summary if you generated one, the cross-references it makes and a link back to the article in the page. Cell values are escaped to prevent formula injection when opening files in a spreadsheet.


PRIVACY

By default, all processing runs in your browser. The extension makes zero network requests in its default configuration. It collects no personal data, no usage data, and sends no analytics or telemetry. The only possible network call is the optional remote AI endpoint that you configure yourself.

Permissions declared in the manifest: sidePanel (shows the reading panel), storage (keeps your settings and the summary cache in the browser's local storage, on your computer; nothing is synced), scripting (loads the content script into a tab of a supported site that was already open before the extension was installed or updated, when you open the panel there). Site access: read and change pages on six sites only, over HTTPS: eur-lex.europa.eu, www.cssf.lu, www.eba.europa.eu, www.enisa.europa.eu, www.abbl.lu and www.bis.org. On these six sites, the browser loads the extension's content script automatically with every page. The script waits for the panel: it reads nothing from the page until you have accepted the first-run notice and opened the panel, and the only changes it makes to the page are the cross-reference links (which you can switch off) and a brief frame around the section you jump to. The extension has no access to any other site and requests neither the tabs, history nor cookies permission.

Open source under the MIT license. The full source code is published on GitHub.

### Category

Productivity

### Images

| Asset                                 | File                                                                         | Size     |
| ------------------------------------- | ---------------------------------------------------------------------------- | -------- |
| Store icon                            | `public/icon/128.png`                                                        | 128x128  |
| Screenshots (up to 5)                 | `store-screenshots/screenshot-1.png` to `store-screenshots/screenshot-5.png` | 1280x800 |
| Small promo tile (required by Chrome) | `store-screenshots/promo-small-440x280.png`                                  | 440x280  |

The promo tile is rendered from `assets/promo-small.html` with headless Chrome; the command is in the comment at the top of that file.

Do not upload the current screenshots. All five are mock-ups of invented pages styled as the EUR-Lex, CSSF, EBA and ENISA sites, and they show features that 0.1.1 does not have: glossary terms highlighted in the page (1 to 5) with a definition on hover (3), shall/should/may coloured in the page and a "Modal verbs" chart (4), an "Export this article" box with options and a "Privacy-first design" box (5). Replace them with captures of the real 0.1.1 panel on real pages before submitting.

### Language

English, French, German

---

## Chrome Web Store / Edge Add-ons (FR)

### Short description (132 chars)

Assistant de lecture souverain pour les textes réglementaires de l'UE. Plan, renvois, glossaire et résumés IA locaux. Aucun envoi.

### Description

ZeRegLens est un assistant de lecture pour les textes réglementaires européens. Il ajoute à votre navigateur un panneau latéral qui analyse le règlement que vous lisez et vous fournit un plan navigable, des renvois bidirectionnels, un glossaire de termes juridiques, des résumés générés par IA et un export structuré.

Par défaut, tout le traitement se fait localement dans votre navigateur. Aucun compte n'est nécessaire.


COMMENT ÇA MARCHE

Ouvrez un règlement sur l'une des six plateformes prises en charge, puis cliquez sur l'icône de la barre d'outils. Un panneau latéral apparaît avec la boîte à outils de lecture complète. L'extension détecte automatiquement la structure du document.


PLAN DU DOCUMENT

L'extension analyse la page et construit un plan hiérarchique du règlement : titres, chapitres, sections, articles et considérants. Cliquez sur n'importe quel intitulé pour faire défiler la page jusqu'à cette section. Un marqueur indique la section actuellement visible.


RENVOIS

Les articles réglementaires renvoient sans cesse à d'autres articles. ZeRegLens détecte ces renvois en anglais et en français et construit un graphe bidirectionnel. Pour chaque article, vous voyez quels articles il cite et quels articles le citent. Des liens cliquables sont ajoutés dans le texte de la page pour sauter vers n'importe quel article cité.


GLOSSAIRE

L'extension embarque un glossaire de 68 termes juridiques tirés des actes financiers et cyber européens. Pour l'article que vous lisez, le panneau liste chaque terme du glossaire présent dans son texte, avec sa définition et sa source juridique. La correspondance est précise : le terme le plus long l'emporte, les acronymes respectent la casse et les correspondances respectent les limites de mots.

Le glossaire couvre les textes en anglais et en français.


RÉSUMÉS IA

ZeRegLens peut générer un résumé en langage clair de n'importe quel article. Par défaut, les résumés sont produits localement par Chrome Built-in AI (Gemini Nano) : le texte ne quitte jamais votre ordinateur et aucune clé API n'est nécessaire.

Les résumés conservent les verbes modaux du texte : obligations contraignantes, permissions et recommandations n'ont pas le même poids juridique dans les textes réglementaires.

Un mode distant facultatif vous permet de connecter votre propre serveur IA. L'IA distante exige un consentement explicite sur un écran qui nomme le serveur et le modèle exacts. Seul l'article à résumer est envoyé (son texte, son numéro, son intitulé et le début du titre du document) ; l'URL de la page, l'historique de navigation et votre identité ne sont jamais transmis.

Les résumés sont mis en cache localement sous des clés SHA-256. Vous pouvez vider le cache à tout moment.


EXPORT

Vous pouvez exporter les données du panneau en quatre formats : CSV, TSV (copié dans le presse-papiers), Markdown et JSON. Chaque article y figure avec son numéro et son intitulé, le résumé si vous l'avez généré, les renvois qu'il contient et un lien vers l'article dans la page. Les valeurs des cellules sont échappées pour empêcher l'injection de formules à l'ouverture dans un tableur.


VIE PRIVÉE

Par défaut, tout le traitement se fait dans votre navigateur. L'extension n'effectue aucune requête réseau dans sa configuration par défaut. Elle ne collecte aucune donnée personnelle, aucune donnée d'utilisation, et n'envoie ni mesure d'audience ni télémétrie. Le seul appel réseau possible est le serveur IA distant facultatif que vous configurez vous-même.

Permissions déclarées dans le manifeste : sidePanel (affiche le panneau de lecture), storage (conserve vos paramètres et le cache des résumés dans le stockage local du navigateur, sur votre ordinateur ; rien n'est synchronisé), scripting (charge le script de contenu dans un onglet d'un site pris en charge déjà ouvert avant l'installation ou la mise à jour de l'extension, quand vous y ouvrez le panneau). Accès aux sites : lire et modifier les pages de six sites seulement, en HTTPS : eur-lex.europa.eu, www.cssf.lu, www.eba.europa.eu, www.enisa.europa.eu, www.abbl.lu et www.bis.org. Sur ces six sites, le navigateur charge automatiquement le script de contenu de l'extension avec chaque page. Ce script attend le panneau : il ne lit rien dans la page tant que vous n'avez pas accepté l'avis de première utilisation et ouvert le panneau, et les seules modifications qu'il apporte à la page sont les liens de renvoi (désactivables) et un bref cadre autour de la section vers laquelle vous sautez. L'extension n'a accès à aucun autre site et ne demande ni la permission tabs, ni history, ni cookies.

Open source sous licence MIT. Le code source complet est publié sur GitHub.

---

## Chrome Web Store / Edge Add-ons (DE)

### Short description (132 chars)

Souveräner Leseassistent für EU-Regulierungstexte. Gliederung, Querverweise, Glossar und lokale KI-Zusammenfassungen. Kein Versand.

### Description

ZeRegLens ist ein Leseassistent für europäische Regulierungstexte. Er fügt Ihrem Browser ein Seitenpanel hinzu, das die Verordnung analysiert, die Sie gerade lesen, und Ihnen eine navigierbare Gliederung, bidirektionale Querverweise, ein Glossar juristischer Begriffe, KI-generierte Zusammenfassungen und einen strukturierten Export bietet.

Standardmäßig läuft die gesamte Verarbeitung lokal in Ihrem Browser. Es ist kein Konto erforderlich.


SO FUNKTIONIERT ES

Öffnen Sie eine Verordnung auf einer der sechs unterstützten Plattformen und klicken Sie auf das Symbol in der Symbolleiste. Ein Seitenpanel mit dem vollständigen Lese-Werkzeugkasten erscheint. Die Erweiterung erkennt die Dokumentstruktur automatisch.


DOKUMENTGLIEDERUNG

Die Erweiterung analysiert die Seite und erstellt eine hierarchische Gliederung der Verordnung: Titel, Kapitel, Abschnitte, Artikel und Erwägungsgründe. Klicken Sie auf eine beliebige Überschrift, um die Seite zu diesem Abschnitt zu scrollen. Eine Markierung zeigt den aktuell sichtbaren Abschnitt an.


QUERVERWEISE

Regulierungsartikel verweisen ständig auf andere Artikel. ZeRegLens erkennt diese Verweise in englischen und französischen Texten und erstellt einen bidirektionalen Graphen. Für jeden Artikel sehen Sie, welche Artikel er zitiert und welche Artikel ihn zitieren. Klickbare Links werden in den Seitentext eingefügt, damit Sie zu jedem zitierten Artikel springen können.


GLOSSAR

Die Erweiterung enthält ein integriertes Glossar mit 68 juristischen Begriffen aus den europäischen Finanz- und Cyber-Rechtsakten. Für den Artikel, den Sie gerade lesen, listet das Panel jeden darin gefundenen Glossarbegriff mit seiner Definition und seiner rechtlichen Quelle auf. Der Abgleich ist präzise: Der längste Treffer gewinnt, Akronyme beachten Groß- und Kleinschreibung, und Treffer respektieren Wortgrenzen.

Das Glossar deckt Texte auf Englisch und Französisch ab.


KI-ZUSAMMENFASSUNGEN

ZeRegLens kann eine allgemeinverständliche Zusammenfassung jedes Artikels erstellen. Standardmäßig werden Zusammenfassungen lokal mit Chrome Built-in AI (Gemini Nano) erstellt: Der Text verlässt Ihren Computer nie, und es wird kein API-Schlüssel benötigt.

Die Zusammenfassungen behalten die Modalverben des Textes bei, denn bindende Pflichten, Erlaubnisse und Empfehlungen haben in Regulierungstexten unterschiedliches rechtliches Gewicht.

Ein optionaler Remote-Modus lässt Sie Ihren eigenen KI-Endpunkt verbinden. Remote-KI erfordert eine ausdrückliche Zustimmung auf einem Bildschirm, der den genauen Server und das Modell benennt. Nur der zusammenzufassende Artikel wird gesendet (Text, Nummer, Überschrift und Anfang des Dokumenttitels); die Seiten-URL, der Browserverlauf und Ihre Identität werden nie übertragen.

Zusammenfassungen werden lokal unter SHA-256-Schlüsseln zwischengespeichert. Sie können den Cache jederzeit leeren.


EXPORT

Sie können die Panel-Daten in vier Formaten exportieren: CSV, TSV (in die Zwischenablage kopiert), Markdown und JSON. Jeder Artikel erscheint mit Nummer und Titel, der Zusammenfassung, falls Sie eine erstellt haben, den darin enthaltenen Querverweisen und einem Link zum Artikel auf der Seite. Zellenwerte werden maskiert, um Formelinjektion beim Öffnen in einer Tabellenkalkulation zu verhindern.


DATENSCHUTZ

Standardmäßig läuft die gesamte Verarbeitung in Ihrem Browser. Die Erweiterung stellt in ihrer Standardkonfiguration keine Netzwerkanfragen. Sie erhebt keine persönlichen Daten und keine Nutzungsdaten und sendet weder Analysen noch Telemetrie. Der einzig mögliche Netzwerkaufruf ist der optionale Remote-KI-Endpunkt, den Sie selbst konfigurieren.

Im Manifest deklarierte Berechtigungen: sidePanel (zeigt das Lesepanel), storage (speichert Ihre Einstellungen und den Zusammenfassungs-Cache im lokalen Speicher des Browsers auf Ihrem Computer; nichts wird synchronisiert), scripting (lädt das Content-Script in einen Tab einer unterstützten Website, der schon vor der Installation oder dem Update der Erweiterung geöffnet war, wenn Sie dort das Panel öffnen). Website-Zugriff: Seiten auf nur sechs Websites lesen und ändern, über HTTPS: eur-lex.europa.eu, www.cssf.lu, www.eba.europa.eu, www.enisa.europa.eu, www.abbl.lu und www.bis.org. Auf diesen sechs Websites lädt der Browser das Content-Script der Erweiterung automatisch mit jeder Seite. Das Script wartet auf das Panel: Es liest nichts aus der Seite, bevor Sie den Hinweis beim ersten Start akzeptiert und das Panel geöffnet haben, und die einzigen Änderungen an der Seite sind die Querverweis-Links (abschaltbar) und ein kurzer Rahmen um den Abschnitt, zu dem Sie springen. Die Erweiterung hat keinen Zugriff auf andere Websites und fordert weder die Berechtigung tabs noch history noch cookies an.

Open Source unter der MIT-Lizenz. Der vollständige Quellcode ist auf GitHub veröffentlicht.

---

## Privacy practices (Chrome Web Store) / Privacy tab (Edge Add-ons)

Each answer below matches the 0.1.1 manifest and `docs/PERMISSIONS.md`.

### Single purpose

Reading assistant for EU regulatory texts on six publisher sites: it shows the outline, cross-references, glossary definitions and optional summaries of the regulation open in the current tab, in a side panel.

### Permission justifications

- **sidePanel**: shows the reading panel (outline, cross-references, glossary, summary, export) next to the regulation being read. The panel is enabled only on the six supported sites.
- **storage**: saves the user's settings (including, when remote AI is set up, the endpoint, model and API key typed by the user, and the consent given for them), the first-run choice and the summary cache in `storage.local`. `storage.sync` is never used.
- **scripting**: used in one case only. When the user opens the panel on a supported tab that was already open before the extension was installed or updated, the content script declared in the manifest is not there yet, so the packaged file is injected with `scripting.executeScript`. No code is built at run time.
- **Host permissions** (`https://eur-lex.europa.eu/*`, `https://www.cssf.lu/*`, `https://www.eba.europa.eu/*`, `https://www.enisa.europa.eu/*`, `https://www.abbl.lu/*`, `https://www.bis.org/*`): these are the six sites the extension parses. The content script runs only there; it reads the text of the regulation once the user has accepted the first-run notice and opened the panel, and adds cross-reference links to the page. Host access also lets the service worker see the URL of tabs on these six sites only, to enable the toolbar button and the panel there without the `tabs` permission.

### Remote code

No. All JavaScript ships in the package. The optional remote AI mode sends article text to an API endpoint typed by the user and receives a text summary back; it never loads or runs code.

### Data usage

By default nothing leaves the browser. When the user turns on remote AI and accepts the consent screen, the article to summarise (its text, number and heading, and the first 160 characters of the document title) is sent to the endpoint the user typed; the developer receives nothing. Declaring "Website content" covers that optional flow. The API key the user may type for that endpoint stays in `storage.local` and is sent only to that endpoint, in the request header (`src/ai/remote.ts`); whether that also calls for "Authentication information" is a judgement call, and ticking it is the cautious choice.

### Privacy policy URL

https://github.com/Sitraka17/ZeRegLens/blob/main/docs/PRIVACY.md

---

## Firefox Add-ons (AMO)

### Name

ZeRegLens

### Summary

Local-first reading assistant for EU regulatory texts. Outline, cross-references, glossary and local AI summaries. No data sent.

### Description

ZeRegLens adds a sidebar to EU financial and cyber regulatory texts.

Open a regulation on EUR-Lex, CSSF, EBA, ENISA, ABBL or BIS and open the sidebar. The panel shows:

- Document outline (articles, recitals, chapters)
- Cross-references between articles, both cited and citing
- Glossary terms with definitions sourced from the acts
- Export to CSV, TSV, Markdown and JSON

Note: Chrome Built-in AI (Gemini Nano) is not available on Firefox. AI summaries require configuring a remote endpoint (Mistral, Ollama, or any OpenAI-compatible server).

Privacy first:

- All processing runs in your browser
- Remote AI is opt-in with explicit per-endpoint consent
- No analytics, no telemetry, no tracking
- Open source (MIT)

Supported sites: EUR-Lex, CSSF, EBA, ENISA, ABBL, BIS.

### Category

Other
