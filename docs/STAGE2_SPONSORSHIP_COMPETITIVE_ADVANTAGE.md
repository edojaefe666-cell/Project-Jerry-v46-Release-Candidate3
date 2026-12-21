# Stage 2 — Evidence-led sponsorship competitive advantage

Status: implemented research-brief foundation; not evidence that Jerry has won sponsorship, submitted applications, or received funds.

## Objective

Make Jerry a credible sponsorship candidate by connecting real product capabilities to sponsor objectives, measurable pilots, documented evidence and transparent accountability. Jerry must not position itself as a generic chatbot or rely on ambition-only claims.

This work is integrated into the existing opportunity radar and Global Sales Command (GSC). It must not create a separate CRM, sponsorship ledger, payment rail or parallel opportunity engine.

## Differentiation Jerry must demonstrate

1. **Execution-oriented AI:** demonstrate useful, repeatable workflows rather than describe conversational capability alone. Every capability claim in a proposal must link to a current build, reproducible demo and test evidence.
2. **Commercial execution loop:** connect prospect research, qualification, approved offers, customer orders, fulfilment, support and verified financial records in the existing GSC and canonical financial system.
3. **Trust and accountability:** show owner-controlled approvals, audit history, privacy boundaries, evidence provenance, transparent limitations and reconciled reporting.
4. **Measurable sponsor pilots:** propose a narrow sponsor-relevant workflow with a baseline, success metric, duration, deliverables, risks and decision point.
5. **Capital discipline:** default to zero-spend and organic-first delivery. Any sponsor-funded expenditure must have a separately approved budget and evidence.
6. **Cross-platform ambition with honest status:** Android, iOS, Windows and macOS are roadmap requirements; do not claim production readiness on a platform without platform-specific build, security, accessibility and workflow test evidence.

## Transferable sponsorship patterns

The opportunity radar uses cross-sector sponsorship patterns as proposal-design lessons, not as proof of Jerry's own traction:

- **Open-source and developer ecosystems:** demonstrate adoption, maintainer capacity, roadmap transparency and a credible maintenance plan.
- **Corporate accelerators and innovation pilots:** begin with a sponsor-owned business problem, a bounded pilot, named success measures and a clear decision point for expansion.
- **Community and event sponsorships:** specify audience, permitted visibility, deliverables, proof of delivery and post-activity reporting.
- **Cloud and technology credits:** show the exact workload, realistic usage forecast, security controls and measurable product milestone the credits enable.
- **Research and challenge grants:** align tightly to the published challenge, measurable outcomes, milestones, risks and final evidence report.

Jerry must never imply that it has received support from any organization used as an example or benchmark.

## Sponsor-specific value exchange

Depending on the sponsor's actual programme terms and Jerry's demonstrated readiness, proposals may offer:
- a tightly scoped, time-bounded workflow pilot;
- a reproducible product demonstration and milestone report;
- opt-in pilot feedback with consent and privacy controls;
- a technical integration/use-case evaluation where the sponsor provides required access;
- acknowledgement of support only where the agreement permits it.

Do not promise exclusivity, customer access, publicity reach, revenue, ROI, user growth, certifications or technical capabilities without evidence and owner approval.

## Discovery and qualification

For each candidate, preserve:
- official programme URL and source publication/observation date;
- programme operator and application route;
- eligible applicant type, geography, stage and revenue restrictions;
- cash versus in-kind benefit, amount/currency if officially stated;
- deadline, review process, obligations, deliverables and IP terms;
- fees, co-funding, matching requirements and other costs;
- why the sponsor might care about Jerry;
- the exact Jerry capability and evidence needed to support a proposal;
- missing evidence, assumptions, confidence and next action.

Search order is United States first, Nigeria second, worldwide third. Country eligibility must be supported by official programme evidence. A third-party listing or model-generated answer is not enough.

Reject pay-to-apply schemes, paid introductions, fee-to-unlock funding and opportunities whose official terms cannot be verified.

## Evidence room and proposal quality

