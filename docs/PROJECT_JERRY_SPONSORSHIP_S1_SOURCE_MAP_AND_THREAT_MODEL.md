# Project Jerry Sponsorship Management — S1 Source Map & Threat Model

**Status:** Source inspection and design evidence only. No runtime changes.
**Inspected branch:** `fix/test-sql-migration-target-guard-20261217`
**Inspected HEAD:** `596bff2c586f552fb0c5b9f978c4eb39d96d0f7a`
**Roadmap requirement:** `docs/PROJECT_JERRY_SPONSORSHIP_MANAGEMENT_ROADMAP.md`
**Purpose:** Identify reusable Jerry systems and blockers before implementing sponsorship workflows. This document does not authorize sponsor outreach, commitments, financial transactions, database changes, deployment, or paid resources.

## 1. Executive result

Jerry has substantial reusable foundations for owner approval, durable task intake, BTC settlement verification, double-entry journal posting, financial reconciliation, and shared Emergency STOP. However, the inspected branch has **no sponsorship-specific domain record, API, lifecycle, or dashboard**. Sponsorship cannot safely be implemented as a UI-only feature or by reusing a generic task as the financial source of truth.

The recommended design is to add a sponsorship domain layer that references existing venture/business records, task IDs, approval IDs, wallet transaction IDs, journal entry IDs, and audit events. It must not introduce a second approval service, wallet, ledger, task runner, or audit chain.

**S1 disposition:** Source map complete; threat model recorded; implementation remains blocked on the explicit gaps below. No code or database schema was changed.

## 2. Existing system map

| Domain | Existing source | What exists | Sponsorship implication |
|---|---|---|---|
| Business / ventures | `src/components/BusinessLab.tsx`, `src/App.tsx`, `src/lib/types.ts` | Venture, income-stream, opportunity and sales-report records are held in the Jerry workspace state. BusinessLab adds ventures through client state callbacks and the generic workspace persistence path. | Reuse the business workspace as the venture reference, but do not treat these client-side planning records as a sponsor agreement or accounting authority. No sponsorship entity/lifecycle was found in the inspected `src/lib` or `src/db` inventories. |
| Owner approvals | `src/db/approvalStore.ts`, `src/components/SecurityApprovals.tsx`, `server.ts` | Shared high-impact approvals support `contract`, `financial_commitment`, `outgoing_payment`, `purchase`, `subscription` and other actions; financial approvals require a scoped positive USD amount, recipient and purpose. Scope is canonicalized and hashed; decisions expire after 15 minutes; reservation/consumption is owner-scoped and audited. | Reuse the shared high-impact approval store for offer acceptance/obligations and spending. Bind approval to sponsor, venture, offer/agreement version, amount/currency, obligations, payee and purpose. Existing generic workspace approvals for tasks/settlements are a separate model; do not create a third model. |
| Tasks / execution | `src/lib/taskCommandPolicy.ts`, `src/lib/taskApproval.ts`, `src/db/users.ts`, `server.ts` | Financial category or positive financial impact forces approval at task intake. `POST /api/jerry/tasks` creates the task and pending `autonomous_task` approval atomically in the idempotent workspace command. | Reuse task records for research, reminders, evidence collection and proposal preparation. Task approval is not approval to accept a contract or spend money; those need a separate transaction-specific high-impact approval. |
| Task adapter limits | `src/lib/taskAdapterRegistry.ts`, `server.ts` | The inspected execution route permits only the read-only `research` category. Financial, outreach, operations and engineering tasks are explicitly unsupported by the current execution endpoint. | Sponsor prospecting may be research-only when configured. No sponsor email, proposal sending, negotiation, acceptance or payment execution is authorized or supported by this adapter path. |
| Wallet / incoming settlement | `src/lib/settlementApproval.ts`, `src/lib/bitcoinSettlement.ts`, `server.ts`, `src/components/WalletDashboard.tsx` | Current wallet settlement route is Bitcoin Mainnet-specific. It checks the transaction hash, exact amount and configured receiving address, chain confirmation/finality (six confirmations), and creates a pending-approval transaction. Owner approval alone does not create credit; verified evidence is required. | The inspected wallet does not provide a generic fiat/bank sponsorship settlement adapter. Do not mark USD/fiat sponsorship as settled using a screenshot, invoice, email, pledge, manually entered amount, or unsupported transfer. |
| Double-entry ledger | `src/db/journal.ts`, `src/db/walletJournal.ts`, `src/db/walletJournalOutbox.ts` | Balanced journal posting, per-user idempotency, immutable posted entries, reversal entries, durable outbox processing and STOP-fenced posting exist. | Reuse the journal only after a supported settlement has been verified. Do not create a sponsorship balance or manually post an unverified receipt. |
| Financial truth | `src/db/financialReconciliation.ts`, `src/lib/realizedRevenuePolicy.ts` | Wallet/journal reconciliation and verified realized-revenue selection exist; BTC journal entries are the established settlement path. | Pending and pledged amounts must remain outside settled cash and realized revenue. Sponsorship revenue recognition needs a defined accounting policy; do not equate a pledge with income or cash. |
| Emergency STOP | `src/db/executionControl.ts`, `drizzle/0010_shared_execution_control.sql`, `drizzle/0024_emergency_stop_audit_integrity.sql`, `server.ts`, `src/db/walletJournalOutbox.ts` | Canonical PostgreSQL stop row has an epoch. Shared leases serialize protected work against STOP; guarded routes fail closed on stop/control read failure; outbox claim/post/finalize checks STOP; approval reservation checks the shared stop row. | Every future sponsor obligation/financial execution path must acquire/recheck the shared control at the mutation boundary and fence queued/retried work. UI-only STOP checks are insufficient. |
| Audit | `src/db/approvalStore.ts`, `drizzle/0012_shared_security_approvals.sql`, `drizzle/0024_emergency_stop_audit_integrity.sql` | High-impact approval events are hash-linked in `jerry_security_approval_audit`. Emergency STOP transition audit has a DB trigger and UPDATE/DELETE/TRUNCATE rejection. | Sponsor lifecycle, evidence, decisions, obligation acceptance, settlement and spend events need correlation to existing approval/transaction/task IDs. See the append-only enforcement gap below. |

