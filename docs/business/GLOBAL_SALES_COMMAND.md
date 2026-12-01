# Global Sales Command (GSC)

**Status:** Foundation implementation — proposal branch  
**Mission:** One sales operation. Worldwide reach. Daily qualified sales opportunities.  
**Owner:** Jerry's owner retains final authority.

## Business configuration

- Brands: owner personal brand and owner-controlled company brand.
- Offer types: digital products and software.
- Market: worldwide, with country-by-country legal, tax, privacy, consumer-protection and payment checks before launch.
- Sales models: direct digital sales, affiliate, reseller and dropshipping.
- Interface: mobile-first, accessible, low-bandwidth tolerant.
- Autonomy: AI may research, draft, schedule and manage explicitly approved campaigns and workflows inside owner-defined limits.

## Six connected engines

1. **Product Intelligence** — discover and assess digital products, software, affiliate programs, reseller offers and dropship suppliers. Record source, terms, commission, refund rules, fulfilment, geographic restrictions and evidence freshness.
2. **Sales Intelligence** — identify customer segments, intent, demand, competitor positioning, pricing and daily opportunities. Distinguish sourced facts from estimates.
3. **Marketing Engine** — create channel-specific campaigns, landing-page copy, email/social assets, SEO briefs and experiments. Publish only to channels and accounts explicitly authorized by the owner.
4. **Customer Engine** — capture consent-aware leads, manage enquiries, follow-ups, support queues and customer relationship history. Respect opt-outs and applicable privacy rules.
5. **Commerce Engine** — product catalog, offer eligibility, checkout/payment-provider adapters, orders, affiliate attribution, commissions, refunds and fulfilment status. Never store raw card data.
6. **Business Intelligence** — reconcile gross sales, refunds, fees, commissions, advertising costs and fulfilment costs; report net revenue and profit separately. Never label leads or pipeline as revenue.

## Sales operating loop

Research → qualify evidence → rank opportunity → owner approval of offer/channel/budget → prepare campaign → owner-authorized execution → measure orders and costs → learn and improve.

### Research connector boundary

The first concrete demand-signal adapter consumes Google's public country-scoped Trending Now RSS feed (`https://trends.google.com/trending/rss?geo=CC`) through an injected HTTP client. It records topic title, source link, publication time and approximate traffic bucket. The feed is trend discovery only: it does not provide keyword history, exact search volume, query-specific results, proof of buyer intent or a forecast. Country feeds are isolated so one failed or rate-limited country does not discard successful countries. Every returned item remains unreviewed and must be checked against independent demand, competitor, pricing and regulatory evidence. The adapter enforces bounded timeouts through its HTTP-client contract, feed-size limits and safe XML handling; deployment must supply an HTTP client that actually enforces the timeout and response-size limit.

The daily opportunity feed should include: customer/problem, offer, market, sales model, evidence/source, estimated economics, confidence, required approvals, next action and status. Estimates must be clearly labelled and never represented as guaranteed sales.

## Autonomy and owner-control policy

AI can independently perform non-binding research, analysis, drafting, classification, approved customer follow-up, reporting and execution of previously approved campaigns within their exact scope.

Explicit owner approval is required before any spend, paid promotion, purchase, subscription, supplier commitment, contract, price/commission change with material financial effect, payout, refund outside policy, financial transfer, or activation of paid infrastructure. Approval must identify scope, amount or limit, destination, purpose and expiry.

AI must not bypass authentication, grant itself permissions, change owner/security controls, impersonate customers, fabricate reviews/results, spam, scrape prohibited data, evade platform rules, or claim unsupported product capabilities. Respect platform terms, anti-spam rules, privacy/consent, IP rights, consumer protection, export/sanctions restrictions and local tax requirements.

Emergency stop: stop new campaign execution and queued external actions; preserve records and audit evidence; do not allow agents or integrations to restart themselves.

## Implementation phases

- **Foundation:** typed business configuration, offer/opportunity records, approval boundaries, deterministic opportunity ranking and tests.
- **Research adapters:** source registry, freshness, evidence quality and country/offer compliance checks.
- **Commerce:** catalog, attribution, checkout adapters, order/refund/commission ledger and reconciliation.
- **Marketing/customer workflows:** consent, channel permissions, campaign drafts, approval gates, opt-outs and audit trail.
- **Mobile command center:** daily opportunities, pipeline, campaign approvals, orders and actual profit.
- **Release:** security review, integration tests, Android 10 smoke test, accessible low-bandwidth UX and owner acceptance.

## Initial success measures

Track qualified opportunities per day, approved campaigns, conversion rate, paid orders, refund rate, net revenue, contribution margin, customer acquisition cost, repeat purchase rate and source freshness. Targets are owner-set; no income or ranking outcome is guaranteed.