Before a proposal is considered ready, assemble:
- current build/version and reproducible demo;
- implemented/tested capability matrix with explicit limitations;
- documented user problem and consented interview/pilot evidence;
- customer, fulfilment, retention and support metrics only when actually observed;
- financial statements only from verified, settled, reconciled ledger records;
- sponsor-specific problem statement, pilot scope, success measures, budget, milestones, risk register and deliverables;
- privacy, security, data handling, IP, support and continuity plan.

Use three distinct evidence labels: verified, implemented-but-not-live, and planned/unverified. Never mix them.

## Authorization and financial boundaries

Jerry may autonomously research public opportunities, verify official terms, rank fit, prepare non-binding drafts and schedule reminders. It must not submit applications, make legal representations, accept award terms, promise deliverables, grant exclusivity, spend money or create a binding obligation without the owner's explicit authorization for that exact action.

A sponsorship award or pledge is a receivable/projection, not cash. Cash is recognized only after actual receipt, settlement, reconciliation and journal posting in the canonical ledger. No duplicate sponsorship ledger is permitted.

## Authenticated bank-feed reconciliation

Migration `0080_sponsorship_settlement_reconciliation_events.sql` adds immutable `settlement_reconciled` events, and migration `0081_sponsorship_reconciliation_single_match.sql` enforces one bank transaction per provider settlement and prevents reusing a bank transaction across sponsorship records.

`sponsorshipBankFeedEvidence.ts` defines a server-only authenticated bank-feed adapter boundary. The store method loads an existing immutable `funds_received` event, verifies the matching bank account, transaction, amount, currency and settlement timing through the adapter, then persists the reconciliation event. The external bank request is performed outside the database transaction. A single settlement cannot be reconciled to multiple bank transactions, and a bank transaction cannot be reused for another settlement.

The recognition builder now checks that every posted deferred-receipt journal link has a matching persisted bank-feed reconciliation event. Only when all posted receipts are reconciled, and the agreement and fulfilment evidence also pass, can the snapshot become `eligible_for_owner_review`. This is still only a review snapshot: it does not recognize revenue or authorize journal posting or withdrawals. No production bank-feed adapter/account is configured; the integration tests use fixtures only.

## Recognition review builder from persisted evidence

Migration `0078_sponsorship_recognition_evidence_trust_status.sql` distinguishes caller-supplied snapshots from snapshots assembled from persisted server-side records. The owner-only endpoint `POST /api/gsc/sponsorship/opportunities/:opportunityId/recognition-reviews/build` accepts only an agreement reference; it does not accept verification booleans or evidence objects.

The store builder loads the immutable `agreement_verified` event, matching `fulfilment_verified` events, and posted deferred-receipt journal links under the authenticated owner and opportunity. It derives the recognition snapshot from those records and uses a separate persisted-evidence trust status. The result is idempotent and append-only. The builder checks each posted receipt journal link against its corresponding immutable `settlement_reconciled` event and only accepts a matching authenticated bank-feed evidence record.

**Current production status remains blocked:** no production bank-feed adapter/account is configured. In test fixtures, a matching bank-feed event allows the policy-complete snapshot to become `eligible_for_owner_review`; real deployments remain blocked until the actual bank feed is configured and evidence persisted. A missing posted deferred receipt or incomplete reconciliation is separately reported. No journal posting, revenue recognition or withdrawal is authorized. The generic caller-supplied snapshot API remains labelled `caller_supplied_unverified`.

## Executed agreement verification and fulfilment binding

Migration `0077_sponsorship_agreement_verified_event.sql` adds an immutable `agreement_verified` event and a unique agreement-evidence fingerprint per opportunity. `verifySponsorshipAgreement` defines a server-side adapter contract that must independently retrieve and validate an executed agreement, counterparty identity, currency, amount cap, document digest, verifier and provider proof. `recordVerifiedSponsorshipAgreement` persists the resulting evidence with revenue recognition and journal posting explicitly disabled.

