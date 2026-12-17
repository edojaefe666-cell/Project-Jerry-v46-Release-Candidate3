# Jerry Funding Management — Sponsorships, Investments & Grants Roadmap Addendum

**Status:** Owner-approved funding-management product direction; roadmap/design scope only until each delivery stage is separately implemented and verified.
**Target:** Support three distinct funding channels—Sponsorships, Investments, and Grants/business funding awards—through Jerry's existing business, task, approval, wallet, accounting, and audit systems.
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


## 10. Three-channel funding model

Jerry must expose three independent funding channels in the business/financial roadmap and reporting experience:

1. **Sponsorships** — commercial or mission-aligned support exchanged for explicitly agreed recognition, promotion, access, or other deliverables. Sponsorship does not automatically grant ownership, profit participation, or repayment rights. Any additional financial or ownership instrument must be separately documented and approved.
2. **Investments** — capital provided under a separately identified legal/financial instrument. Each investment must be classified before acceptance as equity, debt, convertible, or another reviewed instrument. Equity may create ownership and investor rights; debt creates repayment obligations; convertible instruments may create future conversion rights. Never infer or promise a valuation, return, ownership percentage, repayment schedule, governance right, or exit.
3. **Grants and business funding awards** — non-equity funding awarded under published or documented eligibility, purpose, budget, milestone, reporting, and use restrictions. A grant is not automatically unrestricted cash or revenue. Record clawback, repayment, matching-fund, co-financing, and reporting conditions where applicable.

These are separate commercial/legal categories, not three new financial engines. One organization may appear in more than one channel only when each relationship has its own record, agreement/instrument, approval, evidence, accounting treatment, and audit trail. A sponsor becoming an investor requires a separate investment instrument and a fresh approval; a sponsorship agreement must never silently convert into equity, debt, or grant funding.

## 11. Channel-specific lifecycle and financial truth

Keep each channel's lifecycle distinct while using the existing authoritative wallet, ledger, and audit sources for money:

### Sponsorship lifecycle
- Pending inquiry/offer → documented and owner-approved pledge/accepted agreement → independently verified and reconciled settlement.
- Keep pending, pledged, and settled amounts separate, as defined in sections 2–4. Pledged is not cash; only reconciled settled funds count as received funds.

### Investment lifecycle
- Prospect → initial discussion → due diligence → instrument and terms under review → owner-approved acceptance/execution → funds received and reconciled → ongoing obligations/reporting → closed, repaid, converted, or exited as applicable.
- Display proposed, under-review, approved/committed, received/settled, and returned/repaid/converted amounts separately. An expression of interest, term sheet, unsigned draft, or verbal promise is not received capital.
- Record instrument type, counterparty identity, source and provenance, amount/currency, valuation basis where relevant, cap table/ownership impact where applicable, repayment/conversion terms, covenants, governance/information rights, maturity, fees, and reporting obligations.
- Classify equity proceeds, debt proceeds/liabilities, and convertible instruments according to reviewed accounting treatment. Investment receipts must not automatically be represented as operating revenue or unrestricted wallet funds.

### Grant and award lifecycle
- Opportunity → eligibility screening → application draft → owner-approved submission → award/conditional award → owner-approved acceptance → milestone and restricted-budget tracking → verified receipts and reconciled ledger entries → expenditure evidence/reporting → closeout or repayment/clawback resolution.
- Display applied/requested, conditionally awarded, formally awarded/committed, received/settled, restricted/unspent, eligible spent, and returned/clawback amounts as distinct states where applicable. A grant award is not cash until funds are actually received and reconciled.
- Track funder, program, eligibility basis, application and award versions, permitted purpose, budget categories, milestones, matching-fund requirements, disbursement schedule, reporting deadlines, audit rights, restrictions, and clawback/repayment conditions.
- Prevent grant-restricted funds from being treated as generally available funds. Use existing ledger dimensions, accounts, and controls; do not create a parallel grant wallet or shadow balance.

