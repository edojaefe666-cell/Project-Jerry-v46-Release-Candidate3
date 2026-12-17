# Jerry Three-Channel Funding — F1 Source Map and Threat Model

**Status:** F1 documentary inspection completed against the PR #79 base snapshot; implementation planning only. No runtime capability is asserted by this document.
**Inspected base commit:** `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a`
**Roadmap PR:** #79, draft, open. This source map is committed to the same documentation branch as the roadmap.
**Scope:** Sponsorships, Investments, Grants/business funding awards.

## 1. Executive findings

The inspected snapshot contains useful shared infrastructure: business/venture UI and workspace state, owner-scoped high-impact approvals, task execution records and task lifecycle code, a normalized wallet transaction table, double-entry journal posting/reversal, financial reconciliation, hash-linked security audit, and a durable shared Emergency STOP with database-backed execution leases.

However, the inspected source does **not** establish a complete funding-management domain for any of the three channels. No dedicated sponsor, investor, grant, award, application, agreement, instrument, restricted-budget, cap-table, or funding-deliverable model/API was found in the inspected source paths. Existing `BusinessLab` is primarily venture/opportunity UI; generic business state and approval scopes are not a substitute for validated channel-specific records.

**F1 result:** source mapping is sufficient to design a reuse-first implementation, but F1 is not an implementation authorization and does not prove production runtime readiness. F2 should remain read-only and should not start until the exact server-side ownership, evidence, and data-source contracts are agreed and tested.

## 2. Inspected source paths and current responsibilities

| Capability | Inspected source | Observed responsibility | Funding implication |
|---|---|---|---|
| Business/venture UI | `src/components/BusinessLab.tsx` | Venture and opportunity UI; creates venture-shaped client objects; opportunity scan/assessment calls | Extend this surface or its parent with funding views only after a persisted server-owned funding domain is defined. Current venture fields do not model sponsorship, investor instruments, or grants. |
| Business state | `src/lib/types.ts` (`BusinessVenture`, `JerryState`) and `src/db/schema.ts` (`workspaces.state_json`) | Venture data is represented in application state; workspace state is JSONB per user | Do not treat client/workspace JSON as authoritative proof of offers, signed instruments, awards, receipts, or restricted balances. |
| Normalized transaction intake | `src/db/schema.ts` (`ledger_transactions`) | Owner-linked transaction records with type, asset/network, amount, status, counterparty, valuation provenance fields | Existing schema is wallet/asset oriented; it is not a funding agreement or grant-award register. Extend only with an explicit reviewed domain design. |
| Double-entry accounting | `src/db/walletJournal.ts`, `src/db/financialReconciliation.ts`, `src/db/schema.ts` journal relations | Wallet transaction journal eligibility, idempotent posting/reversal, reconciliation and realized-revenue evidence | Reuse journal and reconciliation primitives; do not post a pledge, term sheet, grant award, or unreceived amount as cash. Funding receipts require appropriate account/classification design first. |
| Shared high-impact approvals | `src/db/approvalStore.ts`, `drizzle/0012_shared_security_approvals.sql` | Owner-scoped approval records, immutable canonicalized scope hash, approval lifecycle, reservation/consumption, hash-linked audit | Supports generic `financial_commitment` and `contract` actions with a scope object. It does not itself define funding-specific mandatory fields, legal classification, agreement-version binding semantics for all channels, or spend allocation rules. |
| Approval API/UI | `server.ts` (`/api/security/approvals`, decision route), `src/components/SecurityApprovals.tsx` | Authenticated approval create/list/decision; owner reauthentication/device proof path; approval center UI | Extend shared approval types/validators and UI; do not create a funding-specific approval engine. Separately inspect every consuming execution path before relying on the generic approval record. |
| Legacy approval surface | `server.ts` (`/api/approvals`) and `src/lib/types.ts` (`ApprovalRequest`) | Older workspace-backed approval kinds: wallet transfer, settlement, autonomous task, self-upgrade | There are two approval representations. New funding work should use the shared security approval authority and must not silently duplicate or route around it. Reconcile legacy consumers before adding actions. |
| Task execution | `src/db/schema.ts` (`task_executions`), `server.ts` task recovery imports/routes, `src/lib/task*` | Owner-linked execution rows, idempotency key and recovery lifecycle | Use existing task IDs for evidence collection, reminders, milestones and reporting. Tasks are not a source of financial truth or proof of completed funding actions. |
| Security/financial audit | `src/db/approvalStore.ts`, `server.ts` (`/api/security/audit`, integrity route), `src/components/SecurityApprovals.tsx` | Owner-scoped append-only hash-linked security audit and integrity verification | Add correlated channel lifecycle and financial events to this shared audit architecture; do not create separate sponsor/investor/grant audit tables or logs without a proven gap. |
| Emergency STOP | `src/db/executionControl.ts`, `drizzle/0010_shared_execution_control.sql`, `server.ts` guarded routes | Shared stopped state, epoch, database-backed execution lease; missing/unavailable control fails closed | Existing approval reservation and guarded execution paths check STOP. Each new funding execution boundary, queue, retry and provider callback must be individually proven to acquire/enforce the shared guard. |
| Wallet reporting UI | `src/components/WalletDashboard.tsx` | Reads financial truth, journal health/review endpoints and wallet transaction workflows | Do not add UI-maintained funding balances. Funding views must reconcile to authoritative ledger records and display non-cash lifecycle amounts separately. |

