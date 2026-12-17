# S4.92 — Wallet outbox and journal recovery contract for sponsorship linkage

## Status and scope

Documentation-only source-reconciled contract. This document records the behavior observed at the S4.91 source commit and defines the safe integration boundary for a future sponsorship settlement reference. It does not change runtime behavior.

The existing wallet journal outbox remains the sole producer/retry mechanism for wallet-to-journal postings. Sponsorship must not create a second wallet posting or a parallel retry queue for the same Bitcoin receipt.

## Source findings at the reviewed commit

Reviewed `src/db/walletJournalOutbox.ts`, `src/db/walletJournal.ts`, `src/db/journal.ts`, `src/db/executionControl.ts`, `src/lib/walletJournalPolicy.ts`, the outbox/journal integration tests, migrations `0006`, `0011`, `0012`, and `PHASE2.46_WALLET_TO_JOURNAL_INTEGRATION.md`.

1. **Durable event identity.** Outbox uniqueness is `(user_id, event_key)`. The event key binds wallet transaction ID, confirmed/reorg event, journal cycle and verified block identity. A journal posting uses a separate deterministic key: `wallet-tx:<transaction-id>:confirmed:<cycle/block identity>`; legacy cycle-zero fallback is deliberately narrow.
2. **At-least-once delivery with idempotent journal posting.** The worker claims pending rows and stale processing rows, increments attempts, and fences ownership with a UUID `claim_token`. It locks and rechecks the current claim before posting. A stale worker cannot post after its claim has been superseded.
3. **Separate transactions are intentional today.** The worker holds an outbox client transaction while `ensureWalletTransactionJournaled` uses its own pool queries and `postJournalEntry` opens another client/transaction. The worker also holds a shared execution lease while processing. The journal posting independently acquires the shared STOP lease in its own transaction. Therefore the journal commit and outbox `processed` marker are not one atomic PostgreSQL commit. The Phase 2.46 note explicitly describes a repairable inconsistency window.
4. **Crash recovery exists.** If the journal commit succeeds but the outbox marker is not committed, a later worker retries the same journal idempotency key, receives the same posted entry, and can mark the outbox row processed. The integration test simulates this precise crash window and asserts one posted entry.
5. **Retry and stale-claim recovery.** Failed processing returns the current claim to pending with bounded exponential backoff (15 seconds initially, capped at one hour). Processing rows older than five minutes can be reclaimed. A changed claim token fences the former worker. Repeated failures are surfaced for owner review; acknowledgement is audit-only and does not mutate the financial event.
6. **STOP behavior.** Claiming and posting/finalization are admitted under the shared execution lease. An aborted worker returns unstarted claimed rows to pending. The database lease is held across protected work; the journal's own transaction also takes its canonical STOP lease. A STOP must not be bypassed by a sponsorship-side posting or by a retry path.
7. **Reorg lifecycle.** A reorg event has a distinct outbox event key. The journaler finds the exact confirmed generation and creates an immutable, idempotent reversal. A later reconfirmation in a new cycle/block receives a new posting identity. Reorg reversal and reconfirmation must remain linked to the exact generation, not merely the transaction ID.
8. **No durable journal ID on the outbox row.** The worker receives `journalEntryId` from the wallet journaler but currently does not persist it in `wallet_journal_outbox`. A future sponsorship link must resolve the canonical journal row from its deterministic owner-scoped idempotency key and verify it, or introduce a reviewed durable mapping; it must not guess from amount/date or counterparty.
9. **Output granularity mismatch remains.** The S4.91 adapter contract selects one exact Bitcoin `txid/vout` output. The current wallet validator aggregates value paid to configured receiving addresses and the wallet transaction model/journal key do not persist a selected `vout`. A journal entry can represent the aggregate wallet transaction. Consequently an exact output leg cannot automatically be treated as the amount of the existing journal entry when a transaction has multiple matching outputs or the wallet amount differs from the selected output.

