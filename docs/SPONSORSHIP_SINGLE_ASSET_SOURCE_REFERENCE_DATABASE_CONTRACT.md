# S4.89 — Single-Asset Sponsorship Source-Reference Database Contract

## 1. Status

Documentation-only database contract based on source inspection through S4.88. It is not executable SQL, a migration, a live catalog inspection or proof of deployed permissions.

The first implementation is constrained to one settlement leg, one asset, one posted non-reversal journal entry and one immutable source-reference row. Multi-asset allocations, FX, fee netting and generalized settlement rails are out of scope.

## 2. Hard prerequisites

No migration may be authored or applied until all are resolved:

1. **Trusted settlement attestation:** no generic durable sponsorship settlement-attestation model currently exists. A rail-specific verifier must define authenticated provenance, beneficiary/receiving-account binding, transaction and leg identity, exact asset/network/amount, finality/freshness, replay behavior and reversal/dispute signals. A stored hash alone is not proof of authenticity.
2. **Approved classification and account mapping:** the classification registry and account-mapping activation path remain designs, not runtime policy. No account code or revenue treatment may be invented. An authorized policy must name the exact asset-specific receipt and offset accounts and their treatment.
3. **Instrument/installment identity:** current submission/pledge records do not provide a settled instrument/installment model. Stable owner-bound parent and leg identity must be specified.
4. **Qualified review:** where policy requires independent accounting review, reviewer authority and immutable attestation format must exist. Owner approval alone is not qualified independent review.
5. **Migration principal/runtime grants:** migrations 0029/0031 show the intended ownership and least-privilege pattern, but no live database catalog was queried. PostgreSQL 16/17 bootstrap and effective inherited-privilege tests must establish actual ownership and grants before rollout.

Until then, sponsorship records remain pending or pledged as appropriate; they do not become settled cash, wallet balance or recognized revenue.

## 3. Initial data contract

Illustrative logical fields only; final names/types require migration review.

### 3.1 Identity and ownership

- id: UUID primary key.
- owner_user_id: non-null internal users.id.
- submission_id: non-null reference to an owner-matching pledged sponsorship submission.
- settlement_leg_id: stable identity supplied by a future rail-specific attestation model; owner-bound and unique.
- journal_entry_id: non-null reference to an existing journal entry.
- idempotency_key: owner-scoped request identity.
- payload_hash: SHA-256 of the canonical validated request.
- created_at: server-generated immutable timestamp.

Required keys:
- composite owner FK (owner_user_id, submission_id) to an owner/id unique key on the sponsorship parent;
- composite owner FK (owner_user_id, journal_entry_id) to journal_entries(user_id,id);
- composite owner FK to the future settlement-attestation/leg parent;
- unique (owner_user_id, idempotency_key);
- unique canonical settlement-leg identity;
- unique (owner_user_id, journal_entry_id), preventing one journal entry being attributed to multiple receipts.

Do not add a nullable polymorphic provider_ref or trust free-text transaction IDs as identity. The rail model must define canonical identity and uniqueness first.

### 3.2 Single-asset amount binding

- asset_code and network (where relevant) are canonical, controlled values.
- asset_scale comes from an approved asset registry, not the client.
- received_amount_atomic is positive and within PostgreSQL BIGINT capacity.
- No floating point or implicit FX conversion.
- No cross-asset total.

Every line in the referenced journal entry must use exactly one asset, equal to the attested settlement asset. The posting must reconcile the received amount exactly to the approved receipt-side account mapping. The offset side must use the exact approved classification/mapping. The source reference does not decide whether that offset is revenue, restricted support, deferred income, reimbursement or another treatment.

Fees, withholding, conversion and net/gross differences are not silently absorbed. The first implementation should reject them unless the supported rail and approved mapping explicitly model them.

## 4. Database-enforced posting predicate

A source reference is insertable only if all conditions hold at the database boundary:

1. The parent submission belongs to owner_user_id and is pledged.
2. Exact pledge terms, approval scope and evidence digest still match the immutable pledge binding.
3. Settlement attestation is authenticated, owner-bound, fresh, final under the rail's versioned policy, bound to the intended beneficiary/receiving account, and not previously consumed or reversed.
4. Classification policy and account mapping are active immutable versions applicable to the receipt; required reviewer attestation is valid.
5. Journal entry belongs to the same owner, has status='posted', and reversal_of IS NULL.
6. Every journal line for the entry uses the single attested asset; no second asset group exists.
7. Asset-specific journal lines balance under the existing journal invariant.
8. Designated receipt-side account lines reconcile exactly to received_amount_atomic; approved offset mapping is exact and complete.
9. Journal idempotency key and request hash bind to settlement-leg identity and exact posting payload.
10. No existing source reference consumes the settlement leg or journal entry.
11. Shared Emergency STOP lease is held in the same transaction.
12. Existing shared audit append commits in that same transaction.

