# Jerry Sponsorship Management — Business & Financial Roadmap Addendum

**Status:** Owner-approved product requirement; roadmap/design scope only until implementation is separately verified.
**Target:** Integrate sponsorship management into Jerry's existing business, task, approval, wallet, accounting, and audit systems.
**Architecture rule:** Extend the existing systems. Do not create a parallel approval engine, wallet, ledger, task runner, or audit log.

## 1. Product outcome

Jerry should be able to research legitimate sponsorship prospects, prepare evidence-based proposals, track genuine inbound offers, verify sponsor identity and payment evidence, and report sponsorship activity to the owner. External outreach, accepting terms, making commitments, and spending funds remain subject to the applicable owner-approval gates.

A sponsorship record is not proof of an offer, agreement, receivable, or cash. Jerry must never fabricate a sponsor, offer, commitment, payment, or funding result.

## 2. Mandatory financial presentation

The sponsorship dashboard and all related reports must display these amounts separately:

1. **Pending:** An inquiry, lead, or offer under review. It is not a commitment and is not cash.
2. **Pledged:** A documented commitment or signed agreement that has passed the required verification and owner-acceptance gate, but whose funds have not settled. It is not available cash.
3. **Settled:** Funds independently verified as received and reconciled to the appropriate existing wallet/accounting records. Only this category may be counted as received sponsorship funds.

Never combine these categories into one available balance or label pending/pledged amounts as revenue or cash. Show counts and amounts separately, with currency, timestamps, source evidence, and status history. If an offer is withdrawn, rejected, disputed, refunded, reversed, or otherwise changes status, preserve its history and update the relevant view without erasing the audit trail.

## 3. Owner approval and execution boundaries

- Owner approval is required before Jerry accepts any sponsorship offer, signs or accepts terms, creates a binding obligation, promises deliverables, grants exclusivity, incurs costs, or otherwise commits the owner or a venture.
- Approval must be specific to the sponsor, offer/agreement version, amount/currency, obligations, dates, deliverables, restrictions, and relevant venture. A material change invalidates the prior approval and requires a fresh decision.
- Owner approval is separately required before any sponsorship funds are spent, transferred, allocated, refunded, or otherwise moved. The spend approval must identify the payee, purpose, amount/currency, source funds, and transaction details.
- An approval to accept an offer is not approval to spend its proceeds. A settled payment is not spending authorization.
- No agent, task, integration, retry, or self-upgrade may create, broaden, reuse, or bypass an approval.
- External sponsor communications that could make a promise or commitment must pass the existing communication/approval policy. Research and drafting may be performed without representing that an offer was sent or accepted.

## 4. Evidence and settlement requirements

- Keep sponsor identity, organization, contact provenance, due-diligence notes, offer documents, agreement versions, payment references, and verification evidence linked to the sponsorship record.
- Distinguish unverified claims, submitted evidence, independently checked evidence, and reconciled settlement.
- A pledge requires documented terms and the required owner acceptance. A verbal indication or draft proposal is not a pledge.
- Mark funds **settled** only after actual receipt is independently verified through the existing supported payment/wallet evidence and reconciled against the existing ledger. A screenshot, promise, invoice, email, seeded task, or sponsor assertion alone is not settlement proof.
- Reuse existing wallet settlement validation, double-entry journal, idempotency, reconciliation, and reversal mechanisms. Do not add a parallel sponsorship balance or treat a UI-only value as money.
- Preserve currency and valuation provenance. Do not invent exchange rates or USD values when the authoritative valuation source is absent.

## 5. Audit and Emergency STOP

- Every sponsor lifecycle transition, evidence decision, owner approval/denial/revocation, agreement change, attempted commitment, settlement verification, journal posting/reversal, and spend/transfer attempt must create an auditable record in Jerry's existing append-only security/financial audit architecture.
- Records should identify the authenticated owner or actor, action, timestamp, sponsorship/offer/agreement IDs, approval ID where applicable, amount/currency, before/after state, evidence references, idempotency key, and outcome. Never log secrets or sensitive payment credentials.
- Audit events must be durable and correlated with the existing task and wallet transaction records. Failed and blocked attempts must also be recorded.
- Emergency STOP must be checked server-side at every financial execution boundary, including queued jobs, retries, provider callbacks, wallet posting, transfers, and spending. When STOP is active, no financial execution may proceed. Research, read-only review, and safe cancellation/revocation may remain available where existing policy permits.
- Releasing Emergency STOP must not automatically replay or authorize blocked financial actions; each action must be re-evaluated and require its own valid approval.

## 6. Reuse map — no duplicate engines

