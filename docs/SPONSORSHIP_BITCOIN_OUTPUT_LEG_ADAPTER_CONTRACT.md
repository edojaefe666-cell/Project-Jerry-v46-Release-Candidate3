# S4.91 — Sponsorship Bitcoin Output-Leg Adapter Contract

## Purpose and decision

Define the narrow sponsorship adapter that reuses Jerry's existing Bitcoin Mainnet wallet verification and journal infrastructure without creating a second wallet, generic settlement engine, approval engine or accounting ledger.

This is a documentation and acceptance-contract stage only. It is not an implementation, live chain verification, database migration or production-readiness claim.

**Initial scope: one sponsorship receipt leg equals one exact Bitcoin transaction output (vout).** Multi-output aggregation, multiple receiving addresses for one sponsorship leg, and multi-asset settlement are out of scope until separately designed and approved.

## Source facts this contract addresses

The current `validateIncomingBitcoinPayment` validates txid and exact total satoshis paid to any configured receiving address. It aggregates matching outputs and returns only the total; it does not return a selected output index or canonical output identity.

The wallet transaction type stores tx hash, amount, network, block height/hash, confirmation depth, approval ID and journal cycle. It does not persist a vout, exact output script, verifier version or normalized evidence digest.

The approval-time finality policy refreshes the current transaction status and block/tip and checks the original block height/hash and six-confirmation threshold. The wallet journal bridge uses its own idempotency identity and currently posts through a separate public journal call. The durable wallet outbox is explicitly asynchronous relative to wallet state.

Accordingly, the sponsorship adapter must add the missing *sponsorship-specific linkage contract* without changing the established wallet behavior implicitly.

## Canonical settlement-leg identity

A source leg is uniquely identified by this tuple:

- `network_id`: fixed canonical identifier `bitcoin-mainnet`, not a user-supplied display string.
- `txid`: normalized lowercase 64-character transaction ID.
- `vout_index`: non-negative integer output index within that transaction.

The tuple `(network_id, txid, vout_index)` is globally unique for a chain output and must be protected by a database unique constraint. A separate owner-scoped uniqueness rule prevents the same output from being linked to two sponsorship submissions owned by the same Jerry owner. A stronger global uniqueness rule is preferred if Jerry's wallet and sponsorship records share the same canonical receipt registry.

The persisted leg also binds:
- exact output value as positive integer satoshis;
- exact output scriptPubKey hex, and decoded address only as a display/lookup attribute where available;
- transaction version/locktime only if returned and needed by the selected normalized verifier;
- block height and block hash at verification;
- observed tip height and calculated confirmation depth;
- verifier identifier/version and evidence schema version;
- canonical normalized-evidence SHA-256 digest;
- provider/source identifier and observation timestamp;
- wallet transaction ID and existing wallet approval ID;
- sponsorship submission ID, owner identity, immutable pledge terms hash and pledge approval ID;
- evidence-object ID/digest and activated classification/mapping digests, once those foundations exist;
- journal entry ID and exact asset/atomic amount.

Do not use counterparty name, note, approximate fiat value, amount-only matching, or transaction hash without vout as the source identity.

## Admission and finality contract

1. Authenticate the owner and load the pending wallet settlement and sponsorship submission using owner-scoped server-side queries.
2. Require wallet state to be owner-approved/confirmed under the existing wallet settlement approval workflow. A pending wallet record is not a settled receipt.
3. Require a pledged sponsorship submission with exact immutable terms and the existing consumed `financial_commitment` approval. Wallet settlement approval and sponsorship commitment approval are distinct authorities and cannot substitute for each other.
4. Refresh the raw transaction, status and chain tip from the existing Bitcoin Mainnet verification provider outside the short database transaction.
5. Verify the returned txid; validate every output structure; select the exact requested vout; require its scriptPubKey to match the workspace's configured receiving script/address; require positive safe-integer satoshis; require exact equality with the pledged BTC amount after exact decimal-to-satoshi conversion.
6. Require confirmed status, a valid block height/hash and at least the current six-confirmation policy. Compare the refreshed block identity with the block identity already bound to the approved wallet transaction. Any mismatch, missing data, provider disagreement or stale snapshot fails closed.
7. Canonicalize a versioned normalized evidence object and calculate SHA-256 over its exact canonical bytes. Persist the verifier version, source, snapshot, digest and observation time. The digest is an integrity commitment to recorded data; it is not a provider signature or cryptographic inclusion proof.
8. Before commit, revalidate the captured wallet and sponsorship snapshots under the database transaction. If either changed, reject and retry from fresh evidence.

