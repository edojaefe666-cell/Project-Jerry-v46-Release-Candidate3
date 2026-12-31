# Jerry Financial Evidence and Commercial Viability Contract

**Status:** Proposed acceptance contract. It creates no live financial integration and is not proof of earnings.  
**Applies:** Stage 2 onward; mandatory input to Stage 8 final launch.

## 1. Accounting truth model

Every financial item must be attributable to an owner, venture, legal entity where applicable, revenue channel, customer/counterparty, currency, source event, and evidence record. Preserve immutable event history; corrections are append-only reversals/adjustments, not silent edits.

### Required lifecycle states

`idea → discovered → qualified → owner_approved → submitted → accepted/contracted → earned → invoiced → collected → settled → reconciled → available`

Additional terminal/exception states: `rejected`, `expired`, `cancelled`, `refunded`, `charged_back`, `disputed`, `failed`, `reversed`, `written_off`. A channel may skip inapplicable states only with an explicit typed transition rule and evidence.

The lifecycle is not a single linear boolean. Store separate timestamps and evidence for contractual entitlement, delivery/earning, invoice, cash receipt, settlement, reconciliation, restrictions/reserves, and withdrawal. A pledge must not be promoted to settled cash merely because an application or sponsor promise exists.

## 2. Minimum evidence record

Each event must capture:
- Stable event ID and idempotency key; event type and lifecycle transition.
- Owner ID; venture ID; channel and offer IDs; customer/counterparty reference.
- Amount, currency, precision, gross/net classification, FX rate/source/time where conversion is needed.
- Occurred-at, recorded-at, effective-at, settlement-at, and reconciliation-at timestamps as applicable.
- Provider, provider account reference, payment/order/invoice/transfer reference, webhook/event ID, and environment (test or live).
- Source evidence URI/reference, content digest, issuer, verification method, verification time, and verifier identity.
- Fees, taxes, withholding, refunds, chargebacks, reserves, restrictions, and linked reversal/adjustment events.
- Journal entry ID and reconciliation batch ID.
- Owner approval ID and approval scope for any action requiring authorization.
- Status, reason codes, and audit ancestry.

Never store provider secrets, private keys, recovery phrases, or full payment credentials in these records, prompts, or logs.

## 3. Money classification and dashboard

Display distinct totals, never one ambiguous "earnings" number:

| Measure | Meaning | May be called cash? |
|---|---|---|
| Pipeline / opportunity | Unqualified or qualified possible future income | No |
| Pledge / award / contracted value | Promise or contract value subject to terms | No |
| Earned / recognized revenue | Value earned under delivery/recognition policy | Not necessarily |
| Invoiced receivable | Amount billed but not collected | No |
| Collected | Payment receipt observed | Not necessarily settled |
| Settled | Provider confirms funds settled | Not necessarily unrestricted |
| Reconciled available cash | Settled receipt matched to provider/bank and ledger, net of restrictions | Yes, within account/currency context |
| Net profit | Revenue less attributable costs and expenses under accounting policy | Not the same as cash |
| Owner-withdrawable | Available funds after obligations/reserves and explicit owner decision | Only after owner authorization and actual transfer |

Required dashboard dimensions: by month, rolling 12 months, venture, channel, customer cohort, country, currency, provider, and status. Show gross revenue, refunds/chargebacks, direct costs, provider fees, operating costs, taxes/reserves, gross margin, contribution margin, operating profit/net profit, cash movement, and owner withdrawals separately.

## 4. Reconciliation and anti-double-counting controls

- Every live payment webhook is signature-verified and idempotently recorded; duplicate, replayed, out-of-order, and conflicting events are tested.
- Payment initialization, checkout URL generation, screenshots, client redirects, and test-mode callbacks are not proof of payment.
- Settlement is confirmed from provider-side evidence; reconciliation matches provider settlement/bank statement to internal ledger and fees.
- Airdrop/reward receipts require official source validation, chain/network/token contract identity, wallet ownership proof appropriate to the workflow, transaction receipt, confirmation/finality policy, fees, and realistic liquidation evidence before any cash-equivalent reporting.
- Sponsorship/grants require issuer identity, award/contract terms, conditions, deliverables, and receipt/settlement evidence. Pledges remain pipeline or receivables according to accounting policy.
- One economic event has one canonical revenue recognition path. Affiliate commission on a sale is not Jerry's full sale value; inter-venture transfers are not external revenue.
- Reversals, refunds, chargebacks, failed payouts, and corrections remain linked to the original event and journal.
- Test and sandbox environments are segregated from production actuals.

