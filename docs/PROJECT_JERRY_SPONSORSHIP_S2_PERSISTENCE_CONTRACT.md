# Project Jerry — Sponsorship S2 Persistence Contract

**Status:** Design contract; draft, not deployed  
**Parent stage:** S1 source map and threat model  
**Scope:** Durable, owner-scoped sponsor/offer records and evidence metadata  
**Explicit exclusions:** No sponsor outreach, offer acceptance, contract signature, payment initiation, fiat settlement, wallet balance, or production database mutation.

## 1. S2 outcome

Establish the data contract for a durable sponsorship register that can later be safely implemented and displayed. The register must survive workspace reloads and device changes, remain owner-scoped, and distinguish commercial pipeline states from verified cash.

S2 is not complete merely because a UI can display values. The server/database must be the authority for every persisted record and every state transition. Client workspace JSON is not an authority for sponsor status, approval, evidence verification, or money.

## 2. Persistence decision

Use dedicated relational records rather than adding sponsorship fields to `JerryState` or trusting generic workspace sync.

Reason:
- `workspaces.state_json` is a broad client workspace document. The current workspace merge policy protects several server-owned collections, but sponsorship records are not yet among them.
- Generic workspace persistence can replace broad state. Sponsor status placed only in `JerryState` would therefore create an avoidable client-forgery and overwrite risk.
- Existing owner identity is resolved through `users.uid` and the existing user-scoped persistence pattern.
- Existing private file metadata is represented by `storage_objects`; evidence records should reference an owner-validated private object, not store document bytes or public URLs in the sponsorship tables.
- The existing shared approval, audit, task, wallet and journal systems remain authoritative for their respective purposes. Do not duplicate them.

Proposed normalized entities (final names and SQL details must be reconciled with current schema and migration history before implementation):

1. **Sponsor** — owner user ID, stable ID, display/legal name, sponsor type, contact reference (optional), source/provenance, created/updated timestamps, archive marker. No credentials or payment secrets.
2. **Sponsorship offer** — owner user ID, sponsor ID, stable ID, title, description, currency code, exact decimal amount (never floating point), lifecycle state, immutable terms snapshot/hash, created/updated timestamps, and optional venture/project reference only if an existing authoritative venture identity is available.
3. **Evidence reference** — owner user ID, offer ID, evidence kind, private storage object ID, content digest, captured timestamp, uploader/actor UID, and verification state. Enforce that the referenced storage object belongs to the same owner. Do not copy sensitive contract contents into ordinary audit events.
4. **Lifecycle event** — owner user ID, offer ID, event type, prior/new state, actor UID, timestamp, reason, evidence references, and correlation/idempotency key. Append-only at the database boundary, with restricted runtime privileges and independent owner role; do not assume the current general approval audit has equivalent database immutability.

A sponsor may have multiple offers. An offer must not be silently reassigned to another sponsor or venture after approval. Any future correction should be a separately auditable event, and changes to material terms must invalidate prior approval scope.

## 3. Lifecycle and financial semantics

The register exposes three distinct pipeline categories:

| Category | Meaning | Included in cash / realized revenue? |
|---|---|---|
| Pending | Lead, inquiry, draft proposal, or unaccepted offer | No |
| Pledged | Written terms exist and the owner has explicitly approved acceptance of the exact immutable terms | No |
| Settled | Supported funds have been verified and reconciled to an existing authoritative settlement/journal record | Only the reconciled amount, once |

Rules:
- A newly created offer starts **pending**. A client cannot submit a desired state.
- S2 must not implement a transition into **pledged**. That later transition requires the existing high-impact `financial_commitment` approval path, owner reauthentication where required, a canonical scope binding the sponsor, exact terms, currency, amount, recipient/obligations and evidence digest, followed by a server-owned lifecycle event.
- A sponsor's statement, invoice, screenshot, transfer advice, email, or payment promise is evidence to review, not proof of settled funds.
- S2 must not implement **settled**. That later transition must be derived from a supported, verified settlement and linked journal entry. The existing settlement path inspected in S1 is Bitcoin Mainnet-specific; it does not establish a fiat/bank settlement adapter.
- Until supported settlement exists, show settled as zero/unavailable, not as a user-entered amount.
- Currency must remain explicit. Never silently convert non-USD amounts into USD. No FX estimate may enter cash/revenue totals.
- Pending and pledged totals must be separate from settled totals. They must never feed profit reserve, realized revenue, runway, wallet balances, or task-completion evidence.
- Do not count the seeded $600 task as a real sponsor, offer, pledge, settlement, or available funding. If shown in a development view, label it as demo data and exclude it from all live totals.

## 4. Authority and access boundaries