## 3. Evidence from inspected implementation

### 3.1 Business records are not accounting authority

- `BusinessLab.tsx` computes portfolio totals from `BusinessVenture.monthlyRevenueUsd` and `monthlyExpensesUsd` values supplied through workspace state.
- Its venture creation form currently defaults monthly revenue to 1,200 and expenses to 250, and creates a venture with an initial customer count and generated planning summaries. These are form defaults/planning inputs, not independent proof of trading or sponsorship.
- `src/lib/types.ts` explicitly documents `IncomeStream.monthlyRevenueUsd` as a planning estimate, not evidence of collected or settled revenue.
- The generic App state commit path persists workspace records, but no dedicated sponsorship record or server-owned sponsorship lifecycle was found.

**Requirement:** Sponsorship amounts must never be added to venture revenue or wallet cash merely because a BusinessLab field or task contains a number.

### 3.2 Approval primitives are reusable but need a sponsorship scope contract

- `createSharedApproval` validates financial action scopes and records `approval.created` in the same PostgreSQL transaction.
- `decideSharedApproval` records approved/rejected decisions with the actor UID.
- `reserveSharedApproval` checks that the canonical shared STOP row exists and is not stopped, then requires an approved, unconsumed, unexpired approval with the expected action and scope hash.
- `finalizeSharedApprovalReservation` consumes the reserved approval and writes an audit event.
- Existing `financial_commitment` and `contract` action types can represent approval classes for sponsorship acceptance; `outgoing_payment` can represent spending. The exact sponsorship scope schema and lifecycle binding are not implemented.

**Requirement:** Approval to accept an offer must not authorize spending its proceeds. A changed agreement version or changed transaction details must require a fresh approval.

### 3.3 Wallet and ledger are narrower than sponsorship needs

