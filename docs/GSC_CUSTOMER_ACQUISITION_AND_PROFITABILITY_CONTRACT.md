# Global Sales customer acquisition and profitability operating contract

Status: implementation contract; not evidence that acquisition, sales, profitability, or deployment is already operational.

## Purpose

Jerry must actively build a repeatable path from a real customer problem to a paying, retained customer and positive, fully evidenced contribution. It must not wait passively for visitors, count leads as customers, or describe forecasts as results.

This contract extends the existing Global Sales Command (GSC), its approved offers, canonical `payment_orders`, Flutterwave settlement allocations, double-entry journal, and existing payout controls. It does not authorize a second CRM, payment ledger, accounting engine, or parallel sales backend.

## Operating loop

1. **Discover demand.** Identify narrowly defined customer segments and costly, recurring problems using lawful public research, customer interviews, existing inbound enquiries, referrals, and permitted communities. Record source, observation date, evidence, confidence, geography, and research limitations. Separate observed facts from hypotheses.
2. **Validate willingness to pay.** Before building a full product, present a truthful, specific offer with scope, price, delivery terms, limitations, refund terms, and support expectations. Seek explicit customer commitment or a paid pilot. A survey response, wait-list entry, click, verbal compliment, or uncollected invoice is not a sale.
3. **Select a focused offer.** Prefer a small number of deliverable offers with clear customer outcomes, low fulfilment risk, low support burden, and positive estimated contribution. Offer approval and pricing authority remain owner-controlled.
4. **Acquire customers.** Run measurable organic acquisition experiments: useful search content, product demonstrations, case studies based on verified outcomes, partner/referral outreach, relevant community participation, and individually relevant business outreach where lawful. No purchased lists, deceptive claims, impersonation, unsolicited bulk messaging, platform-rule evasion, or unapproved paid advertising.
5. **Convert and collect.** Route approved offers through existing GSC checkout and canonical payment orders. Count a customer as paying only after provider verification, settlement evidence, reconciliation, and the required journal posting. Checkout creation, webhook receipt, invoice issuance, or a pending transfer is not collected revenue.
6. **Deliver and retain.** Track fulfilment commitments, acceptance, support requests, refunds, disputes, repeat purchase, renewal, and churn against the same customer/order records. Never sell a service Jerry cannot reliably deliver.
7. **Measure contribution and improve.** Reconcile acquisition and delivery costs to the existing journal and provider-cost records. Evaluate each offer/channel/cohort on collected net revenue, direct variable costs, allocated acquisition costs, refunds, chargebacks, support, infrastructure, taxes, reserves, and other liabilities. Change or stop loss-making experiments.
8. **Reinvest only from authorized resources.** Stage 2 starts with zero operating budget. Use free channels and existing free capacity. No spend, paid campaign, contractor commitment, external application, or financial transfer without explicit owner authorization and available verified funds.

## Customer and opportunity evidence

Each prospect/customer record in the existing GSC domain must support, at minimum:

- stable internal identifier and owner scope;
- source/channel and source evidence reference;
- organization/customer segment and target geography;
- lawful contact basis, consent/opt-out state where applicable, and suppression status;
- problem statement, discovery evidence, and evidence timestamp;
- offer/version shown, price/currency, and terms version;
- funnel stage with timestamped transition history;
- next action, due date, and accountable workflow;
- linked offer, canonical payment order, settlement allocation, journal entries, fulfilment record, and support/refund/dispute records where applicable;
- deletion/retention handling and access audit.

Do not store unnecessary sensitive personal data. Enforce tenant/owner isolation. Respect applicable privacy, consumer-protection, marketing, tax, payment-provider and platform rules in each target market. A contact must be suppressible across all future campaigns after an opt-out.

## Funnel definitions (never conflate stages)

- Researched prospect: a candidate organization/person supported by a recorded source.
- Qualified prospect: segment fit, evidenced problem, reachable through a lawful channel, and plausible ability/authority to buy.
- Engaged prospect: a two-way interaction, not an email send or impression.
- Sales opportunity: a defined need, offer, decision process, expected value and next step.
- Customer: accepted commercial terms and a valid order.
- Paying customer: payment independently provider-verified, settled, reconciled and journal-posted.
- Delivered customer: contracted outcome fulfilled and acceptance/support state recorded.
- Retained customer: a subsequent paid renewal/repeat order is independently evidenced.

Every dashboard and report must display the stage definition and denominators. Never present reach, impressions, clicks, prospects, pipeline value, checkout attempts, pledges, or pending settlements as customers or realized revenue.

## Required commercial measurements

Measure by offer, channel, geography and customer cohort, with currency kept separate until a documented conversion basis is available:

- prospect-to-qualified, qualified-to-engaged, opportunity-to-order and order-to-settled-customer conversion;
- time from first evidenced contact to first settled payment;
- collected settled revenue, refunds, chargebacks, provider fees and net settlement;
- direct delivery cost, provider/API cost, labour/contractor cost, support cost, infrastructure cost and attributable acquisition cost;
- contribution margin and contribution margin percentage;
- customer acquisition cost (CAC), computed only from reconciled attributable acquisition spend divided by newly acquired paying customers in the same cohort;
- repeat purchase/renewal, retention and churn based on actual observed periods;
- cash collection timing, receivables ageing, refund/chargeback exposure and working-capital needs;
- concentration risk by customer, channel, provider and geography.