- Resolve owner identity from authenticated server context; never accept owner UID or user ID from request body as authority.
- Every read and write query must include the authenticated owner's database identity. An offer ID alone is never sufficient authorization.
- Sponsor, offer, evidence, and lifecycle records are server-owned. Generic workspace sync must preserve/ignore any client-supplied sponsorship-shaped fields until a dedicated server API exists.
- Evidence references must be checked against the same owner's private storage metadata. Public links and arbitrary object keys are not acceptable evidence references.
- No sponsor-facing external sharing or outreach in S2.
- No third-party sponsor can approve, settle, or alter Jerry's records.
- No secrets, bank account numbers, payment credentials, identity documents, or full contract text in logs or generic audit payloads.

## 5. Approval, audit and Emergency STOP integration

S2 is read-only for financial lifecycle purposes. Creating a draft sponsor/offer record is not accepting an obligation and must not trigger external side effects.

For future high-impact transitions:
- Use the existing shared high-impact approval system; do not add a sponsorship approval queue.
- Approval must bind to a canonical immutable terms snapshot and evidence digest. Editing amount, currency, duration, deliverables, exclusivity, termination, payment schedule, counterparty, or other material terms invalidates the prior approval.
- Record lifecycle intent, approval ID, approval consumption, settlement reference, and actor/correlation IDs in auditable events.
- The existing general approval audit's database-level append-only protections and role separation were not established by the S1 inspected migration path. Reconcile the separate audit-hardening work before relying on it as the sole immutable record.
- Before any future mutation with financial or external effects, acquire/check the shared execution-control lease at the mutation boundary and again at dispatch/finalization boundaries as applicable. Fail closed if STOP state cannot be read.
- STOP must block acceptance, payment, external dispatch, retries, callbacks, and settlement posting. Releasing STOP must not automatically replay queued sponsor work.

## 6. API and UI contract

The first UI is a read-only register:
- Show separate Pending, Pledged, and Settled sections/totals, each with currency labels.
- Show source/evidence status and last-updated timestamp.
- Distinguish **verified**, **owner-reviewed**, **unverified**, and **demo** labels; never collapse them into a single "funded" badge.
- A zero or unavailable settled total must remain explicit.
- Do not display an "Accept", "Pay", "Send", or "Mark settled" action in S2.
- Do not display the seeded $600 demo task as an actual sponsor offer.
- UI reads from a server-owned register endpoint, not from a client-authored `JerryState` property.

No endpoint or client action is authorized by this contract. Endpoint schemas, rate limits, owner middleware, response validation, and request idempotency must be specified and tested in the implementation PR.

## 7. Migration and implementation gates

Before creating a migration:
1. Re-read the current target branch HEAD and migration manifest. The current inspected migration sequence reaches `0025_execution_control_runtime_privileges.sql`; this is a snapshot, not permission to assume that prefix remains free.
2. Check every open PR stack for newer migration additions and reconcile audit-hardening ancestry. Do not cherry-pick or overwrite another branch's work.
3. Define foreign keys and owner-consistency constraints for sponsor → offer → evidence → private storage object. Include indexes for owner-scoped listing and stable owner-scoped idempotency.
4. Define database-level append-only enforcement and role ownership for lifecycle events; runtime must not own protected tables or have schema CREATE privileges.
5. Ensure no sponsor lifecycle state can be written from generic workspace sync or by an untrusted client.
6. Add disposable PostgreSQL integration tests for owner isolation, cross-owner evidence references, status transition rejection, immutable terms/approval binding, idempotency, demo exclusion, and STOP fencing before any side effect.
7. Run migration manifest/checksum verification, SQL migration runner tests, tenant isolation tests, lint and focused tests. Do not run migrations against production or change Neon data as part of this stage.

Implementation must be a separate reviewed change set. Do not treat this design document as evidence that the register exists at runtime.

## 8. S2 acceptance criteria

- [ ] Data model and ownership boundaries reviewed against the latest target branch.
- [ ] Server-authoritative sponsor and offer persistence; no client-authoritative status.
- [ ] Owner-scoped reads/writes and evidence-object ownership validation.
- [ ] Pending / pledged / settled semantics enforced; S2 only creates pending records.
- [ ] Pledged and settled cannot be self-asserted by UI or API.
- [ ] No shadow wallet, balance, ledger, approval queue, task engine, or audit system.
- [ ] No pending/pledged amount enters cash, profit, revenue, reserve, or spendable funds.
- [ ] Seed/demo data excluded from live sponsorship totals.
- [ ] Append-only event integrity and least-privilege runtime grants verified.
- [ ] Emergency STOP is enforced at every future financial/external side-effect boundary.
- [ ] Disposable integration tests pass; no production DB mutation or deployment.

## 9. Current blockers carried forward

- No verified fiat/bank sponsorship settlement adapter.
- No established venture-level journal attribution in the inspected journal API.
- General approval audit append-only database protections and role separation require ancestry reconciliation with the separate audit-hardening PR stack.
- Existing wallet settlement evidence is Bitcoin Mainnet-specific.
- The actual sponsorship register/API/UI is not yet implemented.

**S2 decision:** approve the dedicated relational persistence direction and read-only first release as the safe implementation target. This is an engineering proposal, not an owner signature accepting any sponsor terms or financial obligation.