Across all channels, every amount must retain currency, source, timestamp, evidence status, and lifecycle history. Pending, proposed, applied, awarded, committed, or pledged values must never be included in settled cash or available balance. Receipts become settled only after independently verified receipt and reconciliation through the existing supported wallet/payment and double-entry ledger controls. Refunds, reversals, repayment, conversion, clawback, and write-off must be separately represented and auditable.

## 12. Shared approval, due-diligence, and execution controls

- Owner approval is required before submitting an application or proposal where it creates a representation, accepting an award or investment/sponsorship offer, signing or accepting any instrument, making warranties or representations, granting rights, accepting restrictions, committing matching funds, creating repayment or reporting obligations, or otherwise binding Jerry/the owner/venture.
- Approval must bind to the exact counterparty, channel, instrument/agreement/application version, amount/currency, valuation and ownership terms where relevant, permitted use, obligations, milestones, dates, and venture. Material changes require a new approval.
- Separate transaction-specific owner approval is required before spending, transferring, allocating, refunding, repaying, or otherwise moving funds. Approval to accept funding is not approval to spend it.
- Apply counterparty verification, beneficial ownership/source-of-funds checks where appropriate, sanctions/fraud screening where legally required, conflicts-of-interest review, and evidence provenance. Record the scope and outcome; do not claim a check occurred when it did not.
- Legal, tax, and accounting classification must be explicitly reviewed where required before binding commitments. Jerry may prepare analysis and drafts but must not fabricate professional clearance, signatures, owner decisions, or independent review.
- External communications, applications, negotiations, and submissions that could bind or represent the owner must follow the existing communication and approval policy. Research and draft preparation are not proof of submission or acceptance.
- Emergency STOP, server-side approval validation, idempotency, retry fencing, owner/tenant isolation, and append-only audit requirements in sections 3–5 apply to all three channels. STOP blocks financial execution and does not authorize automatic replay when released.

## 13. Unified architecture reuse map

| Funding capability | Existing Jerry subsystem to extend |
|---|---|
| Prospects, counterparties, ventures, channel records, applications, agreements and deliverables | Existing BusinessLab/business and venture records, CRM/business workflows, and task/goal planner |
| Channel lifecycle, reminders, evidence collection and reporting tasks | Existing task planner/runner, task lifecycle, idempotency and retry controls |
| Owner review, acceptance, legal/financial obligation approval and spend approval | Existing owner approval workflow, approval IDs, reauthentication and high-impact decision boundaries |
| Receipts, available funds, restricted balances, repayments and reversals | Existing wallet, payment evidence validation, double-entry journal, settlement/reconciliation and accounting classification |
| Ownership/instrument and grant restriction reporting | Existing business records and accounting/reporting dimensions; extend only where source mapping proves a gap |
| Lifecycle evidence, decisions, approvals, disbursements and financial actions | Existing append-only security/financial audit trail and audit viewer |
| Global financial execution block | Existing Emergency STOP / shared execution-control record |

Do not create separate sponsor, investor, or grant wallets; separate approval engines; duplicate task runners; independent audit logs; or UI-maintained financial balances. The three channels may have distinct domain records and lifecycle rules, but must converge on shared approval, task, ledger, audit, and execution-control infrastructure. Before implementation, map actual source paths and prove each required control exists; document gaps and extend the shared subsystem rather than assuming capability.

## 14. Staged delivery and acceptance criteria for all channels

### F1 — Source mapping and classification design
- Map current business/venture, task, approval, wallet, journal, audit, Emergency STOP, and existing funding-related UI/data paths.
- Produce channel-specific lifecycle/state models, accounting classification rules, threat model, counterparty evidence requirements, and a field-level source-of-truth map.
- Inventory seeded/demo data and exclude it from all real funding totals.

**Exit evidence:** Reviewed source map, channel schemas/domain model proposal, threat model, accounting classification matrix, and traceable acceptance tests.

