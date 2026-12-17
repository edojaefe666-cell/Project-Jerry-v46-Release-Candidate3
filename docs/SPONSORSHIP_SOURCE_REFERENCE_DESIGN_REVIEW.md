# S4.77 — Sponsorship Source-Reference Design Review

## Review target

- Design: S4.75 `SPONSORSHIP_JOURNAL_SOURCE_REFERENCE_DESIGN.md`
- Journal API: PR #112, head `a0f2a3630cc13723545edb5d8a4fc6c666b2a7cb`
- Source review: PR #114, head `9d1072842543f2116e94e8165be938fe6f2373cf`
- Review type: source/design inspection only; no database was connected or mutated.

## Confirmed foundations

The S4.75 design correctly requires a stable provider-issued settlement identity, owner-bound evidence, exact asset/atomic-unit amount, immutable payload digest, and same-transaction STOP-fenced journal/reference/audit/lifecycle writes.

The inspected S4.74 API provides the needed transaction composition point: caller-owned journal post/reversal methods acquire the canonical shared STOP lease on the supplied PoolClient and do not manage transaction lifecycle. The public wrappers retain their own BEGIN/COMMIT/ROLLBACK/release behavior. The journal implementation normalizes amounts to integer atomic units and validates double-entry balance separately for each asset.

The existing sponsorship pledge path is deliberately not settlement: it binds an owner-approved financial commitment to immutable offer terms and evidence, but does not post a journal entry or establish received funds.

## Additional design gaps to close before a source-reference migration

### 1. Define the accounting-side amount mapping

S4.75 requires the journal entry to match the verified settlement amount and asset, but does not yet define how a future database constraint or trusted posting service identifies that amount inside a balanced multi-line journal entry.

Before implementation, the accounting policy must specify:
- which exact account code(s) represent the incoming settlement asset/clearing side;
- whether the reference binds gross received amount, net credited amount, or both;
- how provider fees, bank charges, withholding, FX conversion, and partial receipts are represented as separate lines or separate settlement events;
- the direction and sign convention for the source-linked line;
- how the immutable source reference proves the selected journal line(s) sum to the provider-verified amount without accepting an arbitrary balanced entry.

Do not infer an income/revenue account or assume every sponsorship is unrestricted revenue. Restricted grants, reimbursements, conditional sponsorships, and repayable support may require different accounting classification. Pending and pledged amounts remain excluded from cash, realized revenue, and spending capacity.

### 2. Define a verifiable settlement-attestation contract

A provider transaction ID or uploaded document alone is insufficient. The future verifier contract must identify:
- the trusted provider/rail and supported jurisdiction/currency;
- the authenticated API, signed webhook, bank statement feed, or other authoritative source;
- how provider identity, account beneficiary, amount, currency, fees, finality and reversal state are authenticated;
- freshness/expiry and replay protection;
- canonical event serialization and digest algorithm/version;
- how verification credentials and verifier software are governed and rotated;
- how a later reversal, recall, dispute, or chargeback is discovered and reconciled.

The attestation must be produced outside the open database transaction, then its owner, submission, provider source identity, amount, asset, evidence digest, verifier version and freshness must be revalidated atomically before posting. Never hold the STOP lease while waiting on a provider network call.

### 3. Specify settlement lifecycle and partial/multiple receipts

The current pledge model supports a single pending-to-pledged commitment. It does not establish whether a pledge may be funded by one receipt, multiple installments, or partial receipts. The future contract must explicitly choose and enforce the model.

If installments are supported, each provider settlement event needs its own unique source identity and journal posting; cumulative settled amount must never exceed the approved commitment unless a separately approved amendment exists. A single source event cannot be consumed twice, and a submission's lifecycle must not be marked fully settled until the approved completion condition is met.

### 4. Preserve one-transaction atomicity

The S4.75 transaction sequence remains appropriate, with these details made mandatory:
- one PoolClient and explicit caller-owned BEGIN;
- canonical STOP lease acquired first and held through COMMIT/ROLLBACK;
- owner-scoped row locks and unique provider-source identity enforced by PostgreSQL;
- `postJournalEntryInTransaction(client, input)` only, never the public transaction-owning wrapper;
- source-reference insert, lifecycle transition and shared audit on that same client;
- exact retry returns the original result only when every immutable binding matches;
- any audit, journal, source-reference or lifecycle failure rolls back the entire transaction.

All provider calls and evidence downloads remain outside the transaction. Revalidate their immutable digests and bindings inside the transaction.

### 5. Test the accounting and provider failure modes

In addition to the S4.75 test list, disposable PostgreSQL tests must cover:
- wrong settlement-side account, wrong direction, gross/net mismatch and fee allocation;
- partial receipt, duplicate installment, overfunding and exact completion;
- stale, forged, replayed or wrong-beneficiary verifier attestations;
- provider reversal/recall after initial finality;
- concurrent duplicate source events and concurrent settlement attempts;
- source-reference uniqueness and accounting classification under owner isolation;
- rollback after journal posting when reference insert, lifecycle transition or shared audit fails.

## Current evidence and gate status

For PR #112 exact head `a0f2a3630cc13723545edb5d8a4fc6c666b2a7cb`:
- Jerry CI run `50130953463`: success.
- CodeQL run `50130953605`: success.
- Android Native Verification run `50130953469`: still in progress at this review; emulator smoke test was running. It is not a pass.

PR #112 head was rechecked and had not changed at review time. PRs #112, #113 and #114 remain draft and unmerged. An Android emulator result, even if successful, does not establish installation on the owner's physical Infinix phone.

## Disposition

S4.75 is a sound high-level relational/atomicity direction, but it is not yet implementation-complete. The accounting-side amount mapping, settlement attestation trust contract, supported rail, lifecycle for partial/multiple receipts, and accounting classification remain mandatory design decisions.

No source-reference migration, settlement adapter, endpoint, fiat/bank integration, wallet credit, revenue recognition, sponsor contact, payment, production database change, deployment, phone operation, or financial obligation is introduced or authorized by this review.

Keep the source-reference work design-only until:
1. PR #112 exact-head Android verification completes successfully and the head remains unchanged;
2. a supported settlement rail and authoritative verification contract are independently established;
3. the accounting policy and partial/multiple receipt model are explicitly specified;
4. the implementation plan includes the disposable-PostgreSQL gates above.

This review is not merge approval, owner acceptance of a sponsorship, or production-readiness clearance.
