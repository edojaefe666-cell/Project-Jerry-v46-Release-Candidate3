# S4.87 — Immutable Sponsorship Settlement-to-Journal Source Reference Design

## 1. Purpose and status

This document defines a proposed, immutable relationship between a verified sponsorship settlement leg and the existing double-entry journal. It is a design contract only.

It does not create a migration, table, function, API, provider adapter, settlement record, journal posting, wallet credit, revenue recognition or policy decision. No live database was queried or changed.

The design builds on the existing sponsorship submission/pledge, private evidence, shared approval/audit, shared execution-control and journal systems. It must not create a second journal, wallet, approval or audit engine.

## 2. Core decision

A sponsorship settlement source reference is a durable accounting-provenance link, not a settlement verifier and not a revenue classification.

The proposed relation is created only after a supported settlement rail has independently verified a final incoming receipt and the existing policy/approval gates have authorized the corresponding accounting treatment.

**Cardinality:** one canonical verified settlement leg maps to exactly one posted journal entry. One posted journal entry may be referenced by at most one canonical settlement leg. A provider transaction containing multiple separately received outputs/legs is represented by multiple distinct settlement-leg identities and corresponding journal entries. Partial installments are separate legs. Fees or withholding must be represented as explicit amount components and journal lines under an approved mapping; they must not be silently netted or treated as separate receipts without a rail-specific identity.

A source reference does not itself move money, create a journal entry, make a wallet balance, or declare revenue.

## 3. Relationship graph

```text
Owner
  └── Sponsorship submission
        └── Approved pledge (immutable terms/scope/evidence digests)
              └── Settlement instrument / installment (future model)
                    └── Rail attestation + verified settlement leg (future model)
                          └── Immutable settlement-journal source reference
                                └── Existing posted journal entry
                                      └── Optional linked reversal entry
```

Every edge must be enforced with owner-bound database constraints or verified in the same transaction. A sponsor name, amount, memo, date, free-text reference or workspace JSON is never sufficient to construct an authoritative edge.

The source reference is not a substitute for:
- pledge approval and immutable terms;
- rail-specific settlement verification and finality;
- versioned accounting classification and account mapping;
- restriction/recognition decisions;
- the existing journal's balanced-posting rules.

## 4. Proposed logical record

The following is a logical contract, not final SQL or a migration schema. Names and types are illustrative and require source-level review before implementation.

### 4.1 Identity and ownership

| Field | Requirement |
|---|---|
| `id` | Stable UUID primary key |
| `owner_user_id` | Internal owner ID; mandatory |
| `submission_id` | Mandatory owner-bound FK to the pledged sponsorship submission |
| `instrument_id` | Future owner-bound instrument identity; required when instrument model exists |
| `installment_id` | Nullable only for instruments with no installment schedule; otherwise exact installment FK |
| `created_at` | Server-generated UTC timestamp; immutable |

The table must have a unique key on `(owner_user_id, id)` to support composite foreign keys from dependent relations. Every foreign key to an owner-scoped parent must include the owner ID; do not rely on application-only tenant filters.

### 4.2 Stable rail/source identity

| Field | Requirement |
|---|---|
| `rail` | Explicit supported rail enum/version; never arbitrary free text |
| `provider` | Explicit provider identifier under a controlled registry |
| `provider_account_ref_digest` | Digest/token of the configured receiving/beneficiary account identity; never raw secret credentials |
| `provider_transaction_id` | Exact provider transaction identity |
| `provider_leg_id` | Exact output/transfer/receipt leg identity within transaction |
| `source_identity_digest` | Server-computed canonical digest over rail, provider, account identity digest, transaction ID and leg ID |
| `attestation_version` | Version of rail-specific verifier contract |
| `attestation_digest` | Digest of immutable verification evidence/decision package |
| `finality_reference` | Rail-specific finality reference, such as confirmed block identity where applicable; not a generic confirmation count |