- The income recording endpoint only accepts BTC on Bitcoin Mainnet, requires a valid transaction hash and a configured Jerry BTC receiving address, and verifies exact outputs and chain finality before creating a pending-approval transaction.
- The settlement approval helper keeps the transaction pending unless finality evidence is complete.
- Journal posting is idempotent and reversal-aware; the wallet outbox checks STOP before claim and before posting/finalization.
- The journal tables and helpers are user-scoped. The inspected audit/source report also identifies missing venture IDs on ledger/journal postings and no established venture-separated books.

**Requirement:** Do not add fiat sponsorship settlement as a fake BTC transaction or a manual journal adjustment. A genuine fiat payment path would need a separately reviewed provider/bank integration, authenticated settlement evidence, reconciliation, accounting treatment and owner approval controls.

### 3.4 STOP is a shared server-side control, not merely a UI flag

- The canonical `jerry_execution_control` row starts stopped, carries an epoch and is guarded by a shared lease.
- The STOP audit trigger records transitions atomically and makes that specific audit table append-only.
- The wallet journal outbox checks STOP around its claim/post/finalize operations.
- High-impact approval reservation checks STOP; task intake and financial command routes use the execution guard.

**Requirement:** Sponsorship acceptance and spending must be blocked at every server-side execution/mutation boundary. On STOP, queued work remains blocked; resuming STOP must not automatically replay or authorize any action.

## 4. Material gaps and branch-integration risks

1. **No sponsorship domain model or API:** No sponsor, offer, agreement, pledge, deliverable, sponsorship evidence or sponsorship dashboard record was found in the inspected source inventories.
2. **No fiat settlement capability established:** Existing settlement and wallet posting path is BTC Mainnet-specific. USD-denominated shared approvals do not constitute a bank/payment settlement integration.
3. **No venture-level accounting linkage:** Current journal identity is user-scoped; a venture ID is not present in journal posting inputs. Sponsorship attribution to a venture cannot be assumed.
4. **Two existing approval surfaces:** The shared high-impact approval store and the workspace `ApprovalRequest` flow serve different use cases. Sponsorship must select and bind to the existing shared high-impact authority for contractual/financial commitments; task approvals remain task execution approvals.
5. **Currency coverage and general approval-audit immutability are not proven on this branch:** The shared approval record exposes an optional `amountUsd` and financial validation requires a positive USD amount, recipient and purpose; there is no general currency/FX binding for sponsorship approval amounts. Do not silently convert or treat a non-USD amount as USD.  Migration `0012_shared_security_approvals.sql` creates the hash-linked approval audit table, but unlike migration `0024_emergency_stop_audit_integrity.sql`, the inspected migration does not itself install UPDATE/DELETE/TRUNCATE rejection or restricted owner/runtime grants for `jerry_security_approval_audit`. Hash chaining detects some changes but is not the same as database-enforced append-only storage. A separate audit-hardening PR stack exists outside this inspected branch ancestry; reconcile it deliberately before relying on its controls.
6. **Task execution is deliberately restricted:** Research is the only currently supported task adapter category. Outreach and financial execution remain unsupported and must stay so until separate adapters receive security review and owner-approved scope.
7. **Demo/planning data can mislead:** BusinessLab inputs and existing demo fixtures must be visibly classified and excluded from settled sponsorship totals and realized revenue.

## 5. Threat model and required controls

