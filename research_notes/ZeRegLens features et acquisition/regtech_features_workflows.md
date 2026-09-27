# RegTech Features, Compliance Workflows, and Browser Extension Opportunity

## What features do enterprise RegTech tools (Thomson Reuters RI, Wolters Kluwer, CUBE, Ascent, Corlytics) offer that compliance teams actually use daily?

### Takeaway
Enterprise RegTech platforms share a common three-layer architecture (monitoring, intelligence, workflow) but compliance teams concentrate daily use on horizon scanning alerts, regulatory change notifications, and obligation tracking -- not the full suite they pay for. 60% of GRC users were still managing compliance manually with spreadsheets as of 2023.

### Cited Findings
- CUBE (which acquired Thomson Reuters Regulatory Intelligence on December 31, 2024) covers 750+ jurisdictions, 10,000+ issuing bodies, 80 languages, combining AI ("RegAI") with 250+ human regulatory analysts -- [CUBE acquisition press release](https://www.prnewswire.com/news-releases/cube-completes-acquisition-of-thomson-reuters-regulatory-intelligence-and-oden-businesses-302341223.html)
- Thomson Reuters Regulatory Intelligence tracked 2,000 regulatory bodies across 20 countries before being absorbed by CUBE -- [Silicon Canals](https://siliconcanals.com/cube-acquires-thomson-reuters-regulatory-intelligence-oden-businesses/)
- Ascent RegTech leverages AI/ML to extract individual obligations from regulatory text, create tailored regulatory inventories, automate change management, covering 98 countries and 400,000 obligations -- [RegPulse Ascent alternatives](https://www.regpulse.io/alternatives/ascent-alternatives)
- Corlytics uniquely quantifies regulatory risk with enforcement action tracking, predictive trend sensing, and a Universal Regulatory Taxonomy -- [SourceForge comparison](https://sourceforge.net/software/compare/Ascent-vs-Corlytics/)
- Wolters Kluwer OneSumX offers integrated regulatory reporting (financial, prudential, transactional, statistical, granular data), regulatory change management with horizon scanning, alerts, and automated impact analysis -- [Wolters Kluwer OneSumX](https://www.wolterskluwer.com/en/solutions/onesumx-for-finance-risk-and-regulatory-reporting)
- Automated regulatory intelligence platforms operate on three layers: (1) monitoring automation (tracking regulators, flagging new laws), (2) intelligence automation (categorizing, summarizing in plain language, tagging dates, prioritizing), (3) workflow automation (assigning tasks, tracking progress, audit trail) -- [Fintech Global](https://fintech.global/2026/03/18/regtech-tools-reshaping-compliance-and-regulatory-change/)
- 66% of organizations use purpose-built compliance technology in 2025, up from a minority in prior years; most common applications are training (78%), policy management (73%), incident management (71%), risk assessment (70%) -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Navex
- 60% of GRC users still managed compliance manually with spreadsheets as of 2023 -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Coalfire

### Inferences
- The daily-use features cluster around "what changed" (horizon scanning, alerts, regulatory feeds) rather than deep analytics, which are periodic. A browser extension that aids the reading and analysis of actual regulatory text addresses a gap -- enterprise tools surface what changed, but the officer still reads the raw regulation.
- The persistence of spreadsheets (60% in 2023) despite enterprise tool adoption signals that workflow outputs still go into Excel/Word for internal circulation and board reporting.

### Gaps
- No public data found on feature-level usage analytics (which features within CUBE or Wolters Kluwer are opened most frequently by users).
- Thomson Reuters "Cost of Compliance" surveys post-2023 appear to be behind paywalls or have been discontinued (the brand was sold to CUBE). CUBE published its own 2025 report but full data is gated.


## What are the most common complaints about enterprise RegTech pricing and usability?

### Takeaway
Pricing opacity is the dominant complaint: only 2 of the major RegTech platforms publish prices, with enterprise contracts starting at low six figures and scaling to seven figures for global banks. Post-acquisition uncertainty (Ascent rebranded to AscentAI after PE buyout; TRRI absorbed by CUBE) compounds buyer hesitation.

### Cited Findings
- Only two platforms publicly display pricing: RegPulse ($299/mo) and Regology (~$15K/user/year). All enterprise competitors (Ascent, CUBE, Compliance.ai, Wolters Kluwer, Corlytics) require custom quotes -- [RegPulse](https://www.regpulse.io/alternatives/ascent-alternatives)
- CUBE enterprise contracts for multinational banks are described as "well into six figures" and "into seven" for the largest global banks -- [Changeflow pricing analysis](https://changeflow.com/learn/regulatory-change-management-software-pricing)
- Wolters Kluwer OneSumX: regional bank $50,000-$150,000/year; multinational institution $150,000-$500,000+/year -- [Changeflow](https://changeflow.com/learn/regulatory-change-management-software-pricing)
- Corlytics bank-tier contracts match CUBE range: low six figures at entry -- [Changeflow](https://changeflow.com/learn/regulatory-change-management-software-pricing)
- Ascent RegTech teams cite four friction points: (1) opaque pricing ($30K-$100K+/year estimated), (2) no cryptocurrency/MiCA coverage, (3) post-acquisition uncertainty (March 2025 PE rebrand to AscentAI), (4) enterprise-only model with no self-serve options, free trials, or accessible evaluation paths for smaller teams -- [RegPulse](https://www.regpulse.io/alternatives/ascent-alternatives)
- 60% of compliance leaders expect compliance costs to rise in the next 12 months -- [CUBE Cost of Compliance 2025](https://cube.global/resources/report/the-cost-of-compliance-report-2025)
- 98% have adopted some level of automation, yet few have achieved end-to-end visibility -- [CUBE Cost of Compliance 2025](https://cube.global/resources/report/the-cost-of-compliance-report-2025)
- Every vendor works from curated regulatory content, but compliance teams must also monitor unpublicized agency website changes -- the "dark matter" layer that nobody formally prices for -- [Changeflow](https://changeflow.com/learn/regulatory-change-management-software-pricing)

### Inferences
- The absence of self-serve or free-tier options in the RegTech market creates a clear opening for a free browser extension. Small compliance teams (at fund administrators, management companies, PSF in Luxembourg) cannot justify six-figure contracts.
- The "dark matter" layer (quiet regulatory website updates) is precisely what a browser extension designed for reading regulatory text could help address: it operates at the point of reading, not at the curated-feed level.
- Post-M&A disruption (TRRI moving to CUBE, Ascent rebranding) creates switching costs and uncertainty that make a free, independent tool attractive as a supplement.

### Gaps
- No reliable data found on specific usability complaints (UI/UX issues, learning curves) from actual user reviews of CUBE or Wolters Kluwer. Enterprise GRC user reviews on Gartner Peer Insights exist but are paywalled.


## What specific formats do compliance teams use for regulatory analysis? (Excel, Word, SharePoint, GRC platforms?)

### Takeaway
Despite enterprise GRC adoption, the dominant working formats remain Excel spreadsheets for gap analysis matrices, Word documents for impact assessments and policy write-ups, and SharePoint/shared drives for document management. GRC platforms serve as the system of record but outputs are exported to familiar formats for stakeholder consumption.

### Cited Findings
- 60% of GRC users still manage compliance manually with spreadsheets (2023 data) -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Coalfire
- Standard compliance gap analysis templates include: (1) regulatory requirement column, (2) current state of compliance, (3) gap identified, (4) risk rating, (5) remediation action, (6) owner, (7) deadline, (8) status -- [SafetyCulture](https://safetyculture.com/checklists/compliance-gap-analysis)
- Digital gap analysis templates provide standardized fields, dropdowns, and prompts; organizations can update in real time -- [SafetyCulture](https://safetyculture.com/checklists/compliance-gap-analysis)
- MetricStream enables compliance requirements categorized by country, state, and regulatory body, with risk assessments using configurable methodologies -- [MetricStream case study](https://www.metricstream.com/casestudy/european-bank-regulation-compliance.htm)
- ServiceNow GRC integrates policies, controls, and risk assessments into a unified platform; effective for organizations already in the ServiceNow ecosystem -- [MetricStream top GRC tools](https://www.metricstream.com/blog/top-governance-risk-compliance-grc-tools.html)
- MetricStream offers pre-configured content libraries for 50+ regulatory frameworks, enabling mapping of controls to ISO 27001 or GDPR in days rather than weeks -- [Mitratech](https://mitratech.com/resource-hub/blog/top-9-grc-software-platforms-for-global-risk-management-2026/)
- Every compliance report line, data element, and submission step should map to a named owner with a documented backup -- [RiskInMind](https://www.riskinmind.ai/blogs/compliance-reporting-workflow-guide-for-risk-officers)

### Inferences
- A browser extension that exports structured regulatory content (articles, definitions, cross-references) into Excel-compatible formats (CSV) or clipboard-ready tables would fit directly into the dominant working format.
- Word/PDF export of annotated regulatory text with highlights and notes would match the impact assessment document format.
- Integration with SharePoint or GRC platforms is a premium feature; a free extension should focus on the Excel/Word export layer that even enterprise-tool users rely on.

### Gaps
- No specific data found on the exact Excel template layouts used by Luxembourg banks (column headers, specific frameworks tracked).
- No public documentation found on whether CSSF or ABBL publishes standardized gap analysis templates for supervised entities.


## How do compliance officers currently do gap analysis against new regulations? Step-by-step workflow.

### Takeaway
Gap analysis follows a five-phase workflow: (1) regulatory text acquisition and reading, (2) obligation extraction and mapping to existing controls, (3) gap identification via matrix comparison, (4) impact assessment and risk scoring, (5) remediation planning with ownership assignment. The reading and obligation extraction phases are the most manual and time-consuming.

### Cited Findings
- 74% of firms take more than a year to implement new regulations -- [CUBE Cost of Compliance 2025](https://cube.global/resources/report/the-cost-of-compliance-report-2025)
- Compliance professionals spend the most time identifying and assessing risk (56%) and monitoring compliance (52%) -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Thomson Reuters 2023
- Officers report spending between 1 and 7 hours weekly tracking and analyzing regulatory developments -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Thomson Reuters
- There can be over 1,000 regulatory changes in an average month -- [V-Comply](https://www.v-comply.com/blog/navigating-the-compliance-struggles-confronting-the-pain-points-of-managing-compliance/)
- 85% of CCOs say regulatory requirements have grown more complex in just the past three years; 43% rank "new and changing regulations" as their single most significant hurdle -- [Secureframe](https://secureframe.com/blog/compliance-statistics)
- Chasing stakeholders for signatures and approvals consumes hours that compliance officers could spend on actual risk assessment -- [HighGear](https://www.highgear.com/blog/5-signs-your-compliance-workflow-is-putting-you-at-risk-and-how-to-fix-it/)
- The European bank case study shows: regulation captured via automated ingest, requirements categorized by country/regulatory body, risks defined with mitigants (policies, procedures, training, controls), automated alerts to relevant roles based on geographic area and risk type -- [MetricStream case study](https://www.metricstream.com/casestudy/european-bank-regulation-compliance.htm)
- Data governance has become the #1 compliance challenge for the coming year -- [CUBE Cost of Compliance 2025](https://cube.global/resources/report/the-cost-of-compliance-report-2025)

### Inferences
- The gap analysis workflow reconstructed from multiple sources:
  1. **Discovery**: Compliance officer learns of new regulation via RegTech alert, regulator publication, or industry association (ABBL, ALFI) notification
  2. **Reading & extraction**: Officer reads the full regulatory text (often on EUR-Lex, CSSF.lu, EBA.europa.eu), identifies relevant articles, extracts obligations
  3. **Mapping**: Obligations are listed in a spreadsheet or GRC tool; each is mapped to existing internal policies, procedures, and controls
  4. **Gap identification**: Matrix comparison reveals where no existing control covers a new obligation (the "gap")
  5. **Risk scoring**: Each gap is rated by likelihood and impact (inherent risk), and residual risk after planned mitigation
  6. **Remediation planning**: Action items assigned to business line owners with deadlines; tracked through to completion
  7. **Reporting**: Summary presented to compliance committee or board; audit trail maintained
- Step 2 (reading and extraction) is where a browser extension adds the most value: outline navigation, glossary pop-ups, cross-reference linking, AI summaries, and structured export all accelerate this phase.
- The 1-7 hours/week on regulatory tracking is the direct addressable time for a browser extension.

### Gaps
- No public step-by-step workflow document found from a specific Luxembourg bank or the CSSF describing their prescribed gap analysis methodology.
- No data found on what percentage of time within the gap analysis process is spent on reading vs. mapping vs. remediation.


## What does a regulatory mapping or regulatory inventory look like in practice at an EU/Luxembourg bank?

### Takeaway
A regulatory inventory is a structured register (typically in a GRC platform or Excel) listing every applicable regulation, the specific obligations it creates, which business unit or function is affected, what controls are in place, and the compliance status. Luxembourg banks face a particularly dense regulatory universe spanning CSSF circulars, EU regulations/directives (DORA, MiCA, PSD3, GDPR, MiFID II, AIFMD, UCITS), and cross-border requirements.

### Cited Findings
- CSSF maintains a regulatory framework library of 1,733+ results covering all regulations applicable to Luxembourg financial sector entities -- [CSSF regulatory framework](https://www.cssf.lu/en/regulatory-framework/)
- On November 26, 2025, ABBL and ALFI, in partnership with CSSF, hosted 300 professionals discussing the first year of DORA compliance -- [ABBL DORA article](https://www.abbl.lu/one-year-into-dora-turning-compliance-into-resilience/)
- The EU regulatory landscape includes DORA, PSD3, MiCA, and expanding local central bank guidance -- [Corporate Compliance Insights](https://www.corporatecomplianceinsights.com/priorities-compliance-officers-europe-transformed-financial-landscape/)
- MetricStream offers pre-configured content libraries for 50+ regulatory frameworks -- [Mitratech](https://mitratech.com/resource-hub/blog/top-9-grc-software-platforms-for-global-risk-management-2026/)
- Compliance solutions support banking teams in building and maintaining a structured regulatory universe, mapping obligations to controls, and tracking status -- [MetricStream banking compliance](https://www.metricstream.com/learn/compliance-in-banking-frameworks-obligations-best-practices.html)
- As rules change, systems enable automated notification and alerts to relevant organizational roles mapped to the rule based on geographic area, state, application zone, type and area of risk -- [MetricStream case study](https://www.metricstream.com/casestudy/european-bank-regulation-compliance.htm)

### Inferences
- A Luxembourg bank's regulatory inventory typically contains columns such as: Regulation Name | Source (CSSF/EBA/EU) | Effective Date | Applicable Business Unit | Key Obligations (article-level) | Internal Control/Policy Reference | Compliance Status | Gap (Y/N) | Remediation Owner | Deadline
- With 1,733+ regulatory items in the CSSF framework alone, plus EU-level regulations, a Luxembourg bank's inventory can contain thousands of line items.
- A browser extension that helps navigate CSSF circulars, EUR-Lex directives, and EBA guidelines -- adding structure (outline, cross-references) and export (structured obligation lists) -- would feed directly into the inventory-building process.

### Gaps
- No actual regulatory inventory template from a Luxembourg bank was found publicly. These are proprietary internal documents.
- ALFI and ABBL do not appear to publish standardized inventory templates for members.


## What would make a free browser extension complementary to (rather than competing with) enterprise RegTech tools?

### Takeaway
A free browser extension is complementary when it operates at the "reading layer" (where the officer encounters regulatory text on regulator websites) rather than the "management layer" (where obligations are tracked over time). Enterprise tools focus on curated feeds, workflow automation, and audit trails; the extension fills the gap at the point of first contact with raw regulatory text.

### Cited Findings
- Every vendor works from curated regulatory content, but compliance teams must also monitor unpublicized agency website changes -- the "dark matter" regulatory layer -- [Changeflow](https://changeflow.com/learn/regulatory-change-management-software-pricing)
- Enterprise tools focus on the three-layer model (monitoring, intelligence, workflow) but the actual reading of source regulatory text remains manual -- [Fintech Global](https://fintech.global/2026/03/18/regtech-tools-reshaping-compliance-and-regulatory-change/)
- Ascent lacks self-serve options, free trials, or accessible evaluation paths for smaller teams -- [RegPulse](https://www.regpulse.io/alternatives/ascent-alternatives)
- Compliance teams integrate GRC platforms with ServiceNow, Archer, Diligent for workflow management -- [RegPulse](https://www.regpulse.io/alternatives/ascent-alternatives)
- Officers spend 1-7 hours weekly tracking and analyzing regulatory developments, including reading source texts -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Thomson Reuters
- 98% have adopted some level of automation, yet few have achieved end-to-end visibility -- [CUBE Cost of Compliance 2025](https://cube.global/resources/report/the-cost-of-compliance-report-2025)

### Inferences
- **Complementary, not competing** positioning requires the extension to:
  1. **Stay at the reading layer**: Outline navigation, glossary, cross-references, AI summaries of regulatory text -- none of these overlap with obligation tracking, workflow assignment, or audit trail features of enterprise tools
  2. **Export, not store**: Produce structured outputs (CSV of articles, clipboard-ready obligation lists, annotated PDF) that feed into whatever downstream tool (Excel, GRC platform) the team uses. The extension is a feeder, not a system of record.
  3. **Work on the regulator's website**: Enterprise tools pull regulatory text into their own environment; the extension enhances the text where it lives (EUR-Lex, CSSF.lu, EBA.europa.eu, national gazette sites). This is complementary by definition.
  4. **Serve small teams and individual officers**: The enterprise-only model of CUBE/Ascent/Corlytics leaves a gap for small compliance teams at PSFs, fund administrators, and smaller banks who need reading aids but not six-figure platforms.
  5. **Address the "dark matter" layer**: Help officers notice and annotate quiet changes on regulator websites that are not picked up by curated feeds.

- **Features that would compete and should be avoided**: obligation inventory management, regulatory change workflow automation, task assignment/tracking, formal audit trail, multi-user governance dashboards. These are the enterprise tools' core value.

### Gaps
- No data found on whether existing enterprise tools offer browser extensions or plugins of their own (some may have email plugins but no browser reading aids were identified).
- No Chrome Web Store reviews found specifically for regulatory/compliance reading extensions (the search returned policy compliance topics for extension developers, not user reviews of legal reading tools).


## Which compliance workflows (gap analysis, regulatory mapping, impact assessment) integrate with outline navigation, cross-references, glossary, AI summaries, and export?

### Takeaway
All three workflows have a common "reading and extraction" phase that is currently the most manual step and maps directly to browser extension features. Outline navigation accelerates reading; cross-references catch cascading obligations; glossary ensures correct interpretation; AI summaries enable faster triage; and export feeds into the spreadsheet/GRC downstream workflow.

### Cited Findings
- Compliance professionals spend the most time identifying and assessing risk (56%) and monitoring compliance (52%) -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Thomson Reuters
- 85% of CCOs say regulatory requirements have grown more complex in just three years -- [Secureframe](https://secureframe.com/blog/compliance-statistics)
- There can be over 1,000 regulatory changes in an average month -- [V-Comply](https://www.v-comply.com/blog/navigating-the-compliance-struggles-confronting-the-pain-points-of-managing-compliance/)
- Automated intelligence platforms summarize in plain language, tag effective dates, and prioritize by likely impact -- [Fintech Global](https://fintech.global/2026/03/18/regtech-tools-reshaping-compliance-and-regulatory-change/)
- Digital gap analysis templates provide standardized fields, dropdowns, and prompts -- [SafetyCulture](https://safetyculture.com/checklists/compliance-gap-analysis)
- Investment in compliance technology yielded better visibility of risks (64%) and faster identification of compliance issues (53%) -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing PwC
- Deloitte offers an "Automated Gap Analysis for Regulation Documents" product, suggesting demand for AI-assisted regulatory text analysis -- [Deloitte](https://www.deloitte.com/de/de/products/aistudio/automated-gap-analysis-for-regulation-documents.html)

### Inferences
- **Mapping of extension features to compliance workflows:**

| Extension Feature | Gap Analysis | Regulatory Mapping | Impact Assessment |
|---|---|---|---|
| **Outline navigation** | Quickly locate relevant articles/sections | Navigate regulatory structure to identify all applicable provisions | Jump to specific sections relevant to business impact |
| **Cross-references** | Identify linked regulations that may create additional gaps | Build complete obligation chains across related texts | Understand cascading effects across regulation corpus |
| **Glossary/definitions** | Ensure correct interpretation of regulatory terms for accurate gap identification | Standardize terminology across the regulatory inventory | Precise scoping of requirements for impact quantification |
| **AI summaries** | Triage new regulations: is a full gap analysis needed? | Generate obligation summaries for inventory entries | Produce executive-readable impact summaries for board/committee |
| **Export (CSV/clipboard)** | Feed extracted obligations into gap analysis Excel template | Populate regulatory inventory spreadsheet or GRC import | Generate structured data for impact assessment reports |

- The extension's value proposition is strongest at the **front end** of each workflow (the reading/extraction/triage phase) and weakens as the workflow moves into tracking/remediation (where GRC platforms dominate).

### Gaps
- No data found on Deloitte's specific "Automated Gap Analysis" product features or pricing (the page was not fetchable in detail).
- No survey data found quantifying how much time compliance officers spend specifically on reading and extracting vs. other gap analysis phases.


## What do Thomson Reuters and Wolters Kluwer surveys say about compliance technology adoption?

### Takeaway
Technology adoption is accelerating but remains incomplete: 98% report some automation yet most lack end-to-end visibility. The biggest time sinks are regulatory tracking (1-7 hours/week) and risk assessment (56% of compliance time). Cost pressures are rising (60% expect cost increases) while implementation timelines stretch beyond a year for 74% of firms.

### Cited Findings
- 77% of global C-suite leaders believe compliance contributes significantly or moderately to overall objectives -- [Thomson Reuters Institute 2025 C-Suite Survey](https://www.thomsonreuters.com/en-us/posts/corporates/compliance-competitive-advantage/)
- 68% of C-suite leaders cite time-consuming compliance and reporting tasks as significantly or moderately hindering enabling functions -- [Thomson Reuters Institute 2025](https://www.thomsonreuters.com/en-us/posts/corporates/compliance-competitive-advantage/)
- 25% of respondents outsource all or some of their compliance function, driven by need for added assurance and lack of in-house skills -- [Thomson Reuters Cost of Compliance 2023](https://legal.thomsonreuters.com/en/insights/reports/cost-of-compliance-2023/form)
- Officers spend 1-7 hours weekly tracking and analyzing regulatory developments -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Thomson Reuters
- 98% have adopted some level of automation, yet few have achieved end-to-end visibility -- [CUBE Cost of Compliance 2025](https://cube.global/resources/report/the-cost-of-compliance-report-2025)
- 60% expect compliance costs to rise in the next 12 months -- [CUBE Cost of Compliance 2025](https://cube.global/resources/report/the-cost-of-compliance-report-2025)
- 74% of firms take more than a year to implement new regulations -- [CUBE Cost of Compliance 2025](https://cube.global/resources/report/the-cost-of-compliance-report-2025)
- 66% of organizations use purpose-built compliance technology in 2025 -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing Navex
- Organizations using security AI/automation extensively reported $1.9 million lower breach costs and 80 days faster identification -- [Secureframe](https://secureframe.com/blog/compliance-statistics) citing IBM
- Wolters Kluwer OneSumX is used by 741 verified companies as of 2026 -- [Landbase](https://data.landbase.com/technology/wolters-kluwer-onesumx/)
- Wolters Kluwer launched OneSumX Reg Manager in 2026 for horizon scanning -- [Changeflow](https://changeflow.com/learn/regulatory-change-management-software-pricing)

### Inferences
- The 1-7 hours/week on regulatory tracking represents the direct addressable market for a reading-assistance browser extension. Even saving 30 minutes per session through better navigation and AI summaries would be a meaningful productivity gain.
- The 74% implementation delay (>1 year) suggests that during the gap between regulation publication and full enterprise-tool integration, compliance officers are reading and analyzing raw text manually -- exactly the window where a browser extension is most useful.
- The 25% outsourcing rate means compliance consultants (who serve multiple clients and read regulations across jurisdictions) are another target user segment for a free tool.

### Gaps
- Thomson Reuters' dedicated "Cost of Compliance" annual survey series appears to have been discontinued or absorbed by CUBE following the December 2024 acquisition. The most recent standalone Thomson Reuters report found is from 2023.
- Wolters Kluwer's "Future of Finance" or regulatory outlook reports for 2025-2026 were not found as publicly accessible documents (likely gated behind registration).
- No specific data found from CUBE's 2025 report on feature-level requests or wish lists from compliance teams (the report page is gated).


## Enterprise RegTech pricing summary and market landscape

### Takeaway
The RegTech market is concentrated among a handful of enterprise vendors with opaque pricing in the six-to-seven-figure range, leaving small and mid-market compliance teams underserved. The CUBE/Thomson Reuters consolidation further narrows choices.

### Cited Findings

| Platform | Pricing (annual) | Coverage | Notes |
|---|---|---|---|
| CUBE RegPlatform | Six figures; seven for largest banks | 750+ jurisdictions, 80 languages | Acquired Thomson Reuters RI Dec 2024 |
| Wolters Kluwer OneSumX | $50K-$500K+ | Global regulatory reporting | 741 companies in 2026; launched Reg Manager 2026 |
| Ascent (AscentAI) | $30K-$100K+ estimated | 98 countries, 400K obligations | PE-backed rebrand March 2025; no free trial |
| Corlytics | $50K-$200K+ | EU/UK focus | Risk quantification approach; Verdane majority stake 2024 |
| RegPulse | $299/mo ($3,588/yr) | 180+ sources, crypto focus | Only transparent-pricing platform with free trial |
| Regology | ~$15K/user/year | Multi-industry | Published pricing; explicit crypto coverage |

Sources: [Changeflow](https://changeflow.com/learn/regulatory-change-management-software-pricing); [RegPulse](https://www.regpulse.io/alternatives/ascent-alternatives)

### Inferences
- A free browser extension occupies a completely different market tier. It does not compete with these platforms; it serves users who cannot afford them or who need reading-level assistance that these platforms do not provide.
- The $3,588/year floor (RegPulse) is still too expensive for individual compliance officers, law students, legal researchers, or consultants at small firms.


## Features most requested in Chrome Web Store reviews for legal/regulatory extensions

### Takeaway
No substantial body of Chrome Web Store reviews was found for regulatory/compliance-specific browser extensions. This category appears largely unserved in the browser extension market.

### Cited Findings
- A "review.legal" extension exists on the Chrome Web Store but the search did not return user reviews or feature requests -- [Chrome Web Store](https://chromewebstore.google.com/detail/reviewlegal/ccljohdjlpofbhaikeifgihalkogcnli)
- Chrome Web Store search for legal/regulatory extensions returned primarily developer policy pages rather than user-facing legal tools -- multiple Chrome developer documentation pages

### Inferences
- The absence of established competitors in the browser extension space for regulatory text reading is a significant market finding in itself. There is no dominant tool to displace.
- Feature requests would need to be gathered from LinkedIn polls, compliance professional forums, or direct user interviews rather than extension store reviews.

### Gaps
- Chrome Web Store does not appear to have a meaningful category of regulatory compliance reading extensions. CaseMine and Casetext focus on case law (US-centric), not regulatory text.
- No user reviews or feature requests for legal/regulatory browser extensions were accessible through web search.
