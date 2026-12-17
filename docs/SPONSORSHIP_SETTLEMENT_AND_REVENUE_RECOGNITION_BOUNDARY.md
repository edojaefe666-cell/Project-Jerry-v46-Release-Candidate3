# Sponsorship Settlement and Revenue-Recognition Boundary

**Stage:** S4.69  
**Status:** Design and implementation gate; no settlement adapter is authorized or implemented by this document.  
**Depends on:** S4.68 atomic pending-to-pledged service and S4.67 database transition boundary.

## 1. Purpose

Define the boundary between an owner-approved sponsorship commitment and money that Jerry can independently prove has settled. A sponsorship submission may be pending or pledged without any cash having arrived. A pledge is not a payment, wallet credit, journal posting, settled balance, realized revenue, or permission to spend.

This contract deliberately does not introduce a sponsorship wallet, a second ledger, a new approval engine, or a new audit chain. Future work must reuse the existing shared approval, Emergency STOP, double-entry journal, wallet outbox, and hash-linked audit infrastructure.

## 2. Required separate states

The sponsorship domain must keep these concepts distinct in API responses, reports, and UI:

| State | Meaning | Cash / revenue treatment |
| --- | --- | --- |
| `pending` | Offer or proposed terms recorded with owner-bound evidence | Not cash; not revenue |
| `pledged` | Exact incoming commitment bound to a fresh, owner-approved `financial_commitment` approval | Not cash; not revenue |
| `settlement_submitted` | A settlement claim or payment reference has been submitted but not independently verified | Not cash; not revenue |
| `settled` | A supported settlement rail independently confirms receipt and finality, with exact sponsorship linkage and balanced journal evidence | May be eligible for accounting classification; not automatically revenue |
| `reversed` / `disputed` | Previously recorded settlement is reversed, reorganized, charged back, recalled, or under dispute | Excluded from available settled balance and revenue until resolved |

No client-supplied status, timestamp, transaction reference, screenshot, receipt, bank notification, or sponsor assertion may set `settled`. A transition to `settled` must be server-authoritative and idempotent.

## 3. Settlement rail readiness

No fiat/bank settlement adapter is currently established for sponsorship submissions. The existing Bitcoin evidence and finality path is Bitcoin Mainnet-specific and cannot be treated as a generic fiat or sponsorship adapter. It must not be reused by simply relabelling an incoming transfer.

Before a rail can be enabled, its implementation must document and test:

- The supported asset/currency, network or institution, account ownership, and receiving destination.
- An authoritative source for independently retrieving the payment, not merely client-uploaded proof.
- Exact amount, currency, beneficiary, sender/counterparty where available, transaction identity, and sponsorship/submission correlation.
- Finality rules, settlement window, duplicate detection, reorg/recall/chargeback behavior, and reconciliation procedure.
- Evidence freshness, provider authentication, signature or API verification, timeouts, retry policy, and provider outage behavior.
- A stable idempotency identity that prevents one incoming payment from settling multiple sponsorships or one sponsorship from being settled twice.
- How partial payments, overpayments, split payments, refunds, and currency conversion are handled. Unsupported cases remain unrecognized and require review.

Until these conditions are met for a particular rail, submissions stay `pledged` (or settlement claims stay `settlement_submitted`). No simulated provider, manually asserted confirmation, or testnet evidence may be presented as real settled money.

## 4. Atomic settlement-to-journal contract

A future settlement service must perform all durable state changes in one database transaction, using the existing shared infrastructure:

1. Verify the authenticated owner and exact sponsorship/submission.
2. Retrieve settlement evidence from the supported authoritative rail before opening the transaction; validate provider identity, finality, amount, currency and destination.
3. Begin one transaction and acquire the canonical shared Emergency STOP lease on that same PoolClient.
4. Lock and revalidate the pledge, immutable terms, owner, settlement identity, currency, amount, and provider evidence.
5. Verify any required owner approval using the existing approval store and transaction-scoped consumption primitive. No new approval system.
6. Create or replay the existing double-entry journal posting using a deterministic source identity/idempotency key. The posting must balance per asset and use the actual asset's atomic units.
7. Persist a sponsorship-to-journal correlation that is queryable and unique. Do not rely on free-text descriptions. The current journal schema has no sponsorship/venture foreign key; a migration or explicit immutable source-reference table is required before sponsorship settlement can be reconciled safely.
8. Append the existing hash-linked security audit event in the same transaction.
9. Mark the sponsorship settlement as settled only after all preceding checks and journal posting succeed, then commit.
10. On any error, roll back settlement state, journal mutation, approval consumption, and audit additions together. A replay with the same immutable provider identity and exact payload returns the original result; a changed payload returns conflict.