## Required sponsorship state model

A verified chain observation is not yet a journal-linked settled sponsorship receipt. Keep these concepts separate:

- `pledged`: owner-approved obligation; not cash, wallet balance, journal posting or realized revenue.
- `settlement_confirmed_unjournaled`: exact output verification and required finality have passed, but the existing wallet journal entry has not yet been found and verified. This is an internal recovery state, not `settled`.
- `settled_linked`: the existing wallet journal entry is posted, owner-matched, confirmed-generation-matched, not itself a reversal, not already reversed, and its BTC journal lines exactly reconcile to the sponsorship receipt amount under the approved mapping; the immutable sponsorship source reference and audit are committed.
- `reorged_or_reversed`: the linked confirmation generation lost finality and the existing wallet reversal has been verified and linked through an append-only lifecycle event. Do not delete or rewrite the original source reference.
- `disputed_or_ambiguous`: evidence, output granularity, journal mapping, generation, or reversal relationship cannot be proven. No automatic settlement/revenue recognition.

Do not expose `settled` as a synonym for a chain confirmation or an outbox row marked processed.

## Canonical integration decision

**Reuse the existing wallet journal posting. Do not post a second sponsorship journal entry for a receipt already represented by the wallet journal.**

For a candidate receipt, the future sponsorship linker must:

1. Verify the exact output leg using the S4.91 rail adapter, including owner/pledge/evidence binding and current finality.
2. Confirm that the wallet transaction representation is for that same owner and transaction generation. The existing wallet aggregate must be demonstrably equal to the sponsorship leg under a reviewed single-output eligibility rule. If not, mark it ambiguous/ineligible; do not link an aggregate posting to a smaller output.
3. Wait for or trigger the existing outbox worker. Do not bypass its durable retry/fencing behavior.
4. Resolve exactly one posted journal entry for the exact deterministic confirmed-generation idempotency key, scoped by the internal owner ID. Verify the request's expected BTC debit/credit lines, integer satoshis, status `posted`, `reversal_of IS NULL`, and absence of a posted reversal targeting it. Reject zero or multiple matches and legacy ambiguity.
5. In a new, short, caller-owned PostgreSQL transaction, acquire the shared STOP lease on that same client, revalidate the journal entry, wallet generation, sponsorship pledge, evidence and immutable classification/mapping references, insert the immutable sponsorship-to-journal source reference through the narrow database boundary, append the shared audit on that same client, then commit. No network call while holding the STOP row lock.
6. If the journal entry later reverses, append the sponsorship reversal/reorg lifecycle reference to the exact original journal entry and its exact reversal. Do not create a second compensating posting if the wallet reorg worker already created the reversal.

The link transaction must be idempotent. Repeating the same verified source/journal binding returns the same source-reference identity. Reusing the source identity with a different owner, output, amount, generation, evidence digest, policy digest or journal entry is a hard conflict.

## Failure and recovery matrix