Fulfilment persistence now requires a matching previously persisted `agreement_verified` event. It checks the exact agreement reference, matching currency and that the obligation allocation does not exceed the verified agreement amount cap before writing `fulfilment_verified`. The event stores the exact agreement fingerprint; its unique key and recognition builder bind fulfilment to that agreement version, not merely to a reusable agreement reference. This creates an evidence link between agreement and delivered obligation without claiming revenue has been earned.

No production sponsor document verifier, digital-signature provider, sponsor API credentials, or live agreement has been configured. Adapter interfaces and test fixtures are not production verification. The existing caller-supplied revenue-recognition snapshots remain untrusted; no revenue-recognition journal posting is authorized.

## Persisted sponsorship fulfilment verification events

Migration `0076_sponsorship_fulfilment_verified_event.sql` adds the `fulfilment_verified` event type to the append-only sponsorship review history. The store function `recordVerifiedSponsorshipFulfilment` invokes a server-instantiated adapter, checks the owner and opportunity scope, and persists the verifier identity, adapter identity, provider proof reference, evidence fingerprint and verification timestamp in an immutable event. Replays with the same evidence fingerprint return the existing event.

This is not yet a production integration. The adapter interface is a trust contract, not cryptographic proof by itself; production must use an independently authenticated sponsor/provider source and validate its signatures or equivalent provider assurance. The test adapter is a fixture only. The persisted event explicitly records `agreementVerification: not_performed`, `revenueRecognitionAuthorized: false` and `journalPostingAuthorized: false`. No client endpoint accepts adapter objects or can forge `fulfilment_verified` through the generic review-event route.

## Owner decision on recognition review snapshots

The owner-only `POST /api/gsc/sponsorship/opportunities/:opportunityId/recognition-reviews/:reviewId/owner-decision` endpoint records a decision against the exact persisted recognition review ID and complete evidence fingerprint. It locks and checks the owner-scoped snapshot, rejects mismatched fingerprints and blocks approval of a blocked snapshot. Only one owner decision is accepted per snapshot. The event is immutable in the existing review history.

An `approved_for_accounting_review` decision means only that the owner wants the snapshot considered in a later accounting-review workflow. It does not authenticate the underlying caller-supplied evidence, verify an executed agreement, recognize revenue, authorize journal posting, authorize a sponsor application, or authorize a withdrawal. The database continues to enforce `caller_supplied_unverified` and `journal_posting_authorized=false`.

## Trusted fulfilment evidence adapter boundary

`src/lib/sponsorshipFulfilmentEvidence.ts` defines a server-side adapter contract for independently retrieving and verifying sponsor acceptance or performance-obligation evidence. The verifier result must carry a server-configured adapter identity, verifier identity, provider proof reference, canonical evidence and verification timestamp. The output includes a SHA-256 fingerprint and an explicit `independentlyVerified` marker.

This is an adapter boundary and validation contract, not a live sponsor integration. No production adapter, provider credentials, cryptographic provider-signature verifier, route, or durable link from verified fulfilment evidence to a sponsorship agreement has been configured. The adapter instance must be constructed only from server-owned configuration; accepting an adapter result from a client would defeat the trust boundary. The returned evidence is not yet wired into the recognition persistence function, and cannot authorize journal posting.

## Revenue-recognition review snapshots

Migration `0075_sponsorship_revenue_recognition_reviews.sql` adds an owner- and opportunity-scoped append-only record for each evidence snapshot submitted for revenue-recognition review. It stores the agreement reference, currency, deferred balance, proposed amount, policy status, blockers, exact evidence JSON and SHA-256 fingerprint.

These records are explicitly labelled `caller_supplied_unverified`; the fingerprint detects snapshot changes but does not authenticate the agreement, sponsor acceptance, milestone completion or verifier. Database constraints force `journal_posting_authorized=false`, and update/delete operations are rejected. The store functions are persistence/read functions only: they do not create journal entries, recognize revenue, authorize applications or initiate payments.

The snapshot API is not exposed as a public route in this increment. A trusted server-side agreement/fulfilment evidence adapter, independent verifier identity, owner approval, remaining deferred-balance lock and double-entry recognition posting are still required before any revenue-recognition transaction can be enabled.

