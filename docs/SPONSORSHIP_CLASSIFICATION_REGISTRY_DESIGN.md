# S4.80 — Sponsorship Classification Registry Design

## Purpose and status

This is a design-only proposal for a future, versioned sponsorship classification registry. It translates the decision boundary in S4.79 into data-integrity requirements without selecting an accounting treatment or introducing runtime behavior.

The registry is not a chart of accounts, accounting opinion, tax determination, proof of receipt, approval to accept an offer, or permission to spend funds. A registry entry may become usable only after the owner approves the policy and a qualified accounting reviewer validates the applicable treatment for the recipient entity and reporting framework.

## Existing implementation constraint

The current journal schema identifies tenant-owned accounts by free-form `account_code` text and asset. The posting path can create an account when a caller supplies a new code. A balanced journal entry therefore does not prove that a code is valid for a particular sponsorship instrument or that the resulting debit/credit treatment is appropriate.

This design must not treat client-supplied account codes, descriptions, labels, or workspace JSON as authoritative classification.

## Proposed registry model

The following are conceptual records, not committed database tables.

### 1. Classification policy version

Each policy version should contain:

- immutable policy-version identifier;
- recipient legal-entity identifier and reporting-framework/jurisdiction reference;
- policy document digest and reviewer attestation reference;
- owner approval reference from the existing high-impact approval/audit system;
- effective-from and optional retired-at timestamps;
- lifecycle state: `draft`, `reviewed`, `approved`, `retired`;
- creator, reviewer and approving owner identities, kept distinct;
- explicit supersedes-version reference where applicable.

Only `approved` versions may be bound to a new accepted sponsorship instrument. Approval must be recorded through the existing owner approval and audit infrastructure; do not create a second approval engine. A version is immutable after approval. Corrections create a new version and preserve historical bindings.

The registry must reject an approval whose scope does not bind the exact policy digest, recipient entity, and intended action. A generic or stale approval is not sufficient.

### 2. Classification definition

Each definition belongs to exactly one policy version and contains:

- stable classification key and human-readable label;
- economic-substance category (for example restricted award, exchange sponsorship, reimbursement, repayable support, conditional award, equity-linked support, or in-kind support);
- explicit recognition trigger and required evidence;
- restriction/condition/repayment/performance attributes;
- permitted receipt, liability/deferred, income, expense-recovery, financing/equity, and in-kind treatment mappings as approved by the reviewer;
- availability rule describing whether received funds remain restricted, deferred, repayable, or otherwise unavailable;
- permitted currencies/assets and whether FX is allowed;
- reversal, refund, clawback, chargeback, impairment, and release-from-restriction rules;
- prohibition/default behavior for unknown facts.

No generic default-to-revenue mapping is permitted. If the terms do not fit an approved definition, the operation must stop for review rather than infer a nearest category.

### 3. Account mapping

Mappings must reference controlled account identities, not arbitrary account-code strings supplied by a request. The eventual design should distinguish at least:

- asset/cash or verified settlement clearing;
- receivable/contract asset, if the approved policy permits it;
- liability, deferred income, refundable advance, or restricted-fund balance as applicable;
- contribution/grant income or exchange revenue only when its recognition trigger is met;
- expense recovery, financing/equity, or in-kind accounts only where the approved policy requires them;
- fees, withholding, FX gain/loss and rounding treatment.

This list is a design vocabulary, not a proposed Jerry chart of accounts. Account classes, normal balances, codes, and exact line templates require owner and qualified reviewer approval. A registry mapping must bind account identity, asset, debit/credit direction, and permitted amount calculation.

### 4. Instrument binding

An accepted instrument should bind, immutably:

- owner and recipient legal entity;
- sponsor/counterparty identity;
- source submission and immutable offer/pledge terms digest;
- approved policy version and classification definition;
- restrictions, conditions, deliverables, repayment and return rights;
- currency/asset, gross amount, permitted fees/withholding, and installment schedule;
- effective dates and required evidence;
- approval ID and exact approval scope digest.

Changing material terms requires a new versioned instrument and a fresh approval. A client must never set a record directly to approved, pledged, settled, recognized, or spendable.

