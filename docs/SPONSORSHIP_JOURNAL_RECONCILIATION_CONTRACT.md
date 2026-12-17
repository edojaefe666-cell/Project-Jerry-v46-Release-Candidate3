# Sponsorship-to-Journal Reconciliation Contract

**Stage:** S4.70  
**Status:** Design contract only; no schema or runtime settlement implementation is authorized by this document.  
**Depends on:** S4.69 settlement and revenue-recognition boundary (PR #108).

## 1. Purpose and current architecture

This contract defines how a future independently verified sponsorship settlement can be linked exactly once to Jerry's existing double-entry journal without creating a parallel ledger or double-counting wallet balances and revenue.

The existing journal foundation:
- validates integer atomic-unit amounts and balances debit/credit totals separately for each asset;
- uses tenant-scoped posting and idempotency bound to a canonical payload digest;
- seals posted entries as immutable;
- creates reversals as new linked entries with debit and credit lines swapped.

The existing realized-revenue policy is narrower: verified Bitcoin Mainnet business-revenue transactions, owner approval, on-chain verification and finality, fresh BTC/USD valuation, and matching journal evidence. It is not a general sponsorship or bank-transfer policy.

The journal schema currently has no sponsorship/venture foreign key. A free-text memo, description, uploaded receipt, client workspace field, or wallet display balance is not an authoritative correlation.

## 2. Canonical source identity

Before settlement implementation, add a narrow immutable source-reference relation (or an equivalently reviewed schema extension) that links a verified settlement source to exactly one journal entry. Do not retrofit authoritative meaning into unstructured journal descriptions.

The logical record must contain at least:
- internal owner/tenant identity and authenticated owner UID binding;
- source type fixed to `sponsorship_settlement`;
- immutable sponsorship submission ID and pledge ID;
- supported provider/rail identifier and receiving-account/destination identity;
- provider settlement transaction identity, plus a stable settlement-leg identity if and only if partial/split payments are later supported;
- exact asset/currency and integer atomic-unit amount;
- canonical provider evidence digest and canonical posting-payload digest;
- journal entry ID, journal entry owner, and posting timestamp;
- created-at and audit correlation identifiers.

Required uniqueness and integrity:
- one source-reference record per canonical settlement identity;
- one journal entry may not be attached to two different settlement sources;
- one provider transaction identity for a receiving destination cannot settle multiple sponsorship submissions;
- composite owner-scoped foreign keys must prevent cross-tenant references;
- journal entry and source reference must agree on owner, asset, amount, and immutable posting payload;
- records become immutable after commit; corrections use a new reversal/correction record, never mutation of the original correlation.

Provider identity must be scoped carefully. A provider transaction ID alone may not be globally unique across providers, accounts, or networks. The unique key must include the authoritative provider/rail and receiving destination/account scope, with canonical normalization rules documented for that rail.

## 3. One settlement, one posting

For the initial implementation, use the conservative one-verified-settlement-to-one-journal-entry rule:
- one independently verified full settlement identity maps to one journal posting;
- an exact retry returns the existing settlement and journal linkage;
- a retry with a changed amount, currency, destination, submission, provider identity, evidence digest, or posting payload returns conflict;
- a provider settlement already linked elsewhere is rejected;
- no journal entry is created for pending, pledged, or unverified settlement claims.

Partial, split, and overpayments are not enabled by this rule. They require a separately reviewed settlement-allocation model with stable per-leg identities, explicit aggregation rules, cumulative amount bounds, and their own idempotency and reversal behavior. Until that model exists, such cases remain unrecognized and require owner review. Do not silently create multiple journal entries or treat a partial payment as full settlement.

## 4. Amounts, assets, and balanced posting

- Persist amounts as integer atomic units, never binary floating-point values.
- The rail adapter must define the asset's decimal precision and canonical atomic-unit conversion. Reject ambiguous precision, rounding, unsupported currency, or values outside database integer limits.
- The journal must balance debits and credits independently for each asset, as the existing journal validator requires.
- Do not net different currencies or assets in a single balancing calculation.
- Any FX conversion requires a separate authoritative quote, source, timestamp, precision, and approval policy. It must not be inferred from a dashboard USD estimate.
- A posting template must be approved for each settlement classification before live use. This contract does not prescribe or authorize specific accounting accounts.

## 5. Atomic transaction boundary

A future settlement-to-journal service must perform durable changes in one database transaction using one PoolClient:

1. Authenticate owner and load the exact pledged sponsorship and immutable approved terms.
2. Retrieve authoritative settlement evidence from the supported rail before opening the database transaction; verify provider authentication, finality, receiving destination, identity, amount, and currency.
3. Begin the transaction and acquire the canonical shared Emergency STOP lease on that same client.
4. Lock and revalidate owner, pledge, terms hash, provider identity, evidence digest, destination, amount, asset, and settlement state.
5. Reject missing or engaged STOP; fail closed on unavailable shared execution-control state.
6. Consume any required exact-scope existing approval using the transaction-scoped approval primitive on the same client. Do not create a new approval engine.
7. Create or retrieve the existing journal posting using deterministic idempotency derived from the immutable settlement identity and canonical payload.
8. Insert the immutable source-reference row and mark the settlement as settled only after journal posting and all integrity checks succeed.
9. Append the existing hash-linked audit event in the same transaction.
10. Commit. Any failure rolls back settlement state, journal posting, source linkage, approval consumption, and audit additions together.

Never hold the STOP lease while calling a remote provider. Remote evidence retrieval happens first; all material facts are revalidated against locked durable records before posting. No network call, sponsor contact, wallet transfer, or other external side effect occurs before commit.

The source-reference insert, journal idempotency record, settlement transition, approval consumption, and audit append must have a single consistent lock order documented and tested to avoid deadlocks. STOP release must not automatically replay queued financial work.

## 6. Reconciliation and duplicate prevention

A reconciliation query/report must compare, by owner, settlement source, provider identity, asset, amount, and journal entry:
- verified provider settlements;
- sponsorship settlement records;
- immutable source-reference rows;
- posted journal entries and their line totals;
- any linked reversal or dispute records.

It must surface (not silently repair) at least:
- verified provider settlement with no sponsorship record;
- sponsorship marked settled without a source reference;
- source reference without a posted journal entry;
- duplicate provider identity or duplicate journal linkage;
- owner, asset, amount, or payload-hash mismatch;
- journal entry not balanced per asset;
- reversal, recall, dispute, or chargeback without corresponding status and accounting review;
- settlement and journal records whose timestamps or evidence provenance are inconsistent.

A dashboard must not add the same funds from the sponsorship table, wallet projection, and journal. The journal remains the accounting record; provider settlement is external evidence; the sponsorship record is the commercial relationship. Reconciliation joins them by immutable IDs and does not sum duplicate representations.

## 7. Revenue, wallet, and spending separation

A balanced journal posting proves accounting integrity, not automatically revenue recognition or spendability.

- Pending and pledged values remain excluded from settled cash, wallet balance, realized revenue, and available spending capacity.
- A submitted payment claim remains excluded until supported rail verification and atomic journal linkage succeed.
- A settled sponsorship payment is classified separately according to approved terms and accounting policy (for example, revenue, deferred income, liability, restricted funds, or another category).
- Revenue recognition may occur at a different time from cash receipt and must have its own approved rule, evidence, and audit trail.
- Do not add a sponsorship receipt to wallet balance merely because a journal posting exists. Wallet availability must continue to use its existing authoritative settlement and balance policy.
- Do not broaden the Bitcoin-specific realized-revenue policy to fiat or sponsorships by changing a label or bypassing its checks.
- Spending capacity requires its own existing authorization and settled-funds rules; a pledge or accounting classification is not spending approval.

## 8. Reversals, disputes, and corrections

Never update or delete an immutable posted journal entry or its source identity. A verified reversal, refund, chargeback, or correction must:
- be independently evidenced by the supported rail or authorized accounting source;
- reference the original provider settlement, sponsorship settlement, source-reference row, and journal entry;
- create a new immutable reversal journal entry using the existing reversal mechanism;
- record the reason, evidence digest, actor/approval where required, and hash-linked audit;
- update the settlement's derived available/recognized state only through a separately authorized, STOP-fenced transition;
- ensure reversed or disputed amounts are excluded from available settled funds and revenue until resolved.

A reversal does not erase the historical receipt or original posting. Partial reversals require a separately reviewed allocation model and are not enabled by this contract.

## 9. Required acceptance tests

Before implementation can be considered ready:
- exact settlement retry returns the original journal entry without another posting;
- changed-payload retry conflicts;
- one provider identity cannot settle two sponsorships or map to two journal entries;
- owner/tenant mismatch, wrong destination, amount, asset, currency, pledge, evidence, or provider is rejected;
- integer atomic-unit conversion rejects floats, excess precision, negative values, and overflow;
- journal is balanced independently per asset and tenant scoped;
- source reference, settlement transition, journal posting, approval consumption, and audit all roll back together on injected failures;
- missing/engaged STOP and concurrent STOP races fail closed;
- STOP lease is acquired on the same transaction client used for all durable mutations;
- no provider network call is made while holding the STOP lease;
- partial, split, overpayment, refund, dispute, and reversal cases are rejected or handled only by an explicitly approved policy;
- reversal creates a new linked journal entry and never mutates the original;
- pending, pledged, and unverified claims never affect cash, wallet, revenue, or spending totals;
- settled sponsorship cash is not double-counted across sponsorship, wallet, journal, and P&L projections;
- revenue classification remains separate from settlement and requires its own approved accounting policy;
- runtime roles cannot directly mutate immutable source links or invoke unauthorized transition functions;
- all tests use disposable local databases and synthetic provider fixtures, never production data or live funds.

## 10. Current disposition

**Sponsorship source-reference schema: not implemented.**  
**Sponsorship settlement adapter: not implemented.**  
**Fiat/bank settlement: not verified or enabled.**  
**Sponsorship journal posting: not implemented.**  
**Sponsorship revenue recognition: not enabled.**

S4.70 is a design contract only. The next implementation gate must inspect the actual journal schema and posting transaction, design the smallest owner-scoped immutable source-reference migration, and prove its rollback/idempotency/STOP behavior in disposable PostgreSQL before any settlement adapter or production action is considered.