Uniqueness must prevent the same canonical source leg being linked twice, including retries and concurrent requests. The unique key must include the owner and the canonical rail/provider/account/transaction/leg identity. A second unique constraint on the canonical source identity digest is useful as a defense-in-depth invariant, but digest uniqueness must not replace exact identity validation.

Provider transaction IDs and leg IDs must be treated as opaque strings with strict length/character bounds. Never assume every rail has a numeric output index. A rail adapter must define its canonical leg identity and stable replay semantics.

### 4.3 Amount and asset

| Field | Requirement |
|---|---|
| `asset_code` | Canonical asset/currency identifier and network where relevant |
| `asset_scale` | Explicit atomic-unit scale from a controlled asset registry |
| `received_amount_atomic` | Positive integer amount actually received for this leg |
| `gross_amount_atomic` | Optional exact gross amount only when independently supported by rail evidence |
| `fee_amount_atomic` | Optional explicit fee amount under rail evidence and approved mapping |
| `withheld_amount_atomic` | Optional explicit withholding amount only when evidenced |
| `amount_components_digest` | Digest of canonical component set and its verifier source |

Amounts must use integer atomic units (or a separately approved exact-decimal scheme when the asset has no atomic-unit representation). Floating point is prohibited. Asset code, scale and network must be explicit; same ticker on different networks is not the same asset.

No implicit FX conversion is permitted. A reference market quote is not a receipt. Cross-asset totals must remain separate unless a separately approved FX conversion record provides exact source, timestamp, rate, fees, destination amount, policy binding and owner approval.

For a simple receipt where gross and fee are both known in the same asset, the rail-specific contract may assert `gross = received + fee + withheld`. That identity is not universal and must not be imposed on rails whose semantics differ. Unavailable components remain null/unknown, not zero.

### 4.4 Evidence and policy binding

| Field | Requirement |
|---|---|
| `settlement_evidence_object_id` | Owner-bound private evidence object when the verifier contract requires stored evidence |
| `settlement_evidence_sha256` | Digest of exact verified bytes or immutable attestation package |
| `pledge_terms_hash` | Exact terms digest from the approved pledge |
| `pledge_scope_hash` | Exact shared-approval scope hash consumed by the pledge transition |
| `classification_policy_id` | Immutable policy version identity, only after approved policy registry exists |
| `classification_policy_digest` | Exact policy content digest |
| `account_mapping_digest` | Exact approved account mapping version digest |
| `review_attestation_digest` | Independent qualified review evidence digest when required by policy |

Composite owner FKs must bind evidence and pledge records to the same owner. Evidence bytes must be re-downloaded and re-hashed where the private evidence verifier requires it. A digest proves byte integrity relative to stored metadata; it does not prove that a receipt is genuine or final.

The policy and mapping references are required before a source reference can support an accounting/revenue conclusion. If the registry has not been implemented and approved, the settlement may remain verified operationally but must not be reported as classified/recognized revenue.

## 5. Journal relationship and accounting invariants

The proposed source-reference table must reference the existing journal entry using a composite owner-bound FK such as `(owner_user_id, journal_entry_id)` to the journal's existing owner/entry unique key. It must not duplicate journal lines, balances or account metadata.

Required invariants:

1. Referenced journal entry exists, belongs to the same owner and is already posted.
2. Referenced journal entry is not a draft, void or reversal entry.
3. Journal entry has the expected immutable source idempotency identity or an explicitly bound posting key.
4. The entry's lines balance independently for every asset, using the existing journal's posting rules.
5. The settlement leg's asset and received atomic amount reconcile to the approved posting mapping. If gross, fees or withholding are separately posted, every component must reconcile exactly under the policy mapping.
6. No journal entry is linked to more than one settlement leg.
7. No settlement leg is linked to more than one journal entry.
8. Reversal entries remain linked to the original journal entry through the existing reversal relationship. The source reference is not rewritten or deleted when a reversal occurs.
9. A reversal/chargeback/refund has its own immutable event/source identity and linked correction or reversal journal entry; it does not overwrite the original settlement evidence.
10. Cross-asset balancing cannot use one asset's debit to offset another asset's credit.
11. Pending, pledged, unverified or disputed receipts cannot receive a settled-source reference.
12. Restricted amounts remain identified by the classification/restriction subsystem and are not made unrestricted by this link.

