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

Permissions are minimal: sidePanel (reading panel), storage (local settings and cache), scripting (content script on supported pages when you click the icon). The extension cannot see your other tabs.

Open source under the MIT license. The full source code is published on GitHub.

### Category

Productivity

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

Les permissions sont minimales : sidePanel (panneau de lecture), storage (parametres locaux et cache), scripting (script de contenu sur les pages prises en charge quand vous cliquez sur l'icone). L'extension ne peut pas voir vos autres onglets.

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

Die Berechtigungen sind minimal: sidePanel (Lesepanel), storage (lokale Einstellungen und Cache), scripting (Content-Script auf unterstuetzten Seiten, wenn Sie auf das Symbol klicken). Die Erweiterung kann Ihre anderen Tabs nicht sehen.

Open Source unter der MIT-Lizenz. Der vollstaendige Quellcode ist auf GitHub veroeffentlicht.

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