## 3. Important observed contracts

### 3.1 Shared approvals

- `SharedHighImpactAction` includes `contract` and `financial_commitment`.
- Financial approval validation requires a non-empty object scope. Bitcoin transfers have specialized exact-amount/network/destination validation; generic financial commitments do not yet have channel-specific typed validators in the inspected file.
- Approval creation stores a canonicalized scope and scope hash. Reservation matches owner, action, approved status, unconsumed state, TTL and optional expected scope hash.
- Reservation checks that the shared execution-control row is not stopped.
- Security approval events are written to the shared hash-linked audit architecture.

**Gap to close before funding acceptance:** define typed, versioned scope schemas for sponsorship agreements, investment instruments and grant awards/applications. Require exact counterparty, venture, channel, agreement/instrument/application version, amount/currency, restrictions, obligations and expiry. For investments, include instrument classification and reviewed ownership/debt/conversion terms. For grants, include purpose, eligible budget, matching funds, milestones and clawback/reporting obligations. Validate and consume approvals atomically at the actual server-side commitment boundary.

### 3.2 Financial truth

- `ledger_transactions` is owner-linked and includes transaction type, asset/network, amount, fee, status, counterparty and valuation provenance.
- `walletJournal.ts` posts only eligible wallet events into the existing journal and uses stable idempotency identities; it also handles reversal paths.
- `financialReconciliation.ts` checks wallet/journal consistency and derives verified realized business revenue using transaction, approval and journal evidence.
- The inspected settlement approval policy explicitly prevents owner approval alone from creating wallet credit; immutable finality evidence is required for the supported Bitcoin settlement path.

**Gap to close before posting funding receipts:** define accounting treatment and journal account mapping for sponsorship consideration, equity proceeds, debt proceeds/liabilities, convertible instruments, restricted grants, repayments, refunds, clawbacks and matching funds. Do not assume the existing BTC-specific wallet settlement flow is a generic bank-transfer or fiat funding verifier. Confirm supported payment rails and independent receipt evidence first.

### 3.3 Emergency STOP and audit

- The shared execution-control row is initialized stopped and contains an epoch and reason.
- The execution-control module reads the singleton row and acquires database-backed leases; unavailable/invalid control data fails closed.
- Shared approval reservation checks STOP and the audit store records approval lifecycle events.
- Server routes include explicit execution guards and the financial truth backfill uses the shared execution lease.

**Gap to close before enabling any funding action:** trace every proposed route and asynchronous worker through STOP and lease enforcement, including queue admission, retries, webhook/provider callbacks, settlement, journal posting, spend, transfer, refund, repayment and clawback. Prove that releasing STOP never automatically replays blocked work.

## 4. Channel-specific domain gaps

### Sponsorships
Missing from inspected funding-specific source: durable sponsor/counterparty profile and provenance, offer and agreement version, deliverable/benefit schedule, acceptance evidence, pending/pledged/settled lifecycle, sponsor-specific reporting and dispute/withdrawal state. Reuse business/venture linkage, tasks, shared approvals, existing wallet/ledger and shared audit.

### Investments
Missing from inspected funding-specific source: investor/counterparty diligence record, typed equity/debt/convertible instrument, term/version history, valuation and cap-table impact, ownership rights, repayment/maturity/conversion schedule, covenants, governance/information rights, and lifecycle from prospect through close/repayment/conversion/exit. Investment receipts must not automatically be treated as operating revenue.

### Grants and awards
Missing from inspected funding-specific source: funder/program, eligibility assessment, application versions/submission evidence, conditional/formal award, restrictions and eligible budget categories, milestones/disbursement schedule, matching funds, reporting obligations, audit rights, clawback/repayment and closeout. Awarded amounts must not be represented as cash; restrictions must survive into spending controls and reporting.

## 5. Threat model and required mitigations

