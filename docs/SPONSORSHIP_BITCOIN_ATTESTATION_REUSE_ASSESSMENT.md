# S4.90 — Existing Bitcoin Settlement Attestation Reuse Assessment

## Status and scope

Source-level assessment only, based on the S4.89 branch source at commit `9198572131c3ddb8bfaf36fdf2880ab6793eadbe`. This document does not claim a live database inspection, provider guarantee, cryptographic proof, independent audit, or production readiness.

Question: can Jerry's existing Bitcoin Mainnet incoming-settlement path be reused as the trusted attestation for sponsorship settlement-to-journal linking without creating a duplicate wallet or settlement engine?

**Decision: reuse its Bitcoin verification policy and existing wallet settlement records as evidence inputs, but do not treat the current path as a sponsorship-ready, independently verifiable attestation or as an atomic settlement-to-journal source reference.** A narrow adapter/attestation boundary is still required.

## Source files inspected

- `server.ts`: `POST /api/wallet/commands/record-income` and `POST /api/approvals/:id/decision`.
- `src/lib/bitcoinSettlement.ts`: submitted tx hash, amount, configured receiving addresses and transaction outputs.
- `src/lib/settlementFinalityPolicy.ts`: approval-time finality refresh.
- `src/lib/settlementApproval.ts`: owner decision and eligibility for confirmed state.
- `src/lib/walletJournalPolicy.ts`: BTC / Bitcoin Mainnet journal eligibility.
- `src/db/walletJournal.ts`: wallet-to-journal bridge.
- `src/db/journal.ts`: caller-owned transaction posting primitives.
- `drizzle/0004_double_entry_journal.sql`, `0005_journal_posting_engine.sql`, `0006_wallet_journal_outbox.sql`: journal invariants and outbox boundary.

## What the existing path actually verifies

1. It accepts only BTC on Bitcoin Mainnet, a positive exact-satoshi amount, a 64-hex transaction hash, a counterparty and bounded note.
2. It retrieves transaction details, transaction status and current tip height from the public Blockstream API.
3. `validateIncomingBitcoinPayment` checks the returned txid matches the submitted hash and sums outputs paying to any configured workspace receiving address. That aggregate must equal the submitted amount in satoshis.
4. It requires a confirmed block with at least six confirmations and stores the verified block height/hash and confirmation depth.
5. It stores the transaction as `pending_approval`; a separate owner approval is required before the transaction becomes `confirmed`.
6. Approval refreshes the transaction status and tip, compares the stored block height/hash and confirmation depth, then binds the owner decision to a snapshot of the workspace transaction.
7. Reorg handling can reverse an already-posted wallet journal entry. The journal policy admits only BTC / Bitcoin Mainnet events.
8. Coinbase BTC/USD spot valuation is explicitly reference valuation, not proof of receipt.

These are useful existing controls. They should be reused rather than replaced with a second generic wallet or settlement engine.

## Material gaps for sponsorship attestation

### A. Provider response is not a portable attestation

The code consumes ordinary HTTPS JSON responses from Blockstream. The inspected source does not create a provider-signed receipt, cryptographic inclusion proof, independently retained raw response bundle, or versioned verifier attestation. TLS/API response validation is useful online verification, but it is not by itself a portable proof that a later source-reference function can independently validate.

The future adapter must record exactly what was checked, by which verifier version, against which provider/network, and when. If the chosen trust model relies on a public API, the owner/reviewer must explicitly approve that trust model; do not label it cryptographic proof.

### B. Payment output identity is aggregated, not leg-specific

The current validator sums every output in the transaction paying to any configured workspace receiving address. It does not return a canonical selected vout or bind a sponsorship submission to one output index/script/value. Multiple outputs or multiple receiving addresses can therefore form the accepted aggregate.

A sponsorship settlement leg needs a stable identity such as (network, txid, vout), exact script/address and exact satoshi value. The adapter must either:
- bind one exact output to one sponsorship settlement leg; or
- explicitly model an aggregate receipt as multiple independently identified output legs.

Do not silently treat a whole transaction hash as a unique payment leg.

### C. Submission identity and owner binding are not sponsorship-bound

The wallet record is attached to a workspace transaction and approval ID. The inspected wallet record-income path does not bind it to a sponsorship submission ID, immutable pledge terms hash, sponsorship evidence digest, activated classification version or accounting mapping digest. A wallet receipt must not be attached to a sponsorship merely because the amount/counterparty looks similar.

### D. Existing owner approval is not the sponsorship commitment approval

The wallet settlement approval is a workspace approval object with pending/approved/rejected decision. The sponsorship pledge path uses the shared `financial_commitment` approval store and exact scope consumption. Keep those meanings separate:
- wallet settlement approval authorizes confirmation of the wallet evidence under the existing workflow;
- sponsorship financial-commitment approval authorizes the exact pledge/obligation;
- any later journal-source-link transition must validate both required states and the exact immutable bindings, without consuming or substituting one approval for the other.