**Important:** The journal entry's balanced state proves internal debit/credit equality. It does not by itself prove that the entry represents the correct sponsorship, the right accounting treatment, a final receipt, or recognized revenue.

## 6. Transaction and concurrency boundary

Creation must occur inside one caller-owned database transaction and one PoolClient:

1. Acquire a PoolClient and begin a transaction.
2. Acquire the existing shared execution STOP lease on that same client. A missing or stopped control row fails closed.
3. Lock and revalidate the owner-scoped pledged submission and exact terms/scope/evidence digests.
4. Revalidate the supported rail's settlement attestation and canonical transaction/leg identity. External provider calls must have completed before the transaction; the transaction must validate a durable, authenticated verifier result and its freshness/version.
5. Revalidate that the exact approved classification/mapping version is active and applicable, and that required qualified review evidence is valid.
6. Verify the journal entry was posted in the same transaction, or create it using the existing caller-transaction journal primitive on this same client. No second pool client may be opened.
7. Insert the immutable source reference and enforce uniqueness/FKs/check constraints.
8. Append the existing shared security audit event using the transaction-scoped helper on the same client.
9. Commit. On any error, roll back the journal entry, source reference and audit append together.

Do not hold a database transaction open while waiting on a network/provider call. Provider verification is an external preflight; its signed/durable result must be revalidated for owner, target, freshness, transaction/leg identity, finality and verifier version inside the transaction.

The order of row/advisory locks must match existing journal, approval and execution-control conventions to avoid deadlocks. A source-reference insert must never bypass the shared STOP lease.

## 7. Idempotency, duplicate and replay behavior

- Canonical source identity is unique independent of client idempotency key.
- Client idempotency key is owner-scoped and bound to a canonical payload digest.
- Exact retry returns the already-created source reference and journal entry identity without another posting or audit side effect.
- Same key with changed payload returns conflict.
- Same provider leg with a different client key is still rejected as duplicate.
- Same transaction with distinct verified legs is permitted only when the rail adapter proves they are distinct canonical legs.
- Replayed or stale attestation cannot create a second source reference.
- A journal idempotency key must be bound to the same source identity and exact posting payload.
- A duplicate provider source identity pointing at a different journal entry is a critical integrity conflict, never an automatic merge.

## 8. Immutability, corrections and lifecycle

The source reference is append-only after creation. Runtime role must not update/delete/truncate it. Corrections are represented by new immutable records/events and linked journal reversals, not mutation of the historical source reference.

Separate event records or linked relations are required for:
- provider dispute or challenge;
- chain reorganization or settlement finality loss;
- refund/chargeback;
- reversal/correction;
- restricted-balance release;
- policy suspension or retirement impact;
- accounting reclassification approved under the applicable governance.

The original source reference remains intact. A disputed/reversed source remains visible in historical reports with its current lifecycle overlay and linked correction records. A new report snapshot must reflect the event; a previous report version is never overwritten.

## 9. Read-only report semantics

A report may include a settlement in the verified-settlement schedule only when all of these are true:
- the rail is in an explicitly supported verifier registry;
- the attestation is authenticated, current and final under that rail's policy;
- the canonical provider transaction/leg identity is unique;
- owner, pledge, amount, asset and evidence bindings match;
- no dispute/reversal/finality-loss event invalidates the receipt;
- source reference exists and links to the exact posted journal entry, if the schedule is an accounting-reconciled schedule.

The report must distinguish:
- verified receipt amount;
- gross/fee/withholding components when evidenced;
- amount posted to journal;
- restricted amount;
- amount recognized under an approved policy;
- reversed/refunded/disputed amounts;
- unlinked or unresolved exceptions.

A verified receipt without a journal link may appear in an operational settlement schedule as **verified but not journal-reconciled**. It must not be silently included in a reconciled accounting total. A journal entry without a source reference appears as an orphan/unmatched journal item. Neither side should be inferred from amount/date/name.

