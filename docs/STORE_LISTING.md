# Store listing

Texts to paste into the store dashboards, for ZeRegLens 0.2.0. The names and
short descriptions are the manifest values, copied from
`public/_locales/*/messages.json`: change them there first, then here
(`tests/i18n/locales.test.ts` enforces the length limits). A store keeps
what was pasted: after any change, re-paste the text by hand in each
dashboard.

Limits: 16,000 characters for a description on the Chrome Web Store, 10,000 on
Edge Add-ons, 15,000 on Firefox Add-ons. A description never lists acts or
publisher sites: the Chrome Web Store treats such lists as keyword spam.
`tests/i18n/locales.test.ts` checks both.

0.2.0 adds the PDF files (a "PDF files" section and a new privacy paragraph in
every description, and the answers of the privacy tab), the search, the links
to other acts and the list of the articles that cite the one being read, to
copy and in the exports. The Firefox description now exists in French and
German too. The names and the short descriptions do not change.

## Checklist for 0.2.0

In this order. The store keeps the texts, answers and images of the version
before until each one is replaced by hand.

1. **Approval.** The owner reads the 0.2.0 texts once: the three descriptions in
   three languages, the privacy policy, the interface texts. The legal review of
   September 2026 covered the 0.1.2 wording only. The German texts have not been
   read by a native speaker.
2. **Names (owner's decision).** The names print two acts and one publisher. The
   store refused such lists in a description, and a reviewer may read the name
   the same way. A name without them: "ZeRegLens: reading aid for EU regulatory
   texts" (46 characters, Chrome only), "ZeRegLens: read EU regulatory texts" (35,
   Edge and Firefox). Change it in `public/_locales` first, then here.
3. **Package.** After the last change to the code, run `npm run check`, then
   `npm run zip`. Check that `welcome.html` is in the Chrome archive. Packages
   built before that do not hold the search, the links to other acts or the
   welcome page.
4. **Policy online.** Put `docs/PRIVACY.md` and `docs/PERMISSIONS.md` on `main`,
   then open the privacy policy URL signed out: it must say "Read this PDF" and
   "Limited use".
5. **Showcase page** (`sitraka.lu/zereglens`, another repository), in the three
   languages: PDF files are read after a click, which makes one download request
   to the publisher site; search; links to other acts; version 0.2.0, in the
   structured data too. Remove any sentence saying that no request is made or
   that PDF files are not read. Add a link to the privacy policy.
6. **Dashboard, every store**: upload the package; paste the three descriptions;
   replace the images.
7. **Dashboard, privacy tab (Chrome, Edge)**: single purpose, justifications of
   `storage` and of the host permissions, remote code "No", data usage boxes and
   certifications, privacy policy URL.
8. **Dashboard, links**: home page and support addresses.
9. **Submit.** The test instructions below help a reviewer with the PDF files.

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

