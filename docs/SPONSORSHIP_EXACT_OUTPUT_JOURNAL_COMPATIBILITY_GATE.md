# S4.93 — Exact Bitcoin output to wallet journal compatibility gate

## Decision

Automatic sponsorship-to-wallet-journal linking is eligible only when one Bitcoin Mainnet transaction contains exactly one output paying any currently configured receiving address owned by the target Jerry workspace, and that output's exact integer satoshi value equals the sponsorship receipt amount and the wallet transaction amount that generated the existing journal entry.

This is a narrow compatibility rule for reuse of the existing aggregate wallet journal entry. It does not establish that every Bitcoin transaction can be attributed to one sponsorship. If the transaction pays two or more configured workspace receiving outputs, or the exact output cannot be proven, it is not eligible for automatic linkage. No proportional allocation, amount matching by coincidence, or manual override is allowed by this contract.

## Source-reconciled current behavior

Reviewed at the S4.92 head:

- `src/lib/bitcoinSettlement.ts` validates the txid, exact satoshi-convertible submitted amount and receiving-address set, then sums every `vout` whose `scriptpubkey_address` matches any configured address. It returns only `valid` and aggregate `receivedSatoshis`; it does not return an output index, output script, selected address or count.
- The `/api/wallet/record-income` route obtains the Blockstream transaction details and calls that aggregate validator. It creates a `WalletTransaction` with the caller's amount and tx hash, but no output index or output-level evidence. The wallet approval is created separately.
- `WalletTransaction` has no `voutIndex`, output script, output value, or output-verifier digest.
- `ensureWalletTransactionJournaled` converts the wallet transaction amount to satoshis and posts the wallet journal lines under a transaction/cycle/block idempotency key. The journal entry therefore represents the aggregate wallet transaction amount, not an identified output.
- The existing finality/reorg path identifies a transaction confirmation generation using txid-backed wallet transaction identity, cycle and block evidence. It does not identify an output leg.

Therefore, the existing code does **not** currently prove exact-output-to-journal compatibility. This contract defines a future eligibility gate; it does not claim the current endpoint satisfies it.

## Exact-output eligibility predicate

A future verifier must receive the full transaction details and the exact receiving-address snapshot used for the owner-scoped verification. It must reject unless all of the following are true:

1. The normalized txid is exactly 64 lowercase hexadecimal characters and equals the transaction details txid.
2. The transaction is confirmed on Bitcoin Mainnet, has a block height/hash, and meets the current six-confirmation finality policy at verification time.
3. The receiving-address snapshot is resolved from the authenticated owner's workspace, and is revalidated against the current workspace before persistence. An address added after the snapshot cannot silently become eligible.
4. The transaction's `vout` is an array. Its array position is used as the canonical `vout_index`; never trust an unverified client-supplied output index.
5. Exactly one output in the entire transaction pays any address in the captured configured receiving-address set. Count outputs, not distinct addresses. Two outputs to the same address are still two output legs and must be rejected.
6. That one output has a valid supported address and canonical scriptPubKey representation, and its value is a non-negative safe integer number of satoshis.
7. The selected output value equals the sponsorship receipt amount exactly in integer satoshis. Decimal BTC is display/input only; no floating-point arithmetic may define the persisted amount.
8. The wallet transaction amount, after the existing strict BTC-to-satoshi conversion, equals that same output value exactly. This proves the existing wallet journal entry's amount can represent this single leg.
9. The exact output has not already been consumed by another sponsorship submission, wallet credit or source-reference leg. Duplicate transaction/output delivery is an idempotent replay only when every immutable binding is identical.
10. The evidence snapshot, verifier version, receiving address, output index, scriptPubKey digest, output value, txid and finality block identity are committed in an immutable owner-bound evidence record before it can be used for linking.

If any predicate fails, return an explicit ineligible/ambiguous result. Do not silently downgrade to aggregate matching.

## Output identity and canonical evidence

The canonical chain identity is `(network_id = bitcoin-mainnet, txid, vout_index)`. The output index is the zero-based position in the transaction's canonical `vout` array. Persist:

- internal owner ID and authenticated owner UID binding;
- sponsorship submission ID and pledged terms/approval digest;
- network ID, normalized txid and vout index;
- receiving address and exact scriptPubKey bytes or canonical hex plus SHA-256 digest;
- integer output value in satoshis and asset BTC;
- complete transaction-details response digest and verifier implementation/version;
- captured receiving-address-set digest;
- confirmation block height/hash, tip height and observed confirmation depth;
- verification time, evidence object ID/digest and immutable idempotency identity.

A response digest is an integrity commitment to bytes received; it is not a provider signature or cryptographic proof of inclusion. The current Blockstream HTTPS response remains an external data source. A later trust-model review must specify provider availability, TLS trust, corroboration, freshness and independent verification. Do not label this record provider-signed or cryptographic attestation.