| Threat | Required mitigation / test |
|---|---|
| Fake sponsor, investor, funder or impersonated contact | Provenance and counterparty verification states; no automatic trust from email, logo, domain or inbound claim; record diligence evidence and reviewer. |
| Fake pledge, term sheet, award letter or payment screenshot | Evidence state taxonomy; distinguish asserted/submitted/independently verified/reconciled; never promote to settled without verified receipt and ledger reconciliation. |
| Stale or broadened approval | Bind owner, counterparty, venture, channel, immutable version, exact terms, amount/currency, obligations and expiry into scope hash; material edits require fresh approval. |
| Approval replay or concurrent acceptance | Atomic reservation/consumption, idempotency key, unique commitment identity and concurrency tests; no second commitment from retries. |
| Cross-owner access or IDOR | Derive owner from authenticated identity on every read/write; scope all database operations by owner; adversarial cross-owner tests. |
| Misclassification of equity/debt/grant as revenue or unrestricted cash | Explicit reviewed instrument/accounting classification; separate non-cash pipeline, liabilities, equity, restricted funds and settled cash; reconciliation assertions. |
| Grant-restricted funds spent outside permitted purpose | Persist restriction/budget/milestone constraints and enforce them server-side at allocation and transaction execution; negative tests for ineligible categories and overspend. |
| Investor rights or debt obligations silently accepted | Typed instrument fields, explicit legal/financial review state, exact owner approval and agreement version; no inferred valuation, ownership, return or repayment promise. |
| Sponsor deliverables/exclusivity or grant matching obligation accepted inadvertently | Explicit obligation checklist and exact-scope approval; separate approval for material amendments and cost-bearing deliverables. |
| Emergency STOP race, queue retry or webhook bypass | Shared STOP check and execution lease at every financial boundary; test STOP during in-flight operation, before queue claim, during retry and provider callback. |
| Duplicate receipt, refund, repayment or clawback | Existing idempotency and double-entry reversal controls with source-reference uniqueness; concurrency and replay tests. |
| Audit omission or tampering | Shared append-only hash-linked audit events in same transaction where possible; include blocked/failed attempts and verify chain integrity. |
| Demo/seed funding presented as genuine | Explicit fixture provenance and exclusion from all live totals, forecasts and available balances; test seeded $600 sponsorship remains non-funding. |

## 6. F1 decisions and implementation sequence

1. **Keep three distinct domain aggregates** (sponsorship, investment, grant/award) with typed lifecycle and evidence. They may share a common counterparty and venture reference, but must not share ambiguous status fields or accounting semantics.
2. **Use shared approval authority** with channel-specific action/scope validators. A sponsor becoming an investor is a new instrument and new approval, never an in-place conversion.
3. **Use existing task and audit infrastructure** for follow-up, milestones, deliverables, reporting and traceability.
4. **Use existing journal and wallet infrastructure only for actual, independently verified receipts and disbursements**, after payment-rail support and accounting treatment are confirmed.
5. **Do not introduce a new wallet, financial ledger, approval engine, task runner or audit log.**
6. **Do not implement production DB migrations, financial execution, external outreach, submissions, acceptance, signatures, deployment or paid services as part of F1.**

## 7. F1 exit status

- [x] Inspected repository base snapshot and identified relevant business, approval, task, wallet, journal, reconciliation, audit and STOP source paths.
- [x] Identified two approval representations requiring careful compatibility handling.
- [x] Identified funding-specific domain gaps for all three channels.
- [x] Recorded security threats and required adversarial acceptance tests.
- [ ] Independent review of this source map.
- [ ] Runtime behavior and current production database schema independently verified.
- [ ] Payment rails and fiat receipt evidence support confirmed.

**Conclusion:** F1 source-map drafting is complete for the inspected commit. It is not independent review, production verification, or implementation completion. Proceed to detailed F2 read-only domain/API design only after the source map is reviewed and the outstanding evidence gaps are resolved.

## 8. Follow-up read-only Neon schema inspection (2026-12-17)

A read-only catalog inspection was performed against the connected Neon project `jerry-core` (project ID `blue-cell-72011701`), database `neondb`, default branch `main` (branch ID `br-little-block-bhq1fcf0`). The Neon branch-description operation uses a read-only catalog transaction; no SQL writes, migrations, data updates, or branch changes were performed.

The inspected public schema contains the shared infrastructure referenced above, including `app_sql_migrations`, `jerry_security_approvals`, `jerry_security_approval_audit`, `jerry_security_audit`, `jerry_execution_control`, `jerry_execution_control_audit`, `ledger_transactions`, `journal_accounts`, `journal_entries`, `journal_lines`, `task_executions`, `wallet_journal_outbox`, `wallet_journal_outbox_reviews`, and `workspaces`.

No dedicated funding-domain tables for sponsors, sponsorship offers/agreements, investors/investment instruments, grants/awards/applications, restricted grant budgets, cap tables, or funding deliverables appeared in this catalog listing. This supports the source-map conclusion that a funding-specific persisted domain is not currently represented in this inspected schema. It does not establish that every environment or branch has identical schema, nor does it validate application runtime behavior or accounting policy.

