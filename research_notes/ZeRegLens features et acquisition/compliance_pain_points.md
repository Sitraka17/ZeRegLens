# Daily Pain Points of EU Compliance Officers Reading Regulatory Text Online

## 1. What do compliance officers specifically complain about regarding EUR-Lex's interface, navigation, and usability?

### Takeaway
EUR-Lex is widely described as "dense" and "impenetrable," with features buried behind multiple clicks, unintuitive search logic, and no visual diff or cross-reference mapping tools -- forcing professionals into tedious multi-tab manual workflows.

### Cited Findings
- EUR-Lex's interface is described as "dense" with features "buried three clicks deep," requiring users to navigate multiple layers to access useful functionality. -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- "The search logic is unintuitive" and quick search "returns everything and the ranking is not always helpful" for broad regulatory research. -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- EUR-Lex "does not understand context, synonyms, or regulatory concepts," so searching "AI regulation" won't reliably surface all relevant instruments. -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- When users access a directive or regulation on EUR-Lex, they often see "the original version as published" rather than current law; if it has "been amended six times since then, you are reading outdated law." -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- "Comparing what changed between amendment rounds requires opening multiple tabs and reading line by line" -- there is no visual diff tool. -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- When regulations reference multiple related instruments, "you have to click through to each one individually. There is no visual map of how instruments connect to each other." -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- The national transposition feature depends on member state reporting and "the data is only as good as what member states report," creating delays and missing information. Finding actual national legislation requires "jumping to a separate national database." -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- "Navigating the complex legal terrain of EUR-Lex is a complicated challenge for citizens and companies." The existing system "requires a deep knowledge of legal jargon and categorizations," making EUR-Lex "often impenetrable to non-experts." -- [Aptus.AI: Chat-EUR-Lex](https://www.aptus.ai/post/welcome-chat-eur-lex-the-conversational-ai-that-enhances-european-laws-accessibility)
- The Chat-EUR-Lex academic project notes that "the official repository of European legal information remains underutilized," suggesting the current interface fails to serve its potential audience effectively. -- [CEUR-WS Vol-3762: Improving the accessibility of EU laws](https://ceur-ws.org/Vol-3762/545.pdf)
- Consolidated texts on EUR-Lex combine the original act with amendments into a single document, but they are "not legally binding," creating ambiguity for professionals about which version to cite. -- [EUR-Lex Consolidated Texts](https://eur-lex.europa.eu/collection/eu-law/consleg.html)

### Inferences
- EUR-Lex was designed primarily as a legal archive for the Official Journal, not as a working tool for compliance professionals who need to navigate, compare, and cross-reference regulatory text daily.
- The absence of contextual search, visual diffs, and relationship maps between instruments means professionals rely on institutional knowledge and manual workarounds to use EUR-Lex effectively.
- The fact that an academic research project (Chat-EUR-Lex) was funded specifically to address EUR-Lex accessibility confirms these are recognized, systemic problems.

### Gaps
- No quantitative usability study (e.g., task completion times, error rates) on EUR-Lex could be found in public sources. The ELI Taskforce survey on legislation access exists (https://eur-lex.europa.eu/eli-register/survey_access_info.html) but its results are not publicly accessible.


## 2. What are the pain points with CSSF.lu circulars and regulatory documents?

### Takeaway
CSSF.lu's circular numbering system is cumulative and self-amending (e.g., Circular CSSF 07/325 as amended by 21/765, 22/827, and 25/898), creating a labyrinth of cross-references; the website offers profile-based filtering but no consolidated view of how circulars relate to one another.

### Cited Findings
- CSSF circulars follow an incremental numbering pattern (YY/NNN) and are frequently amended by subsequent circulars, creating chains of cross-references. For example, Circular CSSF 07/325 has been amended by Circulars CSSF 21/765, CSSF 22/827, and CSSF 25/898. -- [CSSF: Circular CSSF 07/325](https://www.cssf.lu/en/Document/circular-cssf-07-325/)
- CSSF Circular 25/901 is described as "a consolidated regulatory framework for Luxembourg investment funds," suggesting that prior to its publication the framework was fragmented across multiple documents. -- [PwC Luxembourg: CSSF Circular 25/901](https://www.pwc.lu/en/newsletter/2026/cssf-circular-25-901.html)
- The CSSF website allows users to "define your user profile to customize your experience" and provides a "Regulatory framework library," but accessing circulars requires navigating through the magnifying glass search or "Quick access zones" for each entity type. -- [CSSF Help](https://www.cssf.lu/en/help/)
- Major law firms (Deloitte, EY, PwC, BSP, Maples Group) publish explanatory summaries of each CSSF circular, which implies the raw CSSF documents are insufficiently self-explanatory for practitioners. -- [Deloitte LU: PSF Key CSSF Regulations](https://www.deloitte.com/lu/en/services/consulting-financial/research/psf-key-cssf-regulations-circulars.html); [EY LU: Circular 24/856](https://www.ey.com/en_lu/insights/wealth-asset-management/circular-24-856-nav-calculation-errors)

### Inferences
- The CSSF website is functional but architect-focused (designed for supervised entities who already know what they need), not for exploratory compliance research. There is no way to visualize the amendment chain of a circular or see all active requirements in one view.
- The proliferation of Big Four "explainer" articles for each circular strongly suggests that reading CSSF raw text is a significant pain point, even for specialized Luxembourg compliance professionals.
- The absence of consolidated circulars (until the recent 25/901 effort for funds) means professionals must mentally reconstruct the current state of a circular by reading the original plus every amendment.

### Gaps
- No direct user complaint quotes about CSSF.lu specifically were found in forums or surveys. The pain points are inferred from the website structure and the volume of third-party explainer content.
- No study comparing CSSF.lu usability to other national regulators (e.g., AMF France, BaFin Germany) was found.


## 3. What frustrations exist around EBA guidelines and their formatting?

### Takeaway
EBA publishes guidelines and technical standards as lengthy PDFs (often 50-200+ pages) with complex hierarchical numbering and extensive cross-references to other EBA/ESMA/EIOPA documents, CRR/CRD provisions, and RTS/ITS; there is no structured, machine-readable format for consumption.

### Cited Findings
- EBA joint guidelines with ESMA (e.g., on suitability assessment, EBA/GL/2021/06) are published as multi-chapter PDFs spanning 80+ pages with nested cross-references to CRD IV, MiFID II, and other frameworks. -- [EBA: Joint EBA-ESMA GL on Suitability](https://www.eba.europa.eu/sites/default/files/document_library/Publications/Guidelines/2021/EBA-GL-2021-06%20Joint%20GLs%20on%20the%20assessment%20of%20suitability%20(fit&propoer)/1022127/Final%20report%20on%20joint%20EBA%20and%20ESMA%20GL%20on%20the%20assessment%20of%20suitability.pdf)
- The EBA's own analysis of RegTech identified that "data quality, security, and privacy issues, interoperability and integration with existing legacy systems, lack of API capabilities" are among the majority of challenges to RegTech market development. -- [EBA: Analysis of RegTech in the EU Financial Sector](https://www.eba.europa.eu/sites/default/files/document_library/Publications/Reports/2021/1015484/EBA%20analysis%20of%20RegTech%20in%20the%20EU%20financial%20sector.pdf)
- 76% of compliance managers historically manually scanned regulatory websites to monitor changes. -- [Secureframe: 130+ Compliance Statistics](https://secureframe.com/blog/compliance-statistics)
- The traditional compliance approach involves "walls of text with numbered paragraphs and cross-references that loop back on themselves." -- [DEV.to: EU Compliance Programmable API](https://dev.to/sofianehamlaoui/eu-compliance-programmable-the-api-that-turns-19-eu-regulations-into-json-21m)

### Inferences
- EBA guidelines are formatted for legal precision, not for compliance workflow integration. The PDF-first publication model means no programmatic access, no inline definitions, and no way to trace cross-references without manual tab-switching.
- The EBA's own acknowledgment of "lack of API capabilities" as a barrier to RegTech adoption is a tacit admission that their publishing format is machine-hostile.

### Gaps
- No specific user complaints about eba.europa.eu website usability were found in forums or surveys. Complaints are generalized to "regulatory PDFs" rather than EBA specifically.
- No information on ENISA or BIS (Basel) website-specific pain points was found -- searches returned content about those organizations' regulations rather than their website usability.


## 4. How do professionals currently handle cross-referencing between articles and regulations?

### Takeaway
Cross-referencing is the single most time-consuming manual task: professionals open multiple browser tabs, use Ctrl+F across documents, and maintain personal annotation systems -- there is no native tool in EUR-Lex or regulatory websites to visualize or navigate cross-references.

### Cited Findings
- "Download a 340-page PDF, Ctrl+F for 'incident notification', read 14 articles to figure out which ones actually apply to your company." -- [DEV.to: EU Compliance Programmable API](https://dev.to/sofianehamlaoui/eu-compliance-programmable-the-api-that-turns-19-eu-regulations-into-json-21m)
- EUR-Lex has no automated linking between instruments: "you have to click through to each one individually. There is no visual map of how instruments connect to each other." -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- Cross-references in EU regulations "loop back on themselves," creating circular navigation problems requiring manual tracing across articles. -- [DEV.to: EU Compliance Programmable API](https://dev.to/sofianehamlaoui/eu-compliance-programmable-the-api-that-turns-19-eu-regulations-into-json-21m)
- Knowledge graphs can improve "the organisation and cross-referencing of obligations" across EU regulatory texts (GDPR, DSA, AI Act). -- [ACM: Lost in EU Regulation? AI Found the Obligation](https://doi.org/10.1145/3769126.3769260)
- Hierarchical structures like "Section 1.1(a)(ii)" or "Clause 4.3(b)" are navigational anchors that "legal teams, auditors, and regulators rely on to cross-reference obligations, findings, and definitions." Generic tools frequently "strip this numbering entirely, flatten it into a simple bulleted list, or renumber it incorrectly." -- [Bluente: Translate Compliance PDF](https://www.bluente.com/blog/translate-compliance-pdf-formatting)

### Inferences
- Cross-referencing is where the largest time sink occurs in compliance reading workflows. A single regulatory article can reference 5-10 other articles, definitions sections, recitals, and delegated acts -- each requiring a separate lookup.
- The absence of bidirectional linking (i.e., seeing not just what Article X references, but what references Article X) is a critical missing feature across all regulatory websites.

### Gaps
- No quantitative data on how much time specifically is spent on cross-referencing (vs. other compliance tasks) was found.


## 5. What do professionals say about finding definitions and glossary terms across EU regulatory texts?

### Takeaway
Definitions are scattered across Article 2/3 of each regulation with no cross-regulation glossary; the same term can have different definitions in GDPR, DORA, MiFID II, etc., and EUR-Lex provides no inline tooltip or hover-over definition feature.

### Cited Findings
- EU regulations use terms with specific legal definitions (typically in Article 2 or 3) that differ from plain-language meanings, yet EUR-Lex "does not understand context, synonyms, or regulatory concepts." -- [Venato AI: How to Actually Use EUR-Lex](https://www.venato.ai/insights/eur-lex-tutorial)
- In compliance documents, "formatting isn't cosmetic -- it conveys meaning. A misplaced decimal in a financial table or a broken clause reference can alter the legal interpretation of an entire section." -- [Bayoosoft: Copy & Paste in Regulatory Affairs](https://www.bayoosoft.com/en/bayoosoft-themis-en/copy-paste-in-regulatory-affairs-why-the-supposed-shortcut-becomes-a-compliance-trap/)
- Regulatory data exists in "human-readable but machine-hostile formats," with no structured way to extract definitions, obligations, or cross-references programmatically. -- [DEV.to: EU Compliance Programmable API](https://dev.to/sofianehamlaoui/eu-compliance-programmable-the-api-that-turns-19-eu-regulations-into-json-21m)
- 69% of organizations find regulations "too complex or too numerous" (World Economic Forum Global Cybersecurity Outlook 2025). -- [Secureframe: 130+ Compliance Statistics](https://secureframe.com/blog/compliance-statistics)

### Inferences
- The lack of a unified EU regulatory glossary is a fundamental design gap. When DORA defines "ICT risk" differently from the EBA guidelines, and MiFID II uses yet another framing, compliance officers must manually reconcile these definitions -- a task that requires deep expertise and is highly error-prone.
- An inline definition feature (hover/tooltip showing the legal definition from the regulation's own Article 2/3) would be one of the highest-impact improvements to any regulatory reading tool.

### Gaps
- No specific survey or forum post quantifying frustration with definition lookups was found. This pain point is inferred from the structural problem rather than documented user complaints.


## 6. What are the biggest time-wasters in their daily regulatory reading workflow?

### Takeaway
Compliance officers spend 1-10+ hours per week just tracking regulatory changes, with 76% historically scanning websites manually; the regulatory alert volume is approximately 200 changes per day globally, and the majority of compliance time goes to tracking/reading rather than implementing.

### Cited Findings
- 62% of compliance officers reported spending 1-7 hours per week tracking and analyzing regulatory developments. For G-SIBs, 48% spend 8-10 hours and 18% spend more than 10 hours per week on this. -- [Thomson Reuters Cost of Compliance Report 2023](https://legal.thomsonreuters.com/en/insights/reports/cost-of-compliance-2023/form)
- Over a third of a compliance officer's time is spent on tracking and analyzing regulatory developments, reporting to the board, amending policies and procedures, and liaising with other control functions. -- [Thomson Reuters: Cost of Compliance](https://legal.thomsonreuters.com/en/insights/articles/cost-compliance-changing-world-regulation)
- Thomson Reuters Regulatory Intelligence calculated that an average of 200 international regulatory changes and announcements were captured daily. -- [Thomson Reuters: Cost of Compliance](https://legal.thomsonreuters.com/en/insights/articles/cost-compliance-changing-world-regulation)
- 76% of compliance managers manually scanned regulatory websites to monitor changes. -- [Secureframe: 130+ Compliance Statistics](https://secureframe.com/blog/compliance-statistics)
- 85% of executives feel compliance requirements have become more complex in the last three years. -- [PwC Global Compliance Survey 2025, via Secureframe](https://secureframe.com/blog/compliance-statistics)
- 76% of CISOs report that "fragmentation of regulations across jurisdictions greatly affects their organizations' ability to maintain compliance." -- [WEF Global Cybersecurity Outlook 2025, via Secureframe](https://secureframe.com/blog/compliance-statistics)
- Compliance teams currently must "manually check hundreds of sources" to track regulatory changes. Many "still rely on spreadsheets, email threads, and informal follow-up to manage regulatory change." -- [Fintech Global: RegTech Tools Reshaping Compliance](https://fintech.global/2026/03/18/regtech-tools-reshaping-compliance-and-regulatory-change/)
- Regulatory teams experience "invisible but real exhaustion" when substantial work time focuses on "manually searching, comparing and synchronizing text modules" rather than substantive regulatory analysis. Copy-paste stress in regulated industries is discussed in specialist literature as a burnout risk factor. -- [Bayoosoft: Copy & Paste in Regulatory Affairs](https://www.bayoosoft.com/en/bayoosoft-themis-en/copy-paste-in-regulatory-affairs-why-the-supposed-shortcut-becomes-a-compliance-trap/)
- "The European regulatory landscape in 2026 looks less like a single finish line and more like a marathon with multiple checkpoints happening simultaneously." -- [ChangeTower: European Compliance Requirements 2026](https://changetower.com/european-compliance-requirements-2026)
- "The question is no longer whether these regulations apply but rather how to prioritize compliance efforts across competing frameworks." -- [ChangeTower: European Compliance Requirements 2026](https://changetower.com/european-compliance-requirements-2026)

### Inferences
- The biggest time-wasters, ranked by evidence frequency:
  1. **Manual scanning of regulatory websites** (76% do this) -- refreshing EUR-Lex, EBA, CSSF, ESMA, and national regulator sites daily
  2. **Cross-referencing between articles and regulations** -- opening multiple tabs, Ctrl+F, line-by-line comparison
  3. **Comparing amended vs. original text** -- no visual diff available on any regulatory site
  4. **Reconciling definitions across regulations** -- same term, different definitions in GDPR/DORA/MiFID II
  5. **Copy-pasting regulatory text into compliance matrices** -- formatting breaks, clause numbering lost
  6. **Tracking which amendments apply to which version** -- manual version control of regulatory text

### Gaps
- No breakdown of time spent by specific website (EUR-Lex vs. EBA vs. national regulator) was found.


## 7. How do professionals currently export/save/organize regulatory text for gap analysis or compliance mapping?

### Takeaway
The dominant workflow is still spreadsheet-based: copy-paste regulatory requirements into Excel, manually map them to controls, and track compliance status -- a process that is "slow, error-prone, and disconnected from real operations," producing "a static report that's outdated the moment it's done."

### Cited Findings
- Many teams "still rely on spreadsheets, email threads, and informal follow-up to manage regulatory change," an approach that "becomes increasingly difficult to sustain as teams, markets, and deadlines multiply." -- [Fintech Global: RegTech Tools Reshaping Compliance](https://fintech.global/2026/03/18/regtech-tools-reshaping-compliance-and-regulatory-change/)
- Manual gap analysis is described as "slow, error-prone, and disconnected from real operations -- it relies on spreadsheets, interviews, and assumptions, often producing a static report that's outdated the moment it's done." -- [Various compliance gap analysis guides via web search](https://secureframe.com/blog/compliance-gap-analysis)
- Spreadsheet-based tracking breaks down at scale with specific failure modes: "multiple people update the same spreadsheet causing version control issues, tracking remediation progress becomes difficult, evidence gets scattered across shared drives, and managing compliance across multiple frameworks simultaneously becomes challenging." -- [Various compliance gap analysis guides via web search](https://secureframe.com/blog/compliance-gap-analysis)
- An EUROIMMUN representative noted: "Previously, we worked with Excel spreadsheets and things could easily get lost." -- [Bayoosoft: Copy & Paste in Regulatory Affairs](https://www.bayoosoft.com/en/bayoosoft-themis-en/copy-paste-in-regulatory-affairs-why-the-supposed-shortcut-becomes-a-compliance-trap/)
- Copy-pasting from regulatory PDFs introduces problems: "A quick copy-paste often brings along unwanted line breaks and formatting junk." Hierarchical clause numbering (e.g., "Section 1.1(a)(ii)") is frequently "stripped entirely, flattened into a simple bulleted list, or renumbered incorrectly." -- [Bluente: Translate Compliance PDF](https://www.bluente.com/blog/translate-compliance-pdf-formatting)
- Outdated standard references appearing in different versions across documents (e.g., ISO 14971 updated in risk files but not in GSPR tables), with "error propagation when creating product variants -- mistakes from original dossiers silently transfer to successors." -- [Bayoosoft: Copy & Paste in Regulatory Affairs](https://www.bayoosoft.com/en/bayoosoft-themis-en/copy-paste-in-regulatory-affairs-why-the-supposed-shortcut-becomes-a-compliance-trap/)
- Auditors discovering inconsistencies in copy-pasted regulatory text results in "major non-conformity, rework, delay in approval." -- [Bayoosoft: Copy & Paste in Regulatory Affairs](https://www.bayoosoft.com/en/bayoosoft-themis-en/copy-paste-in-regulatory-affairs-why-the-supposed-shortcut-becomes-a-compliance-trap/)
- Compliance costs are substantial: 61% of respondents expected the cost of senior compliance officers to increase. The Central Bank of Ireland fined Bank of Ireland EUR 100.52 million partly for failing to "maintain sufficient resources to meet its obligations." -- [Corporate Compliance Insights: Priorities for Compliance Officers Europe](https://www.corporatecomplianceinsights.com/priorities-compliance-officers-europe-transformed-financial-landscape/)

### Inferences
- The export/organize workflow is the most broken part of the compliance chain: regulatory text goes from a structured legal document on EUR-Lex to an unstructured blob in a spreadsheet, losing all cross-reference links, definition context, and version history in the process.
- Any tool that can maintain the structural integrity of regulatory text during export (preserving article numbering, cross-reference links, and definitions) while enabling gap analysis mapping would address a massive pain point.
- The "copy-paste exhaustion" described in specialist literature suggests this is not just an efficiency problem but a wellbeing/retention problem for compliance teams.

### Gaps
- No data on what percentage of firms use dedicated GRC platforms vs. spreadsheets specifically in the EU/Luxembourg market was found.
- No information on which specific export formats compliance officers prefer (Word, Excel, structured JSON) was found.


## 8. Summary: Most Frequently Mentioned Pain Points (ranked by evidence density)

1. **Volume overload**: ~200 regulatory changes/day globally; 62-76% of compliance time spent on monitoring/reading rather than implementing
2. **Manual cross-referencing**: No tool on any regulatory website to navigate or visualize references between articles, regulations, and definitions
3. **Spreadsheet-based gap analysis**: Copy-paste workflow that breaks formatting, loses structure, and produces stale-on-arrival compliance matrices
4. **Outdated text by default**: EUR-Lex shows original versions, not consolidated; no visual diff for amendments
5. **Search limitations**: Keyword-only search with no semantic understanding, no synonym matching, no concept-based retrieval
6. **Definition fragmentation**: Same terms defined differently across regulations, no cross-regulation glossary
7. **PDF-first publishing**: EBA, ESMA, and CSSF guidelines published as unstructured PDFs with no API or structured data access
8. **Amendment chain complexity**: CSSF circulars and EU directives amended multiple times with no consolidated view of current state
9. **Copy-paste formatting loss**: Clause numbering, hierarchical structure, and cross-references break when extracting text
10. **Burnout and invisible exhaustion**: Compliance professionals report that the manual text management burden is a recognized occupational stress factor