The database must enforce uniqueness of the chain output identity across sponsorship source legs. It must also enforce owner-bound references to the submission and evidence. The same `txid/vout` cannot be credited twice merely because a second request uses a different idempotency key.

## Compatibility with the existing wallet journal

For an eligible single-output transaction, the current wallet journal's aggregate transaction amount equals the one selected output by construction. The linker may then resolve the existing journal entry by the exact deterministic confirmation-generation idempotency key and internal owner ID.

Before linking, verify:

- exactly one posted journal entry matches the wallet transaction's exact confirmed generation;
- it is owned by the same internal user ID;
- `status = 'posted'`, `reversal_of IS NULL`, and no posted reversal targets it;
- its BTC wallet debit and BTC settlement-income credit equal the selected integer satoshis exactly, under the explicitly approved accounting mapping;
- its idempotency key binds the same wallet transaction ID, journal cycle and verified block identity;
- no other source-reference leg already consumes this output or journal posting.

If any check fails, keep the sponsorship in `settlement_confirmed_unjournaled` or `disputed_or_ambiguous`. Never create a new sponsorship-specific journal posting to make the mismatch disappear. Do not link a multi-output aggregate entry to one output even if the selected output alone happens to equal the aggregate only through an arithmetic coincidence; the unique-output predicate is mandatory.

The current journal account mapping `asset:btc:wallet` / `income:btc:settlement` is the existing wallet's BTC settlement mapping, not a qualified accounting classification for every sponsorship instrument. The separate classification-policy approval and mapping gates remain mandatory before revenue recognition or restricted-fund treatment.

## Persistence and transaction boundary requirements

A future implementation must use an immutable evidence/output-leg record and an immutable source-reference record, or an equivalent reviewed schema that enforces the same constraints. The source-reference database boundary must validate the persisted evidence itself; it must not trust caller-supplied booleans, output amounts, journal IDs, or a caller-provided digest without re-reading the bound rows.

The short linking transaction must use one PoolClient:

1. `BEGIN`.
2. Acquire the shared execution STOP lease on that same client.
3. Revalidate owner, pledge, evidence digest, exact output identity, finality snapshot, policy/mapping version and approval binding.
4. Resolve and lock the existing posted wallet journal entry by owner and exact generation key; validate its journal lines and reversal state.
5. Enforce unique output consumption and one-to-one source-reference binding.
6. Insert the immutable source reference and append the existing shared hash-linked security audit on the same client.
7. `COMMIT`; rollback all link/audit changes on any failure.

Do not hold the STOP row lock during Blockstream calls or evidence downloads. Network verification occurs before the transaction; the transaction revalidates the durable evidence and relevant mutable state. STOP is checked again at every later lifecycle mutation. A STOP release does not auto-replay work.

## Reorg and replay rules

- Exact replay with the same owner, submission, txid/vout, value, evidence, policy, approval and journal generation returns the original immutable record.
- Same output identity with any changed binding is a conflict and requires owner review; it is not a second receipt.
- A reorg before linking blocks creation of a settled source reference.
- A reorg after linking appends an immutable lifecycle event pointing to the exact wallet reversal entry for the linked confirmation generation. It does not delete or rewrite the original output/evidence/source-reference records.
- Reconfirmation after a reorg is a new wallet cycle/block generation and requires fresh finality verification. It must not silently reactivate the previous generation.
- Journal posting/reversal remains owned by the existing wallet outbox and wallet journaler. Sponsorship only links to the already-posted journal and reversal entries; it must not create duplicate postings or reversals.

## Required tests before runtime implementation

Use disposable PostgreSQL and synthetic chain fixtures only:

- one matching output, exact amount, exact wallet amount: eligible;
- no matching output, two matching outputs to different addresses, two outputs to the same address: ineligible;
- selected output amount differs from submitted sponsorship amount or wallet aggregate: ineligible;
- duplicate receiving address in the configuration does not mask two distinct outputs;
- missing/invalid txid, missing vout, malformed script, negative/fractional/unsafe satoshi value: fail closed;
- stale receiving-address snapshot or changed owner: fail closed;
- duplicate txid/vout across different submissions or idempotency keys: unique constraint rejects;
- duplicate exact replay: returns same evidence/reference identity;
- journal entry absent, non-posted, reversed, wrong owner, wrong generation or wrong satoshi lines: no link;
- link/audit rollback leaves the existing wallet journal and outbox untouched;
- STOP before/during link prevents link mutation; no external I/O occurs while STOP lease is held;
- reorg/reconfirmation binds the exact reversal and new generation without duplicate journal activity;
- no pending, pledged, unjournaled, ambiguous, reversed or disputed receipt is counted as settled cash or realized revenue.

## Explicit non-goals

This is a design/compatibility gate only. No runtime validator change, WalletTransaction field, migration, database function, endpoint, evidence row, source-reference row, wallet transaction, approval, journal posting, classification activation, revenue recognition, settlement, sponsor communication, payment, production database operation, deployment, credential change or phone operation is performed or authorized by this stage.