## Stage 2 acceptance gates

- The sponsorship brief and sponsor-specific research instructions are used by the existing opportunity radar.
- Unit tests verify market ordering, transferable patterns, sponsor value exchange and anti-fabrication boundaries.
- Discovery returns source-grounded, official opportunities with country/stage eligibility, deadline, benefits, obligations and fee checks.
- Opportunity records preserve source provenance, confidence, missing evidence and next action in the existing owner-scoped workflow.
- Jerry can prepare a tailored proposal and evidence checklist for a real, qualified opportunity.
- Submission remains owner-authorized and is recorded with the exact approved version and destination.
- Responses, negotiations, awards, obligations and milestones are tracked.
- Any actual sponsorship receipt is independently verified, settled, reconciled and journal-posted.
- End-to-end tests cover owner isolation, source provenance, eligibility, expired deadlines, duplicates, disqualification, owner approval, pledge-versus-cash separation and financial evidence.

A passing software workflow proves the capability to pursue sponsorship; it does not guarantee an award. Stage 2 must not be marked complete while the required sponsorship discovery, proposal, authorization, tracking and evidence workflows remain unimplemented or untested.

## Evidence-gated proposal generation

The existing opportunity radar now has a deterministic proposal-draft builder in `src/lib/sponsorshipProposal.ts`. It:
- requires an independently verified official HTTPS programme source;
- blocks unknown or confirmed-ineligible applicant/geographic status;
- blocks unknown or required upfront-fee status;
- requires a sponsor objective, current project description, capability inventory and bounded pilot;
- requires test evidence references before a capability can be labelled implemented-and-tested;
- labels planned and incompletely tested capabilities accurately;
- requires measurable success criteria, deliverables and owner-approved pilot scope;
- generates a non-binding draft for owner review only, never an application submission or acceptance of terms.

Unit tests cover verified readiness, unknown eligibility, fees, missing test evidence, planned capability labels, owner authorization and invalid pilot scope. The generator does not invent award amounts, customer metrics, ROI or outcomes.


## Deterministic sponsor-fit scoring

The new `src/lib/sponsorshipFit.ts` scorer ranks a candidate out of 100 using a transparent breakdown: applicant eligibility (25), geography (15), stage eligibility (10), strategic fit (15), benefit relevance (10), deadline (10), fee safety (10) and official-source quality (5).

- `qualified_for_owner_review` requires at least 75 points and no unresolved verification items or disqualifiers.
- Unknown facts earn no points and remain explicit verification tasks; model-generated assertions must never be passed as independently verified evidence.
- Confirmed ineligibility, expired deadlines, weak/no strategic fit and required upfront fees block a candidate.
- Official programme evidence older than 30 days must be refreshed before qualification.
- The score is a research-prioritization aid, not an award probability, application approval or guarantee.

The scorer is deterministic and covered by unit tests. Proposal generation will consume its assessment so low-fit or unverified opportunities cannot be treated as ready for owner review.


## Owner-only proposal review persistence and API

Migration `0073_sponsorship_proposal_review_history.sql` adds immutable, owner-scoped proposal versions and append-only review events. Proposal versions retain the exact draft text, SHA-256 digest, source-check timestamp, fit score and evidence metadata. Event history records source checks, eligibility/fit reviews and owner decisions.

The authenticated `/api/gsc/sponsorship/opportunities/:opportunityId/*` endpoints derive identity from the verified Firebase principal and additionally require the configured Jerry owner UID. The API supports listing proposal versions/history, saving a draft for owner review and recording a restricted set of review events. It explicitly rejects `submission_authorized` and `submitted` events; recording owner approval does not submit an application or authorize an external commitment.

The client API is available in `src/lib/sponsorshipReviewClient.ts`. Automated route tests cover non-owner denial, malformed IDs, invalid proposal payloads and rejection of submission authorization. The Business Lab workspace exposes the review flow, including the pinned official-source capture action. Full browser-to-API end-to-end coverage remains outstanding. No live sponsor application, award, pledge or receipt is claimed.


