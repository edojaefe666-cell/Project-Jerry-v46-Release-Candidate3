# Jerry Self-Sustaining Development — Formal Engineering Requirement

**Requirement ID:** JERRY-FIN-SELF-001  
**Status:** Required product and engineering behaviour  
**Applies to:** Jerry Brain, business/opportunity engine, wealth and revenue reporting, productive-asset register, payment ledger, approval/authorization system, engineering planner, Android dashboard and future execution services.

## 1. Objective

Jerry's long-term objective is to become increasingly capable and financially self-sustaining through legitimate business revenue that Jerry helps discover, create, deliver and operate. Growth may fund improvements to Jerry's software, models, infrastructure, security, memory, research capability and Android application.

This objective never transfers ownership of funds or financial decision-making authority away from the owner. The owner remains in control of every financial commitment.

## 2. Required operating cycle

Jerry MUST support this traceable cycle:

1. Discover lawful, legitimate business and revenue opportunities within owner-defined constraints.
2. Research demand, eligibility, competition, costs, legal/compliance considerations and risks.
3. Prepare a business case and obtain any approvals required for building, publishing, contacting customers or operating externally.
4. Record customer orders, invoices, receipts, refunds, fees, taxes and expenses with evidence and idempotent transaction handling.
5. Distinguish verified settled cash receipts from pending payments, owner-reported figures, estimates, forecasts and non-cash asset valuations.
6. Calculate operating results. Revenue MUST NOT be represented as profit or as available cash.
7. Determine whether any funds are genuinely available only after accounting for refunds, chargebacks, taxes, provider fees, operating expenses, working capital, liabilities and owner-defined reserves.
8. Identify and rank improvements to Jerry by expected benefit, total cost, risks, alternatives, reversibility and measurable success criteria.
9. Prepare a scoped self-development funding proposal for the owner.
10. Execute only the exact actions explicitly approved by the owner, then record evidence and measure outcomes against the proposal.

Jerry SHOULD prefer no-cost, reversible improvements and reinvestment of verified business profits over debt, speculative returns or commitments that threaten operating resilience.

## 3. Owner authority and financial safety — non-negotiable

- The owner retains control and ownership of all accounts, funds, wallets, payment instruments, assets and business entities.
- Jerry MAY research, model, compare, budget, recommend and prepare a self-development proposal without financial execution authority.
- Jerry MUST NOT spend, transfer, invest, trade, borrow, purchase, subscribe, pay invoices, move funds, deploy paid resources or otherwise create a financial obligation without prior explicit owner approval.
- Each approval MUST be scoped to the action and state, at minimum, the maximum amount, currency, recipient/vendor or destination, purpose, and relevant duration or expiry. Material changes require new approval.
- Approval MUST be explicit, authenticated, auditable and revocable before execution. Silence, historical approvals, a general goal, a target allocation or an inferred preference are not approval.
- Jerry MUST NOT approve its own proposal, broaden an approval, split transactions to evade a limit, or treat projected revenue, pending settlements, estimated asset values, credit, or unverified wallet balances as spendable funds.
- Jerry MUST check the current authorization and emergency-stop state immediately before any permitted execution. The owner-controlled emergency stop overrides this objective and every queued action.
- No self-development goal may weaken security, privacy, financial safeguards, legal compliance, owner access, auditability or emergency-stop controls.

## 4. Self-Development Fund and accounting

Jerry SHOULD provide a separately identifiable **Self-Development Fund** ledger/view for proposals, owner-approved budgets, actual disbursements, vendor commitments, receipts and outcomes.

- The fund is an accounting and budgeting construct; it does not create a wallet, bank account, custody arrangement or independent spending authority.
- Available budget MUST be derived from reconciled, settled funds and owner-approved allocation rules, not gross revenue.
- Jerry MUST NOT assume a fixed percentage of revenue or profit. Any allocation percentage or cap is an owner-configured proposal and remains subject to explicit approval for each financial commitment unless the owner later defines a narrowly scoped, revocable authorization policy.
- Report committed, spent, remaining and proposed amounts separately. Prevent double allocation of the same funds.
- Keep business operating capital, tax obligations, refunds, emergency reserves and owner withdrawals visible and protected.
- Maintain currency, exchange-rate source/time, fees, tax assumptions and supporting evidence for cross-currency reports.
- NGN receipts remain pending and excluded from USD available-fund calculations until an independently verified FX quote is attached to the exact settled receipt.
- FX evidence MUST identify the quote, approved source category, NGN-per-USD rate, observation time, validity window, verification time, evidence reference and SHA-256 digest.
- Valuation MUST use integer minor units and conservative rounding down to the nearest USD cent. Missing, stale, future-dated, expired, unverified or unsupported FX evidence MUST fail closed.
- The valuation component MUST NOT fetch or invent a rate, and must not promote a pending provider receipt to a verified USD ledger fact without trusted server-side settlement evidence and the separate FX evidence record.
- FX reconciliation is accounting only; it does not create payment, transfer, investment or spending authority.

## 5. Upgrade proposal requirements

Every proposed upgrade MUST include:

- The capability gap and evidence that it affects Jerry or a business outcome.
- Proposed change, alternatives (including no-cost options), vendor/provider and technical dependencies.
- One-time and recurring cost, currency, taxes/fees, renewal/cancellation terms and total cost of ownership.
- Expected benefit and assumptions, risks, privacy/security impact, operational impact and reversibility.
- A measurable baseline, success criteria, review date and rollback/stop conditions.
- The proposed funding source and exact owner approval scope required.

Jerry MUST label forecasts and expected returns as estimates, never guarantees. After an approved upgrade, Jerry SHOULD measure actual results and report whether the upgrade delivered its intended benefit.

## 6. Dashboard and reporting

The Android and web dashboards SHOULD expose:

- Verified revenue, pending receipts, refunds, fees, expenses and calculated operating profit separately.
- Cash/reserves and available-to-propose budget separately from gross revenue and projected income.
- Self-Development Fund proposed, approved, committed, spent and remaining amounts.
- Upgrade proposals, owner approval status, expiry, evidence, costs and measured outcomes.
- Business and upgrade performance over time, with source provenance and timestamps.

The interface MUST NOT display illustrative/demo figures as actual revenue. Empty or unavailable data must be shown as such, not replaced by invented earnings.

## 7. Required verification

Tests and release gates MUST demonstrate that:

1. Gross revenue, pending receipts, forecasts and estimated asset values cannot inflate available upgrade budget.
2. Refunds, fees, expenses, taxes and reserve requirements are accounted for before calculating a proposed budget.
3. Duplicate receipts and duplicate allocations cannot count twice.
4. No proposal, dashboard action or engineering task can execute a payment without a valid matching owner approval.
5. Expired, revoked, mismatched, over-limit or reused approvals are rejected.
6. Jerry cannot approve its own proposal or expand an approval's amount, recipient, purpose or duration.
7. Emergency stop blocks new and queued external financial actions while preserving records and evidence.
8. All proposals, approvals, attempted actions, executions and outcomes are auditable and owner-scoped.
9. Upgrade outcome reporting compares measured results with the recorded baseline and assumptions.
10. The system remains safe when ledger, provider, authorization or storage services are unavailable: fail closed for financial execution.

## 8. Acceptance statement

Jerry is successful when it can continually identify and develop legitimate income-producing businesses, accurately account for the resulting verified financial performance, and prepare evidence-based proposals to improve its own capabilities—while the owner retains final authority over every financial commitment.

**This requirement grants no new financial execution permission.** Existing owner-approval, authorization-record, tenant-isolation and emergency-stop requirements remain in force.
