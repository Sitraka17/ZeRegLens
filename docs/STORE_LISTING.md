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

The extension ships with a built-in glossary of 68 legal terms drawn from EU financial and cybersecurity acts. When you open a regulation, every glossary term found in the text is highlighted. Click to see the definition and its legal source. Matching is precise: longest match wins, acronyms are case-sensitive, and matches respect word boundaries.

The glossary is available in English, French, and German.


AI SUMMARIES

ZeRegLens can generate a plain-language summary of any article. By default, summaries are produced locally using Chrome Built-in AI (Gemini Nano), meaning the text never leaves your computer and no API key is needed.

The AI also performs modal verb analysis: it distinguishes binding obligations ("shall"), permissions ("may"), and recommendations ("should"), which carry distinct legal weight in regulatory texts.

An optional remote mode lets you connect your own AI endpoint. Remote AI requires explicit consent on a screen that names the exact server and model. Only the article text is sent; the page URL, browsing history, and identity are never transmitted.

Summaries are cached locally under SHA-256 hashed keys. You can clear the cache at any time.


EXPORT

You can export the panel data in four formats: CSV, TSV, Markdown, and JSON. Exports include the outline, article text, cross-references, and glossary matches. Cell values are escaped to prevent formula injection when opening files in a spreadsheet.


PRIVACY

All processing runs in your browser. The extension makes zero network requests in its default configuration. It collects no personal data, no usage data, and sends no analytics or telemetry. The only possible network call is the optional remote AI endpoint that you configure yourself.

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

### Language

English, French, German

---

## Chrome Web Store / Edge Add-ons (FR)

### Short description (132 chars)

Assistant de lecture souverain pour les textes reglementaires de l'UE. Plan, renvois, glossaire et resumes IA locaux. Aucun envoi.

### Description

ZeRegLens est un assistant de lecture pour les textes reglementaires europeens. Il ajoute un panneau lateral a votre navigateur qui analyse le reglement que vous lisez et vous fournit un plan navigable, des renvois bidirectionnels, un glossaire de termes juridiques, des resumes generes par IA et un export structure.

Aucune donnee n'est envoyee a un serveur. Aucun compte n'est necessaire.


COMMENT CA MARCHE

Ouvrez un reglement sur l'une des six plateformes prises en charge, puis cliquez sur l'icone de la barre d'outils. Un panneau lateral apparait avec la boite a outils de lecture complete. L'extension detecte automatiquement la structure du document.


PLAN DU DOCUMENT

L'extension analyse la page et construit un plan hierarchique du reglement : titres, chapitres, sections, articles et considerants. Cliquez sur n'importe quel intitule pour faire defiler la page vers cette section. Un marqueur indique la section actuellement visible.


RENVOIS

Les articles reglementaires font constamment reference a d'autres articles. ZeRegLens detecte ces references en anglais et en francais et construit un graphe bidirectionnel. Pour chaque article, vous voyez quels articles il cite et quels articles le citent. Des liens cliquables sont injectes dans le texte de la page pour sauter vers n'importe quel article reference.


GLOSSAIRE

L'extension embarque un glossaire de 68 termes juridiques tires des actes financiers et cyber europeens. Quand vous ouvrez un reglement, chaque terme du glossaire trouve dans le texte est mis en surbrillance. Cliquez pour voir la definition et sa source juridique. La correspondance est precise : le terme le plus long l'emporte, les acronymes respectent la casse et les correspondances respectent les limites de mots.

Le glossaire est disponible en anglais, francais et allemand.


RESUMES IA

ZeRegLens peut generer un resume en langage clair de n'importe quel article. Par defaut, les resumes sont produits localement via Chrome Built-in AI (Gemini Nano), ce qui signifie que le texte ne quitte jamais votre ordinateur et qu'aucune cle API n'est necessaire.

L'IA effectue egalement une analyse des verbes modaux : elle distingue les obligations contraignantes, les permissions et les recommandations, qui ont un poids juridique distinct dans les textes reglementaires.

Un mode distant optionnel vous permet de connecter votre propre serveur IA. L'IA distante necessite un consentement explicite sur un ecran qui nomme le serveur et le modele exacts. Seul le texte de l'article est envoye ; l'URL de la page, l'historique de navigation et l'identite ne sont jamais transmis.

Les resumes sont mis en cache localement sous des cles SHA-256. Vous pouvez vider le cache a tout moment.


EXPORT

Vous pouvez exporter les donnees du panneau en quatre formats : CSV, TSV, Markdown et JSON. Les exports incluent le plan, le texte des articles, les renvois et les correspondances du glossaire. Les valeurs des cellules sont echappees pour empecher l'injection de formules a l'ouverture dans un tableur.