## Business Lab sponsorship review workspace

The Business Lab exposes a Sponsorship Review tab backed by the authenticated API. The owner can record a researched programme using its official HTTPS URL, review owner-scoped opportunities, qualify fit using explicit evidence fields, generate a deterministic non-binding proposal, save versioned drafts and record approval/rejection decisions with immutable history.

The fit form now requires a successful server-side pinned-HTTPS capture from an owner-approved domain, a sponsor/programme text match, and a separate owner confirmation that the captured page's current terms were reviewed. The confirmation is disabled until a matching capture exists and is tied to the selected programme URL. Unknown facts earn no points; the deterministic scorer requires at least 75/100 and no unresolved verification items or disqualifiers. The generated proposal uses the same evidence snapshot as the saved fit score, distinguishes tested, incompletely tested and planned capabilities, and requires a bounded pilot, measurable measures, deliverables and owner-approved scope. At the API boundary, browser-computed fit scores and owner assertions are downgraded to unverified metadata; the database fit-score column remains null until trusted server-side fit assessment is implemented. The server records its own draft timestamp separately from the owner's claimed source-check time.

New opportunity records always begin as `discovered` with eligibility `unknown`; adding a record does not prove programme eligibility or source authenticity. Owner approval records an internal review decision only. No endpoint in this workspace submits applications, accepts terms, creates sponsor commitments or spends funds.

## Pinned official-source page capture

The workspace now includes a server-side source capture path:
- `src/lib/primarySourceFetch.ts` validates HTTPS/port/credentials/hostnames, resolves every DNS answer under the overall abortable fetch deadline and rejects unsafe or special-use addresses, manually follows at most two redirects with fresh DNS validation, and accepts only bounded HTML/plain-text/XHTML responses.
- The concrete Node HTTPS transport pins the socket lookup to a validated address, retains the original hostname for TLS SNI/Host, requires certificate verification and enforces the byte cap while streaming. An ordinary unpinned fetch is not accepted.
- `JERRY_SPONSOR_OFFICIAL_SOURCE_DOMAINS` is a comma-separated owner-configured allowlist of official sponsor domains. It defaults to empty; source verification fails closed until domains are explicitly configured. Subdomains are accepted only beneath an exact configured root.
- The owner-only `POST /api/gsc/sponsorship/opportunities/:opportunityId/verify-source` endpoint fetches the recorded source, matches sponsor and programme names against the page text, computes a SHA-256 digest and appends the verification snapshot to immutable review history. The Business Lab exposes this action. The generic owner review-event API cannot forge `source_checked` or `fit_scored` records; those event types are restricted to server-side paths. The generic endpoint accepts only manual eligibility-review and owner-decision events, with a bounded details payload.
- A successful result means only that a TLS-authenticated page was fetched from an owner-approved domain and the sponsor/programme strings matched. It does not independently prove legal ownership of the domain, current eligibility, funding terms, fees, award probability, or any claim in the page. Those flags remain explicitly false / `not_performed`.
- The fetched page body is not stored; the immutable event retains its URL, timestamp, content type, digest, match flags and redirect count. Re-fetch when terms may have changed.

The retrieval and sponsor-page verification modules have dedicated tests for unsafe URLs/DNS, mixed public/private DNS answers, redirect validation, response limits, allowlist matching and non-upgrading of eligibility/award claims. CI is still required to establish that these tests and the UI/API integration pass.

Remaining gaps include automatic discovery and ingestion of official sponsor programmes, structured claim-level extraction and evidence checks for eligibility/fees/deadlines, end-to-end tests of the UI-to-API proposal workflow, and a separately controlled owner-authorized external submission process. No live sponsor application, award, pledge or receipt is claimed.


## Claim-level source evidence capture

The official-source verification endpoint now returns a bounded claim-evidence bundle from the exact page body it fetched. Deterministic keyword/sentence matching surfaces excerpts for eligibility, geography, deadlines, funding and fees. Each candidate carries its excerpt, normalized-text offsets, source URL, capture timestamp and the SHA-256 digest of the captured body. The bundle is persisted with the existing append-only `source_checked` review event; it does not create a second evidence store.

