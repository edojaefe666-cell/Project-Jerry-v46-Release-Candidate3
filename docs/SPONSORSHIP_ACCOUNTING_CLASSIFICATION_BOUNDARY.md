# S4.79 — Sponsorship Accounting Classification Boundary

## Review target

This document records what the inspected Jerry accounting source currently establishes and what must remain an explicit owner/accounting decision before sponsorship settlement is implemented.

Reviewed source:
- `drizzle/0004_double_entry_journal.sql`
- `src/lib/doubleEntryJournal.ts`
- `src/db/journal.ts`
- `src/lib/realizedRevenuePolicy.ts`
- `PHASE2.33_PROFIT_RESERVE_PORTFOLIO_ACCOUNTING.md`
- `PHASE2.44_DOUBLE_ENTRY_JOURNAL_FOUNDATION.md`
- `PHASE2.47_FINANCIAL_TRUTH_RECONCILIATION.md`

Source inspection only; no database or financial records were accessed.

## What the current implementation actually guarantees

1. Journal accounts are tenant-scoped and identified by arbitrary `account_code` text plus asset. The schema does not define a canonical chart of accounts, account type, normal balance, restriction flag, or sponsorship classification.
2. Journal postings use integer atomic units and must balance independently for each asset. Posted entries and lines are immutable; corrections use reversal entries.
3. The posting service can create a tenant-owned account code when a posting requests one. Therefore a syntactically balanced entry is not, by itself, proof that its accounts represent the correct accounting treatment.
4. The current realized-revenue policy is deliberately narrow: it recognizes approved, confirmed, independently verified Bitcoin Mainnet business-revenue transactions with qualifying journal evidence and a fresh BTC/USD reference valuation.
5. The Coinbase BTC/USD valuation is not fiat receipt proof and does not establish sponsorship accounting classification.
6. The profit reserve is a separate server-owned saved-profit bucket, not wallet principal. It is not an accounting classification mechanism for incoming sponsorships.
7. The existing journal foundation documentation explicitly says that live database enforcement, account mapping, and full authoritative cutover remain incomplete.

## Classification decision matrix — no classification is selected here

| Instrument / economic substance | Questions the owner and qualified accounting reviewer must resolve | Safe interim treatment |
|---|---|---|
| Unrestricted sponsorship with no substantive repayment/performance condition | Is the contribution an unconditional contribution, grant income, or exchange revenue under the applicable accounting framework and entity facts? When is entitlement unconditional and measurable? | Do not recognize as realized revenue until classification and receipt are verified. |
| Restricted grant or restricted sponsorship | What purpose/time restrictions apply? Is the restriction a liability/deferred balance until eligible expenditure or a separately tracked restricted fund? How is release from restriction evidenced? | Keep restriction and availability distinct; never treat restricted funds as freely spendable. |
| Sponsorship in exchange for advertising, deliverables, access, or services | What performance obligations exist? When are they satisfied? Are advance receipts contract liabilities/deferred income before performance? | Pledge is not revenue; cash receipt and earned revenue are separate events. |
| Reimbursement or cost recovery | Which eligible cost is reimbursed? Is the amount a reduction of expense, recovery, or income under the applicable policy? How are excess receipts treated? | Do not automatically classify as business revenue. |
| Repayable support, loan, or recoverable advance | What are repayment terms, maturity, interest, security, covenants, and any forgiveness conditions? | Treat as a potential liability, not revenue, until an accounting reviewer confirms otherwise. |
| Conditional award with substantive barriers or return rights | What conditions must be met, how are they measured, and can the sponsor reclaim funds? | Keep conditional and settled/earned status distinct. |
| Equity, investment, or ownership-linked contribution | Does it create an ownership interest, conversion right, or other financing instrument? | Do not classify as revenue or grant income by default. |
| In-kind sponsorship | What goods/services were received, at what defensible valuation, and what recognition/disclosure rules apply? | Do not fabricate cash, wallet balance, or cash revenue from in-kind support. |

The applicable accounting framework and jurisdiction depend on the legal entity, its reporting basis, contract terms, and tax status. This document does not provide accounting or tax advice and does not choose a treatment.

## Required owner/accounting decisions before implementation

For every supported sponsorship instrument, obtain an approved policy record defining:
- legal recipient entity and reporting framework/jurisdiction;
- instrument type and economic substance;
- whether funds are conditional, restricted, repayable, exchange-based, or ownership-linked;
- recognition trigger and whether receipt, entitlement, performance, or eligible expenditure controls recognition;
- account classes and approved account codes, including asset/cash, receivable or contract asset where applicable, liability/deferred/restricted balances, contribution/grant income, exchange revenue, expense recovery, and financing/equity treatment;
- gross versus net amount, transaction fees, withholding, FX conversion and rounding;
- restricted-fund release rules and evidence;
- tax treatment and required reporting, determined by qualified local professionals;
- reversal, refund, clawback, chargeback, default and impairment treatment;
- which amounts, if any, may be considered available for spending, and which require separate approval.

A policy must be versioned, owner-approved, and bound to the immutable sponsorship terms and settlement source. A code path must reject unknown or unapproved instrument classifications rather than defaulting them to revenue.

## Minimum future technical controls

Before a sponsorship source-reference migration or posting service is proposed:
1. Define a canonical, versioned chart-of-accounts/classification registry; do not let arbitrary client-supplied account codes select the accounting treatment.
2. Bind the approved classification policy ID/version and instrument type to the immutable offer/pledge terms.
3. Require authoritative verified receipt and exact source identity independently of accounting recognition.
4. Model receipt, restriction/deferral, performance/condition satisfaction, recognition, refund/reversal, and available-for-spending as distinct states or events.
5. For a multi-line journal entry, bind the source reference to the exact permitted line(s), account IDs/codes, direction, asset, and integer atomic-unit amount; prove the source-linked amount cannot be hidden in an arbitrary balanced entry.
6. Represent fees, gross/net differences, FX and installments explicitly; never silently net or convert.
7. Enforce owner scope, immutable evidence/source digest, unique source consumption, STOP-fenced single-client transaction, approval consumption, and shared audit.
8. Add disposable-PostgreSQL tests for each classification, prohibited account mapping, restriction release, overfunding, partial performance, refund/clawback, duplicate source, and rollback after any downstream failure.
9. Keep pending and pledged records outside wallet balance, settled cash, realized revenue, and spending capacity. A settled cash receipt may still be restricted, deferred, repayable, or otherwise unavailable.

## Explicit non-decisions and safety boundary

This stage does not:
- choose Jerry's legal entity, accounting framework, jurisdiction, grant treatment, revenue recognition policy, tax treatment, chart of accounts, or spendable-funds rule;
- classify any existing or future sponsorship as revenue;
- introduce account codes, migrations, schema, runtime routes, journal postings, settlement adapters, wallet credits, or revenue calculations;
- contact sponsors, accept obligations, move funds, pay for services, deploy, or alter production data.

The existing Bitcoin Mainnet revenue policy is not a general sponsorship accounting policy. The current arbitrary account-code journal foundation is not yet a controlled sponsorship chart of accounts.

## Gate

Implementation remains blocked until the owner supplies or explicitly approves the legal-entity/reporting context and the accounting policy is reviewed by a qualified professional. Then the policy can be translated into a versioned classification registry and disposable-PostgreSQL acceptance tests. An independently verified settlement rail remains a separate prerequisite; satisfying accounting classification does not prove funds receipt.