## Lifecycle separation

The model must keep these events distinct:

1. `pending`: proposal/evidence submitted; no accepted obligation, cash, or revenue.
2. `pledged`: exact terms accepted under existing owner-approved financial-commitment approval; still not cash, wallet balance, realized revenue, or spendable funds.
3. `settlement_submitted`: a claim of receipt awaiting independent verification.
4. `settled`: a supported rail independently verifies receipt; this proves receipt only, not revenue recognition or availability.
5. `classified`: verified receipt is bound to an approved policy and instrument classification.
6. `recognized`: the approved recognition trigger and evidence are satisfied and the exact journal treatment is posted.
7. `released`: restrictions/conditions are satisfied and a separately approved release rule is evidenced.
8. `reversed` or `disputed`: refund, reorg, chargeback, clawback, dispute, or correction is represented without rewriting history.

The eventual implementation may use append-only events and derived projections rather than a single mutable status field. It must support partial receipts, multiple installments, multiple performance milestones, and partial restriction release without counting the same amount twice.

## Amount and asset invariants

- Store monetary values as integer atomic units with an explicit asset/currency and scale; do not use floating point.
- Preserve gross receipt, rail fees, withholding, net receipt, and any FX conversion as separately evidenced values. Never silently net or convert.
- Bind FX source, quote timestamp, rate, source/target amounts, rounding method, and policy version. A spot reference quote is not settlement proof.
- A source receipt must be consumed once. Partial receipts must have distinct provider source identities and sum to no more than the approved instrument amount unless an explicit overfunding decision is approved.
- Journal entries must balance per asset. Cross-currency balancing requires an explicitly approved FX transaction model, not a mixed-asset balancing shortcut.
- A source reference must identify the exact journal entry and permitted line(s), amount, asset, direction, policy version, and evidence digest.
- Pending and pledged amounts never enter settled cash, wallet balance, realized revenue, or spending capacity.
- Settled receipts can still be liabilities, restricted, deferred, repayable, or otherwise unavailable.

## Enforcement requirements before implementation

1. Resolve owner-approved legal entity, reporting framework/jurisdiction, and accounting policy; obtain qualified review.
2. Define canonical controlled account identities, classes, normal balances, and allowed mapping templates.
3. Use existing approval, audit, execution-control, and journal infrastructure; do not create parallel engines.
4. Enforce owner scope, policy-version immutability, exact terms/evidence digests, and approval-scope binding in PostgreSQL—not merely in route validation.
5. Keep policy binding, settlement source reference, caller-transaction journal posting, approval consumption, and shared audit in one STOP-fenced transaction where they form one mutation.
6. Use the caller-transaction journal API only inside an explicit transaction on the same PoolClient; preserve STOP row lock through commit/rollback.
7. Prevent runtime roles from rewriting approved policy versions, instrument terms, source references, journal entries, or audit history.
8. Fail closed on unknown classification, missing evidence, stale policy, unsupported asset/rail, mismatched amount, unapproved account mapping, or STOP.
9. Do not trigger external sponsor communications, payments, or other side effects before durable commit and separate owner authorization.
10. Test disposable PostgreSQL behavior for version immutability, approval scope mismatch, tenant isolation, duplicate/replayed sources, partial receipt/installment allocation, fees/withholding/FX, restrictions, recognition triggers, refunds/clawbacks, STOP races, and rollback after each downstream failure.

## Explicit non-goals

This stage does not create migrations, schema, API routes, registry records, account codes, journal postings, wallet credits, settlement adapters, FX integrations, revenue calculations, or spendability logic. It does not decide legal entity, jurisdiction, accounting framework, tax treatment, chart of accounts, or sponsor terms. It does not contact sponsors, accept obligations, move funds, deploy, change production data, or access credentials.

## Gate to the next stage

Do not implement a registry migration until the owner supplies or approves the recipient entity/reporting context and the accounting policy has qualified review. Do not implement settlement recognition until an independently verifiable settlement rail and exact source-to-journal contract are approved. A registry design cannot cure the current absence of a verified fiat/bank settlement adapter.