The transaction must not hold the shared STOP lease while making network calls to the settlement provider. Evidence is fetched first and revalidated against durable records inside the transaction. STOP engaged or missing must fail closed. Releasing STOP must not automatically replay queued financial work.

## 5. Revenue is a separate accounting decision

A settled payment is not automatically business revenue. Sponsorship may be restricted funding, a grant, a refundable advance, a conditional contribution, or consideration for deliverables. The accounting classification must be decided from the actual approved terms and applicable accounting policy, not inferred from the word “sponsorship”.

The existing realized-revenue policy is currently specific to verified Bitcoin Mainnet business-revenue transactions, owner approval, fresh BTC/USD valuation, six-confirmation finality, and matching journal evidence. It does not establish a fiat/bank sponsorship revenue policy. Do not broaden or bypass that policy as a shortcut.

A future recognition rule must specify:
- Which sponsorship categories qualify as revenue versus deferred income, liability, restricted funds, or other treatment.
- Recognition trigger and date (which may differ from cash receipt).
- Currency and FX source, rate timestamp, precision and realized/unrealized treatment.
- Treatment of restricted purposes, milestones, refunds, reversals, fees and chargebacks.
- Journal accounts and balanced entries approved by the owner/accounting policy.
- Reconciliation and immutable audit evidence for every classification and correction.

Pending and pledged values must never be added to settled cash, wallet balance, realized revenue, or available spending capacity. A settled amount must not be counted twice across wallet, journal, sponsorship, and P&L views.

## 6. Runtime and safety controls

- Reuse the canonical `jerry_execution_control` lease and fail closed if missing or stopped.
- Use owner-scoped rows and exact immutable provider/source bindings.
- Keep runtime permissions least-privilege; never grant broad UPDATE to sponsorship tables to enable settlement.
- Use a narrowly scoped database transition function for any restricted lifecycle update, following the S4.67 pattern.
- Use the existing `consumeSharedApprovalInTransaction` only when the specific settlement action requires owner authorization; bind the exact action, source, amount, asset/currency, destination, fees, terms and scope.
- Use the existing `appendSharedSecurityAuditInTransaction` and approval audit chain; no duplicate audit tables.
- Preserve immutable journal entries; corrections use existing reversal entries, not edits.
- STOP blocks settlement mutation, journal posting and all financial side effects.
- No outbound sponsor contact, contract issuance, outgoing payment, spending, or acceptance of new obligations is implied by this settlement design.

## 7. Acceptance tests required before implementation is called ready

- Pending and pledged are excluded from settled cash and realized revenue.
- A settlement claim without provider verification remains unrecognized.
- Wrong owner, amount, currency, receiving destination, submission, provider, transaction identity or evidence is rejected.
- Duplicate provider identity cannot settle two submissions.
- Exact retry is idempotent; changed retry conflicts.
- Partial, split, excess, recalled, disputed and reversed payments follow explicit policies.
- Missing/engaged STOP and a concurrent STOP race fail closed and preserve atomicity.
- Journal posting is balanced, tenant-scoped, idempotent, linked to the exact sponsorship and reversible without mutating original entries.
- Approval consumption, settlement row, journal posting and both audit effects roll back together on injected failure.
- Runtime direct updates and unauthorized database-function execution are denied.
- No settlement event is recognized as revenue without the separately approved accounting classification.
- No test touches production databases, live funds, sponsor accounts, paid services, phone data or protected backups.

## 8. Current disposition

**Settlement adapter: not implemented. Fiat/bank support: not verified. Sponsorship settlement: not enabled. Sponsorship revenue recognition: not enabled.**

S4.69 is complete only as a design boundary. Implementation must wait for an identified supported settlement rail and a reviewed accounting classification. The existing wallet and journal remain authoritative; this document does not authorize a live financial action.