**F1 schema-check status:** [x] Read-only inspection of the connected `jerry-core/main` catalog completed; [ ] independent reviewer confirmation that this is the intended production schema and that migration/runtime state is aligned. No schema mutation was performed.

## 9. Remaining F1 gates

- [ ] Independent review by a reviewer other than the author/implementer. Do not mark this passed based on owner approval or self-review.
- [ ] Confirm that the inspected Neon `jerry-core/main` branch is the authoritative production database target and reconcile its migration history with the exact application release/branch intended for funding work.
- [ ] Confirm supported inbound payment rails and independently verifiable receipt evidence from the actual application/provider integration. Repository keyword search did not provide sufficient evidence to declare any fiat provider supported; this remains unresolved, not proof that no provider exists.

**F2 remains gated.** No implementation or F2 design artifact is started by this follow-up. The next authorized activity is to close these F1 evidence gates; until then the funding roadmap remains documentation-only.


## 10. Read-only migration-ledger and payment-rail reconciliation (2026-12-17)

### 10.1 Migration ledger comparison

A read-only query was run against the connected Neon project `jerry-core` (project ID `blue-cell-72011701`), database `neondb`, default branch `main` (branch ID `br-little-block-bhq1fcf0`). The query selected the existing `public.app_sql_migrations` rows and did not create, update, or delete data.

- Live ledger entries: **25**, from `0000_foundational_schema.sql` through `0022_device_request_nonces.sql`.
- Repository migration inventory at the PR #79 base branch `fix/test-sql-migration-target-guard-20261217` / base commit `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a`: **28** files, matching the manifest inventory.
- Repository migrations not recorded in the live ledger: `0023_database_integrity_hardening.sql`, `0024_emergency_stop_audit_integrity.sql`, and `0025_execution_control_runtime_privileges.sql`.
- The 25 ledger names inspected are present in the repository inventory and manifest; no ledger-only migration filename was observed.
- Duplicate numeric prefixes `0012` and `0013` are explicitly grandfathered in the repository manifest and migration validator. The migration runner keys on the full filename, not numeric prefix alone; do not reorder or rename these migrations as a shortcut.

This is a filename/ledger reconciliation only. The repository's own ledger-inspector contract explicitly does not prove SQL effects, historical executed-byte checksums, schema equivalence, or production readiness. The connected Neon branch has not been independently established as the authoritative production target.

### 10.2 Pending migration prerequisite warning

The pending `0025_execution_control_runtime_privileges.sql` source requires pre-provisioned NOLOGIN roles `jerry_runtime` and `jerry_execution_control_owner` when the migration principal is not a PostgreSQL superuser, and requires specific role membership/ownership conditions. A read-only catalog query on the inspected Neon branch found neither role. The inspected connection role was `neondb_owner`, with `rolsuper=false`; this connection is not proof of the separately configured migration principal. Therefore migration 0025 is **not safe to assume executable** against this branch: confirm the exact `MIGRATION_DATABASE_URL` principal and complete the documented role prerequisite review before any migration attempt. No migration was attempted.

### 10.3 Payment-rail source evidence

The inspected application source contains an inbound settlement path specifically for **Bitcoin Mainnet (BTC)**: `server.ts` uses Blockstream transaction/status/tip endpoints; `src/lib/bitcoinSettlement.ts` validates transaction identity, receiving address and exact satoshi amount; settlement approval requires finality evidence and six confirmations. The source also documents Coinbase as a separate USD reference valuation source, not receipt verification.

The inspected `package.json` has no Stripe, Paystack, Flutterwave, bank-transfer or other fiat-payment SDK dependency. The inspected provider registry/adapters are AI model providers (Google, OpenAI, Anthropic and local), not payment processors. No fiat inbound webhook/payment-intent verification flow was found in the inspected server source. This supports **BTC Mainnet as the only inbound settlement rail evidenced in this inspected source snapshot**; it does not prove the production BTC path is currently enabled, configured, or operational, and it does not prove that no uninspected external integration exists.

**F1 technical evidence status:**
- [x] Read-only live migration-ledger filename comparison completed.
- [x] Pending repository migration filenames identified: 0023, 0024, 0025.
- [x] Source evidence found for BTC Mainnet settlement and no fiat payment integration in the inspected source snapshot.
- [ ] Confirm this Neon branch is the authoritative production database target and identify the exact migration principal.
- [ ] Resolve and independently verify the 0025 role prerequisites before considering that migration executable.
- [ ] Independently verify whether the BTC settlement path is configured and operational in the intended production environment.
- [ ] Independent reviewer sign-off remains outstanding.

**Safety disposition:** do not run pending migrations, provision roles, change grants, create payment integrations, or alter production configuration as part of this inspection. F2 remains gated pending the outstanding F1 evidence and independent review.
