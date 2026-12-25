# Store listing

Texts to paste into the store dashboards, for ZeRegLens 0.2.0. The names and
short descriptions are the manifest values, copied from
`public/_locales/*/messages.json`: change them there first, then here
(`tests/i18n/locales.test.ts` enforces the length limits). A store keeps
what was pasted: after any change, re-paste the text by hand in each
dashboard.

0.2.0 adds the PDF files: a "PDF files" section and a new privacy paragraph in
every description, and the answers of the privacy tab. The names and the short
descriptions do not change.

The 0.1.2 wording (names, short descriptions, descriptions and the remote
AI activation text) follows the legal review of September 2026 and must be
approved by the owner before the next store upload.

---

## Chrome Web Store

The store shows the manifest name and summary of the browser's language.
Chrome keeps the long name (`extName`, 75 characters max).

### Name

| Locale | Name                                                                    | Length |
| ------ | ----------------------------------------------------------------------- | ------ |
| EN     | ZeRegLens: read DORA, NIS2 and CSSF texts, local AI if available        | 64     |
| FR     | ZeRegLens : lire DORA, NIS2 et les textes CSSF, IA locale si disponible | 71     |
| DE     | ZeRegLens: DORA, NIS2 und CSSF-Texte lesen, lokale KI falls verfügbar   | 69     |

### Short description (manifest `extDescription`, 132 characters max)

| Locale | Short description                                                                                                                | Length |
| ------ | -------------------------------------------------------------------------------------------------------------------------------- | ------ |
| EN     | Navigation and reading aid for EU regulatory texts: outline, cross-references, glossary, export. Processed locally by default.   | 126    |
| FR     | Aide à la lecture des textes réglementaires de l'UE : plan, renvois, glossaire, export. Traitement local par défaut.             | 116    |
| DE     | Navigations- und Lesehilfe für EU-Regulierungstexte: Gliederung, Querverweise, Glossar, Export. Standardmäßig lokal verarbeitet. | 128    |

### Description (EN)

ZeRegLens is a navigation and reading aid for EU regulatory texts. It adds a side panel to your browser that parses the regulation you are reading and gives you a navigable outline, two-way cross-references, a glossary of legal terms, optional AI summaries and structured export.

By default, processing happens locally in your browser. Text is sent only if you turn on remote AI, and only to the endpoint you choose. No account is needed.

HOW IT WORKS

Open a regulation on one of the six supported publisher sites, then click the toolbar icon. A side panel opens next to the page. The first time, a short notice explains what the extension reads: nothing is read from the page until you accept it. The extension then detects the document structure automatically. The panel is available in English, French and German.

DOCUMENT OUTLINE

The extension parses the page and builds a hierarchical outline of the regulation: parts, titles, chapters, sections and articles. On EUR-Lex, recitals and annexes are listed in two groups at the end of the outline, collapsed until you open them. Click any entry to scroll the page to it. A marker shows the article currently in view.

CROSS-REFERENCES

Regulatory articles constantly refer to other articles. ZeRegLens detects these references in English and French texts and builds a two-way graph. For each article, you see which articles it cites, which articles cite it and which other acts it refers to; a range such as "Articles 5 to 14" counts as one reference. Clickable links are added to the page text so you can jump to a cited article. You can switch them off.

GLOSSARY

The extension ships with a glossary of 68 legal terms drawn from EU financial and cybersecurity acts and guidelines. For the article you are reading, the panel lists every glossary term found in its text, with its definition and its legal reference. About half of the definitions are quoted word for word from the act that defines the term; the others are marked as summaries, general terms, authorities or act descriptions. Matching is precise: longest match wins, acronyms are case-sensitive, and matches respect word boundaries.

The glossary covers texts in English and French.

PDF FILES

Many regulatory texts are published only as PDF files. When the tab shows a PDF of a supported site, the panel offers to read it. After you click "Read this PDF", the outline, the numbered points, the cross-references, the glossary, the summaries and the export work on its text, and each entry moves the browser's PDF viewer to the right page. The text is rebuilt from the page layout, so a heading can be missed: check the original. Limits: 15 MB and 500 pages; scanned files contain no text to read.

AI SUMMARIES

ZeRegLens can summarize any article in a few bullet points, in English, French or German. By default, summaries are produced by the AI built into Chrome (Gemini Nano): the article is processed locally in your browser, and no API key is needed. Chrome downloads the model once; the panel offers a Download model button and shows the progress.

Requirements for local AI: Chrome 138 or later on a desktop computer that meets Google's hardware requirements for built-in AI (free disk space for the model, and a GPU or enough memory). Chrome accepts French and German summaries from version 149. All other features work without AI.

Every summary names the model that produced it and carries this notice: "AI-generated summary for reading assistance only. Always verify against the original text. This does not constitute legal advice or an official interpretation."

An optional remote mode lets you connect your own AI endpoint: an OpenAI-compatible server (such as Mistral, Ollama or LM Studio) or Anthropic. You must explicitly activate it on an activation screen that names the exact server and model; the activation ends if you change either, switch back to local AI or turn AI off. When you summarize an article, the endpoint receives the article text, its number and heading, the beginning of the document title, the summary instructions, the model name and your API key if you entered one. ZeRegLens does not add the page URL or your browsing history. Like any web service, the server also receives connection data such as your IP address, and its own privacy policy applies.

Summaries are cached in the browser's local storage under SHA-256 hashed keys. You can clear the cache at any time.

EXPORT

You can export the panel data in four formats: CSV, TSV (copied to the clipboard), Markdown and JSON. There is one entry per article: its number and title, the AI summary if you generated one, the glossary terms found in it, the cross-references it makes and a link back to the article in the page. AI summaries are marked as such: the CSV and TSV column is named ai_summary and each summary in it ends with the AI summary notice, Markdown exports carry the same notice, and JSON names the provider and model of each summary. Markdown and JSON exports also record the export date and the ZeRegLens version. The CSV separator follows your language (a semicolon for French and German) or the choice you make in Settings. Cell values are escaped to prevent formula injection when opening files in a spreadsheet.

PRIVACY

By default, processing happens locally in your browser. The extension makes no network request on its own. It contains no analytics or telemetry, and the developer has no server that receives data from it. It makes only two kinds of network requests, each after a click of yours. "Read this PDF" downloads the file shown in the tab once more, from the same publisher site, without cookies; the file is then read locally in your browser and is not saved by the extension. Like any web service, the site receives connection data such as your IP address. The other requests go to the optional remote AI endpoint that you configure yourself.

Permissions declared in the manifest: sidePanel (shows the reading panel), storage (keeps your settings, the first-run choice, the summary cache and, for the rating prompt, a count of the days you used the panel, in the browser's local storage on your computer; nothing is synced, and this storage is restricted to the extension's own pages), scripting (loads the content script into a tab of a supported site that was already open before the extension was installed or updated, when you open the panel there). Site access: read and change pages on the six supported sites only, over HTTPS (the exact list is in the documentation on GitHub). On these six sites, the browser loads the extension's content script automatically with every page. The script waits for the panel: it reads nothing from the page until you have accepted the first-run notice and opened the panel, it reads no extension storage, and the only changes it makes to the page are the cross-reference links (which you can switch off) and a brief frame around the section you jump to. The extension has no access to any other site and requests neither the tabs, history nor cookies permission.

Navigation and reading aid only. Not legal advice. Verify all content against official sources.

Open source under the MIT license. Source code is available on GitHub. Security and compliance depend on the specific deployment, configuration, and use.

### Description (FR)