Pending and pledged remain outside settled cash, wallet balance and realized revenue. Settlement alone does not establish revenue recognition.

## 10. Required database test matrix before implementation

All tests must run against disposable PostgreSQL with the real migration chain and an isolated evidence store.

| Test | Expected result |
|---|---|
| Valid owner-matched pledged receipt and posted journal entry | One source reference commits |
| Owner A submission linked to Owner B evidence | Composite FK/service validation rejects |
| Owner A source reference linked to Owner B journal entry | Composite FK rejects |
| Duplicate canonical provider transaction/leg identity | Unique conflict; no second posting |
| Same transaction, two distinct verified legs | Separate references allowed only with distinct rail identity |
| Same idempotency key, same payload | Exact replay returns original |
| Same idempotency key, changed payload | Conflict; no mutation |
| Same source identity, alternate idempotency key | Duplicate conflict |
| Journal entry not posted | Rejected |
| Journal entry has wrong asset or amount | Rejected |
| Journal entry unbalanced per asset | Existing journal gate rejects |
| Journal entry already linked to another source leg | Unique conflict |
| Settlement not final/unsupported/disputed | No reconciled source reference |
| Evidence digest mismatch or legacy NULL where required | Rejected or explicitly unverified; never trusted |
| Stale pledge terms or policy/mapping digest | Rejected |
| Missing policy registry/reviewer evidence | No recognized-revenue conclusion |
| STOP active before transaction | Rejected, no rows/audit/posting |
| STOP races with source-reference creation | Shared lease serializes; no unsafe commit |
| Audit append fails | Entire transaction rolls back |
| Journal posting fails | Source reference and audit roll back |
| Caller transaction rollback | Journal and source reference both disappear |
| Concurrent exact retries | One canonical source reference and one journal entry |
| Reversal/chargeback event | Original link immutable; separate correction/reversal lineage |
| Cross-asset amount substitution | Rejected; no conversion inferred |
| Read-only report | All source, journal, wallet, approval and audit rows unchanged |

Tests must also assert exact before/after row counts, audit-chain head, STOP state/epoch and journal balances. No test may point at production credentials or live provider endpoints.

## 11. Decisions still required before schema implementation

The following are unresolved and must not be silently chosen by engineering:

1. Whether an existing recipient legal-entity registry can be reused.
2. Which settlement rails Jerry will support for sponsorship and the independent evidence/finality contract for each.
3. Whether one journal entry per settlement leg is the accepted accounting boundary, including treatment of fees and withholding.
4. How instrument schedules, partial receipts, restricted support and in-kind sponsorship are represented.
5. Which qualified reviewer roles and evidence are required for each accounting classification/jurisdiction.
6. Which account mappings and reporting frameworks are approved.
7. How disputes, refunds, chargebacks and reorgs affect prior reporting and restriction balances.

These are architecture/accounting decisions for a separate review and, where appropriate, explicit owner approval. This design does not claim that such approvals exist.

## 12. Explicit non-goals and safety boundary

No migration, table, trigger, function, API, provider adapter, settlement verifier, journal posting, source reference, wallet credit, accounting classification, revenue recognition, restriction release, approval, sponsor contact, payment, production database access/change, deployment, credential change or phone operation was performed.

This document is not a financial statement, tax/accounting opinion, settlement proof or permission to accept or spend sponsorship funds.

## 13. Gate to S4.88

Before writing a migration:
- independently review this cardinality and identity design against the actual journal schema and all supported source rails;
- settle the P0 accounting/rail questions above;
- decide whether the source reference belongs in a dedicated relation or an existing immutable provenance subsystem;
- prepare exact migration ownership/grants/append-only controls and rollback plan;
- implement only on a disposable database with synthetic data and the S4.85 independent oracle.

The implementation must remain draft/unmerged until exact-commit migration, PostgreSQL, tenant-isolation, journal, STOP-race, audit rollback, CodeQL and Android regression evidence is available. No production deployment or database migration is implied.