| Threat | Failure mode | Required mitigation / test |
|---|---|---|
| Sponsor impersonation or fake organization | Jerry records a fraudulent entity or sends sensitive information to an impostor. | Verify legal/organization identity and contact provenance; keep verification evidence and reviewer disposition; use approved-contact policy for external sharing. Test spoofed domains, lookalike names and changed payout instructions. |
| Fabricated or misleading offer | Draft, verbal indication or model-generated text is shown as a genuine offer. | Store provenance and evidence state; pending is not pledged. Require a written offer/agreement and owner review before acceptance. Test missing/unsigned/altered terms. |
| Pledge presented as cash | Forecast or pledge increases wallet balance, cash, realized revenue or spendable funds. | Separate pending/pledged/settled projections; only reconciled receipt enters the settled category. Test all totals and revenue APIs against un-settled fixtures. |
| Fake payment evidence | Screenshot, invoice, email, reference number or sender claim is treated as receipt. | Verify through an independently supported payment source and reconcile to authoritative account/ledger. No fiat settlement until a supported integration exists. |
| Agreement changes after approval | New amount, deliverables, exclusivity, date or liability is accepted under stale approval. | Hash exact canonical agreement version and obligation scope; invalidate approval on any material change; test concurrent edit/approve race. |
| Approval replay or scope substitution | One approval is reused for another sponsor, amount, payee, agreement or spend. | Bind action, sponsor ID, venture ID, offer/agreement version, amount/currency, payee/purpose and expiry into the existing scope hash; reserve/consume atomically; test replay, stale and mismatched scope. |
| Double counting or duplicate payment | Retries create duplicate sponsorship credits or duplicate spend. | Reuse idempotency keys and existing journal unique posting identity; test same-key replay, changed-payload key reuse and concurrent duplicate provider callbacks. |
| Cross-venture attribution | One venture's sponsorship or obligation is reported against another venture. | Include a verified venture reference in the sponsorship record and reconcile it with the accounting model; until venture-level accounting exists, do not claim segregated venture books. Test forged venture IDs. |
| STOP race / background replay | A queued job, retry or callback spends after STOP or resumes automatically. | Enforce shared STOP epoch/lease at dequeue and immediately before every side effect; blocked jobs require fresh admission and approvals after resume. Test STOP during queue claim, provider response, journal post and retry. |
| Audit deletion or tampering | Approval or financial history can be altered without reliable detection. | Reconcile append-only audit hardening on the actual base branch; DB-level mutation denial, role separation, hash verification and audit correlation tests. Test UPDATE/DELETE/TRUNCATE and concurrent audit writes. |
| Seed/demo contamination | The seeded $600 example or synthetic business metrics are mistaken for a real sponsorship. | Label demo data at source and exclude it from live financial totals and approval queues. Require sponsor identity, written terms, verified settlement and fresh owner approval for any real action. |

## 6. Recommended implementation boundaries

1. **S2 — Read-only register:** introduce only a sponsor/offer record and status projection, linked to an existing venture and evidence references. Do not create wallet balances or settlement entries. Mark all fixtures DEMO and exclude them from financial totals.
2. **S3 — Offer acceptance:** route the acceptance decision through the existing shared `contract` or `financial_commitment` approval, bound to the exact offer/agreement version and obligations. Do not let the task approval substitute for this.
3. **S4 — Receipt verification:** first define supported payment rails. For the current BTC-only wallet, use its existing verified settlement path only if the sponsor actually pays the exact configured receiving address and all current controls pass. For fiat, remain pending until a separate provider/bank integration is implemented and independently tested.
4. **S5 — Spending:** use existing `outgoing_payment` approval and transaction-specific scope; integrate only with a supported payment rail. Check STOP at every execution boundary and retain idempotent journal/reversal behavior.
5. **S6 — Audit/release:** ensure sponsorship events correlate to existing approval, task, transaction, journal and audit IDs; verify append-only controls and all adversarial cases before release.

## 7. S1 acceptance record

- [x] Inspected the current PR #78 branch source and exact HEAD listed above.
- [x] Mapped business, approval, task, wallet, journal, reconciliation, audit and Emergency STOP source paths.
- [x] Identified the unsupported financial/outreach task categories and BTC-only settlement limitation.
- [x] Recorded threat scenarios and test expectations.
- [x] Confirmed no sponsorship-specific schema/API was present in the inspected `src/lib` and `src/db` file inventories.
- [ ] Runtime implementation, automated tests, DB integration, deployment and independent review — **not part of S1 and not performed**.

**Conclusion:** S1 source mapping is complete. Jerry has reusable controls, but sponsorship management is not implemented. Proceed to S2 only as a read-only, evidence-labelled register, while preserving the explicit blockers for fiat settlement, venture-level accounting, and database-enforced approval-audit immutability.
