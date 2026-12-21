# Jerry Commercial Growth Blueprint — Stages 2–8

**Status:** Proposed implementation contract; not evidence of shipped functionality or revenue.  
**Objective:** Engineer Jerry to support a scalable, diversified business capable of pursuing a $1,000,000+ annual revenue objective, while never representing that objective as a forecast or achieved result without evidence.  
**Authority:** `docs/PROJECT_JERRY_UNIFIED_MASTER_ROADMAP.md`. This document extends, rather than replaces, the roadmap.

## Product boundary

Jerry remains a private, owner-only system. It can help its owner discover, create, sell, deliver, and manage products and services to customers; this does not authorize opening Jerry itself to multi-user access. Customer-facing products and services must have their own explicitly designed identity, privacy, support, and compliance boundaries.

The $1M+ objective is an engineering capacity and business-planning target, not a guarantee. Do not impose the former $100/day target as a ceiling. Report company gross revenue, recognized revenue, collected/settled cash, operating costs, net profit, tax/reserve obligations, and owner-withdrawable funds as distinct measures.

## Stage-to-commercial-outcome map

### Stage 2 — Commercial intelligence and financial truth foundation
Build the shared commercial data model before adding more disconnected income dashboards:
- One owner-scoped commercial ledger and channel registry, with distinct states for idea, discovered, qualified, approved, submitted, contracted, earned, invoiced, collected, settled, reconciled, spendable, and withdrawn.
- Revenue-source attribution and immutable evidence references for subscriptions, product/service sales, paid projects, affiliate commissions, sponsorships/grants, and rewards/airdrops.
- Separate pipeline forecasts and receivables from realized income. Pledges are not cash; checkout initialization is not payment; token price estimates are not proceeds.
- Capture customer, offer, currency, jurisdiction, provider, transaction, fee, refund/chargeback, settlement, tax, and reconciliation references.
- Add a baseline commercial dashboard and exportable monthly evidence pack.
- Integrate with existing Stage 2 work instead of duplicating PRs #215–#221 and #228. Those PRs are foundations/proposals until their end-to-end paths are reviewed and verified.
- Keep all money movement, binding contracts, external submissions, and withdrawals behind transaction-specific owner authorization.

**Stage 2 gate:** Every displayed amount has a source, status, currency, timestamp, owner/venture attribution, and audit trail; test-mode activity is visibly non-production; no sample or projected value can enter realized revenue or withdrawable balance. Stage 2 still retains its independent Android/API 29 + API 35 and real-device upgrade gates.

### Stage 3 — Reliable commercial execution
- Durable, idempotent workflows for lead intake, qualification, proposals, invoicing, fulfilment, customer support, renewals, collections reminders, and partner follow-up.
- Approved browser/API/file actions with task state, retries, dead-letter handling, notifications, interruption recovery, and audit logs.
- Human approval checkpoints for external commitments, pricing exceptions, refunds, purchases, publication, and financial actions.
- Per-workflow success, failure, latency, cost, and manual-intervention metrics.

**Gate:** Demonstrated end-to-end workflows in a test environment and controlled pilot; no false task-completion claims; retries cannot duplicate charges, invoices, claims, or customer messages.

### Stage 4 — Build and productize revenue-generating assets
- Build/test/review workflows for websites, mobile/web applications, APIs, internal tools, templates, digital products, and customer-specific software.
- Product catalogue, versioning, release notes, support/maintenance plans, licensing/usage terms, delivery acceptance, and refund/defect handling.
- Reusable templates and repeatable delivery playbooks to improve margins and throughput.
- Sandboxed builds and owner approval for production release, publishing, domain changes, and customer-impacting updates.

**Gate:** Each offered deliverable has reproducible build/test evidence, security checks, documented acceptance criteria, support ownership, and verified customer delivery before revenue is marked earned.

### Stage 5 — Personal assistant and specialist commercial workforce
- Bounded specialist agents for research, sales support, customer success, marketing operations, finance operations, engineering, and administration.
- Shared Jerry identity, task graph, permission model, memory provenance, and audit; agents are workers, not separate authorities.
- Voice/mobile workflows for owner approvals, customer-service drafts, reminders, and operational alerts.
- Capacity and workload controls so automation does not accept work that cannot be delivered.

**Gate:** Each specialist has least-privilege tools, measurable task evaluations, escalation rules, and recoverable execution; no autonomous agent can approve its own spend or financial authority.

