# S4.75 — Sponsorship-to-Journal Source Reference Design

## Status and scope

This document specifies a future, immutable reconciliation link between a sponsorship submission and an existing double-entry journal entry. It is a design contract only. It does not add a migration, settlement adapter, endpoint, journal posting, wallet credit, revenue recognition, sponsor communication, or financial authority.

The current lifecycle remains:

- `pending`: an owner-recorded offer with evidence.
- `pledged`: an owner-approved commitment under the exact immutable terms.
- Neither state is cash, a wallet balance, a journal posting, realized revenue, or spendable funds.
- A future `settled` state may be introduced only after a settlement rail is independently verified and the actual settlement is evidenced.

The existing journal is tenant-scoped and immutable after posting. Corrections use reversal entries. Journal amounts are integer atomic units, balanced per asset. Its current public posting wrappers own their transactions; S4.74 adds caller-owned transaction primitives so a future settlement service can coordinate a journal posting, source reference, and audit in one transaction.

## Required source-reference identity

A future reconciliation record must bind all of the following without relying on mutable client workspace state:

1. Sponsorship submission ID.
2. Internal owner/user ID and authenticated owner UID binding.
3. A stable, provider-issued settlement identity (or an independently verifiable bank/rail transaction identity) and the settlement rail/network.
4. The journal entry ID and tenant user ID.
5. Exact asset and integer atomic-unit amount posted.
6. Evidence object ID, owner-bound object key, byte size, and SHA-256 digest for the settlement evidence.
7. Immutable settlement event/payload digest and the verifier/version that established its status.
8. Creation timestamp and an idempotency identity derived from the canonical settlement source.

The provider settlement identity must be unique within its rail/network namespace. The submission may have at most one active settlement source reference. The journal entry may be referenced by at most one sponsorship settlement reference. These constraints prevent duplicate credit and cross-linking one journal posting to multiple sponsorships.

A pledge approval ID is not a settlement identity. A pledge terms hash, uploaded proposal, invoice, promise, remittance advice, screenshot, or owner-entered status is not proof that funds settled.

## Ownership and referential integrity

The future table must enforce tenant ownership in the database, not only in application code:

- A composite foreign key must bind the sponsorship submission to its owner.
- A composite foreign key must bind the journal entry to the same internal user.
- The journal entry must already be `posted`; draft entries cannot be linked.
- The linked journal entry must have the exact settlement asset and atomic-unit amount represented by the verified source.
- The link must not permit a source for one owner to reference another owner's submission or journal entry.
- Provider identity uniqueness must include the rail/network namespace.
- The immutable source-reference record must retain enough data to audit the original settlement after provider records change or become unavailable.

Do not use a generic `venture_id` or mutable JSON workspace field as a substitute for a relational owner-bound source reference.

## Atomic settlement transaction

When—and only when—a verified settlement rail exists, the service must perform the following on one PostgreSQL PoolClient:

1. `BEGIN`.
2. Acquire the canonical shared Emergency STOP lease on that exact client. A missing or stopped control record fails closed.
3. Lock and revalidate the owner-scoped pledged submission, exact terms, and evidence metadata.
4. Independently verify the rail's settlement finality and source identity. Network/provider calls must not occur while holding the database transaction open; use a separately obtained, authenticated verification result with bounded freshness and immutable digest, then revalidate its binding in the transaction.
5. Validate that the settlement has not already been consumed by another submission or journal entry.
6. Call `postJournalEntryInTransaction(client, input)` from S4.74. Do not call the public wrapper, because it opens its own transaction.
7. Insert the immutable source-reference row on the same client.
8. Append the existing shared security audit event on the same client.
9. Transition the sponsorship lifecycle to settled only through a narrow database-enforced transition that validates the source reference and posted journal entry.
10. `COMMIT`. On any error, `ROLLBACK`; no partial journal posting, source reference, audit, or settled state may remain.

The canonical STOP lease must remain held until commit/rollback. Do not release Emergency STOP automatically replaying settlement work. Retried requests must return the exact prior result only when the canonical settlement identity, payload digest, owner, submission, amount, asset, evidence, and journal linkage all match. Any changed binding is a conflict requiring review.

## Reversal, disputes, and chargebacks

A reversal must not delete or rewrite the original source reference or posted journal entry. It must:

- create a separate immutable reversal journal entry through `reversePostedJournalEntryInTransaction(client, input)`;
- append an immutable reversal/dispute reference with its own source identity and evidence digest;
- retain the original settlement link and connect the reversal to it;
- update lifecycle/accounting projections only through a separately approved and audited transition;
- prevent the reversed amount from remaining in realized revenue or available spending capacity.

A dispute or chargeback notice is not itself a settled reversal. It must be represented as a distinct evidence-backed state until the rail confirms the actual reversal.

## Runtime permissions and immutability

The runtime role must not receive general UPDATE or DELETE privileges on source-reference rows. Inserts must be narrowly constrained to the settlement service path, with database-enforced owner and journal consistency. UPDATE/DELETE attempts must fail. Any correction is represented by an append-only compensating record and journal reversal.

The design must reuse existing approval, audit, journal, and Emergency STOP mechanisms. It must not create a second wallet, approval engine, audit chain, or autonomous payment system.

## Required tests before implementation is eligible for review

Use disposable PostgreSQL databases only. At minimum:

- owner A cannot link owner B's submission, evidence, or journal entry;
- pending and pledged submissions cannot create source references;
- an unposted, unbalanced, wrong-asset, or wrong-amount journal entry is rejected;
- one provider source identity cannot be consumed twice, including concurrent retries;
- one submission and one journal entry cannot be linked to multiple settlement sources;
- exact retry returns the original reference and journal entry without duplicate posting or audit;
- altered source identity, payload digest, evidence digest, amount, asset, owner, or submission conflicts;
- caller transaction rollback removes both the journal posting and source reference;
- injected audit failure rolls back the journal posting, source reference, and lifecycle transition;
- Emergency STOP engaged before or racing the transaction prevents posting and leaves no partial rows;
- reversal creates a separate immutable journal entry and preserves original linkage;
- database runtime privileges reject UPDATE, DELETE, and TRUNCATE;
- PostgreSQL 16 and 17 bootstrap and migration checks pass on the exact commit.

## Explicit blockers

As of this design stage, no independently verified fiat/bank sponsorship settlement adapter has been established. The existing Bitcoin Mainnet settlement/finality path is not a general fiat settlement adapter. Therefore:

- do not implement a generic bank-transfer confirmation endpoint;
- do not accept screenshots or owner-entered transaction IDs as settlement proof;
- do not move a pledge to settled;
- do not post sponsorship journal entries;
- do not count pending or pledged amounts as cash, realized revenue, wallet balance, or spending capacity.

Implementation of the source-reference table is gated on a verified settlement rail contract and the exact-head S4.74 transaction API CI/source review. This document itself is not production readiness or approval to handle funds.