VIE PRIVEE

Tout le traitement se fait dans votre navigateur. L'extension n'effectue aucune requete reseau dans sa configuration par defaut. Elle ne collecte aucune donnee personnelle, aucune donnee d'utilisation, et n'envoie ni analyse ni telemetrie. Le seul appel reseau possible est le serveur IA distant optionnel que vous configurez vous-meme.

Permissions declarees dans le manifeste : sidePanel (affiche le panneau de lecture), storage (conserve vos parametres et le cache des resumes dans le stockage local du navigateur, sur votre ordinateur ; rien n'est synchronise), scripting (charge le script de contenu dans un onglet d'un site pris en charge deja ouvert avant l'installation ou la mise a jour de l'extension, quand vous y ouvrez le panneau). Acces aux sites : lire et modifier les pages de six sites seulement, en HTTPS : eur-lex.europa.eu, www.cssf.lu, www.eba.europa.eu, www.enisa.europa.eu, www.abbl.lu et www.bis.org. Sur ces six sites, le navigateur charge automatiquement le script de contenu de l'extension avec chaque page. Ce script attend le panneau : il ne lit rien dans la page tant que vous n'avez pas accepte l'avis de premiere utilisation et ouvert le panneau, et les seules modifications qu'il apporte a la page sont les liens de renvoi (desactivables) et un bref cadre autour de la section vers laquelle vous sautez. L'extension n'a acces a aucun autre site et ne demande ni la permission tabs, ni history, ni cookies.

Open source sous licence MIT. Le code source complet est publie sur GitHub.

---

## Chrome Web Store / Edge Add-ons (DE)

### Short description (132 chars)

Souveraener Leseassistent fuer EU-Regulierungstexte. Gliederung, Querverweise, Glossar und lokale KI-Zusammenfassungen. Kein Versand.

### Description

ZeRegLens ist ein Leseassistent fuer europaeische Regulierungstexte. Er fuegt Ihrem Browser ein Seitenpanel hinzu, das die Verordnung analysiert, die Sie gerade lesen, und Ihnen eine navigierbare Gliederung, bidirektionale Querverweise, ein Glossar juristischer Begriffe, KI-generierte Zusammenfassungen und strukturierten Export bietet.

Es werden keine Daten an einen Server gesendet. Es ist kein Konto erforderlich.


SO FUNKTIONIERT ES

Oeffnen Sie eine Verordnung auf einer der sechs unterstuetzten Plattformen und klicken Sie auf das Toolbar-Symbol. Ein Seitenpanel erscheint mit dem vollstaendigen Lese-Toolkit. Die Erweiterung erkennt die Dokumentstruktur automatisch.


DOKUMENTGLIEDERUNG

Die Erweiterung analysiert die Seite und erstellt eine hierarchische Gliederung der Verordnung: Titel, Kapitel, Abschnitte, Artikel und Erwaegungsgruende. Klicken Sie auf eine beliebige Ueberschrift, um die Seite zu diesem Abschnitt zu scrollen. Eine Markierung zeigt den aktuell sichtbaren Abschnitt an.


QUERVERWEISE

Regulierungsartikel verweisen staendig auf andere Artikel. ZeRegLens erkennt diese Verweise auf Englisch und Franzoesisch und erstellt einen bidirektionalen Graphen. Fuer jeden Artikel sehen Sie, welche Artikel er zitiert und welche Artikel ihn zitieren. Klickbare Links werden in den Seitentext eingefuegt, um zu jedem referenzierten Artikel zu springen.


GLOSSAR

Die Erweiterung enthaelt ein integriertes Glossar mit 68 juristischen Begriffen aus den europaeischen Finanz- und Cyber-Rechtsakten. Wenn Sie eine Verordnung oeffnen, wird jeder Glossarbegriff im Text hervorgehoben. Klicken Sie, um die Definition und ihre rechtliche Quelle zu sehen. Der Abgleich ist praezise: der laengste Treffer gewinnt, Akronyme beachten Gross-/Kleinschreibung und Treffer respektieren Wortgrenzen.

Das Glossar ist auf Englisch, Franzoesisch und Deutsch verfuegbar.


KI-ZUSAMMENFASSUNGEN

ZeRegLens kann eine allgemeinverstaendliche Zusammenfassung jedes Artikels erstellen. Standardmaessig werden Zusammenfassungen lokal mit Chrome Built-in AI (Gemini Nano) erstellt, was bedeutet, dass der Text Ihren Computer nie verlaesst und kein API-Schluessel benoetigt wird.

