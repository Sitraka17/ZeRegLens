# Browser Extension Retention Patterns and Sticky Features

Research compiled 2026-09-23 for ZeRegLens (EU regulatory text reader for compliance officers).

---

## 1. What are the retention patterns for niche productivity extensions?

### Takeaway
Most Chrome extensions bleed users fast: 40% first-week uninstall rates are common pre-optimization, and the median extension has only 18 users. Healthy extensions maintain at least a 3:1 install-to-uninstall ratio; top performers hit 5:1 or better.

### Cited Findings
- First-week uninstall rate of 40% reported before onboarding redesign; dropped to 18% after fixes -- [DEV Community: Growing Your Chrome Extension from 0 to 1,000 Users](https://dev.to/extensionbooster/the-complete-guide-to-growing-your-chrome-extension-from-0-to-1000-users-in-2026-3hn6)
- Healthy extensions maintain at least a 3:1 install-to-uninstall ratio; top performers hit 5:1 or better -- [ExtensionBooster: Analytics Dashboard Guide](https://extensionbooster.net/blog/chrome-extension-analytics-dashboard-guide/)
- Median Chrome extension has 18 users; 70.4% of all listings have 100 or fewer users -- [Konabayev: Chrome Extension Statistics 2026](https://konabayev.com/blog/chrome-extension-statistics-2026/)
- 86.3% of all 111,933 Chrome Web Store extensions have fewer than 1,000 active users -- [AboutChromebooks: Unused Extension Statistics 2026](https://www.aboutchromebooks.com/unused-chrome-extension-statistics-2026/)
- Chrome extension monthly churn: 7.8% median, best-in-class 3.5%. At 7.8% monthly churn, 100 subscribers retain only 39 after 12 months -- [MicroNicheBrowser: Chrome Extension vs SaaS Comparison](https://www.micronichebrowser.com/blog/chrome-extension-vs-standalone-saas-comparison)
- Average users install 8-12 extensions but actively use only 2-3; roughly 60% never uninstall an extension once installed -- [AboutChromebooks: Unused Extension Statistics 2026](https://www.aboutchromebooks.com/unused-chrome-extension-statistics-2026/)
- "One-off utility" extensions (e.g., Download All Images, 174k installs) see ~8% daily retention with 15% returning later -- [Indie Hackers: Install/Uninstall Ratio Thread](https://www.indiehackers.com/post/what-does-your-install-uninstall-ratio-look-like-f44076717a)
- Extensions requiring signup face ~30% uninstall rate vs lower for no-signup tools -- [Indie Hackers: Install/Uninstall Ratio Thread](https://www.indiehackers.com/post/what-does-your-install-uninstall-ratio-look-like-f44076717a)
- Product Hunt and press coverage spikes show 60% churn; not sustainable for extension growth -- [DEV Community: Growing Your Chrome Extension from 0 to 1,000 Users](https://dev.to/extensionbooster/the-complete-guide-to-growing-your-chrome-extension-from-0-to-1000-users-in-2026-3hn6)
- Weekly active users to total installs ratio of 62% considered "decent for a utility extension" -- [DEV Community: Growing Your Chrome Extension from 0 to 1,000 Users](https://dev.to/extensionbooster/the-complete-guide-to-growing-your-chrome-extension-from-0-to-1000-users-in-2026-3hn6)

### Inferences
- ZeRegLens is a professional niche tool, not a one-off utility. If it becomes part of a compliance officer's daily reading workflow, retention should exceed the median. The key risk is being installed "to try" during one regulatory update and then forgotten.
- The 60% "never uninstall" stat is misleading for engagement: many extensions sit dormant. WAU/total-installs is the real health metric.
- A signup wall would likely push uninstall rates to 30%+. Delaying account creation until after first value delivery is critical.

### Gaps
- No public data specific to regulatory/compliance/legal niche extensions. The closest analogues are developer tools (10-15% store conversion) and accessibility checkers.
- Retention benchmarks are self-reported by indie developers on forums; no large-scale academic study found.

---

## 2. What "sticky" features make users keep a browser extension installed?

### Takeaway
Keyboard shortcuts, persistent sidebar panels, and injecting UI directly into the pages users already visit are the three highest-impact stickiness mechanisms. Data accumulation (saved annotations, highlights, notes) creates switching cost that discourages uninstall.

### Cited Findings
- Adding keyboard shortcuts "can increase your usage numbers as your extension can now be a few keys away" -- [Plasmo: UX Best Practices for Browser Extensions](https://www.plasmo.com/blog/posts/ux-best-practices-that-will-make-your-browser-extension-successful)
- "Stay as close to the software you're extending as possible" by embedding directly into the UI (e.g., adding buttons to Gmail) rather than relegating features to popups -- [Plasmo: UX Best Practices for Browser Extensions](https://www.plasmo.com/blog/posts/ux-best-practices-that-will-make-your-browser-extension-successful)
- The Side Panel API enables a persistent experience that complements the user's browsing journey; the sidebar remains open while navigating between tabs -- [Chrome Developers: sidePanel API](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
- "Retention is built on habit, and habit only forms when a user reaches for your extension again and again" -- [ExtensionFast: Why Most Browser Extensions Fail in 30 Days](https://www.extensionfast.com/blog/why-most-browser-extensions-fail-within-the-first-thirty-days)
- Customizable settings can boost retention by 50% -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)
- Badge count communicates information without interrupting the user; a quieter alternative to notifications -- [MV3 Extension Dev Hub: Notification Permissions and Alert Fatigue](https://mv3-extension.com/uiux-patterns-interactive-components/notifications-badges-action-api/notification-permissions-and-alert-fatigue/)
- Annotation extensions (Diigo, Annotate Website) export highlights to Markdown/HTML and allow full data snapshots for import elsewhere -- [Chrome Web Store: Annotate Website](https://chromewebstore.google.com/detail/annotate-website/ommalcobdncoghamghedpgepjaaobbbe)
- Data saved via Web Storage API is lost when user clears browsing history; chrome.storage persists across sessions -- [Chrome Developers: browser.storage](https://developer.chrome.com/docs/extensions/reference/api/storage)

### Inferences
- For ZeRegLens, the highest-leverage sticky features would be: (1) a side panel that stays open while the officer reads EUR-Lex/national gazette pages, (2) saved annotations/highlights on regulatory articles that accumulate over time, (3) a keyboard shortcut (e.g., Alt+R) to activate the lens on any selected text.
- Data lock-in through accumulated annotations is the strongest moat. If a compliance officer has 6 months of highlighted regulatory passages with notes, switching cost is enormous.
- Badge count showing "3 new regulatory updates" on the extension icon would create a gentle daily pull without notification fatigue.

### Gaps
- No quantitative data found on how much keyboard shortcuts specifically increase DAU for productivity extensions.
- No research comparing popup-only vs. sidebar-based extension engagement rates.

---

## 3. What design patterns distinguish extensions used daily vs. installed-and-forgotten?

### Takeaway
Daily-use extensions inject themselves into pages the user already visits (content scripts), solve a recurring task rather than a one-off problem, and load in under 100ms. Extensions that live only behind the puzzle-piece icon get forgotten.

### Cited Findings
- 86% of users decide within the first few minutes whether to keep an extension; poor onboarding causes 80% abandonment rate -- [ExtensionBooster: 15 Best Practices to Build a Browser Extension](https://extensionbooster.net/blog/best-practices-build-browser-extension/)
- Content script injection target: under 100ms; popup open time: under 500ms -- [ExtensionBooster: 15 Best Practices to Build a Browser Extension](https://extensionbooster.net/blog/best-practices-build-browser-extension/)
- New extensions hide behind the puzzle-piece icon until the user pins them; if not pinned, the extension "effectively ceases to exist" -- [ExtensionFast: Why Most Browser Extensions Fail in 30 Days](https://www.extensionfast.com/blog/why-most-browser-extensions-fail-within-the-first-thirty-days)
- Guide the user to pin; this increases usage and retention as the extension won't be hidden -- [Plasmo: UX Best Practices for Browser Extensions](https://www.plasmo.com/blog/posts/ux-best-practices-that-will-make-your-browser-extension-successful)
- Extensions over 3MB face store rejection -- [ExtensionBooster: 15 Best Practices to Build a Browser Extension](https://extensionbooster.net/blog/best-practices-build-browser-extension/)
- Service workers terminate after ~5 minutes of inactivity; extensions must use chrome.storage and chrome.alarms to maintain functionality across restarts -- [ExtensionBooster: 15 Best Practices to Build a Browser Extension](https://extensionbooster.net/blog/best-practices-build-browser-extension/)
- Two distinct user patterns: "task-completion uninstallers" (use once, leave) and "forget-it-exists" users who never engage again -- [Indie Hackers: Install/Uninstall Ratio Thread](https://www.indiehackers.com/post/what-does-your-install-uninstall-ratio-look-like-f44076717a)
- 52-53% of corporate employees have 10+ extensions installed simultaneously -- [AboutChromebooks: Unused Extension Statistics 2026](https://www.aboutchromebooks.com/unused-chrome-extension-statistics-2026/)
- Context menu items (right-click) and side panel provide persistent, in-context access without requiring the popup -- [MDN: Context Menu Items](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/user_interface/Context_menu_items)
- The Exetazo legal-text scanner uses a Side Panel for report display, demonstrating the pattern for regulatory/legal tools -- [GitHub: zarkbns/exetazo](https://github.com/zarkbns/exetazo)

### Inferences
- ZeRegLens must auto-detect when the user is on a regulatory page (EUR-Lex, national gazettes, ESMA, EBA, EIOPA) and surface itself contextually. A content script that adds a floating "Analyze" button on recognized pages would turn ZeRegLens from opt-in to ambient.
- The "forget-it-exists" user is the biggest risk for a niche tool. If ZeRegLens only activates on regulatory pages and the officer doesn't visit one for two weeks, the extension goes dark. A weekly digest badge ("2 regulatory updates in your watchlist") could bridge usage gaps.
- Pinning guidance on first install is non-negotiable.

### Gaps
- No quantitative comparison of content-script-injected UI vs. popup-only engagement rates.
- No data on how enterprise IT policies (managed Chrome) affect extension visibility and pinning.

---

## 4. What role do onboarding flows play in extension retention?

### Takeaway
Onboarding is the single highest-leverage intervention for retention. A well-designed first-run experience can cut first-week uninstall rates from 40% to 18%, and interactive tutorials boost retention by ~30%.

### Cited Findings
- First-week uninstall rate dropped from 40% to 18% after onboarding redesign -- [DEV Community: Growing Your Chrome Extension from 0 to 1,000 Users](https://dev.to/extensionbooster/the-complete-guide-to-growing-your-chrome-extension-from-0-to-1000-users-in-2026-3hn6)
- 73% of users prefer interactive learning during onboarding; 80% prefer brevity -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)
- Interactive tutorials boost retention by ~30% -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)
- Tooltips increase user satisfaction by 40% -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)
- Users are 85% more motivated with progress tracking during onboarding -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)
- Clear call-to-action buttons during initial setup increase interaction rates by up to 30% -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)
- Mozilla Think Aloud Study (Aug 2018): "poor post-install tabs can erode any trust people had gained from the store listing"; some participants wanted immediate removal -- [Firefox Extension Workshop: Onboard, Upboard, Offboard Users](https://extensionworkshop.com/documentation/develop/onboard-upboard-offboard-users/)
- Best extensions "show; they don't tell" during onboarding -- [Plasmo: UX Best Practices for Browser Extensions](https://www.plasmo.com/blog/posts/ux-best-practices-that-will-make-your-browser-extension-successful)
- Popular extensions like Toucan and Bardeen open a new tab page to sign up and authenticate upon installation -- [Plasmo: UX Best Practices for Browser Extensions](https://www.plasmo.com/blog/posts/ux-best-practices-that-will-make-your-browser-extension-successful)
- Follow-up emails can increase user retention by 25%; users who receive post-install follow-up content show 50% higher retention -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)
- Target at least 70% completion rate for user activation (Gartner 2025) -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)
- Effective onboarding can improve retention by 25% overall (Gartner 2025) -- [MoldStud: Chrome Extension Onboarding Best Practices](https://moldstud.com/articles/p-best-practices-for-user-onboarding-in-a-chrome-extension-freemium-model-maximize-engagement-and-retention)

### Inferences
- ZeRegLens onboarding should: (1) open a welcome tab that navigates the user to a real EUR-Lex page and demonstrates the lens in action on that page, (2) prompt to pin the extension with a visual guide, (3) let the user highlight one passage and see the "aha" (plain-language summary, cross-references, definitions) within 30 seconds.
- Avoid requiring account creation or login during onboarding. Only 18% of extension users create accounts; gating value behind signup will kill retention.
- A 3-step onboarding (pin -> try on a real page -> save your first annotation) with a progress indicator would hit the interactive + brevity + progress-tracking trifecta.

### Gaps
- The MoldStud statistics (73%, 85%, etc.) are not sourced to specific studies and may be compiled from general SaaS onboarding research rather than extension-specific data.
- No A/B test data found for extension onboarding flows specifically.

---

## 5. What metrics should a solo developer track for extension retention?

### Takeaway
Track five core metrics: install-to-uninstall ratio (target 3:1+), weekly active users, Day-1 retention (target 40%+), feature-specific event counts, and store conversion rate. Use a lightweight, privacy-first tool like Crxlytics or PostHog free tier.

### Cited Findings
- Install-to-uninstall ratio: healthy = >3:1, concerning = 2:1-3:1, critical = <2:1 -- [ExtensionBooster: Analytics Dashboard Guide](https://extensionbooster.net/blog/chrome-extension-analytics-dashboard-guide/)
- Day-1 retention: target 40%+; if people don't come back the next day, onboarding is broken -- [DEV Community: Growing Your Chrome Extension from 0 to 1,000 Users](https://dev.to/extensionbooster/the-complete-guide-to-growing-your-chrome-extension-from-0-to-1000-users-in-2026-3hn6)
- Chrome Web Store natively provides daily install/uninstall reports and weekly user retention segmented by country, language, OS, and version -- [Chrome Developers: Store Listing Metrics](https://developer.chrome.com/docs/webstore/metrics)
- Crxlytics: MV3-oriented SDK for service-worker termination, tracks installs, uninstalls, active users, retention cohorts, errors, per-version rollout health -- [SuperX: Chrome Extension Analytics Tracking](https://superx.so/blog/chrome-extension-analytics-tracking)
- Moderok: MV3 SDK with minimal permissions (storage only), batching and retry logic, tracks installs, active use, updates, uninstalls, custom events, errors -- [SuperX: Chrome Extension Analytics Tracking](https://superx.so/blog/chrome-extension-analytics-tracking)
- PostHog: events, funnels, cohorts, retention analysis, feature flags, experiments; generous free tier; usage-based pricing -- [SuperX: Chrome Extension Analytics Tracking](https://superx.so/blog/chrome-extension-analytics-tracking)
- Mixpanel: event-based tracking ideal for extensions where user interactions matter more than page loads -- [Theme Circle: Browser Extension Analytics Tools](https://www.themecircle.net/5-browser-extension-analytics-tools-for-tracking-user-behavior-and-engagement/)
- Plausible/Umami: privacy-first, cookieless, but cannot reliably track install/uninstall or retention cohorts -- [SuperX: Chrome Extension Analytics Tracking](https://superx.so/blog/chrome-extension-analytics-tracking)
- Productivity tools store conversion: 8-12% average, 15-25% top performers -- [ExtensionBooster: Analytics Dashboard Guide](https://extensionbooster.net/blog/chrome-extension-analytics-dashboard-guide/)
- Rating velocity: subtle prompts after 5+ uses increased ratings from 8 to 47 in two months, improving search rankings -- [DEV Community: Growing Your Chrome Extension from 0 to 1,000 Users](https://dev.to/extensionbooster/the-complete-guide-to-growing-your-chrome-extension-from-0-to-1000-users-in-2026-3hn6)
- 2026 Chrome Web Store policy: collected user data must be strictly necessary for the extension's disclosed single purpose -- [SuperX: Chrome Extension Analytics Tracking](https://superx.so/blog/chrome-extension-analytics-tracking)
- A high dismiss-to-click ratio for a notification type signals it should default to off -- [MV3 Extension Dev Hub: Notification Permissions and Alert Fatigue](https://mv3-extension.com/uiux-patterns-interactive-components/notifications-badges-action-api/notification-permissions-and-alert-fatigue/)

### Inferences
- For ZeRegLens as a solo dev project, start with Chrome Web Store native analytics (free, zero-code) plus one lightweight tool. PostHog free tier is the best balance of power and simplicity for a solo developer.
- Key custom events to track: "lens_activated" (opened on a regulatory page), "annotation_saved", "definition_looked_up", "export_triggered". These map directly to value delivery.
- The 2026 privacy policy means ZeRegLens must disclose any analytics in the store listing and keep data collection minimal. Privacy-by-default is both ethical and required.

### Gaps
- No benchmarks found for "what is good Day-7 or Day-30 retention for a niche B2B extension."
- Chrome Web Store native analytics do not track in-extension feature usage; you need a separate SDK for that.

---

## 6. What are common reasons users uninstall browser extensions?

### Takeaway
The top uninstall drivers are: no immediate value (couldn't figure it out in 60 seconds), excessive permissions, performance degradation, and the extension solving a one-time problem the user no longer has. For professional tools, a broken update that loses saved data is an instant uninstall trigger.

### Cited Findings
- "If a user cannot figure out exactly how to use the tool or what value it provides immediately they will never open it again" -- [ExtensionFast: Why Most Browser Extensions Fail in 30 Days](https://www.extensionfast.com/blog/why-most-browser-extensions-fail-within-the-first-thirty-days)
- "Requesting 'read and change all data on all websites' to save yourself coding effort is a strategic disaster" -- [ExtensionFast: Why Most Browser Extensions Fail in 30 Days](https://www.extensionfast.com/blog/why-most-browser-extensions-fail-within-the-first-thirty-days)
- Extensions requiring signup show ~30% uninstall rate -- [Indie Hackers: Install/Uninstall Ratio Thread](https://www.indiehackers.com/post/what-does-your-install-uninstall-ratio-look-like-f44076717a)
- Mishandled updates causing data loss are flagged as causing "negative reviews on the web store," likely triggering uninstalls -- [Plasmo: UX Best Practices for Browser Extensions](https://www.plasmo.com/blog/posts/ux-best-practices-that-will-make-your-browser-extension-successful)
- Failing to migrate storage schemas during updates frustrates users and risks losing their data -- [Plasmo: UX Best Practices for Browser Extensions](https://www.plasmo.com/blog/posts/ux-best-practices-that-will-make-your-browser-extension-successful)
- Two user types churn: "task-completion uninstallers" (solved their problem, leave) and "forget-it-exists" users -- [Indie Hackers: Install/Uninstall Ratio Thread](https://www.indiehackers.com/post/what-does-your-install-uninstall-ratio-look-like-f44076717a)
- Users can be redirected to an uninstall survey page via runtime.setUninstallURL() -- [Firefox Extension Workshop: Onboard, Upboard, Offboard Users](https://extensionworkshop.com/documentation/develop/onboard-upboard-offboard-users/)
- Over-permissioning is the #1 reason for store rejection and user distrust -- [ExtensionBooster: 15 Best Practices to Build a Browser Extension](https://extensionbooster.net/blog/best-practices-build-browser-extension/)
- Extensions below 4.0 stars trigger ranking penalties; uninstalls signal the extension didn't meet expectations -- [ExtensionBooster: Analytics Dashboard Guide](https://extensionbooster.net/blog/chrome-extension-analytics-dashboard-guide/)
- "Treat speed as a core feature" rather than an afterthought -- [ExtensionFast: Why Most Browser Extensions Fail in 30 Days](https://www.extensionfast.com/blog/why-most-browser-extensions-fail-within-the-first-thirty-days)
- 60% of extensions haven't received a developer update in over 12 months, signaling abandonment -- [AboutChromebooks: Unused Extension Statistics 2026](https://www.aboutchromebooks.com/unused-chrome-extension-statistics-2026/)

### Inferences
- ZeRegLens must request only the minimum permissions needed: ideally activeTab + storage, with host permissions limited to known regulatory domains (eur-lex.europa.eu, etc.) requested progressively.
- An uninstall survey (runtime.setUninstallURL) is essential from day one. Keep it to 3-4 radio buttons + optional free text. This is the cheapest user research available.
- Storage schema migrations must be bulletproof. If ZeRegLens saves annotations, a bad update that wipes them means losing a professional user permanently.

### Gaps
- No large-scale quantitative survey found ranking uninstall reasons by frequency for productivity extensions specifically.
- No data on how enterprise-managed browser policies (forced install/uninstall) skew public uninstall statistics.

---

## 7. For professional/B2B extensions, what drives continued use?

### Takeaway
Professional extensions stick when they become invisible infrastructure for a recurring task. The three drivers are: (1) saving measurable time on a task done daily/weekly, (2) accumulating irreplaceable data (annotations, exports, saved searches), and (3) integrating with existing workflow tools (CRM, compliance platforms, document management).

### Cited Findings
- Chrome extension 12-month LTV: $44; standalone SaaS: $227 (5.2x). Extensions must compensate with volume or convert to SaaS -- [MicroNicheBrowser: Chrome Extension vs SaaS Comparison](https://www.micronichebrowser.com/blog/chrome-extension-vs-standalone-saas-comparison)
- Only 18% of extension users create accounts (vs 100% for SaaS trials), limiting direct engagement and re-engagement -- [MicroNicheBrowser: Chrome Extension vs SaaS Comparison](https://www.micronichebrowser.com/blog/chrome-extension-vs-standalone-saas-comparison)
- Extensions converting free-to-paid: realistic range 0.5-2%; B2B SaaS with tight product-market fit: 5-15% -- [DEV Community: Freemium Chrome Extension Monetization](https://dev.to/ktg0215/real-numbers-freemium-chrome-extension-monetization-after-6-months-5hga)
- Value-focused upgrade prompts convert at 8% vs 2% for simple modal alerts (4x improvement) -- [DEV Community: Freemium Chrome Extension Monetization](https://dev.to/ktg0215/real-numbers-freemium-chrome-extension-monetization-after-6-months-5hga)
- Enterprise B2B extensions integrate with Salesforce, HubSpot, Microsoft Dynamics to enrich CRM workflows -- [MetaDesign Solutions: Top Chrome Extension Development Companies for B2B](https://metadesignsolutions.com/blog/top-15-chrome-extension-development-companies-for-b2b)
- "In-browser experience quality determines whether the tool speeds up workflow or adds friction" -- [MetaDesign Solutions: Top Chrome Extension Development Companies for B2B](https://metadesignsolutions.com/blog/top-15-chrome-extension-development-companies-for-b2b)
- RegTech is about "saving compliance officers time and mental energy so they can focus on the more complex, challenging areas of compliance" -- [Star Compliance: What Compliance Teams Should Know About RegTech](https://www.starcompliance.com/what-compliance-teams-should-know-about-regtech-solutions/)
- Annotation extensions export highlights to Markdown, HTML, and allow full data snapshots for portability -- [Chrome Web Store: Annotate Website](https://chromewebstore.google.com/detail/annotate-website/ommalcobdncoghamghedpgepjaaobbbe)
- Monthly subscriptions work better for recurring productivity tools; one-time pricing converts 60% better for occasional utility tools -- [DEV Community: Freemium Chrome Extension Monetization](https://dev.to/ktg0215/real-numbers-freemium-chrome-extension-monetization-after-6-months-5hga)
- Free limits should calibrate to power-user session thresholds; too generous creates no upgrade pressure, too restrictive causes abandonment -- [DEV Community: Freemium Chrome Extension Monetization](https://dev.to/ktg0215/real-numbers-freemium-chrome-extension-monetization-after-6-months-5hga)
- B2B workflow tools should use subscription plus a team tier as monetization strategy -- [DEV Community: Freemium vs One-time vs Subscription](https://dev.to/projekta2/freemium-vs-one-time-vs-subscription-how-i-chose-the-pricing-model-for-my-chrome-extension-4jan)
- Regulatory compliance tools increasingly emphasize automation, integration with existing systems, and user-focused design -- [Sanction Scanner: Best RegTech Solution Providers 2026](https://www.sanctionscanner.com/blog/best-regtech-solution-providers-in-2026-comparison-ratings-and-key-features-1303)

### Inferences
- ZeRegLens's retention moat should be the annotation/highlight database. Every time a compliance officer saves a note on a regulatory article, switching cost increases. Export to PDF/Markdown is a feature, not a threat: it demonstrates value and builds trust.
- The recurring task for compliance officers is reading new regulatory texts (directives, delegated acts, RTS/ITS). If ZeRegLens can surface "3 new texts published this week in your tracked domains," it creates a natural daily/weekly trigger.
- Freemium model: free tier = lens on any page (plain-language definitions, article structure); paid = saved annotations, watchlist alerts, export, cross-reference mapping. This calibrates the free limit to a "taste" that converts power users.
- Team features (shared annotations on a regulation, team watchlist) could justify a 3-5x price premium and dramatically improve retention via social lock-in.
- Since only 18% of extension users create accounts, ZeRegLens should store annotations locally first (chrome.storage.local) and offer cloud sync as an opt-in upgrade, not a prerequisite.

### Gaps
- No published case studies from RegTech browser extensions specifically. The closest analogue is legal-text scanners (Exetazo, Termzy AI), but no retention data is public.
- No data on compliance officer tool adoption patterns or how many regulatory texts a typical officer reads per week.
- Team/enterprise extension deployment and retention patterns are not well-documented in public sources.