### Stage 6 — Enterprise portfolio and customer acquisition
- Separate venture workspaces, products, customer records, suppliers, budgets, contracts, books, cash, liabilities, permissions, and KPIs.
- CRM and sales pipeline: lead source, consent/legal basis, qualification, proposal, conversion, contract, fulfilment, renewal, churn, and lifetime value.
- Ethical marketing and growth: SEO, content, email/CRM campaigns, partnerships, referrals, analytics, and retention; prohibit spam, deception, fake testimonials, impersonation, and manipulative targeting.
- Multiple revenue models: recurring subscriptions/licences; paid services and software projects; usage/API automation; digital products/templates; support/maintenance retainers; lawful affiliate/referral commissions; sponsorships/grants; and owner-approved venture income.
- Portfolio concentration, margin, capacity, customer support, and risk reporting.
- US-first commercial validation, Nigeria second, then broader international expansion; country-specific availability and compliance must be verified before selling or processing payments.

**Gate:** At least one offer has verified customer demand and delivery economics; separate venture accounting works; customer data and funds are not mixed; sales claims are evidence-backed.

### Stage 7 — Advanced finance and cash conversion
- Double-entry accounting across separate ventures; invoices, receivables/payables, fees, refunds, chargebacks, taxes, reserves, bank/payment reconciliation, and cash-flow forecasting.
- Provider adapters only after credentials, account ownership, KYC/merchant eligibility, jurisdiction, webhook signatures, settlement and payout paths are verified.
- Read-only financial connections first. Live payment, refund, trading, purchase, and payout paths have independent gates and transaction-specific owner authorization.
- Distinguish gross billings, recognized revenue, cash collected, settled funds, restricted funds, net profit, and withdrawable owner funds.
- Forecast scenarios are assumption-labelled and never contaminate actuals. Any trading capability remains research/backtesting/paper trading until a separately approved live path passes all controls.

**Gate:** Complete test-to-live evidence, provider reconciliation, ledger integrity, refund/chargeback handling, payout controls, owner-approved withdrawal, and bank receipt evidence. No live money movement without explicit owner approval.

### Stage 8 — Learning, scale, and final commercial launch gate
- Measure acquisition, activation, conversion, retention, churn, expansion, delivery throughput, support load, gross margin, contribution margin, CAC, payback, and cash conversion by offer, channel, cohort, and country.
- Learn from verified outcomes; run bounded experiments with predeclared hypotheses, stop conditions, and rollback.
- Forecast base/downside/upside from observed unit economics and capacity, not arbitrary growth multipliers.
- Scale only channels with verified positive contribution economics and adequate delivery/support capacity.
- Final launch is evidence-based and requires the financial evidence contract, security/reliability gates, country/provider eligibility, and owner sign-off.

**Gate:** Commercial viability demonstrated through repeatable, reconciled, independently reviewable results; no forecast, pledge, token valuation, or test transaction substitutes for actual performance.

## Revenue portfolio design rules

1. Pursue all lawful channels that fit the owner's risk, jurisdiction, and zero-operating-budget constraints; prioritize organic acquisition and free tooling.
2. Rank opportunities by verified demand, time-to-cash, contribution margin, delivery capacity, regulatory/provider dependency, fraud risk, and concentration—not headline gross value.
3. Maintain channel-specific attribution; do not double-count a sale across affiliate, sponsorship, subscription, or project categories.
4. Sponsorship/grant pledges remain pipeline/receivables until the contractual conditions are met and funds settle.
5. Airdrops/rewards remain speculative non-cash opportunities until official eligibility, terms, wallet receipt, network, on-chain confirmation, liquidity, fees, and realizable proceeds are verified. Never count mark-to-market token estimates as USD cash.
6. No spending without explicit owner approval; no external application, claim, submission, contract, payment, or withdrawal without the required evidence and authorization.
7. No claim that Jerry independently earned money unless a real customer/provider transaction is verified end to end.

## Delivery sequencing and dependency rules

- Stage 2 commercial truth and safe financial foundations first; do not block the current Android upgrade/release exit gate.
- Stage 3 execution primitives are prerequisites for dependable sales and fulfilment automation.
- Stage 4 productization and Stage 5 bounded specialist workflows can progress in parallel only where Stage 3 permissions, audit, and recovery are adequate.
- Stage 6 portfolio/customer workflows depend on reliable identity, data separation, execution, and delivery.
- Stage 7 financial automation depends on Stage 2 evidence lineage and Stage 6 venture separation.
- Stage 8 evaluation and scaling consume verified data from every prior stage.
- All PRs remain open/unmerged until their own tests and combined workflow tests pass. No deployment or high-impact external action is implied by a documentation PR.

## Required reporting labels

Use exactly: **Missing → Designed → Scaffolded → Implemented → Tested → Deployed → Independently Verified**. Every capability status must link to code, test output, deployment evidence, or a blocker. This document itself is **Designed**, not implemented.