The existing provider API response is a trusted-source observation over HTTPS, not a portable signed attestation. The system must describe it accurately as a verifier-produced evidence record. Any stronger trust claim requires an explicitly approved independent verification design.

## Amount, fee and classification invariants

- Store BTC receipt value in integer satoshis. Never use floating-point BTC or USD as the authoritative amount.
- The selected vout value is the gross on-chain receipt for that leg. Network miner fee is a transaction-level sender cost and must not be subtracted from the value paid to the recipient.
- A sponsorship amount must equal the exact vout satoshi value for the initial one-output model. If the pledged terms are denominated in USD or another asset, do not infer conversion from the optional Coinbase spot quote. A separately approved, timestamped FX policy and quote evidence would be required.
- The existing BTC/USD quote is valuation context only; it is not proof of receipt and must not determine the authoritative settlement amount.
- Confirmed BTC receipt is not automatically unrestricted cash, realized revenue, profit, or spendable balance. Classification and restriction release remain separate, unresolved approved-policy transitions.

## Replay, uniqueness and idempotency

- Unique canonical source identity: `(network_id, txid, vout_index)`.
- One source output can be linked to at most one sponsorship settlement leg. A retry with identical canonical payload returns the original result without another journal posting or audit mutation.
- Reusing the same identity with a different owner, submission, terms digest, amount, evidence digest, classification digest or journal identity is a hard conflict.
- A different idempotency key must not bypass the canonical output uniqueness constraint.
- Wallet journal and sponsorship journal paths must share a deduplication strategy. Before creating any sponsorship journal entry, query the existing wallet journal mapping for the same wallet transaction/cycle and determine whether the existing posted entry can be referenced safely. Never post the same receipt a second time merely because sponsorship linking is a separate workflow.
- The source-reference relation must distinguish a link to an existing posted wallet journal entry from a newly created sponsorship-specific posting. This is an unresolved schema choice; the implementation must not assume one entry per receipt until the wallet-journal relationship and accounting dimensions are approved.

## Reorganisation, replacement and reversal lifecycle

The source leg is immutable. Do not update its block hash, vout, amount, verifier evidence or linked journal entry in place.

- If refreshed finality disappears or block identity changes, mark the source leg as disputed/reorged through a new append-only lifecycle event and suspend its eligibility for new recognition or spending decisions.
- Reverse any posted journal entry using the existing journal reversal primitive and link the reversal entry to the original entry and source leg.
- If the same output later reconfirms, record a new verification generation linked to the earlier generation. Do not overwrite the earlier observation or reuse its journal idempotency key.
- If a replacement payment uses a different txid/vout, it is a new source leg, not a mutation of the old one.
- Reversal or reorg does not erase the pledge, automatically cancel contractual obligations, release restrictions, or decide whether revenue is recognized. Those require separate policy and owner/reviewer decisions.
- A provider outage or stale response is `verification_unavailable`, not proof of reversal and not permission to treat the old record as newly verified.

## Database and transaction boundary

The eventual implementation must use one caller-owned PoolClient transaction:

1. `BEGIN`.
2. Acquire the shared execution lease on that same client before locking sponsorship/journal rows; fail closed if Emergency STOP is engaged.
3. Lock and revalidate the owner-scoped wallet settlement, sponsorship pledge, approval bindings, evidence digest, policy/mapping digests and finality snapshot.
4. Either reference the already-posted eligible journal entry or call the existing `postJournalEntryInTransaction` with the approved idempotency key. Do not call the public wrapper that opens another transaction.
5. Invoke a narrowly scoped database transition that enforces owner, exact output identity, positive integer satoshis, posted non-reversal journal state, exact per-asset amount, unique constraints and immutable source bindings.
6. Append the existing shared hash-linked security audit using the same client.
7. `COMMIT`; on any error, `ROLLBACK`.

External network calls must not occur while holding the STOP row lock. Re-fetch/verify outside the transaction, then compare the captured snapshot under lock. The database transaction is the final mutation boundary; it cannot prove external chain truth by itself.

Runtime must not own the source-reference table or have unrestricted UPDATE/DELETE/TRUNCATE. Prefer SELECT-only runtime access plus a narrowly scoped SECURITY DEFINER transition function owned by the migration/table-owner role, fixed search_path, PUBLIC execute revoked and explicit runtime EXECUTE grant. Function must validate caller/owner context and must not trust arbitrary caller-supplied “verified” booleans. Verify effective grants and role memberships in disposable PostgreSQL bootstrap before any migration is considered.

## Acceptance test contract

Tests must run against disposable PostgreSQL and mocked deterministic provider responses; no production records or real payments.

1. Exact single vout to configured address accepted; exact satoshi value preserved.
2. Wrong vout, wrong address/script, wrong txid, zero/negative/fractional/unsafe value rejected.
3. Two outputs to same address: selecting one vout does not silently aggregate them.
4. Two configured addresses: a payment to a different address cannot satisfy this leg.
5. Duplicate txid/vout across two submissions rejected even with different idempotency keys.
6. Same output exact retry returns the original result; changed payload retry conflicts.
7. Wallet pending approval cannot create sponsorship source leg.
8. Wallet approval alone cannot replace the pledge's financial-commitment approval.
9. Wrong owner, changed pledge terms, changed evidence digest or stale classification digest rejected.
10. Block hash/height change, confirmation depth below six, unconfirmed transaction or missing provider fields rejected.
11. Provider timeout/malformed response is unavailable and causes no mutation.
12. STOP engaged before transaction or raced during final commit causes rollback and no source link/journal/audit partial write.
13. Existing wallet outbox entry is detected; same receipt is not double-posted.
14. Journal entry must be posted, owner-matching, non-reversal and exact BTC asset/amount.
15. Journal posting, source-reference insertion and shared audit roll back together on injected failure.
16. Reorg appends immutable dispute/reversal lineage; reconfirmation creates a new generation.
17. Runtime direct UPDATE/DELETE/TRUNCATE and unauthorized INSERT are denied; function ownership, SECURITY DEFINER search_path and execute grants are verified.
18. Cross-owner read/write isolation and pagination completeness are tested.
19. Canonical evidence digest is stable across equivalent normalized provider responses and changes for any bound field mutation.
20. Report projections keep pending, pledged, confirmed receipt, reversed, restricted and recognized values distinct.

## Unresolved decisions — do not infer

- Whether a confirmed wallet transaction may be linked to one sponsorship submission only, or whether a single chain output can be split among multiple instruments. Initial contract chooses one-to-one.
- Whether existing wallet journal entry is the canonical journal posting or sponsorship must create a distinct classified posting. Must avoid duplicate double-entry accounting.
- Qualified independent reviewer role and evidence requirements.
- Activated accounting classification, accounts, fees, FX and restriction policy.
- Provider trust model, independent node/provider corroboration, outage and dispute policy.
- Legal recipient identity, instrument type, reporting jurisdiction and contractual treatment.

## Explicit non-goals

No runtime adapter, migration, DB function, endpoint, dashboard, provider integration, live chain query, wallet transaction, approval, journal posting, source-reference row, classification activation, revenue recognition, sponsor contact, payment, production DB change, deployment, credential change or phone operation. No tests are claimed as run or passed by this design document.