## Current implementation boundary

This branch establishes domain types, validation, scoring and regression tests. It does not connect payment providers, publish campaigns, contact customers, incur costs or activate suppliers. Those integrations require separate review and scoped owner authorization.

### Global competitor intelligence

The competitor intelligence domain records timestamped public observations for competitor and supplier offers: country, currency, listed price, sales model, availability, source URL, published commission basis points, payout threshold, stated country eligibility and a bounded summary of public terms. It validates HTTPS provenance and observation timestamps, flags stale or incomplete records for review, blocks offers explicitly marked unavailable, and detects changes between successive snapshots (price, commission, availability, terms and country eligibility).

These are public-page observations, not proof that an affiliate account or supplier relationship is available to Jerry. Missing country eligibility or partner terms must remain unknown and require review. The change detector emits research alerts only; it does not join programs, contact suppliers, alter prices, purchase inventory, publish campaigns or authorize spending. A provider/runtime ingestion adapter and independently reviewed source capture are still required before this engine can produce live competitor intelligence in Jerry.

### Competitor observation ingestion and history

A repository port now accepts already-captured competitor observations, validates each record, rejects duplicate observation IDs, appends accepted snapshots, assesses freshness and country/terms eligibility, and compares each new snapshot with the latest stored offer observation to emit change alerts. Duplicate-ID lookup and latest-offer lookup are explicit repository operations, so correctness does not depend on a capped history listing (the display/list endpoint remains bounded). Incoming snapshots are processed chronologically for change detection even if a batch arrives out of order. Repository implementations must make append atomic and enforce unique observation IDs to protect against concurrent ingestion. The in-memory repository is a test/development adapter only. A PostgreSQL repository adapter and migration now define durable owner-scoped storage: every read/write is constrained by the constructor's authenticated owner UID, observation IDs are unique per owner, and batch inserts use a transaction that rolls back on conflict. The adapter is not yet wired into Jerry's running ingestion route, the migration has not been applied to a database, and PostgreSQL integration tests have not been run. This does not claim live cloud persistence or live page retrieval. Ingestion returns `executionAuthorized: false` and cannot trigger outreach, purchases, supplier onboarding or campaign publication.

### Runtime integration gate (not yet cleared)

The current GitHub branch does not expose a verifiable PostgreSQL pool factory at `src/db/index.ts` (the path referenced by the existing `src/db/providerOperationStore.ts` is absent when inspected on this branch). The application entrypoint and authenticated ingestion route are also not present as extracted source paths in this branch. The audited source-code report describes the main React/Express application as packaged in an archive and explicitly warns that archive contents are not proof of the exact GitHub runtime revision.

Therefore the GSC PostgreSQL adapter remains dependency-injected and intentionally unwired. Do not invent a pool factory, import an unverified database module, apply migration `0016`, or claim runtime persistence until the actual app source/runtime artifact and migration chain are available on the branch and reconciled. The next integration step is to bring the authoritative app source into the repository (or identify its exact tracked archive and build process), confirm the existing migration sequence and authenticated owner-session contract, then wire the adapter and run PostgreSQL tenant-isolation integration tests. The current commit has no reported PR workflow runs or combined status checks; unit tests have not been executed in this environment.

### Authoritative application artifact identified

Repository tree inspection confirmed that the branch tracks `Project-Jerry-v46-corrected-release-candidate.zip` (2,142,221 bytes; Git blob SHA `9a371f0f5c102e979f33cd31fd52ccb8410e4c48`). This is the packaged application artifact referenced by the source-code audit. The earlier statement that the app source was not present as individual tracked files remains correct, but the source archive itself is present.

The archive has not yet been extracted and compared against the audit's recorded SHA-256 in this integration session. The GitHub file connector exposes repository text and metadata but does not provide a usable binary archive in this workflow. Consequently, the archive's internal database factory, server entrypoint, auth middleware and migration sequence have not been re-inspected from the current branch artifact. No runtime integration or migration application is claimed. The safe next step is to obtain/extract this exact ZIP in a build environment, verify its SHA-256, inventory its actual source and migration files, and reconcile those files into a reviewed source branch before wiring the GSC repository.


### Migration sequence correction

The target/base commit's tracked migration directory was inspected directly: it contains only `0015_shared_provider_operations.sql`. The GSC ledger migration is therefore numbered `0016_global_sales_competitor_ledger.sql`, the next available sequence number. The earlier `0018` filename was removed to avoid leaving unexplained sequence gaps. This corrects the filename only; the migration remains unapplied and must be checked against the authoritative extracted application source before any database change.