| Failure window | Durable state that may exist | Required recovery |
|---|---|---|
| Chain verification succeeds; wallet transaction/outbox not durably recorded | Sponsorship may only have a verification observation | Do not mark settled. Reconcile the authoritative wallet producer path; no direct sponsorship credit. |
| Wallet transaction/outbox recorded; worker has not claimed it | Outbox pending | Leave sponsorship in `settlement_confirmed_unjournaled`; let the existing worker process it. |
| Worker claimed; process dies before journal commit | Outbox processing with claim token; no journal entry | After stale-claim timeout, a new worker reclaims with a new token and processes normally. |
| Journal commit succeeds; outbox processed marker/commit fails | Journal entry posted; outbox pending or stale processing | Retry same outbox event. Journal idempotency must return the same entry; then finalize outbox. Never create another posting. |
| Outbox processed; sponsorship link transaction has not run | Journal entry posted; no source reference | Retry the sponsorship linker by deterministic journal key and exact output binding. Do not repost. |
| Source-reference insert or shared audit fails | Existing wallet journal entry remains posted; link transaction rolls back | Retry only the link transaction. The existing journal entry is the source of truth; do not reverse or repost it because linkage failed. |
| Source reference commits; response is lost | Existing journal entry and immutable source reference exist | Exact idempotent retry returns the same reference; conflicting replay fails. |
| STOP engages before worker claim/post/finalize | Event remains pending or is returned to pending; no new protected posting should pass the lease | Preserve payload and retry state. Resume requires the existing owner-controlled STOP process; no automatic replay merely because STOP is released. |
| STOP engages during link transaction | STOP transition waits on the same-client lease; link either commits before STOP or rolls back | Never hold lease across network I/O. Recheck STOP on every later mutation. |
| Reorg before source reference exists | Wallet reorg event may reverse the exact confirmed generation | Do not create a settled sponsorship link to a reversed generation. Mark ambiguous/reorged and retain evidence history. |
| Reorg after source reference exists | Original source reference and wallet reversal remain immutable | Append a lifecycle event linking the exact reversal entry; suspend recognition as required by approved policy. No duplicate reversal posting. |
| Reconfirmation after reorg | New cycle/block and new journal idempotency key | Treat as a new confirmation generation; require fresh exact output verification and a new source-reference leg. Never reactivate the old generation silently. |
| Multiple matching receiving outputs or aggregate amount mismatch | Wallet journal may reflect aggregate value, not selected vout | Block automatic link until the exact-output-to-journal amount mapping is proven or a separately reviewed per-output accounting design exists. |

## Required acceptance tests before runtime implementation

All tests must use a disposable PostgreSQL database and synthetic Bitcoin fixtures; no production wallet, live chain payment, or production database.

- Crash after journal commit and before outbox finalization: replay yields the same journal entry ID and one posted entry.
- Outbox claim expires and is reclaimed: stale claim token cannot post or finalize; current claim can.
- Outbox processed but source reference absent: linker finds the existing exact journal entry and inserts one reference without posting another entry.
- Journal entry missing, draft, reversed, already reversed, wrong owner, wrong idempotency key, wrong cycle/block, wrong satoshi amount or wrong line mapping: link fails closed.
- Multiple outputs to configured receiving addresses and aggregate/output mismatch: no automatic source reference.
- Link insert/audit rollback: source reference absent after rollback; wallet journal entry and processed outbox remain unchanged; exact retry links it.
- Exact link replay returns same reference; conflicting replay is rejected.
- STOP engaged before and during link: no mutation passes the same-client lease; no network call occurs while lease is held.
- Reorg before/after linking: exact confirmation generation and exact reversal are linked once; a later cycle is independent.
- Pending, pledged, unjournaled, reversed, disputed and ambiguous receipts never enter settled cash or realized revenue.
- Tenant isolation and audit-chain continuity hold for every transition.

## Explicit blockers and non-goals

- Current wallet transaction schema/model does not retain selected `vout`; current validator aggregates outputs. The single-output eligibility rule and evidence binding must be implemented and tested before any automatic sponsorship link.
- Outbox does not persist the resulting journal entry ID. Deterministic journal-key resolution is the current viable read path; a persisted mapping would require separate schema/security review.
- The existing outbox/journal boundary is retryable, not atomic. Do not describe it as exactly-once or as one PostgreSQL transaction.
- Existing wallet transaction approval and sponsorship `financial_commitment` approval are separate. One must not substitute for the other.
- No generic fiat rail is established. This contract applies only to the existing Bitcoin Mainnet path.
- No runtime adapter, migration, DB function, endpoint, source-reference row, settlement approval, wallet credit, journal posting, accounting classification, revenue recognition, sponsor communication, payment, production DB operation, deployment, credential change or phone operation is authorized or performed by this stage.
