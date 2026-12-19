# Stage 2 Financial Pathway — Earn, Collect, Verify, Reconcile, Withdraw

**Status:** implementation scope approved; provider-specific live integration and live-money verification are not yet complete.

## Objective

Bring one narrow, complete financial pathway forward into Stage 2. Stage 2 commercial acceptance requires evidence of a legitimate paid deliverable, a real customer payment, provider-verified settlement, immutable ledger posting, reconciliation, and a successful owner-authorized payout.

This work does not make Jerry profitable by itself. Customer acquisition, a deliverable that a customer accepts, and a provider account eligible to receive and pay out funds are separate prerequisites.

## Stage 2 scope

1. **Earn:** define one real, deliverable paid offer; record customer, order, scope, acceptance criteria, price, currency, refund terms and evidence of delivery/acceptance. Leads, proposals and projected revenue are not earnings.
2. **Collect:** create a server-side payment request through exactly one approved provider. Hosted checkout only; no card data or provider secrets in the Android app.
3. **Verify:** accept payment events only after provider-specific webhook signature verification and provider/account, order, amount, currency, replay and idempotency checks.
4. **Settle:** independently query or reconcile provider settlement evidence. A browser redirect or a provider's initial payment-success status is not cleared cash.
5. **Account:** post immutable double-entry entries using integer minor units and a tenant-scoped idempotency key. Record gross amount, provider fees, refunds/chargebacks and tax/liability treatment separately.
6. **Reconcile:** match provider settlement reports to the payment records and journal; unresolved mismatches block funds from becoming withdrawable.
7. **Withdraw:** request a payout only from reconciled, cleared funds after reserves, fees, refunds, chargebacks and liabilities. Require explicit owner approval, a verified destination token/reference, Emergency STOP checks, idempotency and audit evidence. Mark paid only after provider-verified payout completion.

## Non-negotiable money states

- projected: estimate only; never a balance.
- payment_pending: checkout/payment initiated; not revenue or available funds.
- provider_confirmed: provider confirms customer payment; not necessarily settled.
- settled: provider settlement independently verified.
- ledger_posted: immutable journal entry exists.
- reconciled: settlement report and journal agree; only this state may contribute to cleared withdrawable funds.
- payout_requested / payout_approved / payout_submitted: not withdrawn.
- payout_paid: only after provider-verified payout completion and reconciliation.

No client-submitted field, screenshot, editable workspace value, transaction hash without exact order/amount/address binding, or provider redirect can independently create revenue or withdrawable balance.

## First-provider decision gate

Do not hard-code a provider until the owner confirms the legal merchant entity jurisdiction and the country of the business bank account that will receive settlements and payouts. The commercial pilot sequence is United States, then Nigeria, then worldwide; that does not imply the owner has a US legal entity or a provider account eligible for US merchant onboarding.

The first live provider must support the actual merchant entity, customer payment method/currency, settlement bank account, refunds/disputes, signed webhooks, settlement reporting and payouts to the verified destination. Start with one provider and one currency for the first pilot. Do not ask for or commit credentials in source control or chat.

## First-offer decision gate

Before live checkout, select one offer Jerry can genuinely deliver today, with documented scope, evidence, delivery process, customer acceptance and refund/cancellation policy. Do not sell a feature that exists only in the roadmap. The first paid pilot must have a real buyer and a deliverable that can be independently inspected.

## Security and operations

- Provider secrets stay in the server secret manager/environment; never in APK assets, logs, source control, or client responses.
- Webhook signature verification uses the exact raw request body and provider's documented timestamp/replay policy.
- Verify provider account identity, event ID, payment ID, order ID, amount, currency and expected status.
- Enforce unique tenant-scoped provider event IDs, payment references, payout references and idempotency keys.
- Use immutable journal entries and compensating reversals for refunds, disputes, chargebacks and payout reversals; never edit posted entries.
- Enforce owner authentication, shared Emergency STOP/execution lease, rate limits, audit logs, payout limits and explicit owner approval.
- Never spend a pending, unsettled, unreconciled or disputed balance.
- No live provider account creation, credential changes, live charge, refund, payout, production migration or deployment without separate explicit approval.

## Completion evidence

Stage 2 may claim live earning and withdrawal verified only when all of the following are attached to the same audited pilot:
1. customer order and accepted deliverable;
2. provider-side payment receipt and signed webhook verification;
3. provider settlement evidence;
4. immutable balanced journal postings for gross receipt, fees and relevant liabilities;
5. successful reconciliation to provider settlement report;
6. owner-approved payout to a verified destination;
7. provider-side payout completion evidence and corresponding journal/reconciliation record;
8. independent review of the full flow, replay, refunds, disputes, failure recovery, tenant isolation and Emergency STOP behavior.

Until every item passes, the feature status must remain NOT YET LIVE-VERIFIED. Passing unit tests, test-mode provider transactions, screenshots, APK installation, or a payment marked successful in a browser are not substitutes for a real settled payment and successful payout.

## Deferred to Stage 5

Multi-provider routing, multiple currencies, treasury, advanced tax automation, investment/brokerage functions, complex cash management, and broad international payout orchestration remain Stage 5. Stage 2 implements only the minimum secure end-to-end pilot pathway.