| Sponsorship capability | Existing Jerry subsystem to extend |
|---|---|
| Prospecting, offers, agreements, deliverables | Business/venture records, CRM and existing task/goal planner |
| Review, accept/reject, spend authorization | Existing owner approval and high-impact decision workflow |
| Pending/pledged/settled source-of-truth | Existing business records plus wallet/transaction and double-entry ledger; no shadow balance |
| Receipt verification and reconciliation | Existing wallet evidence validators, settlement workflow, journal and reconciliation |
| Execution, reminders, evidence collection | Existing task runner, idempotency and retry controls |
| Audit and incident review | Existing append-only security/financial audit trail and audit viewer |
| Global stop | Existing Emergency STOP / execution-control record |

Before implementation, map the exact current routes, schemas, UI surfaces, and tests for these subsystems. If a required capability is absent, document the gap and extend the shared subsystem rather than introducing a second engine.

## 7. Delivery sequence and acceptance criteria

### S1 — Source mapping and threat model
- Map sponsor/venture, CRM, task, approval, wallet, ledger, audit, and Emergency STOP source paths.
- Document trust boundaries, sponsor impersonation/fraud cases, replay/race conditions, agreement versioning, and settlement/reversal paths.
- Identify any existing demo/seed sponsorship records and ensure they cannot be mistaken for real offers or funding.

**Exit evidence:** Reviewed source map, lifecycle/state model, threat model, and traceable acceptance-test plan.

### S2 — Read-only sponsorship register and dashboard
- Add sponsor and offer records linked to existing venture/business and task identifiers.
- Display pending, pledged, and settled separately with clear definitions and evidence/provenance.
- Clearly label seed/demo fixtures; exclude them from live financial totals.
- No external outreach, acceptance, payment, or spending execution in this stage.

**Acceptance:** Tests prove that pending and pledged values never enter settled/available balances, demo fixtures never appear as verified funding, and status changes preserve history.

### S3 — Approval-gated offer acceptance
- Route acceptance and obligation creation through the existing owner approval system.
- Bind approval to exact offer/agreement version, obligations, amount/currency, venture, and expiry.
- Require fresh approval after any material change; reject stale, replayed, cross-owner, or mismatched approvals.

**Acceptance:** Positive and adversarial tests prove no obligation is created without the matching owner approval; approval consumption is atomic and auditable.

### S4 — Verified settlement and ledger integration
- Reuse existing wallet/payment evidence validators and settlement/reconciliation logic.
- Promote pledged amounts to settled only after actual receipt is independently verified and reconciled.
- Ensure idempotent journal posting and safe reversal/reorg/refund handling.

**Acceptance:** Tests cover forged/missing evidence, wrong amount/currency/destination, duplicate settlement, replay, partial/late payment, reversal, and unchanged balances on failure.

### S5 — Approval-gated spending and Emergency STOP
- Route every sponsorship-funded spend/transfer through the existing transaction-specific owner approval path.
- Enforce STOP at server-side execution boundaries and on queued/retried work.
- Record successful, denied, failed, and STOP-blocked attempts in the audit trail.

**Acceptance:** No spend executes without a valid matching approval; STOP blocks all financial execution; unblocking STOP does not auto-run blocked work; duplicate requests cannot double-spend.

### S6 — End-to-end verification and release
- Run unit, integration, adversarial authorization, concurrency, idempotency, accounting-invariant, audit-integrity, and Emergency STOP tests.
- Verify UI totals against authoritative ledger records and evidence.
- Obtain independent review and normal release evidence before any deployment.

**Acceptance:** Every lifecycle and money movement is traceable from source evidence through task, approval, wallet/ledger, and audit record. No production financial execution is part of roadmap verification.

## 8. Explicit non-goals and safety notes

- This addendum does not authorize contacting any sponsor, sending proposals, accepting offers, signing agreements, incurring obligations, receiving or moving funds, or spending money.
- It does not validate the previously seeded $600 sponsorship task. That remains demonstration data unless separately substantiated with real sponsor identity, written terms, independent payment evidence, and the required owner approvals.
- No sponsor, offer, pledge, settlement, revenue, or approval may be represented as real without its corresponding evidence.
- No production database changes, deployment, paid resources, or changes to live credentials are included in this roadmap item.

## 9. Definition of done

This roadmap item is complete only when the implementation is connected to Jerry's existing shared systems, all acceptance and adversarial tests pass, independent review is recorded, the dashboard reconciles to authoritative records, and release evidence is available. Until then, report it as **owner-approved roadmap requirement — not implemented/verified**.
