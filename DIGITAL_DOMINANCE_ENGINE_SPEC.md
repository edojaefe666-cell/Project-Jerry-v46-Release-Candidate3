# Jerry Digital Dominance: SEO and Social Growth Engine

## Status and relationship to existing work

This is an additive implementation specification for PR #27 and the existing `src/lib/websiteGrowthEngine.ts`. It must extend that engine rather than create a second website or marketing engine. Reuse the existing engineering control plane, coordinated specialist roles, owner-approval verifier, website quality evidence, marketing plans, opportunity/wealth reporting and browser-agent controls.

The goal is sustained, measurable worldwide discoverability and qualified audience growth across search engines and social platforms. The owner may set number-one rankings as an ambition, but no component may promise, imply, sell or report a guaranteed ranking. Search and social algorithms are external, dynamic and competitive.

## 1. Search visibility: multi-engine SEO

Build a search-visibility subsystem that supports:

- Google Search, Bing, Yahoo (including its current search-provider dependencies), DuckDuckGo and other relevant regional or specialist search surfaces where documented submission or webmaster tools exist.
- Search-intent and keyword research by country, language, device, audience and funnel stage; cluster related queries and map one primary intent to the most appropriate canonical page.
- Technical crawl and index diagnostics: robots directives, XML sitemap generation and validation, canonical tags, redirects, status codes, pagination, hreflang, duplicate URLs, orphan pages, broken links, JavaScript-rendered content and indexability.
- Page-level optimisation: unique titles and descriptions, useful headings, semantic HTML, descriptive URLs, image alt text, internal links, media metadata and content freshness.
- Structured data using eligible Schema.org types, validated against the destination search engine's current supported-feature documentation. Never promise a rich result.
- Mobile usability, accessibility, HTTPS, page performance and Core Web Vitals monitoring.
- International SEO: language/region targeting, hreflang validation, locale-specific content, currency and measurement conventions, and regional search-intent research.
- Ethical authority development: original research, useful resources, legitimate outreach and earned links. Prohibit purchased link schemes, cloaking, doorway pages, hidden text, keyword stuffing, fabricated reviews, copied/spun content and other manipulative tactics.
- Search-console connectors and verified site ownership workflows. Support manual report import where a platform has no authorised API. Never claim a site is submitted, indexed or verified without provider evidence.

## 2. Social media growth and publishing

Create channel adapters and a common content workflow for Facebook, Instagram, TikTok, YouTube, LinkedIn, Pinterest, X and other supported platforms. Platform support must be capability- and permission-aware; APIs and publishing rules vary.

Capabilities:
- Audience and competitor research, positioning, brand voice and channel selection.
- Channel-native content calendars and campaign briefs.
- Draft posts, short-form video scripts, long-form video outlines, captions, descriptions, thumbnails briefs, accessibility text, hashtags and calls to action.
- Adapt one source idea into distinct platform-native assets, not identical cross-post spam.
- Platform-specific format, length, aspect-ratio, metadata and policy checks.
- Scheduling and publishing only through authorised platform APIs/accounts and only after explicit owner approval of the exact content, account, channel and schedule.
- Comment and community insights only where platform permissions and privacy rules allow. No unsolicited mass messaging, fake engagement, bot followers, engagement pods or automated spam.
- Track organic reach, impressions, watch time, completion, saves, shares, meaningful engagement, profile visits, referral clicks and attributed conversions where available.

## 3. Originality and duplicate-content prevention

Maintain a content registry with stable asset IDs, source references, canonical URLs, language/locale, channel, format, publication status, revision history and content fingerprints.

Before generating or publishing:
- Check Jerry's own content registry for exact and near-duplicate assets.
- Check canonical URL and topic overlap to prevent competing pages targeting the same intent.
- Reuse the core research, but rewrite and restructure for each platform's audience and native format.
- Preserve source attribution, licences and factual evidence.
- Flag substantial similarity for human review; do not assert that a similarity score proves copyright clearance.
- Keep one authoritative website page for each search intent unless there is a documented reason for separate locale or audience pages.

## 4. Analytics, attribution and reporting

Build a unified measurement layer that can ingest authorised data from Google Search Console, Google Analytics 4, Bing Webmaster Tools, Cloudflare analytics, Meta tools, TikTok analytics, YouTube Studio and other supported providers.

Track, with source and time window:
- Search impressions, clicks, CTR, average position and indexed-page diagnostics.
- Keyword/topic visibility by search engine, country, language and device.
- Organic, social, referral and direct sessions.
- Engaged sessions, leads, qualified enquiries, conversion rate and funnel drop-off.
- Social reach, video watch metrics, engagement quality, shares and referral traffic.
- Verified orders, revenue, refunds and gross margin from connected business records.

Separate observed facts, provider-reported estimates, Jerry forecasts and owner targets. Show connector coverage, last successful sync, missing permissions, sampling/attribution limitations and data freshness. Do not invent rank, traffic, customer or revenue figures.

