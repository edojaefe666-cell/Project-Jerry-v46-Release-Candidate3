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

The exact tracked ZIP was inspected through a read-only GitHub Actions workflow. Its archive SHA-256 is `b829f0ccf720c18d86692d3527494c2d8e3eb76b6d7876a00fb1a62250f99ca5`; ZIP integrity validation passed. The packaged app contains:

- Express/TypeScript server entrypoint: `server.ts`.
- PostgreSQL pool factory: `src/db/index.ts`, exporting `createPool()` and Drizzle `db`.
- Pool configuration: `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME`.
- Firebase authentication: `src/middleware/auth.ts` delegates to `createRequireAuth`; token verification checks revocation and assigns the decoded token to `req.user`.
- Owner identity: protected server routes use `req.user!.uid`. The GSC API derives tenant scope only from that verified principal, never from request JSON or query parameters.
- Migration runner: `scripts/apply-sql-migrations.ts` sorts `NNNN_*.sql` files, records them in `app_sql_migrations`, and applies each migration in a transaction under a PostgreSQL advisory lock.

The active branch contains migration `0015_shared_provider_operations.sql` and GSC migration `0016_global_sales_competitor_ledger.sql`. The packaged ZIP contains only migrations `0001`–`0006`; it is a historical packaged snapshot whose source/migration history has not yet been fully reconciled with the active branch (the package omits `0007`–`0014`). For isolated validation, the workflow overlays active-branch migrations `0015` and `0016` onto the disposable package extraction.

### GSC runtime API and validation

Added these tracked integration files:

- `src/lib/gscSeoAuditEngine.ts`: deterministic technical/on-page SEO audit with indexability, metadata, headings, internal links, mobile readiness and Core Web Vitals checks. Its score is diagnostic prioritization, not a Google ranking prediction. The future-crawl target validator blocks obvious local/IP targets and nonstandard ports, but explicitly does not claim DNS-rebinding protection; a crawler/network adapter is not yet enabled.
- `src/lib/gscSocialContentEngine.ts`: creates platform-shaped, source-referenced draft content for Instagram, TikTok, YouTube Shorts, LinkedIn, Facebook, X and Pinterest. It does not publish or schedule posts.
- `src/routes/gscCompetitors.ts`: authenticated `POST /seo/audit`, `POST /social/content-plan`, daily opportunity preview, GET competitor history, and POST observation-ingestion endpoints. The SEO endpoint audits a supplied page snapshot; it does not crawl or modify a live website. Social content is returned as draft-only and requires owner approval before publishing. Preview batches are capped at 200; observation batches at 100.
- `src/routes/gscCompetitorsRuntime.ts`: binds the route to the application's existing singleton `createPool()` and Firebase `requireAuth` middleware.
- `scripts/integrate-gsc-competitor-router.mjs`: guarded/idempotent server integration that imports the router at module scope and mounts it after JSON parsing; it also repairs the archived awaited workspace callback before bundling.
- Route and integration-script regression tests cover tenant isolation, forged owner IDs, unauthenticated requests, request bounds, insertion order and patch idempotency.

The latest extracted-application GitHub Actions run completed successfully: strict TypeScript checking of all GSC modules, tests and the runtime adapter passed; the integrated Express server bundled successfully; all 79 GSC unit/route/integration-script tests passed; one live PostgreSQL integration test passed; and the packaged app's full test suite reported 170 tests, 168 passed, 0 failed and 2 skipped. On an ephemeral PostgreSQL 16 service, `bun run db:test:push` initialized the Drizzle schema and the migration runner successfully applied migrations `0001`–`0006`, active-branch `0015`, and GSC `0016`. The live GSC test verified owner-A/owner-B isolation, deterministic latest/history ordering and atomic rollback after a duplicate insert. The full-app `bun run lint` still reports 57 pre-existing TypeScript diagnostics in the historical package, including stale `ApprovalRequest`/`JerryState`/wallet types and Drizzle/SQLite typing issues. No diagnostics in that run referenced the GSC modules, repository or route.

Important release boundary: validation applies the tracked GSC files and integration script to a disposable extraction of the ZIP. Two malformed escaped-backtick sequences in archived `server.ts` are corrected only in that disposable validation workspace. The tracked ZIP itself has not been rewritten; no production server deployment, database connection, live PostgreSQL migration, or external sales action has occurred. The PostgreSQL repository tests use a deterministic fake pool and do not substitute for live owner-isolation/transaction tests.

Next gate: reconcile the archived package with the active branch's source and migration history, persist the validated route integration in the authoritative release source, resolve the 57 inherited application type errors, then run isolated PostgreSQL migration and tenant-isolation tests before release. Preserve Firebase revocation checking and owner approval boundaries throughout.

### Migration sequence correction

The target/base commit's tracked migration directory was inspected directly: it contains only `0015_shared_provider_operations.sql`. The GSC ledger migration is therefore numbered `0016_global_sales_competitor_ledger.sql`, the next available sequence number. The earlier `0018` filename was removed to avoid leaving unexplained sequence gaps. This corrects the filename only; the migration remains unapplied and must be checked against the authoritative extracted application source before any database change.


### Owner-only SEO crawl approval management

Migration `0017_gsc_seo_crawl_approvals.sql` and the PostgreSQL approval store add durable, owner-scoped crawl approvals. The authenticated management API is mounted with the existing Firebase-authenticated GSC router:

- `POST /api/gsc/seo/crawl-approvals`: creates a single-URL approval with an explicit expiry (maximum 30 days) and request quota (1–100). The approval ID, URL, expiry and quota are validated; approval creation does not start a crawl.
- `POST /api/gsc/seo/crawl-approvals/:approvalId/revoke`: revokes an active approval for the configured owner. Unknown or already inactive approvals return `revoked: false`.
- Both endpoints require the verified Firebase UID to exactly match `JERRY_OWNER_UID`. If that environment variable is absent, the endpoints return 503 and perform no database write. A different authenticated UID receives 403. The value must be the owner's Firebase Auth UID, not an email address or project ID.
- The repository binds all inserts and revocations to the configured owner UID. Crawl approvals remain exact-URL, expiring, bounded-quota capabilities; atomic consumption is still performed separately by the crawl authorization layer.

The API deliberately does not expose a network crawl endpoint. The independent emergency-stop controller and final pinned-transport security review remain release blockers. No live crawl, production migration, campaign publication, customer outreach, purchase or paid deployment is enabled by these endpoints.