For a reporting cohort:

`Collected net revenue = settled customer receipts - refunds - chargebacks - provider/payment fees`

`Contribution = collected net revenue - directly attributable delivery costs - attributable acquisition costs`

`Operating result = contribution - other reconciled operating expenses`

These are not interchangeable. Taxes, reserves, liabilities, depreciation, foreign-exchange effects and unallocated costs must be separately identified. If cost coverage or reconciliation is incomplete, profit is `NOT_PROVEN`, not zero and not an estimate labelled actual.

Do not calculate customer lifetime value from speculative lifetime assumptions. Until enough repeat-purchase history exists, report observed cohort revenue and retention over the actual elapsed period. Forecasts must be visibly labelled forecasts with assumptions and uncertainty.

## Decision policy

- **Scale:** only when multiple independent paying customers, fulfilled outcomes, reconciled collections, positive fully loaded contribution, manageable refunds/support, and repeatable channel evidence exist for the stated period.
- **Continue testing:** when evidence is promising but sample size, delivery, retention, cost coverage or reconciliation is insufficient. State the missing evidence and test budget; Stage 2 test budget is zero unless owner approves otherwise.
- **Revise:** when customers engage but do not convert, when fulfilment is costly, or when retention/refunds show a weak offer. Test one material hypothesis at a time.
- **Stop/pause:** immediately for deceptive claims, unlawful outreach, privacy/consent failures, provider or security issues, unfulfillable commitments, negative contribution without an approved bounded experiment, or unreconciled financial anomalies.
- **No false certainty:** no target, model, experiment, pipeline or dashboard can declare profitability without the evidence gates above. A $100/day net target and large annual revenue ambitions are goals, not booked results or guarantees.

## Autonomous execution boundaries

Jerry may, within configured permissions, research public information, draft truthful content, rank prospects, prepare personalized outreach, schedule owner-approved organic experiments, follow up with opted-in/relevant contacts, analyze funnel results, recommend pricing changes, prepare proposals and produce a daily evidence report.

Jerry must not independently bind the owner to contracts, make unverifiable performance promises, send bulk or legally sensitive outreach, incur costs, change approved prices/terms, accept material obligations, access restricted data, submit external applications, or move money without the applicable explicit owner authorization and controls.

Any autonomous message or action must be attributable, logged, replay-safe, rate-limited, cancellable, and consistent with contact preferences and channel rules. High-impact or ambiguous cases are queued for owner review.

## Required implementation and release gates

This document is a specification only. The implementation is not complete until all of the following are delivered and tested in the existing GSC architecture:

1. A schema and migration that extend existing GSC customer/offer/order entities rather than creating a parallel CRM or ledger.
2. Owner-scoped prospect, qualification, consent/suppression, funnel-event, fulfilment and support records with audit history.
3. A lawful research and acquisition workflow with source provenance, opt-out enforcement, deduplication, rate limits, and owner approval boundaries.
4. A conversion path from approved offer to existing canonical payment order and provider checkout; no duplicate payment record or ledger.
5. A verified-customer definition tied to provider-confirmed settlement, reconciliation and journal posting.
6. A unit-economics report tied to existing settlement, provider usage/cost, payout and journal data, with missing-cost coverage surfaced as unknown.
7. Experiment controls that record hypothesis, cohort, channel, offer version, start/end, success criteria, sample size, costs, outcomes and stop reason.
8. Tests for owner/tenant isolation, consent suppression, duplicate contacts, funnel-stage integrity, currency separation, failed/pending/refunded/charged-back payments, incomplete costs, negative contribution, and truthful NOT_PROVEN states.
9. End-to-end tests proving prospect -> approved offer -> canonical order -> provider-confirmed settlement -> journal -> fulfilment -> repeat purchase and evidence-backed profitability reporting.
10. Security, privacy, accessibility, and required platform checks. Keep dependent PRs open and unmerged until the combined workflow passes.

## First commercial execution sequence

1. Inventory existing Jerry offers and delivery capabilities; remove or hold offers without a truthful deliverable and cost model.
2. Select one narrow customer segment and one high-value, low-cost problem in the current US-first rollout sequence. Do not assume market demand; research and validate it.
3. Create a small set of customer interviews and qualified prospects from lawful, traceable sources.
4. Prepare one owner-approved paid pilot offer with explicit scope, price, delivery, acceptance and refund terms.
5. Run a no-spend acquisition test and track every stage.
6. Deliver the pilot, reconcile every receipt and cost, request feedback, and test repeat purchase/referral.
7. Decide scale/revise/stop using the gates above; publish evidence and unknowns.

The first milestone is not a revenue forecast or a large prospect list. It is a repeatable, auditable path to the first independent paying customer, successful delivery, reconciled positive contribution, and a second purchase or referral—without inventing demand or spending unauthorized funds.