ZeRegLens est un outil de navigation et d'aide à la lecture des textes réglementaires de l'UE. Il ajoute à votre navigateur un panneau latéral qui analyse le texte réglementaire que vous lisez et vous fournit un plan navigable, des renvois bidirectionnels, un glossaire de termes juridiques, des résumés IA facultatifs et un export structuré.

Par défaut, le traitement a lieu localement dans votre navigateur. Le texte n'est envoyé que si vous activez l'IA distante, et uniquement au point de terminaison que vous choisissez. Aucun compte n'est nécessaire.

COMMENT ÇA MARCHE

Ouvrez un texte réglementaire sur l'un des six sites d'éditeurs pris en charge, puis cliquez sur l'icône de la barre d'outils. Un panneau latéral s'ouvre à côté de la page. La première fois, un court avis explique ce que l'extension lit : rien n'est lu dans la page tant que vous ne l'avez pas accepté. L'extension détecte ensuite automatiquement la structure du document. Le panneau est disponible en anglais, en français et en allemand.

PLAN DU DOCUMENT

L'extension analyse la page et construit un plan hiérarchique du texte : parties, titres, chapitres, sections et articles. Sur EUR-Lex, les considérants et les annexes sont listés dans deux groupes à la fin du plan, repliés tant que vous ne les ouvrez pas. Cliquez sur une entrée pour faire défiler la page jusqu'à elle. Un marqueur indique l'article actuellement affiché.

RENVOIS

Les articles réglementaires renvoient sans cesse à d'autres articles. ZeRegLens détecte ces renvois dans les textes en anglais et en français et construit un graphe bidirectionnel. Pour chaque article, vous voyez quels articles il cite, quels articles le citent et à quels autres actes il renvoie ; une plage comme « articles 5 à 14 » compte comme un seul renvoi. Des liens cliquables sont ajoutés dans le texte de la page pour sauter vers un article cité. Vous pouvez les désactiver.

GLOSSAIRE

L'extension embarque un glossaire de 68 termes juridiques tirés d'actes et d'orientations de l'UE en matière financière et de cybersécurité. Pour l'article que vous lisez, le panneau liste chaque terme du glossaire présent dans son texte, avec sa définition et sa référence juridique. Environ la moitié des définitions reprennent mot pour mot le texte de l'acte qui définit le terme ; les autres sont signalées comme des résumés, des termes généraux, des autorités ou des descriptions d'actes. La détection est précise : le terme le plus long l'emporte, la casse compte pour les sigles et un terme n'est reconnu que sous forme de mots entiers.

Le glossaire couvre les textes en anglais et en français.

FICHIERS PDF

Beaucoup de textes réglementaires ne sont publiés qu'en PDF. Lorsque l'onglet affiche un PDF d'un site pris en charge, le panneau propose de le lire. Après un clic sur « Lire ce PDF », le plan, les points numérotés, les renvois, le glossaire, les résumés et l'export fonctionnent sur son texte, et chaque entrée amène la visionneuse PDF du navigateur à la bonne page. Le texte est reconstitué à partir de la mise en page, un titre peut donc manquer : vérifiez dans l'original. Limites : 15 Mo et 500 pages ; les documents numérisés ne contiennent pas de texte à lire.

RÉSUMÉS IA

ZeRegLens peut résumer n'importe quel article en quelques points, en anglais, en français ou en allemand. Par défaut, les résumés sont produits par l'IA intégrée à Chrome (Gemini Nano) : l'article est traité localement dans votre navigateur, et aucune clé API n'est nécessaire. Chrome télécharge le modèle une seule fois ; le panneau propose un bouton « Télécharger le modèle » et affiche la progression.

Configuration requise pour l'IA locale : Chrome 138 ou version ultérieure sur un ordinateur de bureau qui remplit les exigences matérielles de Google pour l'IA intégrée (espace disque libre pour le modèle, et un processeur graphique ou assez de mémoire). Chrome accepte les résumés en français et en allemand à partir de la version 149. Toutes les autres fonctionnalités fonctionnent sans IA.

Chaque résumé indique le modèle qui l'a produit et porte cette mention : « Résumé généré par IA, fourni uniquement comme aide à la lecture. Vérifiez toujours avec le texte original. Ceci ne constitue ni un avis juridique ni une interprétation officielle. »

Un mode distant facultatif vous permet de connecter votre propre point de terminaison d'IA : un serveur compatible OpenAI (comme Mistral, Ollama ou LM Studio) ou Anthropic. Vous devez l'activer explicitement sur un écran d'activation qui nomme le serveur et le modèle exacts ; l'activation prend fin si vous changez l'un ou l'autre, si vous revenez à l'IA locale ou si vous désactivez l'IA. Lorsque vous résumez un article, le point de terminaison reçoit le texte de l'article, son numéro et son intitulé, le début du titre du document, les consignes de résumé, le nom du modèle et votre clé API si vous en avez saisi une. ZeRegLens n'ajoute ni l'URL de la page ni votre historique de navigation. Comme tout service web, ce serveur reçoit aussi des données de connexion, comme votre adresse IP, et sa propre politique de confidentialité s'applique.

Les résumés sont mis en cache dans le stockage local du navigateur sous des clés SHA-256. Vous pouvez vider le cache à tout moment.

EXPORT

Vous pouvez exporter les données du panneau en quatre formats : CSV, TSV (copié dans le presse-papiers), Markdown et JSON. Chaque article y figure avec son numéro et son intitulé, le résumé IA si vous l'avez généré, les termes du glossaire qu'il contient, les renvois qu'il fait et un lien vers l'article dans la page. Les résumés IA sont signalés comme tels : la colonne CSV et TSV s'appelle résumé_ia et chaque résumé s'y termine par la mention sur les résumés IA, les exports Markdown portent cette mention et le JSON indique le fournisseur et le modèle de chaque résumé. Les exports Markdown et JSON indiquent aussi la date de l'export et la version de ZeRegLens. Le séparateur CSV suit votre langue (point-virgule en français et en allemand) ou le choix fait dans les paramètres. Les valeurs des cellules sont échappées pour empêcher l'injection de formules à l'ouverture dans un tableur.

VIE PRIVÉE

Par défaut, le traitement a lieu localement dans votre navigateur. L'extension n'effectue aucune requête réseau d'elle-même. Elle ne contient ni mesure d'audience ni télémétrie, et le développeur n'a aucun serveur qui en reçoive des données. Elle n'effectue que deux sortes de requêtes réseau, chacune après un clic de votre part. « Lire ce PDF » télécharge à nouveau le fichier affiché dans l'onglet, depuis le même site d'éditeur, sans cookies ; le fichier est ensuite lu localement dans votre navigateur et l'extension ne l'enregistre pas. Comme tout service web, le site reçoit des données de connexion, comme votre adresse IP. Les autres requêtes sont adressées au point de terminaison d'IA distante facultatif que vous configurez vous-même.