Die KI fuehrt auch eine Modalverb-Analyse durch: Sie unterscheidet bindende Pflichten, Erlaubnisse und Empfehlungen, die in Regulierungstexten unterschiedliches rechtliches Gewicht haben.

Ein optionaler Remote-Modus laesst Sie Ihren eigenen KI-Endpunkt verbinden. Remote-KI erfordert eine ausdrueckliche Zustimmung auf einem Bildschirm, der den genauen Server und das Modell benennt. Nur der Artikeltext wird gesendet; die Seiten-URL, der Browserverlauf und die Identitaet werden nie uebertragen.

Zusammenfassungen werden lokal unter SHA-256-Schluesseln zwischengespeichert. Sie koennen den Cache jederzeit leeren.


EXPORT

Sie koennen die Panel-Daten in vier Formaten exportieren: CSV, TSV, Markdown und JSON. Exporte umfassen die Gliederung, den Artikeltext, die Querverweise und die Glossartreffer. Zellenwerte werden escaped, um Formelinjektion beim Oeffnen in einer Tabellenkalkulation zu verhindern.


DATENSCHUTZ

Die gesamte Verarbeitung laeuft in Ihrem Browser. Die Erweiterung stellt in ihrer Standardkonfiguration keine Netzwerkanfragen. Sie erhebt keine persoenlichen Daten, keine Nutzungsdaten und sendet weder Analysen noch Telemetrie. Der einzig moegliche Netzwerkaufruf ist der optionale Remote-KI-Endpunkt, den Sie selbst konfigurieren.

Im Manifest deklarierte Berechtigungen: sidePanel (zeigt das Lesepanel), storage (speichert Ihre Einstellungen und den Zusammenfassungs-Cache im lokalen Speicher des Browsers auf Ihrem Computer; nichts wird synchronisiert), scripting (laedt das Content-Script in einen Tab einer unterstuetzten Website, der schon vor der Installation oder dem Update der Erweiterung geoeffnet war, wenn Sie dort das Panel oeffnen). Website-Zugriff: Seiten auf nur sechs Websites lesen und aendern, ueber HTTPS: eur-lex.europa.eu, www.cssf.lu, www.eba.europa.eu, www.enisa.europa.eu, www.abbl.lu und www.bis.org. Auf diesen sechs Websites laedt der Browser das Content-Script der Erweiterung automatisch mit jeder Seite. Das Script wartet auf das Panel: Es liest nichts aus der Seite, bevor Sie den Hinweis beim ersten Start akzeptiert und das Panel geoeffnet haben, und die einzigen Aenderungen an der Seite sind die Querverweis-Links (abschaltbar) und ein kurzer Rahmen um den Abschnitt, zu dem Sie springen. Die Erweiterung hat keinen Zugriff auf andere Websites und fordert weder die Berechtigung tabs noch history noch cookies an.

Open Source unter der MIT-Lizenz. Der vollstaendige Quellcode ist auf GitHub veroeffentlicht.

---

## Privacy practices (Chrome Web Store) / Privacy tab (Edge Add-ons)

Each answer below matches the 0.1.1 manifest and `docs/PERMISSIONS.md`.

### Single purpose

Reading assistant for EU regulatory texts on six publisher sites: it shows the outline, cross-references, glossary definitions and optional summaries of the regulation open in the current tab, in a side panel.

### Permission justifications

- **sidePanel**: shows the reading panel (outline, cross-references, glossary, summary, export) next to the regulation being read. The panel is enabled only on the six supported sites.
- **storage**: saves the user's settings, the first-run choice and the summary cache in `storage.local`. `storage.sync` is never used.
- **scripting**: used in one case only. When the user opens the panel on a supported tab that was already open before the extension was installed or updated, the content script declared in the manifest is not there yet, so the packaged file is injected with `scripting.executeScript`. No code is built at run time.
- **Host permissions** (`https://eur-lex.europa.eu/*`, `https://www.cssf.lu/*`, `https://www.eba.europa.eu/*`, `https://www.enisa.europa.eu/*`, `https://www.abbl.lu/*`, `https://www.bis.org/*`): these are the six sites the extension parses. The content script runs only there; it reads the text of the regulation once the user has accepted the first-run notice and opened the panel, and adds cross-reference links to the page. Host access also lets the service worker see the URL of tabs on these six sites only, to enable the toolbar button and the panel there without the `tabs` permission.

### Remote code

No. All JavaScript ships in the package. The optional remote AI mode sends article text to an API endpoint typed by the user and receives a text summary back; it never loads or runs code.

### Data usage

By default nothing leaves the browser. When the user turns on remote AI and accepts the consent screen, the text of the article is sent to the endpoint the user typed; the developer receives nothing. Declaring "Website content" covers that optional flow.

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