### E. Journal posting is asynchronous and separate today

`wallet_journal_outbox` explicitly records that wallet state and journal posting use separate transaction handles, with asynchronous retry. `ensureWalletTransactionJournaled` calls the public journal wrapper, which owns its own transaction. This is not the same atomic transaction as wallet-state mutation.

The newer `postJournalEntryInTransaction` API permits a future caller-owned transaction to combine journal posting with a source-reference row and audit. It does not retroactively make the existing wallet outbox atomic with sponsorship linking. Do not claim otherwise or bypass the outbox's recovery semantics.

### F. Reorg/reconfirmation lifecycle needs explicit source-reference lineage

The wallet code distinguishes journal cycles and block identities and reverses prior entries on reorg. A sponsorship source reference must preserve this history. It cannot simply point to the latest transaction status or be edited in place. Reversal, re-confirmation and any replacement output must create immutable linked lifecycle records and corresponding journal reversal/correction lineage.

## Recommended no-duplicate-engine integration

1. Keep `record-income`, existing Bitcoin finality validation, existing wallet approval, wallet transaction storage, outbox and wallet-to-journal policy as the authoritative Bitcoin wallet path.
2. Add a sponsorship-specific adapter that reads a confirmed wallet settlement and revalidates current finality before linking. It must require an explicit owner-scoped sponsorship submission and pledged terms.
3. Persist a canonical settlement-leg identity: Bitcoin Mainnet, txid, vout, receiving script/address, satoshis, block height/hash, confirmation depth, verifier version, observation time and a digest of the normalized evidence bundle.
4. Bind that leg to the exact sponsorship submission, pledge terms hash, owner, evidence digest, activated classification/mapping digests and journal source reference. Never infer a match from amount/counterparty alone.
5. Use one caller-owned PostgreSQL transaction for the sponsorship-specific transition: acquire the shared STOP lease on that client; revalidate owner, pledge, approval and immutable evidence metadata; validate the already-confirmed journal entry or post through `postJournalEntryInTransaction`; insert the narrowly controlled source-reference/leg record; append shared hash-linked audit; commit. Roll back all changes on failure.
6. Keep journal source-reference creation behind a narrowly scoped database function or equivalently constrained service/DB permission boundary. Runtime must not be able to manufacture a confirmed settlement or link an arbitrary journal entry by direct table INSERT.
7. Recheck Bitcoin finality immediately before committing the sponsorship link. Network I/O must occur outside the short database transaction; after network verification, revalidate the captured snapshot and STOP state inside the transaction. If the chain snapshot changed, fail closed and retry.
8. Preserve the wallet outbox as the existing recovery mechanism. If the sponsorship transition creates its own journal entry, use the caller-transaction journal API and an idempotency key derived from the exact settlement leg and sponsorship identity. Do not double-post an entry already created by the wallet outbox.
9. Reorg/dispute must suspend further use and append immutable reversal lineage; it must not erase the pledge, rewrite posted journal lines, or automatically release restricted funds or recognize revenue.

## Preconditions before runtime or migration work

- Decide and document the trust model for Blockstream/public API evidence, including provider outage, conflicting responses and verifier version governance.
- Define exact output-leg cardinality (single vout initially recommended) and duplicate/replay rules across wallet and sponsorship records.
- Define the authoritative relation between existing wallet journal entries and sponsorship journal entries so one receipt cannot be posted twice.
- Complete the activated accounting classification/account mapping and amount/fee treatment.
- Establish independent reviewer requirements and the owner approval scope.
- Verify deployed migration ownership, runtime grants, SECURITY DEFINER ownership/search_path, function ACLs and STOP lease behavior against a disposable PostgreSQL bootstrap. Source inspection is not proof of deployed grants.
- Add tests for two outputs, multi-address aggregation, wrong vout, duplicate txid/vout, changed pledge binding, stale finality, STOP races, outbox-vs-sponsorship double posting, reorg, reversal and exact retry.

## Acceptance decision

**Reuse existing Bitcoin path: yes, as the source of BTC wallet verification and lifecycle signals.**

**Reuse it as-is as a sponsorship attestation: no.**

**Create another wallet/settlement engine: no.**

**Proceed to a sponsorship-specific adapter design: yes, documentation and test-contract only until the preconditions above are resolved.**

## Explicit non-goals

No runtime code, migration, live database access/change, wallet record creation, approval creation/consumption, journal posting, source-reference insertion, sponsor/provider contact, payment, deployment, credential change or phone operation. No physical device or production behavior is claimed.