The database must enforce status, reversal, asset, amount, ownership, uniqueness and STOP conditions independently of the service. Use a narrow table-owner-owned SECURITY DEFINER transition function with fixed safe search_path, PUBLIC execution revoked, only the required runtime EXECUTE grant, and explicit owner/privilege preflight. Do not grant jerry_runtime direct INSERT, UPDATE, DELETE or TRUNCATE on the reference table.

## 5. Transaction API contract

The operation uses exactly one PoolClient:

1. Complete network/provider verification before opening the transaction. Persist/authenticate the verifier result using a separately designed rail-specific mechanism.
2. Acquire PoolClient and BEGIN.
3. Acquire the canonical shared STOP lease on this client before locking submission/journal rows.
4. Revalidate pledged submission, evidence digest, attestation, policy/mapping and reviewer evidence on this client.
5. Create the journal entry with postJournalEntryInTransaction(client, input); do not call the public wrapper that opens and commits its own transaction.
6. Invoke the narrow source-reference transition using the same client. It validates the posted entry and exact single-asset reconciliation. Reacquiring the shared STOP lease in the same transaction is permitted only after disposable PostgreSQL tests verify lock behavior and ordering.
7. Append the existing shared security audit with appendSharedSecurityAuditInTransaction(client, ...) on that client.
8. Commit. Any failure rolls back journal entry, source reference, attestation consumption and audit together.

Do not hold a transaction open during network calls. Do not perform sponsor contact, external notifications, payment or wallet side effects in this operation.

## 6. Idempotency and lifecycle

- Exact retry with the same owner, settlement leg and canonical payload returns the original reference and journal identity; no second journal entry or duplicate success audit.
- Same idempotency key with changed payload is a conflict.
- Same settlement leg with a different key remains a duplicate conflict.
- Same journal entry cannot be attributed to a second settlement leg.
- Source identity collision pointing to another owner or journal entry is an integrity/security failure.
- Source-reference row is append-only.
- Refund, chargeback, dispute, provider reversal or chain reorganization is represented by separate immutable event/attestation and linked journal reversal/correction; the original reference is never rewritten.
- A reversal entry is not eligible as the original receipt posting.
- Reversal does not silently release restrictions or rewrite recognition.

## 7. Privilege and ownership contract

Follow the existing sponsorship hardening pattern, subject to fresh bootstrap verification:

- Table owned by controlled migration/table-owner principal, never jerry_runtime.
- Revoke table privileges from PUBLIC and runtime; grant runtime SELECT only.
- No runtime direct INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER.
- Transition function owned by table owner/migration principal, SECURITY DEFINER, fixed search_path.
- Revoke function EXECUTE from PUBLIC; grant only the narrow runtime entry point.
- Function owner has only required SELECT and STOP-lease EXECUTE rights.
- Reject missing role, unexpected owner, elevated runtime attributes, inherited unauthorized privileges or unsafe role membership.
- Verify effective grants for runtime and all inherited login roles.
- Preserve existing audit protections and use the transaction-scoped audit helper.

Do not guess or hard-code a different database role. Migration must discover and validate the ownership model used by bootstrap.

## 8. Required disposable PostgreSQL test matrix

Before runtime implementation is complete, test against isolated PostgreSQL 16 and 17:

- valid one-asset posted entry and exact receipt amount;
- wrong owner/submission/evidence/attestation;
- pending rather than pledged submission;
- stale, unauthenticated, wrong-beneficiary or replayed attestation;
- draft entry, reversal entry and missing entry;
- multi-asset entry rejected;
- wrong asset, amount, receipt account or mapping digest;
- fees/withholding/nonzero conversion rejected unless explicitly supported;
- duplicate settlement leg and duplicate journal entry;
- exact retry and changed-payload conflict;
- concurrent duplicate attempts;
- STOP enabled, missing STOP row and STOP race;
- audit failure rolls back journal posting and reference;
- direct runtime INSERT bypass rejected;
- runtime and inherited login roles cannot UPDATE/DELETE/TRUNCATE;
- table/function owner and PUBLIC EXECUTE checks;
- reversal/refund/dispute leaves original reference immutable;
- failures leave no partial journal/reference/audit/consumption state.

CI evidence must attach to the exact PR head. Documentation or another commit is not test evidence.

## 9. Explicit non-goals

This contract creates no migration, table, function, route, runtime code, provider adapter, attestation, approval, classification policy, account mapping, settlement, journal entry, wallet credit, revenue recognition, restriction release, sponsor communication, payment, production DB change, deployment, credential change or phone operation.

## 10. Exit criteria for S4.90

Resolve attestation and policy prerequisites and prove the single-asset accounting mapping before authoring a migration. If these prerequisites remain absent, the correct outcome is a documented blocker—not a permissive schema that can manufacture settlement provenance.