Permissions déclarées dans le manifeste : sidePanel (affiche le panneau de lecture), storage (conserve vos paramètres, votre choix lors de la première utilisation, le cache des résumés et, pour l'invitation à noter l'extension, le nombre de jours où vous avez utilisé le panneau, dans le stockage local du navigateur, sur votre ordinateur ; rien n'est synchronisé, et ce stockage est réservé aux pages de l'extension), scripting (charge le script de contenu dans un onglet d'un site pris en charge déjà ouvert avant l'installation ou la mise à jour de l'extension, quand vous y ouvrez le panneau). Accès aux sites : lire et modifier les pages des six sites pris en charge seulement, en HTTPS (la liste exacte est dans la documentation sur GitHub). Sur ces six sites, le navigateur charge automatiquement le script de contenu de l'extension avec chaque page. Ce script attend le panneau : il ne lit rien dans la page tant que vous n'avez pas accepté l'avis de première utilisation et ouvert le panneau, il ne lit pas le stockage de l'extension, et les seules modifications qu'il apporte à la page sont les liens de renvoi (désactivables) et un bref cadre autour de la section vers laquelle vous sautez. L'extension n'a accès à aucun autre site et ne demande ni la permission tabs, ni history, ni cookies.

Outil de navigation et d'aide à la lecture uniquement. Ne constitue pas un avis juridique. Vérifiez avec les sources officielles.

Open source sous licence MIT. Le code source est disponible sur GitHub. La sécurité et la conformité dépendent du déploiement, de la configuration et de l'utilisation spécifiques.

### Description (DE)

ZeRegLens ist eine Navigations- und Lesehilfe für EU-Regulierungstexte. Die Erweiterung fügt Ihrem Browser eine Seitenleiste hinzu, die den Regulierungstext analysiert, den Sie gerade lesen, und Ihnen eine navigierbare Gliederung, bidirektionale Querverweise, ein Glossar juristischer Begriffe, optionale KI-Zusammenfassungen und einen strukturierten Export bietet.

Standardmäßig erfolgt die Verarbeitung lokal in Ihrem Browser. Text wird nur gesendet, wenn Sie die externe KI einschalten, und nur an den Endpunkt, den Sie wählen. Es ist kein Konto erforderlich.

SO FUNKTIONIERT ES

Öffnen Sie einen Regulierungstext auf einer der sechs unterstützten Herausgeber-Websites und klicken Sie auf das Symbol in der Symbolleiste. Neben der Seite öffnet sich eine Seitenleiste. Beim ersten Mal erklärt ein kurzer Hinweis, was die Erweiterung liest: Aus der Seite wird nichts gelesen, bevor Sie ihn akzeptiert haben. Danach erkennt die Erweiterung die Dokumentstruktur automatisch. Die Seitenleiste ist auf Englisch, Französisch und Deutsch verfügbar.

DOKUMENTGLIEDERUNG

Die Erweiterung analysiert die Seite und erstellt eine hierarchische Gliederung des Textes: Teile, Titel, Kapitel, Abschnitte und Artikel. Auf EUR-Lex werden Erwägungsgründe und Anhänge in zwei Gruppen am Ende der Gliederung aufgeführt, zugeklappt, bis Sie sie öffnen. Klicken Sie auf einen Eintrag, um die Seite dorthin zu scrollen. Eine Markierung zeigt den Artikel an, der gerade sichtbar ist.

QUERVERWEISE

Artikel in Regulierungstexten verweisen ständig auf andere Artikel. ZeRegLens erkennt diese Verweise in englischen und französischen Texten und erstellt einen bidirektionalen Graphen. Für jeden Artikel sehen Sie, welche Artikel er zitiert, welche Artikel ihn zitieren und auf welche anderen Rechtsakte er verweist; ein Bereich wie „Artikel 5 bis 14“ zählt als ein Verweis. Klickbare Links werden in den Seitentext eingefügt, damit Sie zu einem zitierten Artikel springen können. Sie lassen sich abschalten.

GLOSSAR

Die Erweiterung enthält ein Glossar mit 68 juristischen Begriffen aus Finanz- und Cybersicherheits-Rechtsakten und -Leitlinien der EU. Für den Artikel, den Sie gerade lesen, listet die Seitenleiste jeden darin gefundenen Glossarbegriff mit seiner Definition und seiner rechtlichen Fundstelle auf. Etwa die Hälfte der Definitionen wird wörtlich aus dem Rechtsakt zitiert, der den Begriff definiert; die übrigen sind als Zusammenfassungen, allgemeine Begriffe, Behörden oder Beschreibungen von Rechtsakten gekennzeichnet. Der Abgleich ist präzise: Der längste Treffer hat Vorrang, bei Akronymen wird die Groß- und Kleinschreibung beachtet, und Begriffe werden nur als ganze Wörter erkannt.

Das Glossar deckt Texte auf Englisch und Französisch ab.

PDF-DATEIEN

Viele Regulierungstexte werden nur als PDF veröffentlicht. Wenn der Tab eine PDF einer unterstützten Website zeigt, bietet die Seitenleiste an, sie zu lesen. Nach einem Klick auf „Diese PDF lesen“ funktionieren Gliederung, nummerierte Punkte, Querverweise, Glossar, Zusammenfassungen und Export mit ihrem Text, und jeder Eintrag bewegt den PDF-Viewer des Browsers zur richtigen Seite. Der Text wird aus dem Seitenlayout rekonstruiert, daher kann eine Überschrift fehlen: Prüfen Sie das Original. Grenzen: 15 MB und 500 Seiten; gescannte Dateien enthalten keinen lesbaren Text.

KI-ZUSAMMENFASSUNGEN

ZeRegLens kann jeden Artikel in wenigen Punkten zusammenfassen, auf Englisch, Französisch oder Deutsch. Standardmäßig werden Zusammenfassungen von der in Chrome integrierten KI (Gemini Nano) erstellt: Der Artikel wird lokal in Ihrem Browser verarbeitet, und es wird kein API-Schlüssel benötigt. Chrome lädt das Modell einmal herunter; die Seitenleiste bietet dafür die Schaltfläche „Modell herunterladen“ und zeigt den Fortschritt an.

Voraussetzungen für lokale KI: Chrome ab Version 138 auf einem Desktop-Computer, der die Hardwareanforderungen von Google für integrierte KI erfüllt (freier Speicherplatz für das Modell sowie eine GPU oder genügend Arbeitsspeicher). Zusammenfassungen auf Französisch und Deutsch akzeptiert Chrome ab Version 149. Alle anderen Funktionen funktionieren auch ohne KI.

Jede Zusammenfassung nennt das Modell, das sie erstellt hat, und trägt diesen Hinweis: „KI-generierte Zusammenfassung, nur als Lesehilfe. Überprüfen Sie immer den Originaltext. Dies stellt keine Rechtsberatung oder offizielle Auslegung dar.“

Mit dem optionalen externen Modus können Sie Ihren eigenen KI-Endpunkt anbinden: einen OpenAI-kompatiblen Server (etwa Mistral, Ollama oder LM Studio) oder Anthropic. Externe KI erfordert eine ausdrückliche Aktivierung auf einem Bildschirm, der den genauen Server und das Modell benennt; die Aktivierung endet, wenn Sie eines von beiden ändern, zur lokalen KI zurückkehren oder die KI deaktivieren. Wenn Sie einen Artikel zusammenfassen, erhält der Endpunkt den Text des Artikels, seine Nummer und Überschrift, den Anfang des Dokumenttitels, die Anweisungen für die Zusammenfassung, den Modellnamen und Ihren API-Schlüssel, falls Sie einen eingegeben haben. ZeRegLens fügt weder die URL der Seite noch Ihren Browserverlauf hinzu. Wie jeder Webdienst erhält dieser Server außerdem Verbindungsdaten wie Ihre IP-Adresse, und es gilt seine eigene Datenschutzerklärung.

Zusammenfassungen werden im lokalen Speicher des Browsers unter SHA-256-Schlüsseln zwischengespeichert. Sie können den Cache jederzeit leeren.

EXPORT

Sie können die Daten der Seitenleiste in vier Formaten exportieren: CSV, TSV (in die Zwischenablage kopiert), Markdown und JSON. Jeder Artikel erscheint mit Nummer und Titel, der KI-Zusammenfassung, falls Sie eine erstellt haben, den darin gefundenen Glossarbegriffen, den darin enthaltenen Querverweisen und einem Link zum Artikel auf der Seite. KI-Zusammenfassungen sind als solche gekennzeichnet: Die CSV- und TSV-Spalte heißt KI_Zusammenfassung, und jede Zusammenfassung darin endet mit dem Hinweis zu KI-Zusammenfassungen; Markdown-Exporte tragen diesen Hinweis, und JSON nennt den Anbieter und das Modell jeder Zusammenfassung. Markdown- und JSON-Exporte enthalten außerdem das Exportdatum und die Version von ZeRegLens. Das CSV-Trennzeichen folgt Ihrer Sprache (Semikolon für Französisch und Deutsch) oder Ihrer Wahl in den Einstellungen. Zellenwerte werden maskiert, um Formelinjektion beim Öffnen in einer Tabellenkalkulation zu verhindern.

DATENSCHUTZ

Standardmäßig erfolgt die Verarbeitung lokal in Ihrem Browser. Von sich aus stellt die Erweiterung keine Netzwerkanfragen. Sie enthält weder Analysetools noch Telemetrie, und der Entwickler betreibt keinen Server, der Daten von ihr empfängt. Sie stellt nur zwei Arten von Netzwerkanfragen, jeweils nach einem Klick von Ihnen. „Diese PDF lesen“ lädt die im Tab gezeigte Datei noch einmal herunter, von derselben Website des Herausgebers und ohne Cookies; die Datei wird dann lokal in Ihrem Browser gelesen und von der Erweiterung nicht gespeichert. Wie jeder Webdienst erhält die Website Verbindungsdaten wie Ihre IP-Adresse. Die übrigen Anfragen gehen an den optionalen externen KI-Endpunkt, den Sie selbst konfigurieren.

Im Manifest deklarierte Berechtigungen: sidePanel (zeigt die Seitenleiste zum Lesen), storage (speichert Ihre Einstellungen, Ihre Wahl beim ersten Start, den Zusammenfassungs-Cache und, für den Bewertungshinweis, die Zahl der Tage, an denen Sie die Seitenleiste genutzt haben, im lokalen Speicher des Browsers auf Ihrem Computer; nichts wird synchronisiert, und dieser Speicher ist auf die eigenen Seiten der Erweiterung beschränkt), scripting (lädt das Content-Script in einen Tab einer unterstützten Website, der schon vor der Installation oder dem Update der Erweiterung geöffnet war, wenn Sie dort die Seitenleiste öffnen). Website-Zugriff: Seiten nur auf den sechs unterstützten Websites lesen und ändern, über HTTPS (die genaue Liste steht in der Dokumentation auf GitHub). Auf diesen sechs Websites lädt der Browser das Content-Script der Erweiterung automatisch mit jeder Seite. Das Script wartet auf die Seitenleiste: Es liest nichts aus der Seite, bevor Sie den Hinweis beim ersten Start akzeptiert und die Seitenleiste geöffnet haben, es liest den Speicher der Erweiterung nicht, und die einzigen Änderungen an der Seite sind die Querverweis-Links (abschaltbar) und ein kurzer Rahmen um den Abschnitt, zu dem Sie springen. Die Erweiterung hat keinen Zugriff auf andere Websites und fordert weder die Berechtigung tabs noch history noch cookies an.

Nur Navigations- und Lesehilfe. Keine Rechtsberatung. Überprüfen Sie alle Inhalte anhand offizieller Quellen.

Open Source unter der MIT-Lizenz. Der Quellcode ist auf GitHub verfügbar. Sicherheit und Compliance hängen von der jeweiligen Bereitstellung, Konfiguration und Nutzung ab.

### Category

Productivity

### Images

| Asset                                 | File                                                                 | Size     |
| ------------------------------------- | -------------------------------------------------------------------- | -------- |
| Store icon                            | `public/icon/128.png`                                                | 128x128  |
| Screenshot 1, English listing         | `store-screenshots/v0.1.2/en/1-dora-outline.png`                     | 1280x800 |
| Screenshot 2, English listing         | `store-screenshots/v0.1.2/en/2-dora-article-28-cross-references.png` | 1280x800 |
| Screenshot 3, English listing         | `store-screenshots/v0.1.2/en/3-nis2-article-glossary.png`            | 1280x800 |
| Screenshot 4, English listing         | `store-screenshots/v0.1.2/en/4-eba-qa-dora-glossary.png`             | 1280x800 |
| Screenshot 5, English listing         | `store-screenshots/v0.1.2/en/5-settings.png`                         | 1280x800 |
| Screenshot 1, French listing          | `store-screenshots/v0.1.2/fr/1-dora-outline.png`                     | 1280x800 |
| Screenshot 2, French listing          | `store-screenshots/v0.1.2/fr/2-dora-article-28-cross-references.png` | 1280x800 |
| Screenshot 3, French listing          | `store-screenshots/v0.1.2/fr/3-nis2-article-glossary.png`            | 1280x800 |
| Screenshot 4, French listing          | `store-screenshots/v0.1.2/fr/4-eurlex-crr-consolidated-outline.png`  | 1280x800 |
| Screenshot 5, French listing          | `store-screenshots/v0.1.2/fr/5-settings.png`                         | 1280x800 |
| Small promo tile (required by Chrome) | `store-screenshots/promo-small-440x280.png`                          | 440x280  |

The promo tile is rendered from `assets/promo-small.html` with headless Chrome; the command is in the comment at the top of that file.

Do not upload the five screenshots at the root of `store-screenshots/` (`screenshot-1.png` to `screenshot-5.png`). All five are mock-ups of invented pages styled as the EUR-Lex, CSSF, EBA and ENISA sites, and they show features that ZeRegLens does not have, in 0.1.2 either: glossary terms highlighted in the page (1 to 5) with a definition on hover (3), shall/should/may colored in the page with a chart of their counts (4), an "Export this article" box with options and a "Privacy-first design" box (5). They also predate the 0.1.2 panel and settings page.

Upload the real captures of 0.1.2 instead, and only those: `store-screenshots/v0.1.2/en/` for the English listing (and for the German listing, which has no set of its own) and `store-screenshots/v0.1.2/fr/` for the French listing. They were made on 2026-11-27 with the 0.1.2 build on real pages: DORA and the NIS 2 Directive on EUR-Lex in both sets, a Single Rulebook Q&A of the European Banking Authority on DORA in the English set (the second publisher; this EBA page exists in English only) and the French consolidated text of the CRR on EUR-Lex in the French set; `store-screenshots/v0.1.2/README.md` lists each file, the page captured and what it shows. Every image is 1280x800, PNG without an alpha channel. The panel images show AI turned off in Settings (grey "AI is off" badge), because the capture browser has no built-in AI model; the settings images show the default state. Build the store package from the same work tree: the panel images show the panel title on two lines, a change of 2026-11-27 listed in the 0.1.2 changelog.

### Language

English, French, German

---

## Edge Add-ons

Edge Add-ons accepts names of 45 characters at most: the Edge build uses the
short name (`extNameShort`). The descriptions differ from the Chrome ones
in the AI section (built-in AI on Edge is a developer preview behind
`edge://flags`) and in the storage line (the Edge build has no rating
prompt).

### Name

| Locale | Name                                         | Length |
| ------ | -------------------------------------------- | ------ |
| EN     | ZeRegLens: read DORA, NIS2 and CSSF texts    | 41     |
| FR     | ZeRegLens : lire les textes DORA, NIS2, CSSF | 44     |
| DE     | ZeRegLens: DORA, NIS2 und CSSF-Texte lesen   | 42     |

### Short description (manifest `extDescription`, 132 characters max)

The same three texts as the Chrome Web Store.

### Description (EN)

ZeRegLens is a navigation and reading aid for EU regulatory texts. It adds a side panel to your browser that parses the regulation you are reading and gives you a navigable outline, two-way cross-references, a glossary of legal terms, optional AI summaries and structured export.

By default, processing happens locally in your browser. Text is sent only if you turn on remote AI, and only to the endpoint you choose. No account is needed.

HOW IT WORKS

Open a regulation on one of the six supported publisher sites, then click the toolbar icon. A side panel opens next to the page. The first time, a short notice explains what the extension reads: nothing is read from the page until you accept it. The extension then detects the document structure automatically. The panel is available in English, French and German.

DOCUMENT OUTLINE

The extension parses the page and builds a hierarchical outline of the regulation: parts, titles, chapters, sections and articles. On EUR-Lex, recitals and annexes are listed in two groups at the end of the outline, collapsed until you open them. Click any entry to scroll the page to it. A marker shows the article currently in view.

CROSS-REFERENCES

Regulatory articles constantly refer to other articles. ZeRegLens detects these references in English and French texts and builds a two-way graph. For each article, you see which articles it cites, which articles cite it and which other acts it refers to; a range such as "Articles 5 to 14" counts as one reference. Clickable links are added to the page text so you can jump to a cited article. You can switch them off.

GLOSSARY

The extension ships with a glossary of 68 legal terms drawn from EU financial and cybersecurity acts and guidelines. For the article you are reading, the panel lists every glossary term found in its text, with its definition and its legal reference. About half of the definitions are quoted word for word from the act that defines the term; the others are marked as summaries, general terms, authorities or act descriptions. Matching is precise: longest match wins, acronyms are case-sensitive, and matches respect word boundaries.

The glossary covers texts in English and French.

PDF FILES

Many regulatory texts are published only as PDF files. When the tab shows a PDF of a supported site, the panel offers to read it. After you click "Read this PDF", the outline, the numbered points, the cross-references, the glossary, the summaries and the export work on its text, and each entry moves the browser's PDF viewer to the right page. The text is rebuilt from the page layout, so a heading can be missed: check the original. Limits: 15 MB and 500 pages; scanned files contain no text to read.

AI SUMMARIES

ZeRegLens can summarize any article in a few bullet points, in English, French or German, with an AI endpoint that you configure, or with the AI built into Edge where it is available.

Built-in AI on Edge is a developer preview: from Edge 158, Microsoft's built-in model can be turned on in edge://flags, on a device that meets Microsoft's hardware requirements. Where it is on, the article is processed locally in your browser, and the panel offers a Download model button the first time. Otherwise, use a remote endpoint (see below) or keep AI off: all other features work without AI.

Every summary names the model that produced it and carries this notice: "AI-generated summary for reading assistance only. Always verify against the original text. This does not constitute legal advice or an official interpretation."

An optional remote mode lets you connect your own AI endpoint: an OpenAI-compatible server (such as Mistral, Ollama or LM Studio) or Anthropic. You must explicitly activate it on an activation screen that names the exact server and model; the activation ends if you change either, switch back to local AI or turn AI off. When you summarize an article, the endpoint receives the article text, its number and heading, the beginning of the document title, the summary instructions, the model name and your API key if you entered one. ZeRegLens does not add the page URL or your browsing history. Like any web service, the server also receives connection data such as your IP address, and its own privacy policy applies.

Summaries are cached in the browser's local storage under SHA-256 hashed keys. You can clear the cache at any time.

EXPORT

You can export the panel data in four formats: CSV, TSV (copied to the clipboard), Markdown and JSON. There is one entry per article: its number and title, the AI summary if you generated one, the glossary terms found in it, the cross-references it makes and a link back to the article in the page. AI summaries are marked as such: the CSV and TSV column is named ai_summary and each summary in it ends with the AI summary notice, Markdown exports carry the same notice, and JSON names the provider and model of each summary. Markdown and JSON exports also record the export date and the ZeRegLens version. The CSV separator follows your language (a semicolon for French and German) or the choice you make in Settings. Cell values are escaped to prevent formula injection when opening files in a spreadsheet.

PRIVACY

By default, processing happens locally in your browser. The extension makes no network request on its own. It contains no analytics or telemetry, and the developer has no server that receives data from it. It makes only two kinds of network requests, each after a click of yours. "Read this PDF" downloads the file shown in the tab once more, from the same publisher site, without cookies; the file is then read locally in your browser and is not saved by the extension. Like any web service, the site receives connection data such as your IP address. The other requests go to the optional remote AI endpoint that you configure yourself.

Permissions declared in the manifest: sidePanel (shows the reading panel), storage (keeps your settings, the first-run choice and the summary cache in the browser's local storage on your computer; nothing is synced, and this storage is restricted to the extension's own pages), scripting (loads the content script into a tab of a supported site that was already open before the extension was installed or updated, when you open the panel there). Site access: read and change pages on the six supported sites only, over HTTPS (the exact list is in the documentation on GitHub). On these six sites, the browser loads the extension's content script automatically with every page. The script waits for the panel: it reads nothing from the page until you have accepted the first-run notice and opened the panel, it reads no extension storage, and the only changes it makes to the page are the cross-reference links (which you can switch off) and a brief frame around the section you jump to. The extension has no access to any other site and requests neither the tabs, history nor cookies permission.

Navigation and reading aid only. Not legal advice. Verify all content against official sources.

Open source under the MIT license. Source code is available on GitHub. Security and compliance depend on the specific deployment, configuration, and use.

### Description (FR)

ZeRegLens est un outil de navigation et d'aide à la lecture des textes réglementaires de l'UE. Il ajoute à votre navigateur un panneau latéral qui analyse le texte réglementaire que vous lisez et vous fournit un plan navigable, des renvois bidirectionnels, un glossaire de termes juridiques, des résumés IA facultatifs et un export structuré.

Par défaut, le traitement a lieu localement dans votre navigateur. Le texte n'est envoyé que si vous activez l'IA distante, et uniquement au point de terminaison que vous choisissez. Aucun compte n'est nécessaire.

COMMENT ÇA MARCHE

Ouvrez un texte réglementaire sur l'un des six sites d'éditeurs pris en charge, puis cliquez sur l'icône de la barre d'outils. Un panneau latéral s'ouvre à côté de la page. La première fois, un court avis explique ce que l'extension lit : rien n'est lu dans la page tant que vous ne l'avez pas accepté. L'extension détecte ensuite automatiquement la structure du document. Le panneau est disponible en anglais, en français et en allemand.

PLAN DU DOCUMENT

L'extension analyse la page et construit un plan hiérarchique du texte : parties, titres, chapitres, sections et articles. Sur EUR-Lex, les considérants et les annexes sont listés dans deux groupes à la fin du plan, repliés tant que vous ne les ouvrez pas. Cliquez sur une entrée pour faire défiler la page jusqu'à elle. Un marqueur indique l'article actuellement affiché.

RENVOIS

Les articles réglementaires renvoient sans cesse à d'autres articles. ZeRegLens détecte ces renvois dans les textes en anglais et en français et construit un graphe bidirectionnel. Pour chaque article, vous voyez quels articles il cite, quels articles le citent et à quels autres actes il renvoie ; une plage comme « articles 5 à 14 » compte comme un seul renvoi. Des liens cliquables sont ajoutés dans le texte de la page pour sauter vers un article cité. Vous pouvez les désactiver.

GLOSSAIRE

L'extension embarque un glossaire de 68 termes juridiques tirés d'actes et d'orientations de l'UE en matière financière et de cybersécurité. Pour l'article que vous lisez, le panneau liste chaque terme du glossaire présent dans son texte, avec sa définition et sa référence juridique. Environ la moitié des définitions reprennent mot pour mot le texte de l'acte qui définit le terme ; les autres sont signalées comme des résumés, des termes généraux, des autorités ou des descriptions d'actes. La détection est précise : le terme le plus long l'emporte, la casse compte pour les sigles et un terme n'est reconnu que sous forme de mots entiers.

Le glossaire couvre les textes en anglais et en français.

FICHIERS PDF

Beaucoup de textes réglementaires ne sont publiés qu'en PDF. Lorsque l'onglet affiche un PDF d'un site pris en charge, le panneau propose de le lire. Après un clic sur « Lire ce PDF », le plan, les points numérotés, les renvois, le glossaire, les résumés et l'export fonctionnent sur son texte, et chaque entrée amène la visionneuse PDF du navigateur à la bonne page. Le texte est reconstitué à partir de la mise en page, un titre peut donc manquer : vérifiez dans l'original. Limites : 15 Mo et 500 pages ; les documents numérisés ne contiennent pas de texte à lire.

RÉSUMÉS IA

ZeRegLens peut résumer n'importe quel article en quelques points, en anglais, en français ou en allemand, avec un point de terminaison d'IA que vous configurez, ou avec l'IA intégrée à Edge là où elle est disponible.

L'IA intégrée à Edge est une préversion pour développeurs : à partir d'Edge 158, le modèle intégré de Microsoft peut être activé dans edge://flags, sur un appareil qui remplit les exigences matérielles de Microsoft. Lorsqu'elle est activée, l'article est traité localement dans votre navigateur, et le panneau propose la première fois un bouton « Télécharger le modèle ». Sinon, utilisez un point de terminaison distant (voir ci-dessous) ou laissez l'IA désactivée : toutes les autres fonctionnalités fonctionnent sans IA.

Chaque résumé indique le modèle qui l'a produit et porte cette mention : « Résumé généré par IA, fourni uniquement comme aide à la lecture. Vérifiez toujours avec le texte original. Ceci ne constitue ni un avis juridique ni une interprétation officielle. »

Un mode distant facultatif vous permet de connecter votre propre point de terminaison d'IA : un serveur compatible OpenAI (comme Mistral, Ollama ou LM Studio) ou Anthropic. Vous devez l'activer explicitement sur un écran d'activation qui nomme le serveur et le modèle exacts ; l'activation prend fin si vous changez l'un ou l'autre, si vous revenez à l'IA locale ou si vous désactivez l'IA. Lorsque vous résumez un article, le point de terminaison reçoit le texte de l'article, son numéro et son intitulé, le début du titre du document, les consignes de résumé, le nom du modèle et votre clé API si vous en avez saisi une. ZeRegLens n'ajoute ni l'URL de la page ni votre historique de navigation. Comme tout service web, ce serveur reçoit aussi des données de connexion, comme votre adresse IP, et sa propre politique de confidentialité s'applique.

Les résumés sont mis en cache dans le stockage local du navigateur sous des clés SHA-256. Vous pouvez vider le cache à tout moment.

EXPORT

Vous pouvez exporter les données du panneau en quatre formats : CSV, TSV (copié dans le presse-papiers), Markdown et JSON. Chaque article y figure avec son numéro et son intitulé, le résumé IA si vous l'avez généré, les termes du glossaire qu'il contient, les renvois qu'il fait et un lien vers l'article dans la page. Les résumés IA sont signalés comme tels : la colonne CSV et TSV s'appelle résumé_ia et chaque résumé s'y termine par la mention sur les résumés IA, les exports Markdown portent cette mention et le JSON indique le fournisseur et le modèle de chaque résumé. Les exports Markdown et JSON indiquent aussi la date de l'export et la version de ZeRegLens. Le séparateur CSV suit votre langue (point-virgule en français et en allemand) ou le choix fait dans les paramètres. Les valeurs des cellules sont échappées pour empêcher l'injection de formules à l'ouverture dans un tableur.

VIE PRIVÉE

Par défaut, le traitement a lieu localement dans votre navigateur. L'extension n'effectue aucune requête réseau d'elle-même. Elle ne contient ni mesure d'audience ni télémétrie, et le développeur n'a aucun serveur qui en reçoive des données. Elle n'effectue que deux sortes de requêtes réseau, chacune après un clic de votre part. « Lire ce PDF » télécharge à nouveau le fichier affiché dans l'onglet, depuis le même site d'éditeur, sans cookies ; le fichier est ensuite lu localement dans votre navigateur et l'extension ne l'enregistre pas. Comme tout service web, le site reçoit des données de connexion, comme votre adresse IP. Les autres requêtes sont adressées au point de terminaison d'IA distante facultatif que vous configurez vous-même.

Permissions déclarées dans le manifeste : sidePanel (affiche le panneau de lecture), storage (conserve vos paramètres, votre choix lors de la première utilisation et le cache des résumés dans le stockage local du navigateur, sur votre ordinateur ; rien n'est synchronisé, et ce stockage est réservé aux pages de l'extension), scripting (charge le script de contenu dans un onglet d'un site pris en charge déjà ouvert avant l'installation ou la mise à jour de l'extension, quand vous y ouvrez le panneau). Accès aux sites : lire et modifier les pages des six sites pris en charge seulement, en HTTPS (la liste exacte est dans la documentation sur GitHub). Sur ces six sites, le navigateur charge automatiquement le script de contenu de l'extension avec chaque page. Ce script attend le panneau : il ne lit rien dans la page tant que vous n'avez pas accepté l'avis de première utilisation et ouvert le panneau, il ne lit pas le stockage de l'extension, et les seules modifications qu'il apporte à la page sont les liens de renvoi (désactivables) et un bref cadre autour de la section vers laquelle vous sautez. L'extension n'a accès à aucun autre site et ne demande ni la permission tabs, ni history, ni cookies.

Outil de navigation et d'aide à la lecture uniquement. Ne constitue pas un avis juridique. Vérifiez avec les sources officielles.

Open source sous licence MIT. Le code source est disponible sur GitHub. La sécurité et la conformité dépendent du déploiement, de la configuration et de l'utilisation spécifiques.

### Description (DE)

ZeRegLens ist eine Navigations- und Lesehilfe für EU-Regulierungstexte. Die Erweiterung fügt Ihrem Browser eine Seitenleiste hinzu, die den Regulierungstext analysiert, den Sie gerade lesen, und Ihnen eine navigierbare Gliederung, bidirektionale Querverweise, ein Glossar juristischer Begriffe, optionale KI-Zusammenfassungen und einen strukturierten Export bietet.

Standardmäßig erfolgt die Verarbeitung lokal in Ihrem Browser. Text wird nur gesendet, wenn Sie die externe KI einschalten, und nur an den Endpunkt, den Sie wählen. Es ist kein Konto erforderlich.

SO FUNKTIONIERT ES

Öffnen Sie einen Regulierungstext auf einer der sechs unterstützten Herausgeber-Websites und klicken Sie auf das Symbol in der Symbolleiste. Neben der Seite öffnet sich eine Seitenleiste. Beim ersten Mal erklärt ein kurzer Hinweis, was die Erweiterung liest: Aus der Seite wird nichts gelesen, bevor Sie ihn akzeptiert haben. Danach erkennt die Erweiterung die Dokumentstruktur automatisch. Die Seitenleiste ist auf Englisch, Französisch und Deutsch verfügbar.

DOKUMENTGLIEDERUNG

Die Erweiterung analysiert die Seite und erstellt eine hierarchische Gliederung des Textes: Teile, Titel, Kapitel, Abschnitte und Artikel. Auf EUR-Lex werden Erwägungsgründe und Anhänge in zwei Gruppen am Ende der Gliederung aufgeführt, zugeklappt, bis Sie sie öffnen. Klicken Sie auf einen Eintrag, um die Seite dorthin zu scrollen. Eine Markierung zeigt den Artikel an, der gerade sichtbar ist.

QUERVERWEISE

Artikel in Regulierungstexten verweisen ständig auf andere Artikel. ZeRegLens erkennt diese Verweise in englischen und französischen Texten und erstellt einen bidirektionalen Graphen. Für jeden Artikel sehen Sie, welche Artikel er zitiert, welche Artikel ihn zitieren und auf welche anderen Rechtsakte er verweist; ein Bereich wie „Artikel 5 bis 14“ zählt als ein Verweis. Klickbare Links werden in den Seitentext eingefügt, damit Sie zu einem zitierten Artikel springen können. Sie lassen sich abschalten.

GLOSSAR

Die Erweiterung enthält ein Glossar mit 68 juristischen Begriffen aus Finanz- und Cybersicherheits-Rechtsakten und -Leitlinien der EU. Für den Artikel, den Sie gerade lesen, listet die Seitenleiste jeden darin gefundenen Glossarbegriff mit seiner Definition und seiner rechtlichen Fundstelle auf. Etwa die Hälfte der Definitionen wird wörtlich aus dem Rechtsakt zitiert, der den Begriff definiert; die übrigen sind als Zusammenfassungen, allgemeine Begriffe, Behörden oder Beschreibungen von Rechtsakten gekennzeichnet. Der Abgleich ist präzise: Der längste Treffer hat Vorrang, bei Akronymen wird die Groß- und Kleinschreibung beachtet, und Begriffe werden nur als ganze Wörter erkannt.

Das Glossar deckt Texte auf Englisch und Französisch ab.

PDF-DATEIEN

Viele Regulierungstexte werden nur als PDF veröffentlicht. Wenn der Tab eine PDF einer unterstützten Website zeigt, bietet die Seitenleiste an, sie zu lesen. Nach einem Klick auf „Diese PDF lesen“ funktionieren Gliederung, nummerierte Punkte, Querverweise, Glossar, Zusammenfassungen und Export mit ihrem Text, und jeder Eintrag bewegt den PDF-Viewer des Browsers zur richtigen Seite. Der Text wird aus dem Seitenlayout rekonstruiert, daher kann eine Überschrift fehlen: Prüfen Sie das Original. Grenzen: 15 MB und 500 Seiten; gescannte Dateien enthalten keinen lesbaren Text.

KI-ZUSAMMENFASSUNGEN

ZeRegLens kann jeden Artikel in wenigen Punkten zusammenfassen, auf Englisch, Französisch oder Deutsch, mit einem KI-Endpunkt, den Sie konfigurieren, oder mit der in Edge integrierten KI, wo sie verfügbar ist.

Die integrierte KI von Edge ist eine Entwicklervorschau: Ab Edge 158 lässt sich das integrierte Modell von Microsoft in edge://flags aktivieren, auf einem Gerät, das die Hardwareanforderungen von Microsoft erfüllt. Ist sie aktiviert, wird der Artikel lokal in Ihrem Browser verarbeitet, und die Seitenleiste bietet beim ersten Mal die Schaltfläche „Modell herunterladen“. Andernfalls nutzen Sie einen externen Endpunkt (siehe unten) oder lassen die KI deaktiviert: Alle anderen Funktionen funktionieren auch ohne KI.

Jede Zusammenfassung nennt das Modell, das sie erstellt hat, und trägt diesen Hinweis: „KI-generierte Zusammenfassung, nur als Lesehilfe. Überprüfen Sie immer den Originaltext. Dies stellt keine Rechtsberatung oder offizielle Auslegung dar.“

Mit dem optionalen externen Modus können Sie Ihren eigenen KI-Endpunkt anbinden: einen OpenAI-kompatiblen Server (etwa Mistral, Ollama oder LM Studio) oder Anthropic. Externe KI erfordert eine ausdrückliche Aktivierung auf einem Bildschirm, der den genauen Server und das Modell benennt; die Aktivierung endet, wenn Sie eines von beiden ändern, zur lokalen KI zurückkehren oder die KI deaktivieren. Wenn Sie einen Artikel zusammenfassen, erhält der Endpunkt den Text des Artikels, seine Nummer und Überschrift, den Anfang des Dokumenttitels, die Anweisungen für die Zusammenfassung, den Modellnamen und Ihren API-Schlüssel, falls Sie einen eingegeben haben. ZeRegLens fügt weder die URL der Seite noch Ihren Browserverlauf hinzu. Wie jeder Webdienst erhält dieser Server außerdem Verbindungsdaten wie Ihre IP-Adresse, und es gilt seine eigene Datenschutzerklärung.

Zusammenfassungen werden im lokalen Speicher des Browsers unter SHA-256-Schlüsseln zwischengespeichert. Sie können den Cache jederzeit leeren.

EXPORT

Sie können die Daten der Seitenleiste in vier Formaten exportieren: CSV, TSV (in die Zwischenablage kopiert), Markdown und JSON. Jeder Artikel erscheint mit Nummer und Titel, der KI-Zusammenfassung, falls Sie eine erstellt haben, den darin gefundenen Glossarbegriffen, den darin enthaltenen Querverweisen und einem Link zum Artikel auf der Seite. KI-Zusammenfassungen sind als solche gekennzeichnet: Die CSV- und TSV-Spalte heißt KI_Zusammenfassung, und jede Zusammenfassung darin endet mit dem Hinweis zu KI-Zusammenfassungen; Markdown-Exporte tragen diesen Hinweis, und JSON nennt den Anbieter und das Modell jeder Zusammenfassung. Markdown- und JSON-Exporte enthalten außerdem das Exportdatum und die Version von ZeRegLens. Das CSV-Trennzeichen folgt Ihrer Sprache (Semikolon für Französisch und Deutsch) oder Ihrer Wahl in den Einstellungen. Zellenwerte werden maskiert, um Formelinjektion beim Öffnen in einer Tabellenkalkulation zu verhindern.

DATENSCHUTZ

Standardmäßig erfolgt die Verarbeitung lokal in Ihrem Browser. Von sich aus stellt die Erweiterung keine Netzwerkanfragen. Sie enthält weder Analysetools noch Telemetrie, und der Entwickler betreibt keinen Server, der Daten von ihr empfängt. Sie stellt nur zwei Arten von Netzwerkanfragen, jeweils nach einem Klick von Ihnen. „Diese PDF lesen“ lädt die im Tab gezeigte Datei noch einmal herunter, von derselben Website des Herausgebers und ohne Cookies; die Datei wird dann lokal in Ihrem Browser gelesen und von der Erweiterung nicht gespeichert. Wie jeder Webdienst erhält die Website Verbindungsdaten wie Ihre IP-Adresse. Die übrigen Anfragen gehen an den optionalen externen KI-Endpunkt, den Sie selbst konfigurieren.

Im Manifest deklarierte Berechtigungen: sidePanel (zeigt die Seitenleiste zum Lesen), storage (speichert Ihre Einstellungen, Ihre Wahl beim ersten Start und den Zusammenfassungs-Cache im lokalen Speicher des Browsers auf Ihrem Computer; nichts wird synchronisiert, und dieser Speicher ist auf die eigenen Seiten der Erweiterung beschränkt), scripting (lädt das Content-Script in einen Tab einer unterstützten Website, der schon vor der Installation oder dem Update der Erweiterung geöffnet war, wenn Sie dort die Seitenleiste öffnen). Website-Zugriff: Seiten nur auf den sechs unterstützten Websites lesen und ändern, über HTTPS (die genaue Liste steht in der Dokumentation auf GitHub). Auf diesen sechs Websites lädt der Browser das Content-Script der Erweiterung automatisch mit jeder Seite. Das Script wartet auf die Seitenleiste: Es liest nichts aus der Seite, bevor Sie den Hinweis beim ersten Start akzeptiert und die Seitenleiste geöffnet haben, es liest den Speicher der Erweiterung nicht, und die einzigen Änderungen an der Seite sind die Querverweis-Links (abschaltbar) und ein kurzer Rahmen um den Abschnitt, zu dem Sie springen. Die Erweiterung hat keinen Zugriff auf andere Websites und fordert weder die Berechtigung tabs noch history noch cookies an.

Nur Navigations- und Lesehilfe. Keine Rechtsberatung. Überprüfen Sie alle Inhalte anhand offizieller Quellen.

Open Source unter der MIT-Lizenz. Der Quellcode ist auf GitHub verfügbar. Sicherheit und Compliance hängen von der jeweiligen Bereitstellung, Konfiguration und Nutzung ab.

### Category

Productivity

### Images

The same files as the Chrome Web Store, with the same warning about the mock-ups.

### Language

English, French, German

---

## Privacy practices (Chrome Web Store) / Privacy tab (Edge Add-ons)

Each answer below matches the 0.2.0 manifest and `docs/PERMISSIONS.md`.

### Single purpose

Navigation and reading aid for EU regulatory texts on six publisher sites: in a side panel, it shows the outline, cross-references, glossary definitions and optional summaries of the regulation open in the current tab, as a web page or as a PDF file, and exports them.

### Permission justifications

- **sidePanel**: shows the reading panel (outline, cross-references, glossary, summary, export) next to the regulation being read. The panel is enabled only on the six supported sites.
- **storage**: saves in `storage.local` the user's settings (including, when remote AI is set up, the endpoint, model and API key typed by the user, and the activation given for them), the first-run choice, the summary cache and, on the Chrome build only, a local count of the days the panel was used and the user's answer to the rating prompt (no page, URL or document is recorded). `storage.sync` is not used. `storage.local` is restricted to trusted contexts (the extension's pages and service worker), and the content script does not read it.
- **scripting**: used in one case only. When the user opens the panel on a supported tab that was already open before the extension was installed or updated, the content script declared in the manifest is not there yet, so the packaged file is injected with `scripting.executeScript`. No code is built at run time.
- **Host permissions** (`https://eur-lex.europa.eu/*`, `https://www.cssf.lu/*`, `https://www.eba.europa.eu/*`, `https://www.enisa.europa.eu/*`, `https://www.abbl.lu/*`, `https://www.bis.org/*`): these are the six sites the extension parses. The content script runs only there; it reads the text of the regulation once the user has accepted the first-run notice and opened the panel, reads no extension storage, and adds cross-reference links to the page. Host access also lets the service worker see the URL of tabs on these six sites only, to enable the toolbar button and the panel there without the `tabs` permission. When the tab shows a PDF of one of these sites, whose text the browser's viewer does not give to extensions, the panel uses the same host access to download that file once more when the user clicks "Read this PDF": one GET request to the address shown in the tab, without cookies, redirects not followed (`src/pdf/download.ts`).

### Remote code

No. All JavaScript ships in the package. The optional remote AI mode sends article text to an API endpoint typed by the user and receives a text summary back; it does not load or run code. PDF files are read as data by pdf.js (Mozilla, Apache License 2.0), which ships in the package with its worker; it receives the bytes of the file, never an address, and the extension does not run scripts a file may contain. Store linters report `Function("return this")` in these files: it is the last fallback of core-js for browsers without `globalThis`, which no supported browser reaches.

### Data usage

By default, processing happens locally in the browser. When the user clicks "Read this PDF", the extension downloads the file shown in the tab from its own publisher site and reads it locally: the request carries no text, no cookie and no identifier, and nothing goes to the developer. When the user turns on remote AI and activates it on the activation screen, the article to summarize is sent to the endpoint the user typed: its text, number and heading, the beginning of the document title (at most 160 characters), the summary instructions and the model name. The developer has no server and receives none of it. Declaring "Website content" covers that optional flow. The API key the user may type for that endpoint stays in `storage.local` and is sent only to that endpoint, in a request header (`src/ai/remote.ts`); it is the user's own credential for that endpoint, so "Authentication information" is not ticked; the Firefox manifest makes the same choice (`docs/PERMISSIONS.md`). On the Chrome build, the count of days of use for the rating prompt stays in `storage.local` and is not transmitted.

### Privacy policy URL

https://github.com/Sitraka17/ZeRegLens/blob/main/docs/PRIVACY.md

---

## Firefox Add-ons (AMO)

AMO accepts names of 45 characters at most: the Firefox build uses the short
name (`extNameShort`), also shown as the sidebar title. AMO takes the
localized name and summary from the manifest.

### Name

| Locale | Name                                         | Length |
| ------ | -------------------------------------------- | ------ |
| EN     | ZeRegLens: read DORA, NIS2 and CSSF texts    | 41     |
| FR     | ZeRegLens : lire les textes DORA, NIS2, CSSF | 44     |
| DE     | ZeRegLens: DORA, NIS2 und CSSF-Texte lesen   | 42     |

### Summary (manifest `extDescription`, EN)

Navigation and reading aid for EU regulatory texts: outline, cross-references, glossary, export. Processed locally by default.

### Description

ZeRegLens adds a sidebar to EU financial and cyber regulatory texts. It is a navigation and reading aid.

Open a regulation on EUR-Lex, CSSF, EBA, ENISA, ABBL or BIS and click the toolbar button. The sidebar shows:

- Document outline (parts, titles, chapters, sections and articles; recitals and annexes on EUR-Lex)
- Cross-references between articles, both cited and citing (English and French texts)
- Glossary terms found in each article: 68 terms for English and French texts, about half quoted word for word from the act that defines them, the others marked as summaries, general terms, authorities or act descriptions
- PDF files of these sites, after a click on "Read this PDF": the same outline, points, cross-references, glossary and export, and each entry moves the PDF viewer to the right page (up to 15 MB and 500 pages, not scanned files)
- Export to CSV, TSV, Markdown and JSON, with the glossary terms of each article (Markdown and JSON also record the export date and the ZeRegLens version)

AI summaries: Firefox has no built-in AI, so local AI, the default mode, is not available on Firefox. Summaries need a remote endpoint that you configure: an OpenAI-compatible server (such as Mistral, Ollama or LM Studio) or Anthropic. You activate it explicitly on a screen that names the exact server and model, and Firefox then asks you to allow the optional "website content" data collection permission; without it, ZeRegLens refuses to send any text. When you summarize an article, the endpoint receives the article text, its number and heading, the beginning of the document title, the summary instructions, the model name and your API key if you entered one. ZeRegLens does not add the page URL or your browsing history. Like any web service, the server also receives connection data such as your IP address, and its own privacy policy applies. Every summary names the model that produced it and carries this notice: "AI-generated summary for reading assistance only. Always verify against the original text. This does not constitute legal advice or an official interpretation."

Privacy:

- By default, processed locally in your browser
- The extension makes no network request on its own. "Read this PDF" downloads the file shown in the tab once more, from the same site and without cookies, and reads it locally; the site receives connection data such as your IP address
- Remote AI is opt-in, with an explicit activation per endpoint and model
- The extension contains no analytics or telemetry
- Navigation and reading aid only. Not legal advice. Verify all content against official sources.
- Open source (MIT). Source code is available on GitHub. Security and compliance depend on the specific deployment, configuration, and use.

If you withhold site access in Firefox, the sidebar asks for it when you open it. Supported sites: EUR-Lex, CSSF, EBA, ENISA, ABBL, BIS. Requires Firefox 142 or later.

### Category

Other