## 5. Research, experimentation and continuous improvement

- Establish a dated baseline before changes.
- Prioritise recommendations by expected impact, confidence, effort, risk and evidence quality.
- Maintain a backlog of technical fixes, content opportunities and social experiments.
- Run controlled, reversible tests where appropriate; record hypothesis, audience, variant, duration and outcome.
- Detect ranking/traffic changes and technical regressions, then investigate likely causes without claiming unsupported causation.
- Generate weekly and monthly reports with wins, losses, risks, next actions and owner decisions.
- Compare performance against the owner's assumptions and market/competitor evidence.

## 6. Tools and integrations

Provide a connector catalogue and setup checklist for:
- Google Search Console and Google Analytics 4.
- Bing Webmaster Tools.
- Google Business Profile only for eligible real-world businesses.
- Cloudflare DNS, security, caching and performance analytics.
- Google Trends and documented keyword/research data sources.
- Meta Business Suite / authorised Meta APIs.
- TikTok for Business / authorised TikTok APIs.
- YouTube Studio / YouTube Data and Analytics APIs.
- LinkedIn, Pinterest, X and other platforms only where approved APIs and permissions are available.

Use official APIs and current platform documentation. A tool name in a plan is not proof that it is connected. Track connection status as unavailable, setup-required, connected, permission-limited or error. Never ask the owner to share passwords, session cookies, private keys or recovery codes in chat.

## 7. Owner control, privacy and financial boundaries

- Research, audits, drafts, content calendars, code preparation and offline analysis may run within the authorised workspace.
- Building in an owner-controlled project requires explicit project/build approval under the existing Jerry policy.
- Live website edits, publishing, DNS changes, account linking, external uploads, social publishing, replies, customer contact and data exports require separate, scoped owner approval.
- Paid advertising, influencer fees, subscriptions, domains, hosting, paid SEO tools and any other cost require prior approval specifying currency, maximum amount, purpose, channel, duration and destination. Default paid budget remains zero.
- No permission may be inferred from a general request to improve rankings or visibility.
- Respect platform terms, privacy law, consent requirements, data minimisation and user deletion requests.
- The owner-controlled emergency stop must suspend queued publishing, campaigns and external actions without deleting research, drafts or audit evidence.

## 8. Jerry dashboard and specialist workflow

Add a Digital Growth workspace to Jerry's existing dashboard, not a separate competing dashboard. It should show:
- Websites and verified domains.
- Search engine coverage and indexing health.
- Keyword/topic opportunities and observed visibility.
- Social accounts and connector permissions.
- Content calendar, originality checks and approval queue.
- Technical SEO issues and prioritised fixes.
- Traffic, engagement, leads, conversions and verified revenue.
- Campaign budgets, with zero spend unless explicitly approved.
- Experiments, historical reports, risks and next actions.

Coordinate the existing Website Developer, SEO Specialist and Digital Marketer roles with research/market-validation, analytics, UX, QA, security and DevOps roles through the existing engineering control plane. Specialist roles are not falsely represented as connected autonomous agents.

## 9. Delivery phases and acceptance criteria

1. Audit the current websiteGrowthEngine and avoid duplicate types, services or dashboard modules.
2. Add typed SEO audit, keyword/topic mapping, technical diagnostics and multi-engine provider capability models.
3. Add content registry, fingerprint-based duplicate detection and platform-native repurposing.
4. Add social channel adapters, draft calendars and explicit approval-gated publishing interfaces.
5. Add search/social analytics ingestion with freshness, provenance and limitations.
6. Add prioritised recommendations, experiments and scheduled reports.
7. Integrate the dashboard and existing control plane, audit log, emergency stop and owner approval service.
8. Add unit, integration, permission, privacy, duplicate-content, connector-failure and regression tests.

Acceptance requires deterministic tests proving:
- No live publication, DNS change, account connection, customer contact or paid spend occurs without the matching scoped owner approval.
- Paid budget is zero by default and cannot be raised by an untrusted caller.
- Unsupported or disconnected platforms are clearly identified rather than simulated as connected.
- Duplicate and near-duplicate assets are flagged before publication.
- Metrics retain provider, time range, timestamp and provenance; missing data is never fabricated.
- Search ranking guarantees and deceptive SEO methods are rejected.
- Emergency stop cancels queued external actions while preserving drafts and audit records.
- All existing website-growth and engineering-control-plane regression tests continue to pass.

## 10. Non-goals and truthful success criteria

Jerry cannot guarantee number-one rankings on Google or every search engine, top placement on social platforms, viral reach, a fixed traffic volume or revenue. It can deliver technically sound websites, useful original content, ethical optimisation, consistent publishing workflows, measurable experiments and transparent evidence of progress. Success is measured against dated baselines and realistic business outcomes, not unsupported ranking promises.

This specification does not claim that any provider integration is connected, any website is live, any account is linked, or any campaign has been launched.