Every candidate remains `not_verified` and `human_verification_required`. The extractor does not decide legal eligibility, normalize dates or currencies, infer a funding amount, or establish whether fees apply. Missing keyword matches are explicitly not evidence that a term is absent. A human reviewer must compare the excerpt with the current official terms and separately record a review decision. This capture is an evidence-navigation aid, not an automated qualification or award verification.


## Owner-reviewed claim decisions

The owner-only `POST /api/gsc/sponsorship/opportunities/:opportunityId/claim-reviews` endpoint records a decision against a previously persisted `source_checked` event. The server verifies the event belongs to the opportunity's owner-scoped history, checks the exact captured page digest, and validates the candidate index and pending-review state before appending an `eligibility_reviewed` event. The decision stores the source event ID, page digest, candidate index/category, excerpt digest, owner-review timestamp and optional bounded note in the existing append-only review ledger.

Allowed decisions are `confirmed_by_owner`, `rejected_by_owner` and `needs_more_evidence`. These are owner attestations, not automated verification or a guarantee of legal eligibility. The recorded object explicitly retains `automatedVerification: not_verified`; it does not authorize proposal submission, award acceptance or any payment. The endpoint is owner-authenticated and owner-scoped, and the history's append-only database controls preserve the review record.


The Business Lab sponsorship workspace exposes these claim candidates from the latest persisted source capture. It displays the source event ID and SHA-256, permits the owner to record one decision per candidate for that capture, and shows when a decision has already been recorded. A subsequent source fetch supersedes the previous capture for new decisions: the server rejects reviews against older captures. Existing decisions remain in the immutable history and do not carry forward automatically to a refreshed page.


## Sponsorship proposal evidence gate

Saving a sponsorship proposal version is now blocked unless the latest persisted official-source capture is no more than 30 days old, uses an HTTPS source URL, and contains candidate passages in all five review categories: eligibility, geography, deadline, funding and fees. Every extracted candidate in that capture must have a matching owner-authenticated `confirmed_by_owner` decision in the append-only review history. The gate validates the exact source event ID and page digest, candidate index/category, excerpt SHA-256, event evidence reference, authenticated actor UID and the explicit `automatedVerification: not_verified` marker. Decisions from earlier captures do not carry forward.

A successful gate snapshot (source event, page digest/URL/timestamp, owner UID, categories, candidate count and decision-event IDs) is stored with the proposal version's evidence metadata. The generic owner review-event endpoint cannot forge the structured `claimReview` object used by this gate. A blocked save returns the missing or unresolved evidence reasons and does not create a proposal version.

This is a conservative completeness gate, not an automated determination that Jerry legally qualifies or that programme terms are favorable. Owner confirmation must mean the owner has compared each passage with current official terms. Missing candidate passages block the proposal rather than being interpreted as absence of restrictions. Proposal saving remains owner review only; it never submits an application, accepts terms or authorizes spending.


## Read-only sponsorship lifecycle and financial classification

The owner-only `GET /sponsorship/opportunities/:opportunityId/lifecycle` endpoint projects the immutable opportunity history and saved proposal versions into separate milestones: proposal draft, owner decision, submission record, award record and receipt record. This is a read-only projection; it does not submit an application or authorize execution.

A `funds_received` event alone is classified as an unverified receipt record and contributes zero settled cash. A receipt is included in settled-cash totals only when its persisted financial evidence contains a posted ledger transaction, a posted journal entry, settled provider status, reconciled status, a settlement reference, a valid reconciliation timestamp, a positive safe-integer minor-unit amount and a three-letter currency. Duplicate ledger transaction IDs are counted once. Amounts remain integer minor units and are aggregated separately by currency.