## 5. Owner authorization and operational controls

- The owner must authorize every withdrawal, with amount, currency, destination/account, fees, and transaction reference shown before approval.
- Authorization is single-purpose, time-bounded, non-replayable, and cannot be granted by an autonomous agent to itself.
- No external applications, claims, submissions, binding commitments, purchases, payments, or financial transfers without evidence and owner authorization.
- No provider credentials or wallet signing keys in source, prompts, logs, or client bundles.
- Emergency STOP, least privilege, audit logging, and reconciliation checks must apply atomically to relevant operations.
- If the provider, bank, wallet, country, identity, or transaction cannot be verified, stop and report the blocker; never fabricate a success state.

## 6. Commercial viability evidence pack

Before Stage 8 final launch, Jerry must produce a reproducible evidence pack containing:
1. Customer and channel acquisition records with lawful source/consent basis.
2. Offer/pricing versions, proposals, accepted contracts/orders, and delivery acceptance.
3. Provider-issued payment/settlement evidence and matched bank/provider statements.
4. Ledger exports, journal entries, reconciliation reports, and independent review trail.
5. Refunds, chargebacks, failed transactions, taxes, fees, reserves, and all operating costs.
6. Cohort-level conversion, retention, churn, repeat purchase, and customer concentration.
7. CAC and payback where attributable acquisition costs exist; clearly disclose organic/free acquisition effort where cash CAC is zero.
8. Delivery/support capacity, defect/return rates, SLA performance, and contribution margin by offer.
9. Net profit and cash-flow bridge, with company revenue kept separate from owner-withdrawable income.
10. Actual owner-authorized withdrawals and destination receipt evidence where withdrawal functionality is in scope.
11. Reproducible calculation scripts/queries, source hashes, period boundaries, assumptions, and reviewer sign-off.

A run-rate may be reported before a full 12-month history only when clearly labelled annualized run-rate, calculated from verified actual periods, with seasonality and one-off items disclosed. It is not equivalent to realized annual earnings.

## 7. Stage 8 go/no-go tests

Final launch is blocked unless all applicable conditions pass:
- Financial actuals reconcile to independent provider/bank/chain evidence and the double-entry ledger.
- Test-mode, projections, pledges, speculative token values, and internal transfers are excluded from realized external revenue.
- Net profit is calculated after all attributable costs, fees, refunds, chargebacks, taxes/reserves, and operating expenses.
- Repeat customer demand and delivery quality are demonstrated across a defined observation period; period and minimum sample size are documented and justified from the business model rather than invented after results are seen.
- Unit economics and capacity support the proposed scale; downside scenarios and cash requirements are visible.
- Country, product, provider, tax, consumer-protection, privacy, and other legal requirements have been reviewed for each launch market.
- Withdrawal controls, owner approval, and actual payout evidence pass end-to-end tests where applicable.
- Security, privacy, reliability, recovery, Android/API 29 and API 35, iOS, Windows, and macOS release gates are independently verified.
- Owner signs the final launch decision.

The $1,000,000+ annual objective is a target. It is not a forecast, guarantee, current valuation, or success claim. Jerry must not inflate or constrain actual potential using an arbitrary daily cap; it must optimize for verified demand, lawful opportunity, profitable delivery, and sustainable cash conversion.

## 8. Required tests

At minimum test: duplicate webhook; forged signature; wrong owner/venture; wrong currency/precision; test/live cross-contamination; partial settlement; fee mismatch; refund after settlement; chargeback; reversal; delayed/out-of-order event; missing evidence; expired approval; replayed withdrawal approval; destination mismatch; STOP race; reconciliation mismatch; airdrop fake contract/network; pledge incorrectly promoted to cash; inter-venture transfer misclassified as revenue; and dashboard totals that must reconcile to ledger detail.

## 9. Completion vocabulary

This contract is **Designed**. It does not claim the schema, code, adapters, tests, provider accounts, or live transactions exist. Mark each implementation state only with linked evidence using the roadmap maturity labels.
