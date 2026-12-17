# S4.76 — Caller-Transaction Journal API Source Review

## Review target

- PR: #112, S4.74 caller-transaction journal API
- Reviewed head: `a0f2a3630cc13723545edb5d8a4fc6c666b2a7cb`
- Base: PR #111 / `cf10cec1d8d47815342e7b0dc5c065307da47726`
- Review type: source inspection and workflow evidence only; no database was connected or mutated.

## Source findings

### STOP lease and transaction ownership

The caller-owned functions `postJournalEntryInTransaction(client, input)` and `reversePostedJournalEntryInTransaction(client, input)` acquire `public.jerry_acquire_execution_lease()` using the exact supplied client. The function is SECURITY DEFINER, has a fixed `pg_catalog, public` search path, is owned by the dedicated non-login `jerry_execution_control_owner`, is not executable by PUBLIC, and grants execution to `jerry_runtime`.

The SQL function selects the singleton control row `FOR SHARE`. The lock survives function return until the surrounding transaction completes. The owner transition path takes `FOR UPDATE` on the same row, so STOP cannot commit in the middle of a protected journal transaction. Missing control state fails closed; a stopped latch raises an error.

### Caller transaction guard

After acquiring the lease, the journal API checks `pg_current_xact_id_if_assigned()`. The lease's row-level lock assigns a transaction ID in an explicit caller transaction. In autocommit mode, the lease statement ends and releases its row lock before the following statement; the transaction ID is then unassigned, so the guard rejects the call. This is consistent with the PostgreSQL 16/17 CI matrix used by this repository.

The caller-owned functions do not begin, commit, roll back, or release the supplied client. The existing public wrappers begin a transaction, delegate to the caller-owned API, commit/rollback, and release their own client.

### Journal integrity and idempotency

The implementation uses the same client for owner lookup, advisory idempotency lock, draft entry, account/line inserts, and transition to posted. It hashes normalized journal content and rejects a reused idempotency key with changed content. Reversal uses a tenant-scoped lock, locks the original posted entry, and preserves the original entry by creating a separate reversal.

The migration history adds a deferred balance check and protects posted journal entries/lines against mutation. The existing reversal model remains append-only.

### Integration test coverage inspected

The integration test includes:
- STOP rejection with no partial journal entry;
- a concurrent STOP transition waiting on an in-flight lease;
- rejection of autocommit use of the caller-owned API;
- caller rollback removing a provisional posting;
- caller rollback removing a provisional reversal;
- idempotent posting/reversal and tenant isolation;
- existing journal/outbox lifecycle regression coverage.

These are source-level test assertions. They are not represented here as locally executed tests.

## Exact-head CI snapshot

For reviewed commit `a0f2a3630cc13723545edb5d8a4fc6c666b2a7cb`:

| Workflow | Run | Observed result |
|---|---:|---|
| Jerry CI | 50130953463 | success |
| CodeQL JavaScript/TypeScript | 50130953605 | success |
| CodeQL Java/Kotlin | 50130953605 | in progress at review |
| Android Native Verification | 50130953469 | in progress at review |

The two in-progress jobs are not pass evidence. Recheck the exact head before any implementation or merge decision. Android emulator verification, when complete, does not prove installation on the owner's physical Infinix phone.

## Review disposition

The inspected transaction design is coherent with the existing shared STOP row-lock contract and appears suitable as the foundation for future same-transaction sponsorship source-reference work, subject to the remaining exact-head checks completing successfully and independent review of any new implementation.

This is not a merge approval or production-readiness finding. PR #112 remains draft/unmerged. No migration, settlement adapter, fiat/bank rail, production DB operation, deployment, sponsor contact, payment, or phone operation is authorized by this review.

## Next gates

1. Confirm CodeQL Java/Kotlin and Android Native Verification complete successfully on the exact reviewed head.
2. Recheck PR #112 head and diff have not changed since this review.
3. Keep the S4.75 source-reference work design-only until a verifiable settlement rail contract exists.
4. Before any source-reference migration, implement disposable-PostgreSQL tests for owner-bound FKs, posted journal/amount/asset consistency, source uniqueness, atomic rollback, audit failure rollback, STOP races, and immutable runtime permissions.