### F2 — Read-only unified funding register
- Present separate Sponsorships, Investments, and Grants views/filters, with a unified overview that never collapses unlike funding categories into one total.
- Display channel-specific lifecycle stages, amounts, currency, restrictions/obligations, evidence provenance, and timestamps.
- Label demo fixtures and exclude them from live totals. No external outreach, application submission, offer acceptance, or financial execution.

**Acceptance:** Tests prove cross-channel separation, no demo-data contamination, no pending/pledged/awarded-to-cash promotion, and complete status history.

### F3 — Approval-gated commitments and obligations
- Route sponsorship acceptance, investment instrument execution, and grant application/award acceptance through the existing owner approval system.
- Bind approvals to immutable versions and all material terms; require fresh approval for changed terms.
- Reject stale, replayed, mismatched, cross-owner, or unauthorized approvals.

**Acceptance:** Adversarial and concurrency tests prove no agreement, ownership change, debt obligation, grant restriction, application submission, or binding commitment occurs without its exact required approval.

### F4 — Verified receipts and accounting integration
- Reuse the existing receipt validation, settlement, double-entry journal, reconciliation, idempotency, and reversal paths.
- Apply reviewed accounting classifications: sponsorship consideration, equity, debt, convertible instruments, and restricted grant funding must not be conflated.
- Keep grant restrictions and investment liabilities/ownership effects visible without a shadow balance.

**Acceptance:** Tests cover missing/forged evidence, wrong counterparty/amount/currency/destination, duplicate/replayed receipts, partial/late receipts, restricted-fund misuse, and safe reversal/repayment/clawback.

### F5 — Approval-gated allocation and spending
- Require transaction-specific owner approval for spending, transfers, matching funds, repayments, refunds, and other disbursements.
- Enforce grant-purpose/budget restrictions and investment/sponsorship agreement conditions before execution.
- Enforce Emergency STOP at every server-side financial boundary, including queued work, retries, callbacks, wallet posting, and provider operations.

**Acceptance:** No transaction executes without matching approval and available eligible funds; STOP blocks all financial execution; STOP release does not auto-run blocked actions; idempotency prevents duplicate movement.

### F6 — Reporting, audit, and independent verification
- Provide separate channel reports for commitments, receipts, restrictions, obligations, deliverables, ownership/debt effects, grant milestones, and closeout.
- Reconcile all monetary displays to authoritative ledger entries and evidence.
- Run unit, integration, authorization, concurrency, idempotency, accounting-invariant, audit-integrity, and STOP tests; obtain independent review before any release.

**Acceptance:** Every material action is traceable from counterparty/source evidence through task, approval, ledger, and audit records. No production financial execution is part of roadmap verification.

## 15. Explicit scope boundaries

- This roadmap does not authorize sponsor/investor/funder outreach, applications, negotiations, submission, acceptance, signing, ownership dilution, borrowing, guarantees, matching-fund commitments, spending, repayment, or movement of funds.
- No investor return, valuation, equity percentage, repayment promise, grant eligibility, award, sponsorship offer, or funding receipt may be invented or represented as verified without evidence.
- The previously seeded $600 sponsorship task remains demonstration data and is not validated funding.
- No production database changes, deployment, paid resources, live credentials, release publication, or phone reinstall are included.
- Implementation stages must not be marked complete based on documentation alone. Report runtime behavior as not implemented/not verified until code, tests, independent review, and evidence support the claim.

## 16. Overall definition of done

The three-channel funding capability is complete only when each channel's distinct lifecycle and accounting treatment is implemented using Jerry's shared business/task, approval, wallet/ledger, audit, and Emergency STOP systems; all acceptance and adversarial tests pass; every monetary display reconciles to authoritative records; and independent review and release evidence are recorded. Until then, report this as **owner-approved funding roadmap — implementation not yet verified**.

## 9. Sponsorship track definition of done

This roadmap item is complete only when the implementation is connected to Jerry's existing shared systems, all acceptance and adversarial tests pass, independent review is recorded, the dashboard reconciles to authoritative records, and release evidence is available. Until then, report it as **owner-approved roadmap requirement — not implemented/verified**.