The projection reports settled/reconciled cash separately from recognized revenue. Sponsorship receipts are posted initially as deferred income (debit cash-clearing asset, credit deferred-income liability); even after bank reconciliation, they remain excluded from `postedRevenueMinorUnits` until a separate performance-obligation and revenue-recognition workflow posts the appropriate journal entry. It does not infer pledge amounts, award value, tax treatment, fees, net profit or owner-withdrawable funds. No sponsorship award, receipt, settled cash or profit is claimed by this implementation.


## Trusted sponsorship settlement capture

A server-side `recordVerifiedSponsorshipSettlement` persistence function now accepts a trusted provider/bank settlement source, verifies the exact owner-configured provider account, settlement reference, amount and currency, and records an immutable `funds_received` event with the provider evidence digest and timestamp. The provider source is called once per capture so the verification and persisted snapshot refer to the same authenticated response. Repeated settlement references are idempotent; conflicting evidence for an existing reference fails for manual review. If the opportunity already has a stated amount and currency, the verified provider amount must match.

This function is not exposed through the generic owner review-event API and no client-supplied verification flag is accepted. The repository currently has no configured live sponsorship provider/bank adapter or owner provider-account binding, so no real sponsor receipts can yet be ingested by Jerry. The capture deliberately records ledger and journal status as `not_posted` and reconciliation as `not_reconciled`; therefore the lifecycle projection continues to exclude it from settled-cash totals and posted revenue until a separately trusted journal-posting and reconciliation integration supplies those records. This is a server-side integration boundary, not proof of a live end-to-end money flow.


## Immutable receipt-to-journal linkage

Migration `0074_sponsorship_receipt_journal_links.sql` adds a tenant-scoped, append-only-by-construction linkage table keyed by the receipt event. It stores the exact journal entry ID, source evidence digest, amount and currency; unique constraints prevent one receipt from acquiring multiple journal links or one journal entry from being reused for multiple receipts. The journal posting and linkage insert occur in the same transaction under Jerry's shared execution lease. The owner-only lifecycle response exposes these links separately from settlement/reconciliation status. A linked journal entry proves only deferred-income posting, not bank reconciliation, earned revenue, profit or withdrawable funds. Integration coverage exercises first posting, idempotent replay and cross-owner isolation when run against the disposable sponsorship-review PostgreSQL database.

The lifecycle projection deliberately leaves recognized revenue at zero/empty for sponsorship receipt events, including receipts whose cash has been reconciled. Revenue recognition requires a distinct future workflow and journal posting.


## Sponsorship revenue-recognition evidence gate

The pure `evaluateSponsorshipRevenueRecognition` policy evaluates whether contract-defined sponsorship performance obligations are eligible for owner review. It requires an independently verified executed-agreement reference and digest; each obligation must cite a contract clause, a positive allocation in integer minor units, a satisfied status, a recognized evidence basis, a dated evidence reference and an independent verifier reference. The total allocation cannot exceed the deferred sponsorship balance or the journal's BIGINT capacity. Duplicate obligations, incomplete/disputed work, invalid or future-dated evidence and missing independent verification fail closed.

A successful result is only `eligible_for_owner_review`; it does not recognize revenue, post a journal entry, change deferred balances, authorize a payment or establish profit. No accounting treatment is inferred from elapsed time or an owner checkbox. A future persistence and journal workflow must bind the decision to the actual executed agreement, independently verified fulfilment records, the receipt-to-journal linkage, currency and remaining deferred balance, then obtain the required owner authorization and append an auditable journal entry. This policy is an evidence-completeness control, not accounting or tax advice.


The recognition policy also binds the proposed recognition currency to the currency of the deferred balance. Cross-currency recognition is blocked rather than converted implicitly; any FX treatment requires a separately evidenced, approved accounting process.


Each revenue-recognition evaluation now returns an `evidenceSnapshotSha256` fingerprint over the normalized agreement, deferred-balance and obligation evidence fields (obligations are canonically sorted). This makes changes to the submitted evidence snapshot detectable and makes the fingerprint stable when obligation order changes. The fingerprint is an integrity identifier only: it does not authenticate the source, validate a verifier's identity, or replace trusted server-side evidence adapters and immutable persistence.