Open a regulation on one of the six supported publisher sites (listed at https://github.com/Sitraka17/ZeRegLens), then click the toolbar icon. A side panel opens next to the page. On a page where it finds no articles, such as a home page, it suggests a few texts to open. The first time, a short notice explains what the extension reads: nothing is read from the page until you accept it. The extension then detects the document structure automatically. The panel is available in English, French and German.

DOCUMENT OUTLINE

The extension parses the page and builds a hierarchical outline of the regulation: parts, titles, chapters, sections and articles. On EUR-Lex, recitals and annexes are listed in two groups at the end of the outline, collapsed until you open them. Click any entry to scroll the page to it. A marker shows the article currently in view.

SEARCH

A search field above the outline finds words in the headings and in the text of the document, including the recitals and annexes that the extension reads. Results are grouped by kind, with the passage and the matching words marked. Type a reference such as "Article 28(3)" and that article comes first. The search runs in the panel; what you type is neither saved nor sent.

CROSS-REFERENCES

Regulatory articles constantly refer to other articles. ZeRegLens detects these references in English and French texts and builds a two-way graph. For each article, you see which articles it cites, which articles cite it and which other acts it refers to; a range such as "Articles 5 to 14" counts as one reference. Clickable links are added to the page text so you can jump to a cited article. You can switch them off. The list of articles that cite the one you are reading can be copied with one click. When ZeRegLens recognizes the EU act that a reference names, the reference opens that act on EUR-Lex in a new tab, as first published and not in its consolidated version.

GLOSSARY

The extension ships with a glossary of 68 legal terms drawn from EU financial and cybersecurity acts and guidelines. For the article you are reading, the panel lists every glossary term found in its text, with its definition and its legal reference. About half of the definitions are quoted word for word from the act that defines the term; the others are marked as summaries, general terms, authorities or act descriptions. Matching is precise: longest match wins, acronyms are case-sensitive, and matches respect word boundaries.

The glossary covers texts in English and French.

PDF FILES

Many regulatory texts are published only as PDF files. When the tab shows a PDF of a supported site, the panel offers to read it. After you click "Read this PDF", the outline, the search, the numbered points, the cross-references, the glossary, the summaries and the export work on its text, and each entry moves the browser's PDF viewer to the right page. The text is rebuilt from the page layout, so a heading can be missed, and footnotes are not shown: check the original. Limits: 15 MB and 500 pages; scanned files contain no text to read.

AI SUMMARIES

ZeRegLens can summarize any article in a few bullet points, in English, French or German. By default, summaries are produced by the AI built into Chrome (Gemini Nano): the article is processed locally in your browser, and no API key is needed. Chrome downloads the model once; the panel offers a Download model button and shows the progress.

Requirements for local AI: Chrome 138 or later on a desktop computer that meets Google's hardware requirements for built-in AI (free disk space for the model, and a GPU or enough memory). Chrome accepts French and German summaries from version 149. All other features work without AI.

Every summary names the model that produced it and carries this notice: "AI-generated summary for reading assistance only. Always verify against the original text. This does not constitute legal advice or an official interpretation."

An optional remote mode lets you connect your own AI endpoint: an OpenAI-compatible server (such as Mistral, Ollama or LM Studio) or Anthropic. You must explicitly activate it on an activation screen that names the exact server and model; the activation ends if you change either, switch back to local AI or turn AI off. When you summarize an article, the endpoint receives the article text, its number and heading, the beginning of the document title, the summary instructions, the model name and your API key if you entered one. ZeRegLens does not add the page URL or your browsing history. Like any web service, the server also receives connection data such as your IP address, and its own privacy policy applies.

Summaries are cached in the browser's local storage under SHA-256 hashed keys. You can clear the cache at any time.

EXPORT

You can export the panel data in four formats: CSV, TSV (copied to the clipboard), Markdown and JSON. There is one entry per article: its number and title, the AI summary if you generated one, the glossary terms found in it, the cross-references it makes, the articles that cite it and a link back to the article in the page. AI summaries are marked as such: the CSV and TSV column is named ai_summary and each summary in it ends with the AI summary notice, Markdown exports carry the same notice, and JSON names the provider and model of each summary. Markdown and JSON exports also record the export date and the ZeRegLens version. The CSV separator follows your language (a semicolon for French and German) or the choice you make in Settings. Cell values are escaped to prevent formula injection when opening files in a spreadsheet.

PRIVACY

By default, processing happens locally in your browser. The extension makes no network request on its own. It contains no analytics or telemetry, and the developer has no server that receives data from it. It makes only two kinds of network requests, each after a click of yours. "Read this PDF" downloads the file shown in the tab once more, from the same publisher site, without cookies; the file is then read locally in your browser and is not saved by the extension. Like any web service, the site receives connection data such as your IP address. The other requests go to the optional remote AI endpoint that you configure yourself.

Permissions declared in the manifest: sidePanel (shows the reading panel), storage (keeps your settings, the first-run choice, whether the welcome page was opened, the summary cache and, for the rating prompt, a count of the days you used the panel, in the browser's local storage on your computer; which sections of the panel you opened, until the browser closes; nothing is synced, and this storage is restricted to the extension's own pages), scripting (loads the content script into a tab of a supported site that was already open before the extension was installed or updated, when you open the panel there). Site access: read and change pages on the six supported sites only, over HTTPS (the exact list is in the documentation on GitHub). On these six sites, the browser loads the extension's content script automatically with every page. The script waits for the panel: it reads nothing from the page until you have accepted the first-run notice and opened the panel, it reads no extension storage, and the only changes it makes to the page are the cross-reference links (which you can switch off) and a brief frame around the section you jump to. The extension has no access to any other site and requests neither the tabs, history nor cookies permission.

Navigation and reading aid only. Not legal advice. Verify all content against official sources.

Open source under the MIT license. Source code is available on GitHub. Security and compliance depend on the specific deployment, configuration, and use.

### Description (FR)

ZeRegLens est un outil de navigation et d'aide à la lecture des textes réglementaires de l'UE. Il ajoute à votre navigateur un panneau latéral qui analyse le texte réglementaire que vous lisez et vous fournit un plan navigable, des renvois bidirectionnels, un glossaire de termes juridiques, des résumés IA facultatifs et un export structuré.

Par défaut, le traitement a lieu localement dans votre navigateur. Le texte n'est envoyé que si vous activez l'IA distante, et uniquement au point de terminaison que vous choisissez. Aucun compte n'est nécessaire.

COMMENT ÇA MARCHE

Ouvrez un texte réglementaire sur l'un des six sites d'éditeurs pris en charge (liste sur https://github.com/Sitraka17/ZeRegLens), puis cliquez sur l'icône de la barre d'outils. Un panneau latéral s'ouvre à côté de la page. Sur une page où il ne trouve aucun article, comme une page d'accueil, il propose quelques textes à ouvrir. La première fois, un court avis explique ce que l'extension lit : rien n'est lu dans la page tant que vous ne l'avez pas accepté. L'extension détecte ensuite automatiquement la structure du document. Le panneau est disponible en anglais, en français et en allemand.

PLAN DU DOCUMENT

L'extension analyse la page et construit un plan hiérarchique du texte : parties, titres, chapitres, sections et articles. Sur EUR-Lex, les considérants et les annexes sont listés dans deux groupes à la fin du plan, repliés tant que vous ne les ouvrez pas. Cliquez sur une entrée pour faire défiler la page jusqu'à elle. Un marqueur indique l'article actuellement affiché.

RECHERCHE

Un champ de recherche au-dessus du plan trouve des mots dans les intitulés et dans le texte du document, y compris dans les considérants et les annexes que l'extension lit. Les résultats sont groupés par type, avec le passage et les mots trouvés mis en évidence. Tapez une référence comme « article 28, paragraphe 3 » et cet article vient en premier. La recherche a lieu dans le panneau ; ce que vous tapez n'est ni enregistré ni envoyé.

RENVOIS

Les articles réglementaires renvoient sans cesse à d'autres articles. ZeRegLens détecte ces renvois dans les textes en anglais et en français et construit un graphe bidirectionnel. Pour chaque article, vous voyez quels articles il cite, quels articles le citent et à quels autres actes il renvoie ; une plage comme « articles 5 à 14 » compte comme un seul renvoi. Des liens cliquables sont ajoutés dans le texte de la page pour atteindre un article cité. Vous pouvez les désactiver. La liste des articles qui citent celui que vous lisez se copie en un clic. Lorsque ZeRegLens reconnaît l'acte de l'UE nommé par un renvoi, ce renvoi ouvre l'acte sur EUR-Lex dans un nouvel onglet, dans sa version publiée à l'origine et non dans sa version consolidée.

GLOSSAIRE

L'extension contient un glossaire de 68 termes juridiques tirés d'actes et d'orientations de l'UE en matière financière et de cybersécurité. Pour l'article que vous lisez, le panneau liste chaque terme du glossaire présent dans son texte, avec sa définition et sa référence juridique. Environ la moitié des définitions reprennent mot pour mot le texte de l'acte qui définit le terme ; les autres sont signalées comme des résumés, des termes généraux, des autorités ou des descriptions d'actes. La détection est précise : le terme le plus long l'emporte, la casse compte pour les sigles et un terme n'est reconnu que sous forme de mots entiers.

Le glossaire couvre les textes en anglais et en français.

FICHIERS PDF

Beaucoup de textes réglementaires ne sont publiés qu'en PDF. Lorsque l'onglet affiche un PDF d'un site pris en charge, le panneau propose de le lire. Après un clic sur « Lire ce PDF », le plan, la recherche, les points numérotés, les renvois, le glossaire, les résumés et l'export fonctionnent sur son texte, et chaque entrée amène la visionneuse PDF du navigateur à la bonne page. Le texte est reconstitué à partir de la mise en page : un titre peut manquer, et les notes de bas de page ne sont pas affichées. Vérifiez dans l'original. Limites : 15 Mo et 500 pages ; les documents numérisés ne contiennent pas de texte à lire.

RÉSUMÉS IA

ZeRegLens peut résumer n'importe quel article en quelques points, en anglais, en français ou en allemand. Par défaut, les résumés sont produits par l'IA intégrée à Chrome (Gemini Nano) : l'article est traité localement dans votre navigateur, et aucune clé API n'est nécessaire. Chrome télécharge le modèle une seule fois ; le panneau propose un bouton « Télécharger le modèle » et affiche la progression.

Configuration requise pour l'IA locale : Chrome 138 ou version ultérieure sur un ordinateur de bureau qui remplit les exigences matérielles de Google pour l'IA intégrée (espace disque libre pour le modèle, et un processeur graphique ou assez de mémoire). Chrome accepte les résumés en français et en allemand à partir de la version 149. Toutes les autres fonctionnalités fonctionnent sans IA.

Chaque résumé indique le modèle qui l'a produit et porte cette mention : « Résumé généré par IA, fourni uniquement comme aide à la lecture. Vérifiez toujours avec le texte original. Ceci ne constitue ni un avis juridique ni une interprétation officielle. »

Un mode distant facultatif vous permet de connecter votre propre point de terminaison d'IA : un serveur compatible OpenAI (comme Mistral, Ollama ou LM Studio) ou Anthropic. Vous devez l'activer explicitement sur un écran d'activation qui nomme le serveur et le modèle exacts ; l'activation prend fin si vous changez l'un ou l'autre, si vous revenez à l'IA locale ou si vous désactivez l'IA. Lorsque vous résumez un article, le point de terminaison reçoit le texte de l'article, son numéro et son intitulé, le début du titre du document, les consignes de résumé, le nom du modèle et votre clé API si vous en avez saisi une. ZeRegLens n'ajoute ni l'URL de la page ni votre historique de navigation. Comme tout service web, ce serveur reçoit aussi des données de connexion, comme votre adresse IP, et sa propre politique de confidentialité s'applique.

Les résumés sont mis en cache dans le stockage local du navigateur sous des clés SHA-256. Vous pouvez vider le cache à tout moment.

EXPORT

Vous pouvez exporter les données du panneau en quatre formats : CSV, TSV (copié dans le presse-papiers), Markdown et JSON. Chaque article y figure avec son numéro et son intitulé, le résumé IA si vous l'avez généré, les termes du glossaire qu'il contient, les renvois qu'il fait, les articles qui le citent et un lien vers l'article dans la page. Les résumés IA sont signalés comme tels : la colonne CSV et TSV s'appelle résumé_ia et chaque résumé s'y termine par la mention sur les résumés IA, les exports Markdown portent cette mention et le JSON indique le fournisseur et le modèle de chaque résumé. Les exports Markdown et JSON indiquent aussi la date de l'export et la version de ZeRegLens. Le séparateur CSV suit votre langue (point-virgule en français et en allemand) ou le choix fait dans les paramètres. Les valeurs des cellules sont échappées pour empêcher l'injection de formules à l'ouverture dans un tableur.

VIE PRIVÉE

Par défaut, le traitement a lieu localement dans votre navigateur. L'extension n'effectue aucune requête réseau d'elle-même. Elle ne contient ni mesure d'audience ni télémétrie, et le développeur n'a aucun serveur qui en reçoive des données. Elle n'effectue que deux sortes de requêtes réseau, chacune après un clic de votre part. « Lire ce PDF » télécharge à nouveau le fichier affiché dans l'onglet, depuis le même site d'éditeur, sans cookies ; le fichier est ensuite lu localement dans votre navigateur et l'extension ne l'enregistre pas. Comme tout service web, le site reçoit des données de connexion, comme votre adresse IP. Les autres requêtes sont adressées au point de terminaison d'IA distante facultatif que vous configurez vous-même.

Autorisations déclarées dans le manifeste : sidePanel (affiche le panneau de lecture), storage (conserve vos paramètres, votre choix lors de la première utilisation, l'indication que la page d'accueil de l'extension a été ouverte, le cache des résumés et, pour l'invitation à noter l'extension, le nombre de jours où vous avez utilisé le panneau, dans le stockage local du navigateur, sur votre ordinateur ; les sections du panneau que vous avez ouvertes, jusqu'à la fermeture du navigateur ; rien n'est synchronisé, et ce stockage est réservé aux pages de l'extension), scripting (charge le script de contenu dans un onglet d'un site pris en charge déjà ouvert avant l'installation ou la mise à jour de l'extension, quand vous y ouvrez le panneau). Accès aux sites : lire et modifier les pages des six sites pris en charge seulement, en HTTPS (la liste exacte est dans la documentation sur GitHub). Sur ces six sites, le navigateur charge automatiquement le script de contenu de l'extension avec chaque page. Ce script attend le panneau : il ne lit rien dans la page tant que vous n'avez pas accepté l'avis de première utilisation et ouvert le panneau, il ne lit pas le stockage de l'extension, et les seules modifications qu'il apporte à la page sont les liens de renvoi (désactivables) et un bref cadre autour de la section que vous ouvrez. L'extension n'a accès à aucun autre site et ne demande ni l'autorisation tabs, ni history, ni cookies.

Outil de navigation et d'aide à la lecture uniquement. Ne constitue pas un avis juridique. Vérifiez avec les sources officielles.

Open source sous licence MIT. Le code source est disponible sur GitHub. La sécurité et la conformité dépendent du déploiement, de la configuration et de l'utilisation spécifiques.

### Description (DE)

ZeRegLens ist eine Navigations- und Lesehilfe für EU-Regulierungstexte. Die Erweiterung fügt Ihrem Browser eine Seitenleiste hinzu, die den Regulierungstext analysiert, den Sie gerade lesen, und Ihnen eine navigierbare Gliederung, bidirektionale Querverweise, ein Glossar juristischer Begriffe, optionale KI-Zusammenfassungen und einen strukturierten Export bietet.

Standardmäßig erfolgt die Verarbeitung lokal in Ihrem Browser. Text wird nur gesendet, wenn Sie die externe KI einschalten, und nur an den Endpunkt, den Sie wählen. Es ist kein Konto erforderlich.

SO FUNKTIONIERT ES

Öffnen Sie einen Regulierungstext auf einer der sechs unterstützten Herausgeber-Websites (Liste auf https://github.com/Sitraka17/ZeRegLens) und klicken Sie auf das Symbol in der Symbolleiste. Neben der Seite öffnet sich eine Seitenleiste. Auf einer Seite, auf der sie keine Artikel findet, etwa einer Startseite, schlägt sie einige Texte zum Öffnen vor. Beim ersten Mal erklärt ein kurzer Hinweis, was die Erweiterung liest: Aus der Seite wird nichts gelesen, bevor Sie ihn akzeptiert haben. Danach erkennt die Erweiterung die Dokumentstruktur automatisch. Die Seitenleiste ist auf Englisch, Französisch und Deutsch verfügbar.

DOKUMENTGLIEDERUNG

Die Erweiterung analysiert die Seite und erstellt eine hierarchische Gliederung des Textes: Teile, Titel, Kapitel, Abschnitte und Artikel. Auf EUR-Lex werden Erwägungsgründe und Anhänge in zwei Gruppen am Ende der Gliederung aufgeführt, zugeklappt, bis Sie sie öffnen. Klicken Sie auf einen Eintrag, um die Seite dorthin zu scrollen. Eine Markierung zeigt den Artikel an, der gerade sichtbar ist.

SUCHE

Ein Suchfeld über der Gliederung findet Wörter in den Überschriften und im Text des Dokuments, auch in den Erwägungsgründen und Anhängen, die die Erweiterung liest. Die Ergebnisse sind nach Art gruppiert und zeigen die Textstelle mit den hervorgehobenen Treffern. Geben Sie eine Fundstelle wie „Artikel 28 Absatz 3“ ein, steht dieser Artikel an erster Stelle. Die Suche läuft in der Seitenleiste; Ihre Eingabe wird weder gespeichert noch gesendet.

QUERVERWEISE

Artikel in Regulierungstexten verweisen ständig auf andere Artikel. ZeRegLens erkennt diese Verweise in englischen und französischen Texten und erstellt einen bidirektionalen Graphen. Für jeden Artikel sehen Sie, welche Artikel er zitiert, welche Artikel ihn zitieren und auf welche anderen Rechtsakte er verweist; ein Bereich wie „Artikel 5 bis 14“ zählt als ein Verweis. Klickbare Links werden in den Seitentext eingefügt, damit Sie zu einem zitierten Artikel springen können. Sie lassen sich abschalten. Die Liste der Artikel, die den gerade gelesenen Artikel zitieren, lässt sich mit einem Klick kopieren. Erkennt ZeRegLens den EU-Rechtsakt, den ein Verweis nennt, öffnet der Verweis diesen Rechtsakt auf EUR-Lex in einem neuen Tab, in der ursprünglich veröffentlichten und nicht in der konsolidierten Fassung.

GLOSSAR

Die Erweiterung enthält ein Glossar mit 68 juristischen Begriffen aus Finanz- und Cybersicherheits-Rechtsakten und -Leitlinien der EU. Für den Artikel, den Sie gerade lesen, listet die Seitenleiste jeden darin gefundenen Glossarbegriff mit seiner Definition und seiner rechtlichen Fundstelle auf. Etwa die Hälfte der Definitionen wird wörtlich aus dem Rechtsakt zitiert, der den Begriff definiert; die übrigen sind als Zusammenfassungen, allgemeine Begriffe, Behörden oder Beschreibungen von Rechtsakten gekennzeichnet. Der Abgleich ist präzise: Der längste Treffer hat Vorrang, bei Akronymen wird die Groß- und Kleinschreibung beachtet, und Begriffe werden nur als ganze Wörter erkannt.

Das Glossar deckt Texte auf Englisch und Französisch ab.

PDF-DATEIEN

Viele Regulierungstexte werden nur als PDF veröffentlicht. Wenn der Tab eine PDF einer unterstützten Website zeigt, bietet die Seitenleiste an, sie zu lesen. Nach einem Klick auf „Diese PDF lesen“ funktionieren Gliederung, Suche, nummerierte Punkte, Querverweise, Glossar, Zusammenfassungen und Export mit ihrem Text, und jeder Eintrag bewegt den PDF-Viewer des Browsers zur richtigen Seite. Der Text wird aus dem Seitenlayout rekonstruiert: Eine Überschrift kann fehlen, und Fußnoten werden nicht angezeigt. Prüfen Sie das Original. Grenzen: 15 MB und 500 Seiten; gescannte Dateien enthalten keinen lesbaren Text.

KI-ZUSAMMENFASSUNGEN

ZeRegLens kann jeden Artikel in wenigen Punkten zusammenfassen, auf Englisch, Französisch oder Deutsch. Standardmäßig werden Zusammenfassungen von der in Chrome integrierten KI (Gemini Nano) erstellt: Der Artikel wird lokal in Ihrem Browser verarbeitet, und es wird kein API-Schlüssel benötigt. Chrome lädt das Modell einmal herunter; die Seitenleiste bietet dafür die Schaltfläche „Modell herunterladen“ und zeigt den Fortschritt an.

Voraussetzungen für lokale KI: Chrome ab Version 138 auf einem Desktop-Computer, der die Hardwareanforderungen von Google für integrierte KI erfüllt (freier Speicherplatz für das Modell sowie eine GPU oder genügend Arbeitsspeicher). Zusammenfassungen auf Französisch und Deutsch akzeptiert Chrome ab Version 149. Alle anderen Funktionen funktionieren auch ohne KI.

Jede Zusammenfassung nennt das Modell, das sie erstellt hat, und trägt diesen Hinweis: „KI-generierte Zusammenfassung, nur als Lesehilfe. Überprüfen Sie immer den Originaltext. Dies stellt keine Rechtsberatung oder offizielle Auslegung dar.“

Mit dem optionalen externen Modus können Sie Ihren eigenen KI-Endpunkt anbinden: einen OpenAI-kompatiblen Server (etwa Mistral, Ollama oder LM Studio) oder Anthropic. Externe KI erfordert eine ausdrückliche Aktivierung auf einem Bildschirm, der den genauen Server und das Modell benennt; die Aktivierung endet, wenn Sie eines von beiden ändern, zur lokalen KI zurückkehren oder die KI deaktivieren. Wenn Sie einen Artikel zusammenfassen, erhält der Endpunkt den Text des Artikels, seine Nummer und Überschrift, den Anfang des Dokumenttitels, die Anweisungen für die Zusammenfassung, den Modellnamen und Ihren API-Schlüssel, falls Sie einen eingegeben haben. ZeRegLens fügt weder die URL der Seite noch Ihren Browserverlauf hinzu. Wie jeder Webdienst erhält dieser Server außerdem Verbindungsdaten wie Ihre IP-Adresse, und es gilt seine eigene Datenschutzerklärung.

Zusammenfassungen werden im lokalen Speicher des Browsers unter SHA-256-Schlüsseln zwischengespeichert. Sie können den Cache jederzeit leeren.

EXPORT

Sie können die Daten der Seitenleiste in vier Formaten exportieren: CSV, TSV (in die Zwischenablage kopiert), Markdown und JSON. Jeder Artikel erscheint mit Nummer und Titel, der KI-Zusammenfassung, falls Sie eine erstellt haben, den darin gefundenen Glossarbegriffen, den darin enthaltenen Querverweisen, den Artikeln, die ihn zitieren, und einem Link zum Artikel auf der Seite. KI-Zusammenfassungen sind als solche gekennzeichnet: Die CSV- und TSV-Spalte heißt KI_Zusammenfassung, und jede Zusammenfassung darin endet mit dem Hinweis zu KI-Zusammenfassungen; Markdown-Exporte tragen diesen Hinweis, und JSON nennt den Anbieter und das Modell jeder Zusammenfassung. Markdown- und JSON-Exporte enthalten außerdem das Exportdatum und die Version von ZeRegLens. Das CSV-Trennzeichen folgt Ihrer Sprache (Semikolon für Französisch und Deutsch) oder Ihrer Wahl in den Einstellungen. Zellenwerte werden maskiert, um Formelinjektion beim Öffnen in einer Tabellenkalkulation zu verhindern.

DATENSCHUTZ

Standardmäßig erfolgt die Verarbeitung lokal in Ihrem Browser. Von sich aus stellt die Erweiterung keine Netzwerkanfragen. Sie enthält weder Analysetools noch Telemetrie, und der Entwickler betreibt keinen Server, der Daten von ihr empfängt. Sie stellt nur zwei Arten von Netzwerkanfragen, jeweils nach einem Klick von Ihnen. „Diese PDF lesen“ lädt die im Tab gezeigte Datei noch einmal herunter, von derselben Website des Herausgebers und ohne Cookies; die Datei wird dann lokal in Ihrem Browser gelesen und von der Erweiterung nicht gespeichert. Wie jeder Webdienst erhält die Website Verbindungsdaten wie Ihre IP-Adresse. Die übrigen Anfragen gehen an den optionalen externen KI-Endpunkt, den Sie selbst konfigurieren.

Im Manifest deklarierte Berechtigungen: sidePanel (zeigt die Seitenleiste zum Lesen), storage (speichert Ihre Einstellungen, Ihre Wahl beim ersten Start, den Vermerk, dass die Willkommensseite geöffnet wurde, den Zusammenfassungs-Cache und, für den Bewertungshinweis, die Zahl der Tage, an denen Sie die Seitenleiste genutzt haben, im lokalen Speicher des Browsers auf Ihrem Computer; welche Abschnitte der Seitenleiste Sie geöffnet haben, bis der Browser geschlossen wird; nichts wird synchronisiert, und dieser Speicher ist auf die eigenen Seiten der Erweiterung beschränkt), scripting (lädt das Content-Script in einen Tab einer unterstützten Website, der schon vor der Installation oder dem Update der Erweiterung geöffnet war, wenn Sie dort die Seitenleiste öffnen). Website-Zugriff: Seiten nur auf den sechs unterstützten Websites lesen und ändern, über HTTPS (die genaue Liste steht in der Dokumentation auf GitHub). Auf diesen sechs Websites lädt der Browser das Content-Script der Erweiterung automatisch mit jeder Seite. Das Script wartet auf die Seitenleiste: Es liest nichts aus der Seite, bevor Sie den Hinweis beim ersten Start akzeptiert und die Seitenleiste geöffnet haben, es liest den Speicher der Erweiterung nicht, und die einzigen Änderungen an der Seite sind die Querverweis-Links (abschaltbar) und ein kurzer Rahmen um den Abschnitt, zu dem Sie springen. Die Erweiterung hat keinen Zugriff auf andere Websites und fordert weder die Berechtigung tabs noch history noch cookies an.

Nur Navigations- und Lesehilfe. Keine Rechtsberatung. Überprüfen Sie alle Inhalte anhand offizieller Quellen.

Open Source unter der MIT-Lizenz. Der Quellcode ist auf GitHub verfügbar. Sicherheit und Compliance hängen von der jeweiligen Bereitstellung, Konfiguration und Nutzung ab.

### Category

Productivity

### Images

| Asset                                     | File                                                                 | Size     |
| ----------------------------------------- | -------------------------------------------------------------------- | -------- |
| Store icon                                | `public/icon/128.png`                                                | 128x128  |
| Screenshot 1, English and German listings | `store-screenshots/v0.2.0/en/1-cssf-circular-pdf.png`                | 1280x800 |
| Screenshot 2, English and German listings | `store-screenshots/v0.2.0/en/2-dora-search.png`                      | 1280x800 |
| Screenshot 3, English and German listings | `store-screenshots/v0.2.0/en/3-dora-article-28-cross-references.png` | 1280x800 |
| Screenshot 4, English and German listings | `store-screenshots/v0.2.0/en/4-nis2-article-23-glossary.png`         | 1280x800 |
| Screenshot 5, English and German listings | `store-screenshots/v0.2.0/en/5-settings.png`                         | 1280x800 |
| Screenshot 1, French listing              | `store-screenshots/v0.2.0/fr/1-cssf-circular-pdf.png`                | 1280x800 |
| Screenshot 2, French listing              | `store-screenshots/v0.2.0/fr/2-dora-search.png`                      | 1280x800 |
| Screenshot 3, French listing              | `store-screenshots/v0.2.0/fr/3-dora-article-28-cross-references.png` | 1280x800 |
| Screenshot 4, French listing              | `store-screenshots/v0.2.0/fr/4-dora-article-30-glossary.png`         | 1280x800 |
| Screenshot 5, French listing              | `store-screenshots/v0.2.0/fr/5-settings.png`                         | 1280x800 |
| Small promo tile (required by Chrome)     | `store-screenshots/promo-small-440x280.png`                          | 440x280  |

The promo tile is rendered from `assets/promo-small.html` with headless Chrome; the command is in the comment at the top of that file.

Upload these captures only. They were made on 2026-12-25 with the 0.2.0 build, in this order: a circular of the CSSF read from its PDF file, a search in DORA and the page at the passage found, the articles that cite Article 28 of DORA and the other acts it names, the glossary of an article (NIS 2 in English, DORA in French), and the settings page. `store-screenshots/v0.2.0/README.md` says how each one was made. The panel images show AI turned off in Settings, because the capture browser has no built-in AI model. The German listing has no set of its own.

Do not upload the captures of `store-screenshots/v0.1.2/`, kept as an archive: they show the panel without the search, the PDF files and the links to other acts. Do not upload the five images at the root of `store-screenshots/` (`screenshot-1.png` to `screenshot-5.png`) either: they are mock-ups of invented pages, and they show features that ZeRegLens does not have (glossary terms highlighted in the page, a chart of modal verbs, an "Export this article" box).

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

Open a regulation on one of the six supported publisher sites (listed at https://github.com/Sitraka17/ZeRegLens), then click the toolbar icon. A side panel opens next to the page. On a page where it finds no articles, such as a home page, it suggests a few texts to open. The first time, a short notice explains what the extension reads: nothing is read from the page until you accept it. The extension then detects the document structure automatically. The panel is available in English, French and German.

DOCUMENT OUTLINE

The extension parses the page and builds a hierarchical outline of the regulation: parts, titles, chapters, sections and articles. On EUR-Lex, recitals and annexes are listed in two groups at the end of the outline, collapsed until you open them. Click any entry to scroll the page to it. A marker shows the article currently in view.

SEARCH

A search field above the outline finds words in the headings and in the text of the document, including the recitals and annexes that the extension reads. Results are grouped by kind, with the passage and the matching words marked. Type a reference such as "Article 28(3)" and that article comes first. The search runs in the panel; what you type is neither saved nor sent.

CROSS-REFERENCES

Regulatory articles constantly refer to other articles. ZeRegLens detects these references in English and French texts and builds a two-way graph. For each article, you see which articles it cites, which articles cite it and which other acts it refers to; a range such as "Articles 5 to 14" counts as one reference. Clickable links are added to the page text so you can jump to a cited article. You can switch them off. The list of articles that cite the one you are reading can be copied with one click. When ZeRegLens recognizes the EU act that a reference names, the reference opens that act on EUR-Lex in a new tab, as first published and not in its consolidated version.

GLOSSARY

The extension ships with a glossary of 68 legal terms drawn from EU financial and cybersecurity acts and guidelines. For the article you are reading, the panel lists every glossary term found in its text, with its definition and its legal reference. About half of the definitions are quoted word for word from the act that defines the term; the others are marked as summaries, general terms, authorities or act descriptions. Matching is precise: longest match wins, acronyms are case-sensitive, and matches respect word boundaries.

The glossary covers texts in English and French.

PDF FILES

Many regulatory texts are published only as PDF files. When the tab shows a PDF of a supported site, the panel offers to read it. After you click "Read this PDF", the outline, the search, the numbered points, the cross-references, the glossary, the summaries and the export work on its text, and each entry moves the browser's PDF viewer to the right page. The text is rebuilt from the page layout, so a heading can be missed, and footnotes are not shown: check the original. Limits: 15 MB and 500 pages; scanned files contain no text to read.

AI SUMMARIES

ZeRegLens can summarize any article in a few bullet points, in English, French or German, with an AI endpoint that you configure, or with the AI built into Edge where it is available.

Built-in AI on Edge is a developer preview: from Edge 158, Microsoft's built-in model can be turned on in edge://flags, on a device that meets Microsoft's hardware requirements. Where it is on, the article is processed locally in your browser, and the panel offers a Download model button the first time. Otherwise, use a remote endpoint (see below) or keep AI off: all other features work without AI.

Every summary names the model that produced it and carries this notice: "AI-generated summary for reading assistance only. Always verify against the original text. This does not constitute legal advice or an official interpretation."

An optional remote mode lets you connect your own AI endpoint: an OpenAI-compatible server (such as Mistral, Ollama or LM Studio) or Anthropic. You must explicitly activate it on an activation screen that names the exact server and model; the activation ends if you change either, switch back to local AI or turn AI off. When you summarize an article, the endpoint receives the article text, its number and heading, the beginning of the document title, the summary instructions, the model name and your API key if you entered one. ZeRegLens does not add the page URL or your browsing history. Like any web service, the server also receives connection data such as your IP address, and its own privacy policy applies.

Summaries are cached in the browser's local storage under SHA-256 hashed keys. You can clear the cache at any time.

EXPORT

You can export the panel data in four formats: CSV, TSV (copied to the clipboard), Markdown and JSON. There is one entry per article: its number and title, the AI summary if you generated one, the glossary terms found in it, the cross-references it makes, the articles that cite it and a link back to the article in the page. AI summaries are marked as such: the CSV and TSV column is named ai_summary and each summary in it ends with the AI summary notice, Markdown exports carry the same notice, and JSON names the provider and model of each summary. Markdown and JSON exports also record the export date and the ZeRegLens version. The CSV separator follows your language (a semicolon for French and German) or the choice you make in Settings. Cell values are escaped to prevent formula injection when opening files in a spreadsheet.

PRIVACY

By default, processing happens locally in your browser. The extension makes no network request on its own. It contains no analytics or telemetry, and the developer has no server that receives data from it. It makes only two kinds of network requests, each after a click of yours. "Read this PDF" downloads the file shown in the tab once more, from the same publisher site, without cookies; the file is then read locally in your browser and is not saved by the extension. Like any web service, the site receives connection data such as your IP address. The other requests go to the optional remote AI endpoint that you configure yourself.

Permissions declared in the manifest: sidePanel (shows the reading panel), storage (keeps your settings, the first-run choice, whether the welcome page was opened and the summary cache in the browser's local storage on your computer; which sections of the panel you opened, until the browser closes; nothing is synced, and this storage is restricted to the extension's own pages), scripting (loads the content script into a tab of a supported site that was already open before the extension was installed or updated, when you open the panel there). Site access: read and change pages on the six supported sites only, over HTTPS (the exact list is in the documentation on GitHub). On these six sites, the browser loads the extension's content script automatically with every page. The script waits for the panel: it reads nothing from the page until you have accepted the first-run notice and opened the panel, it reads no extension storage, and the only changes it makes to the page are the cross-reference links (which you can switch off) and a brief frame around the section you jump to. The extension has no access to any other site and requests neither the tabs, history nor cookies permission.

Navigation and reading aid only. Not legal advice. Verify all content against official sources.

Open source under the MIT license. Source code is available on GitHub. Security and compliance depend on the specific deployment, configuration, and use.

### Description (FR)

ZeRegLens est un outil de navigation et d'aide à la lecture des textes réglementaires de l'UE. Il ajoute à votre navigateur un panneau latéral qui analyse le texte réglementaire que vous lisez et vous fournit un plan navigable, des renvois bidirectionnels, un glossaire de termes juridiques, des résumés IA facultatifs et un export structuré.

Par défaut, le traitement a lieu localement dans votre navigateur. Le texte n'est envoyé que si vous activez l'IA distante, et uniquement au point de terminaison que vous choisissez. Aucun compte n'est nécessaire.

COMMENT ÇA MARCHE

Ouvrez un texte réglementaire sur l'un des six sites d'éditeurs pris en charge (liste sur https://github.com/Sitraka17/ZeRegLens), puis cliquez sur l'icône de la barre d'outils. Un panneau latéral s'ouvre à côté de la page. Sur une page où il ne trouve aucun article, comme une page d'accueil, il propose quelques textes à ouvrir. La première fois, un court avis explique ce que l'extension lit : rien n'est lu dans la page tant que vous ne l'avez pas accepté. L'extension détecte ensuite automatiquement la structure du document. Le panneau est disponible en anglais, en français et en allemand.

PLAN DU DOCUMENT

L'extension analyse la page et construit un plan hiérarchique du texte : parties, titres, chapitres, sections et articles. Sur EUR-Lex, les considérants et les annexes sont listés dans deux groupes à la fin du plan, repliés tant que vous ne les ouvrez pas. Cliquez sur une entrée pour faire défiler la page jusqu'à elle. Un marqueur indique l'article actuellement affiché.

RECHERCHE

Un champ de recherche au-dessus du plan trouve des mots dans les intitulés et dans le texte du document, y compris dans les considérants et les annexes que l'extension lit. Les résultats sont groupés par type, avec le passage et les mots trouvés mis en évidence. Tapez une référence comme « article 28, paragraphe 3 » et cet article vient en premier. La recherche a lieu dans le panneau ; ce que vous tapez n'est ni enregistré ni envoyé.

RENVOIS

Les articles réglementaires renvoient sans cesse à d'autres articles. ZeRegLens détecte ces renvois dans les textes en anglais et en français et construit un graphe bidirectionnel. Pour chaque article, vous voyez quels articles il cite, quels articles le citent et à quels autres actes il renvoie ; une plage comme « articles 5 à 14 » compte comme un seul renvoi. Des liens cliquables sont ajoutés dans le texte de la page pour atteindre un article cité. Vous pouvez les désactiver. La liste des articles qui citent celui que vous lisez se copie en un clic. Lorsque ZeRegLens reconnaît l'acte de l'UE nommé par un renvoi, ce renvoi ouvre l'acte sur EUR-Lex dans un nouvel onglet, dans sa version publiée à l'origine et non dans sa version consolidée.

GLOSSAIRE

L'extension contient un glossaire de 68 termes juridiques tirés d'actes et d'orientations de l'UE en matière financière et de cybersécurité. Pour l'article que vous lisez, le panneau liste chaque terme du glossaire présent dans son texte, avec sa définition et sa référence juridique. Environ la moitié des définitions reprennent mot pour mot le texte de l'acte qui définit le terme ; les autres sont signalées comme des résumés, des termes généraux, des autorités ou des descriptions d'actes. La détection est précise : le terme le plus long l'emporte, la casse compte pour les sigles et un terme n'est reconnu que sous forme de mots entiers.

Le glossaire couvre les textes en anglais et en français.

FICHIERS PDF

Beaucoup de textes réglementaires ne sont publiés qu'en PDF. Lorsque l'onglet affiche un PDF d'un site pris en charge, le panneau propose de le lire. Après un clic sur « Lire ce PDF », le plan, la recherche, les points numérotés, les renvois, le glossaire, les résumés et l'export fonctionnent sur son texte, et chaque entrée amène la visionneuse PDF du navigateur à la bonne page. Le texte est reconstitué à partir de la mise en page : un titre peut manquer, et les notes de bas de page ne sont pas affichées. Vérifiez dans l'original. Limites : 15 Mo et 500 pages ; les documents numérisés ne contiennent pas de texte à lire.

RÉSUMÉS IA

ZeRegLens peut résumer n'importe quel article en quelques points, en anglais, en français ou en allemand, avec un point de terminaison d'IA que vous configurez, ou avec l'IA intégrée à Edge là où elle est disponible.

L'IA intégrée à Edge est une préversion pour développeurs : à partir d'Edge 158, le modèle intégré de Microsoft peut être activé dans edge://flags, sur un appareil qui remplit les exigences matérielles de Microsoft. Lorsqu'elle est activée, l'article est traité localement dans votre navigateur, et le panneau propose la première fois un bouton « Télécharger le modèle ». Sinon, utilisez un point de terminaison distant (voir ci-dessous) ou laissez l'IA désactivée : toutes les autres fonctionnalités fonctionnent sans IA.

Chaque résumé indique le modèle qui l'a produit et porte cette mention : « Résumé généré par IA, fourni uniquement comme aide à la lecture. Vérifiez toujours avec le texte original. Ceci ne constitue ni un avis juridique ni une interprétation officielle. »

Un mode distant facultatif vous permet de connecter votre propre point de terminaison d'IA : un serveur compatible OpenAI (comme Mistral, Ollama ou LM Studio) ou Anthropic. Vous devez l'activer explicitement sur un écran d'activation qui nomme le serveur et le modèle exacts ; l'activation prend fin si vous changez l'un ou l'autre, si vous revenez à l'IA locale ou si vous désactivez l'IA. Lorsque vous résumez un article, le point de terminaison reçoit le texte de l'article, son numéro et son intitulé, le début du titre du document, les consignes de résumé, le nom du modèle et votre clé API si vous en avez saisi une. ZeRegLens n'ajoute ni l'URL de la page ni votre historique de navigation. Comme tout service web, ce serveur reçoit aussi des données de connexion, comme votre adresse IP, et sa propre politique de confidentialité s'applique.

Les résumés sont mis en cache dans le stockage local du navigateur sous des clés SHA-256. Vous pouvez vider le cache à tout moment.

EXPORT

Vous pouvez exporter les données du panneau en quatre formats : CSV, TSV (copié dans le presse-papiers), Markdown et JSON. Chaque article y figure avec son numéro et son intitulé, le résumé IA si vous l'avez généré, les termes du glossaire qu'il contient, les renvois qu'il fait, les articles qui le citent et un lien vers l'article dans la page. Les résumés IA sont signalés comme tels : la colonne CSV et TSV s'appelle résumé_ia et chaque résumé s'y termine par la mention sur les résumés IA, les exports Markdown portent cette mention et le JSON indique le fournisseur et le modèle de chaque résumé. Les exports Markdown et JSON indiquent aussi la date de l'export et la version de ZeRegLens. Le séparateur CSV suit votre langue (point-virgule en français et en allemand) ou le choix fait dans les paramètres. Les valeurs des cellules sont échappées pour empêcher l'injection de formules à l'ouverture dans un tableur.

VIE PRIVÉE

Par défaut, le traitement a lieu localement dans votre navigateur. L'extension n'effectue aucune requête réseau d'elle-même. Elle ne contient ni mesure d'audience ni télémétrie, et le développeur n'a aucun serveur qui en reçoive des données. Elle n'effectue que deux sortes de requêtes réseau, chacune après un clic de votre part. « Lire ce PDF » télécharge à nouveau le fichier affiché dans l'onglet, depuis le même site d'éditeur, sans cookies ; le fichier est ensuite lu localement dans votre navigateur et l'extension ne l'enregistre pas. Comme tout service web, le site reçoit des données de connexion, comme votre adresse IP. Les autres requêtes sont adressées au point de terminaison d'IA distante facultatif que vous configurez vous-même.

Autorisations déclarées dans le manifeste : sidePanel (affiche le panneau de lecture), storage (conserve vos paramètres, votre choix lors de la première utilisation, l'indication que la page d'accueil de l'extension a été ouverte et le cache des résumés dans le stockage local du navigateur, sur votre ordinateur ; les sections du panneau que vous avez ouvertes, jusqu'à la fermeture du navigateur ; rien n'est synchronisé, et ce stockage est réservé aux pages de l'extension), scripting (charge le script de contenu dans un onglet d'un site pris en charge déjà ouvert avant l'installation ou la mise à jour de l'extension, quand vous y ouvrez le panneau). Accès aux sites : lire et modifier les pages des six sites pris en charge seulement, en HTTPS (la liste exacte est dans la documentation sur GitHub). Sur ces six sites, le navigateur charge automatiquement le script de contenu de l'extension avec chaque page. Ce script attend le panneau : il ne lit rien dans la page tant que vous n'avez pas accepté l'avis de première utilisation et ouvert le panneau, il ne lit pas le stockage de l'extension, et les seules modifications qu'il apporte à la page sont les liens de renvoi (désactivables) et un bref cadre autour de la section que vous ouvrez. L'extension n'a accès à aucun autre site et ne demande ni l'autorisation tabs, ni history, ni cookies.

Outil de navigation et d'aide à la lecture uniquement. Ne constitue pas un avis juridique. Vérifiez avec les sources officielles.

Open source sous licence MIT. Le code source est disponible sur GitHub. La sécurité et la conformité dépendent du déploiement, de la configuration et de l'utilisation spécifiques.

### Description (DE)

ZeRegLens ist eine Navigations- und Lesehilfe für EU-Regulierungstexte. Die Erweiterung fügt Ihrem Browser eine Seitenleiste hinzu, die den Regulierungstext analysiert, den Sie gerade lesen, und Ihnen eine navigierbare Gliederung, bidirektionale Querverweise, ein Glossar juristischer Begriffe, optionale KI-Zusammenfassungen und einen strukturierten Export bietet.

Standardmäßig erfolgt die Verarbeitung lokal in Ihrem Browser. Text wird nur gesendet, wenn Sie die externe KI einschalten, und nur an den Endpunkt, den Sie wählen. Es ist kein Konto erforderlich.

SO FUNKTIONIERT ES

Öffnen Sie einen Regulierungstext auf einer der sechs unterstützten Herausgeber-Websites (Liste auf https://github.com/Sitraka17/ZeRegLens) und klicken Sie auf das Symbol in der Symbolleiste. Neben der Seite öffnet sich eine Seitenleiste. Auf einer Seite, auf der sie keine Artikel findet, etwa einer Startseite, schlägt sie einige Texte zum Öffnen vor. Beim ersten Mal erklärt ein kurzer Hinweis, was die Erweiterung liest: Aus der Seite wird nichts gelesen, bevor Sie ihn akzeptiert haben. Danach erkennt die Erweiterung die Dokumentstruktur automatisch. Die Seitenleiste ist auf Englisch, Französisch und Deutsch verfügbar.

DOKUMENTGLIEDERUNG

Die Erweiterung analysiert die Seite und erstellt eine hierarchische Gliederung des Textes: Teile, Titel, Kapitel, Abschnitte und Artikel. Auf EUR-Lex werden Erwägungsgründe und Anhänge in zwei Gruppen am Ende der Gliederung aufgeführt, zugeklappt, bis Sie sie öffnen. Klicken Sie auf einen Eintrag, um die Seite dorthin zu scrollen. Eine Markierung zeigt den Artikel an, der gerade sichtbar ist.

SUCHE

Ein Suchfeld über der Gliederung findet Wörter in den Überschriften und im Text des Dokuments, auch in den Erwägungsgründen und Anhängen, die die Erweiterung liest. Die Ergebnisse sind nach Art gruppiert und zeigen die Textstelle mit den hervorgehobenen Treffern. Geben Sie eine Fundstelle wie „Artikel 28 Absatz 3“ ein, steht dieser Artikel an erster Stelle. Die Suche läuft in der Seitenleiste; Ihre Eingabe wird weder gespeichert noch gesendet.

QUERVERWEISE

Artikel in Regulierungstexten verweisen ständig auf andere Artikel. ZeRegLens erkennt diese Verweise in englischen und französischen Texten und erstellt einen bidirektionalen Graphen. Für jeden Artikel sehen Sie, welche Artikel er zitiert, welche Artikel ihn zitieren und auf welche anderen Rechtsakte er verweist; ein Bereich wie „Artikel 5 bis 14“ zählt als ein Verweis. Klickbare Links werden in den Seitentext eingefügt, damit Sie zu einem zitierten Artikel springen können. Sie lassen sich abschalten. Die Liste der Artikel, die den gerade gelesenen Artikel zitieren, lässt sich mit einem Klick kopieren. Erkennt ZeRegLens den EU-Rechtsakt, den ein Verweis nennt, öffnet der Verweis diesen Rechtsakt auf EUR-Lex in einem neuen Tab, in der ursprünglich veröffentlichten und nicht in der konsolidierten Fassung.

GLOSSAR

Die Erweiterung enthält ein Glossar mit 68 juristischen Begriffen aus Finanz- und Cybersicherheits-Rechtsakten und -Leitlinien der EU. Für den Artikel, den Sie gerade lesen, listet die Seitenleiste jeden darin gefundenen Glossarbegriff mit seiner Definition und seiner rechtlichen Fundstelle auf. Etwa die Hälfte der Definitionen wird wörtlich aus dem Rechtsakt zitiert, der den Begriff definiert; die übrigen sind als Zusammenfassungen, allgemeine Begriffe, Behörden oder Beschreibungen von Rechtsakten gekennzeichnet. Der Abgleich ist präzise: Der längste Treffer hat Vorrang, bei Akronymen wird die Groß- und Kleinschreibung beachtet, und Begriffe werden nur als ganze Wörter erkannt.

Das Glossar deckt Texte auf Englisch und Französisch ab.

PDF-DATEIEN

Viele Regulierungstexte werden nur als PDF veröffentlicht. Wenn der Tab eine PDF einer unterstützten Website zeigt, bietet die Seitenleiste an, sie zu lesen. Nach einem Klick auf „Diese PDF lesen“ funktionieren Gliederung, Suche, nummerierte Punkte, Querverweise, Glossar, Zusammenfassungen und Export mit ihrem Text, und jeder Eintrag bewegt den PDF-Viewer des Browsers zur richtigen Seite. Der Text wird aus dem Seitenlayout rekonstruiert: Eine Überschrift kann fehlen, und Fußnoten werden nicht angezeigt. Prüfen Sie das Original. Grenzen: 15 MB und 500 Seiten; gescannte Dateien enthalten keinen lesbaren Text.

KI-ZUSAMMENFASSUNGEN

ZeRegLens kann jeden Artikel in wenigen Punkten zusammenfassen, auf Englisch, Französisch oder Deutsch, mit einem KI-Endpunkt, den Sie konfigurieren, oder mit der in Edge integrierten KI, wo sie verfügbar ist.

Die integrierte KI von Edge ist eine Entwicklervorschau: Ab Edge 158 lässt sich das integrierte Modell von Microsoft in edge://flags aktivieren, auf einem Gerät, das die Hardwareanforderungen von Microsoft erfüllt. Ist sie aktiviert, wird der Artikel lokal in Ihrem Browser verarbeitet, und die Seitenleiste bietet beim ersten Mal die Schaltfläche „Modell herunterladen“. Andernfalls nutzen Sie einen externen Endpunkt (siehe unten) oder lassen die KI deaktiviert: Alle anderen Funktionen funktionieren auch ohne KI.

Jede Zusammenfassung nennt das Modell, das sie erstellt hat, und trägt diesen Hinweis: „KI-generierte Zusammenfassung, nur als Lesehilfe. Überprüfen Sie immer den Originaltext. Dies stellt keine Rechtsberatung oder offizielle Auslegung dar.“

Mit dem optionalen externen Modus können Sie Ihren eigenen KI-Endpunkt anbinden: einen OpenAI-kompatiblen Server (etwa Mistral, Ollama oder LM Studio) oder Anthropic. Externe KI erfordert eine ausdrückliche Aktivierung auf einem Bildschirm, der den genauen Server und das Modell benennt; die Aktivierung endet, wenn Sie eines von beiden ändern, zur lokalen KI zurückkehren oder die KI deaktivieren. Wenn Sie einen Artikel zusammenfassen, erhält der Endpunkt den Text des Artikels, seine Nummer und Überschrift, den Anfang des Dokumenttitels, die Anweisungen für die Zusammenfassung, den Modellnamen und Ihren API-Schlüssel, falls Sie einen eingegeben haben. ZeRegLens fügt weder die URL der Seite noch Ihren Browserverlauf hinzu. Wie jeder Webdienst erhält dieser Server außerdem Verbindungsdaten wie Ihre IP-Adresse, und es gilt seine eigene Datenschutzerklärung.

Zusammenfassungen werden im lokalen Speicher des Browsers unter SHA-256-Schlüsseln zwischengespeichert. Sie können den Cache jederzeit leeren.

EXPORT

Sie können die Daten der Seitenleiste in vier Formaten exportieren: CSV, TSV (in die Zwischenablage kopiert), Markdown und JSON. Jeder Artikel erscheint mit Nummer und Titel, der KI-Zusammenfassung, falls Sie eine erstellt haben, den darin gefundenen Glossarbegriffen, den darin enthaltenen Querverweisen, den Artikeln, die ihn zitieren, und einem Link zum Artikel auf der Seite. KI-Zusammenfassungen sind als solche gekennzeichnet: Die CSV- und TSV-Spalte heißt KI_Zusammenfassung, und jede Zusammenfassung darin endet mit dem Hinweis zu KI-Zusammenfassungen; Markdown-Exporte tragen diesen Hinweis, und JSON nennt den Anbieter und das Modell jeder Zusammenfassung. Markdown- und JSON-Exporte enthalten außerdem das Exportdatum und die Version von ZeRegLens. Das CSV-Trennzeichen folgt Ihrer Sprache (Semikolon für Französisch und Deutsch) oder Ihrer Wahl in den Einstellungen. Zellenwerte werden maskiert, um Formelinjektion beim Öffnen in einer Tabellenkalkulation zu verhindern.

DATENSCHUTZ

Standardmäßig erfolgt die Verarbeitung lokal in Ihrem Browser. Von sich aus stellt die Erweiterung keine Netzwerkanfragen. Sie enthält weder Analysetools noch Telemetrie, und der Entwickler betreibt keinen Server, der Daten von ihr empfängt. Sie stellt nur zwei Arten von Netzwerkanfragen, jeweils nach einem Klick von Ihnen. „Diese PDF lesen“ lädt die im Tab gezeigte Datei noch einmal herunter, von derselben Website des Herausgebers und ohne Cookies; die Datei wird dann lokal in Ihrem Browser gelesen und von der Erweiterung nicht gespeichert. Wie jeder Webdienst erhält die Website Verbindungsdaten wie Ihre IP-Adresse. Die übrigen Anfragen gehen an den optionalen externen KI-Endpunkt, den Sie selbst konfigurieren.

Im Manifest deklarierte Berechtigungen: sidePanel (zeigt die Seitenleiste zum Lesen), storage (speichert Ihre Einstellungen, Ihre Wahl beim ersten Start, den Vermerk, dass die Willkommensseite geöffnet wurde, und den Zusammenfassungs-Cache im lokalen Speicher des Browsers auf Ihrem Computer; welche Abschnitte der Seitenleiste Sie geöffnet haben, bis der Browser geschlossen wird; nichts wird synchronisiert, und dieser Speicher ist auf die eigenen Seiten der Erweiterung beschränkt), scripting (lädt das Content-Script in einen Tab einer unterstützten Website, der schon vor der Installation oder dem Update der Erweiterung geöffnet war, wenn Sie dort die Seitenleiste öffnen). Website-Zugriff: Seiten nur auf den sechs unterstützten Websites lesen und ändern, über HTTPS (die genaue Liste steht in der Dokumentation auf GitHub). Auf diesen sechs Websites lädt der Browser das Content-Script der Erweiterung automatisch mit jeder Seite. Das Script wartet auf die Seitenleiste: Es liest nichts aus der Seite, bevor Sie den Hinweis beim ersten Start akzeptiert und die Seitenleiste geöffnet haben, es liest den Speicher der Erweiterung nicht, und die einzigen Änderungen an der Seite sind die Querverweis-Links (abschaltbar) und ein kurzer Rahmen um den Abschnitt, zu dem Sie springen. Die Erweiterung hat keinen Zugriff auf andere Websites und fordert weder die Berechtigung tabs noch history noch cookies an.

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

Navigation and reading aid for EU regulatory texts on six publisher sites: in a side panel, it shows the outline, cross-references, glossary definitions and optional summaries of the regulation open in the current tab, as a web page or as a PDF file, searches its text, and exports them.

### Permission justifications

- **sidePanel**: shows the reading panel (outline, cross-references, glossary, summary, export) next to the regulation being read. The panel is enabled only on the six supported sites.
- **storage**: saves in `storage.local` the user's settings (including, when remote AI is set up, the endpoint, model and API key typed by the user, and the activation given for them), the first-run choice, a mark that the welcome page has been opened, the summary cache and, on the Chrome build only, a local count of the days the panel was used and the user's answer to the rating prompt (no page, URL or document is recorded). `storage.session`, which the browser empties when it closes, holds which sections of the panel the user opened or closed. `storage.sync` is not used. `storage.local` is restricted to trusted contexts (the extension's pages and service worker), and the content script does not read it.
- **scripting**: used in one case only. When the user opens the panel on a supported tab that was already open before the extension was installed or updated, the content script declared in the manifest is not there yet, so the packaged file is injected with `scripting.executeScript`. No code is built at run time.
- **Host permissions** (`https://eur-lex.europa.eu/*`, `https://www.cssf.lu/*`, `https://www.eba.europa.eu/*`, `https://www.enisa.europa.eu/*`, `https://www.abbl.lu/*`, `https://www.bis.org/*`): these are the six sites the extension parses. The content script runs only there; it reads the text of the regulation once the user has accepted the first-run notice and opened the panel, reads no extension storage, and adds cross-reference links to the page. Host access also lets the service worker see the URL of tabs on these six sites only, to enable the toolbar button and the panel there without the `tabs` permission. When the tab shows a PDF of one of these sites, whose text the browser's viewer does not give to extensions, the panel uses the same host access to download that file once more when the user clicks "Read this PDF": one GET request to the address shown in the tab, without cookies, redirects not followed (`src/pdf/download.ts`).

### Remote code

No. All JavaScript ships in the package. The optional remote AI mode sends article text to an API endpoint typed by the user and receives a text summary back; it does not load or run code. PDF files are read as data by pdf.js (Mozilla, Apache License 2.0), which ships in the package with its worker; it receives the bytes of the file, never an address, and the extension does not run scripts a file may contain. Store linters report `Function("return this")` in these files: it is the last fallback of core-js for browsers without `globalThis`, which no supported browser reaches.

### Data usage

What to tick in the form. Google's documentation describes the two groups of
boxes but does not print their labels: read the exact labels in the dashboard
before ticking, and stop if one of them says something else than below.

| Type of data                        | Tick | Reason                                                                                                      |
| ----------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------- |
| Website content                     | Yes  | The text of an article is sent to the remote AI endpoint that the user typed and activated                  |
| Authentication information          | Yes  | The API key that the user may type for that endpoint is stored, and sent to that endpoint                   |
| Personally identifiable information | No   | No account, no name, no address, no identifier asked for or added                                           |
| Health information                  | No   | None handled                                                                                                |
| Financial and payment information   | No   | None handled: the texts are public acts, there is no payment                                                |
| Personal communications             | No   | No mail, message or form is read                                                                            |
| Location                            | No   | Never asked for. A site or an endpoint sees the IP address of the connection; the extension does not use it |
| Web history                         | No   | No list of visited pages is kept or sent                                                                    |
| User activity                       | No   | On the Chrome build, a count of days of use stays in `storage.local` and is never sent; nothing else        |

Then tick the certifications (no sale of data, no use unrelated to the single
purpose, no use for creditworthiness or lending): all of them are true, and
`docs/PRIVACY.md` says so under "Limited use".

Explanation, to paste where a reviewer asks for one:

By default, processing happens locally in the browser. When the user clicks "Read this PDF", the extension downloads the file shown in the tab from its own publisher site and reads it locally: the request carries no text, no cookie and no identifier, and nothing goes to the developer. When the user turns on remote AI and activates it on the activation screen, the article to summarize is sent to the endpoint the user typed: its text, number and heading, the beginning of the document title (at most 160 characters), the summary instructions and the model name. The developer has no server and receives none of it. Declaring "Website content" covers that optional flow. The API key the user may type for that endpoint stays in `storage.local` and is sent only to that endpoint, in a request header (`src/ai/remote.ts`); it is the user's own credential for that endpoint. The form asks what the extension handles, and the extension stores and sends this key: "Authentication information" is therefore ticked. The Firefox manifest does not declare it, for the reason given in `docs/PERMISSIONS.md`. On the Chrome build, the count of days of use for the rating prompt stays in `storage.local` and is not transmitted.

### Privacy policy URL

https://github.com/Sitraka17/ZeRegLens/blob/main/docs/PRIVACY.md

The address shows what is on `main`: put the 0.2.0 version there before
submitting (see the checklist).

### Test instructions (optional field)

No account is needed. 1. Open
`https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32022R2554` and
click the toolbar button: the panel opens; accept the first-run notice. 2. Type
"28(3)" in the search field and click the first result: the page goes to
Article 28. 3. For the PDF files, open
`https://www.cssf.lu/wp-content/uploads/cssf22_806eng.pdf`, open the panel and
click "Read this PDF": the panel shows the outline of the file. AI is optional
and needs either the built-in model of the browser or an endpoint of your own.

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

### Summary (manifest `extDescription`, 132 characters max)

The same three texts as the Chrome Web Store.

### Description (EN)

ZeRegLens adds a sidebar to EU financial and cyber regulatory texts. It is a navigation and reading aid.

Open a regulation on one of the six supported publisher sites and click the toolbar button. The sidebar shows:

- Document outline (parts, titles, chapters, sections and articles; recitals and annexes on EUR-Lex)
- Search in the headings and the text of the document, with the passage and the matching words marked; a reference such as "Article 28(3)" brings that article first
- Cross-references between articles, both cited and citing (English and French texts). The list of articles that cite the one you are reading can be copied, and a reference to an EU act that ZeRegLens recognizes opens it on EUR-Lex in a new tab, as first published and not in its consolidated version
- Glossary terms found in each article: 68 terms for English and French texts, about half quoted word for word from the act that defines them, the others marked as summaries, general terms, authorities or act descriptions
- PDF files of these sites, after a click on "Read this PDF": the same outline, search, cross-references, glossary and export, with the numbered points, and each entry moves the PDF viewer to the right page (up to 15 MB and 500 pages, not scanned files). The text is rebuilt from the page layout, so a heading can be missed, and footnotes are not shown: check the original
- Export to CSV, TSV, Markdown and JSON, with the glossary terms of each article, the references it makes and the articles that cite it (Markdown and JSON also record the export date and the ZeRegLens version)

The sidebar is available in English, French and German.

AI summaries: Firefox has no built-in AI, so local AI, the default mode, is not available on Firefox. Summaries need a remote endpoint that you configure: an OpenAI-compatible server (such as Mistral, Ollama or LM Studio) or Anthropic. You activate it explicitly on a screen that names the exact server and model, and Firefox then asks you to allow the optional "website content" data collection permission; without it, ZeRegLens refuses to send any text. When you summarize an article, the endpoint receives the article text, its number and heading, the beginning of the document title, the summary instructions, the model name and your API key if you entered one. ZeRegLens does not add the page URL or your browsing history. Like any web service, the server also receives connection data such as your IP address, and its own privacy policy applies. Every summary names the model that produced it and carries this notice: "AI-generated summary for reading assistance only. Always verify against the original text. This does not constitute legal advice or an official interpretation."

Privacy:

- By default, processed locally in your browser
- The extension makes no network request on its own. "Read this PDF" downloads the file shown in the tab once more, from the same site and without cookies, and reads it locally; the site receives connection data such as your IP address
- What you type in the search field is neither saved nor sent
- Remote AI is opt-in, with an explicit activation per endpoint and model
- The extension contains no analytics or telemetry
- Navigation and reading aid only. Not legal advice. Verify all content against official sources.
- Open source (MIT). Source code is available on GitHub. Security and compliance depend on the specific deployment, configuration, and use.

If you withhold site access in Firefox, the sidebar asks for it when you open it. The list of supported sites is at https://github.com/Sitraka17/ZeRegLens. Requires Firefox 142 or later.

### Description (FR)

ZeRegLens ajoute un panneau latéral aux textes réglementaires financiers et cyber de l'UE. C'est un outil de navigation et d'aide à la lecture.

Ouvrez un texte réglementaire sur l'un des six sites d'éditeurs pris en charge et cliquez sur le bouton de la barre d'outils. Le panneau latéral affiche :

- Le plan du document (parties, titres, chapitres, sections et articles ; considérants et annexes sur EUR-Lex)
- Une recherche dans les intitulés et dans le texte du document, avec le passage et les mots trouvés mis en évidence ; une référence comme « article 28, paragraphe 3 » place cet article en premier
- Les renvois entre articles, cités et citants (textes en anglais et en français). La liste des articles qui citent celui que vous lisez peut être copiée, et un renvoi à un acte de l'UE que ZeRegLens reconnaît l'ouvre sur EUR-Lex dans un nouvel onglet, dans sa version publiée à l'origine et non dans sa version consolidée
- Les termes du glossaire présents dans chaque article : 68 termes pour les textes en anglais et en français, dont environ la moitié reprennent mot pour mot l'acte qui les définit ; les autres sont signalés comme des résumés, des termes généraux, des autorités ou des descriptions d'actes
- Les fichiers PDF de ces sites, après un clic sur « Lire ce PDF » : le même plan, la même recherche, les renvois, le glossaire et l'export, avec les points numérotés, et chaque entrée amène la visionneuse PDF à la bonne page (jusqu'à 15 Mo et 500 pages, pas les documents numérisés). Le texte est reconstitué à partir de la mise en page : un titre peut manquer, et les notes de bas de page ne sont pas affichées. Vérifiez dans l'original
- L'export en CSV, TSV, Markdown et JSON, avec les termes du glossaire de chaque article, les renvois qu'il fait et les articles qui le citent (Markdown et JSON indiquent aussi la date de l'export et la version de ZeRegLens)

Le panneau est disponible en anglais, en français et en allemand.

Résumés IA : Firefox ne propose pas d'IA intégrée : l'IA locale, qui est le mode par défaut, n'y est pas disponible. Les résumés demandent un point de terminaison distant que vous configurez : un serveur compatible OpenAI (comme Mistral, Ollama ou LM Studio) ou Anthropic. Vous l'activez explicitement sur un écran qui nomme le serveur et le modèle exacts, puis Firefox vous demande l'autorisation facultative de collecte de données « contenu des sites web » ; sans elle, ZeRegLens refuse d'envoyer le moindre texte. Lorsque vous résumez un article, le point de terminaison reçoit le texte de l'article, son numéro et son intitulé, le début du titre du document, les consignes de résumé, le nom du modèle et votre clé API si vous en avez saisi une. ZeRegLens n'ajoute ni l'URL de la page ni votre historique de navigation. Comme tout service web, ce serveur reçoit aussi des données de connexion, comme votre adresse IP, et sa propre politique de confidentialité s'applique. Chaque résumé indique le modèle qui l'a produit et porte cette mention : « Résumé généré par IA, fourni uniquement comme aide à la lecture. Vérifiez toujours avec le texte original. Ceci ne constitue ni un avis juridique ni une interprétation officielle. »

Vie privée :

- Par défaut, traitement local dans votre navigateur
- L'extension n'effectue aucune requête réseau d'elle-même. « Lire ce PDF » télécharge à nouveau le fichier affiché dans l'onglet, depuis le même site et sans cookies, et le lit localement ; le site reçoit des données de connexion, comme votre adresse IP
- Ce que vous tapez dans le champ de recherche n'est ni enregistré ni envoyé
- L'IA distante est facultative, avec une activation explicite pour chaque point de terminaison et chaque modèle
- L'extension ne contient ni mesure d'audience ni télémétrie
- Outil de navigation et d'aide à la lecture uniquement. Ne constitue pas un avis juridique. Vérifiez avec les sources officielles.
- Open source (MIT). Le code source est disponible sur GitHub. La sécurité et la conformité dépendent du déploiement, de la configuration et de l'utilisation spécifiques.

Si vous refusez l'accès aux sites dans Firefox, le panneau latéral le demande à l'ouverture. La liste des sites pris en charge est sur https://github.com/Sitraka17/ZeRegLens. Nécessite Firefox 142 ou version ultérieure.

### Description (DE)

ZeRegLens ergänzt Finanz- und Cyber-Regulierungstexte der EU um eine Seitenleiste. Es ist eine Navigations- und Lesehilfe.

Öffnen Sie einen Regulierungstext auf einer der sechs unterstützten Herausgeber-Websites und klicken Sie auf die Schaltfläche in der Symbolleiste. Die Seitenleiste zeigt:

- Die Gliederung des Dokuments (Teile, Titel, Kapitel, Abschnitte und Artikel; Erwägungsgründe und Anhänge auf EUR-Lex)
- Eine Suche in den Überschriften und im Text des Dokuments, mit der Textstelle und den hervorgehobenen Treffern; bei einer Fundstelle wie „Artikel 28 Absatz 3“ steht dieser Artikel an erster Stelle
- Querverweise zwischen Artikeln, zitierte und zitierende (Texte auf Englisch und Französisch). Die Liste der Artikel, die den gerade gelesenen Artikel zitieren, lässt sich kopieren, und ein Verweis auf einen EU-Rechtsakt, den ZeRegLens erkennt, öffnet ihn auf EUR-Lex in einem neuen Tab, in der ursprünglich veröffentlichten und nicht in der konsolidierten Fassung
- Die in jedem Artikel gefundenen Glossarbegriffe: 68 Begriffe für Texte auf Englisch und Französisch, etwa die Hälfte wörtlich aus dem Rechtsakt zitiert, der sie definiert, die übrigen als Zusammenfassungen, allgemeine Begriffe, Behörden oder Beschreibungen von Rechtsakten gekennzeichnet
- PDF-Dateien dieser Websites, nach einem Klick auf „Diese PDF lesen“: dieselbe Gliederung, Suche, Querverweise, dasselbe Glossar und derselbe Export, mit den nummerierten Punkten, und jeder Eintrag bewegt den PDF-Viewer zur richtigen Seite (bis 15 MB und 500 Seiten, keine gescannten Dateien). Der Text wird aus dem Seitenlayout rekonstruiert: Eine Überschrift kann fehlen, und Fußnoten werden nicht angezeigt. Prüfen Sie das Original
- Den Export als CSV, TSV, Markdown und JSON, mit den Glossarbegriffen jedes Artikels, seinen Querverweisen und den Artikeln, die ihn zitieren (Markdown und JSON enthalten außerdem das Exportdatum und die Version von ZeRegLens)

Die Seitenleiste ist auf Englisch, Französisch und Deutsch verfügbar.

KI-Zusammenfassungen: Firefox bietet keine integrierte KI, daher ist die lokale KI, der Standardmodus, in Firefox nicht verfügbar. Zusammenfassungen benötigen einen externen Endpunkt, den Sie konfigurieren: einen OpenAI-kompatiblen Server (etwa Mistral, Ollama oder LM Studio) oder Anthropic. Sie aktivieren ihn ausdrücklich auf einem Bildschirm, der den genauen Server und das Modell benennt, und Firefox fragt dann nach der optionalen Datenerhebung „Website-Inhalt“; ohne sie sendet ZeRegLens keinen Text. Wenn Sie einen Artikel zusammenfassen, erhält der Endpunkt den Text des Artikels, seine Nummer und Überschrift, den Anfang des Dokumenttitels, die Anweisungen für die Zusammenfassung, den Modellnamen und Ihren API-Schlüssel, falls Sie einen eingegeben haben. ZeRegLens fügt weder die URL der Seite noch Ihren Browserverlauf hinzu. Wie jeder Webdienst erhält dieser Server außerdem Verbindungsdaten wie Ihre IP-Adresse, und es gilt seine eigene Datenschutzerklärung. Jede Zusammenfassung nennt das Modell, das sie erstellt hat, und trägt diesen Hinweis: „KI-generierte Zusammenfassung, nur als Lesehilfe. Überprüfen Sie immer den Originaltext. Dies stellt keine Rechtsberatung oder offizielle Auslegung dar.“

Datenschutz:

- Standardmäßig lokale Verarbeitung in Ihrem Browser
- Von sich aus stellt die Erweiterung keine Netzwerkanfragen. „Diese PDF lesen“ lädt die im Tab gezeigte Datei noch einmal herunter, von derselben Website und ohne Cookies, und liest sie lokal; die Website erhält Verbindungsdaten wie Ihre IP-Adresse
- Ihre Eingabe im Suchfeld wird weder gespeichert noch gesendet
- Externe KI ist optional, mit einer ausdrücklichen Aktivierung für jeden Endpunkt und jedes Modell
- Die Erweiterung enthält weder Analysetools noch Telemetrie
- Nur Navigations- und Lesehilfe. Keine Rechtsberatung. Überprüfen Sie alle Inhalte anhand offizieller Quellen.
- Open Source (MIT). Der Quellcode ist auf GitHub verfügbar. Sicherheit und Compliance hängen von der jeweiligen Bereitstellung, Konfiguration und Nutzung ab.

Wenn Sie den Website-Zugriff in Firefox verweigern, fragt die Seitenleiste beim Öffnen danach. Die Liste der unterstützten Websites steht auf https://github.com/Sitraka17/ZeRegLens. Erfordert Firefox 142 oder höher.

### Category

Other
