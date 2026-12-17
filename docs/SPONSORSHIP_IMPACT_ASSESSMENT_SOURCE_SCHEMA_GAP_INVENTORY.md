# S4.86 — Sponsorship Impact Assessment Source-Schema and Gap Inventory

## Purpose and inspection boundary

This is a source-code and migration inventory for the future read-only sponsorship policy impact assessment/report generator. It compares the S4.83–S4.85 requirements with the repository source visible at the pinned inspection commit:

- Repository: `edojaefe666-cell/Project-Jerry-v46-Release-Candidate3`
- Inspection branch: `sponsorship/s4-85-synthetic-reconciliation-fixtures-20261217`
- Inspection commit: `dfa25841af33e5d99fe93d20090ee5f9d3c650f5`

Inspected source includes the sponsorship submission and pledge stores, evidence verification helper, Drizzle schema, journal implementation and migrations, shared approval migration/store, shared audit hardening migrations and shared execution-control implementation.

This is not a live database catalog inspection. It does not establish which migrations have been applied to Neon or any other environment, the actual runtime role grants in a deployed database, or the contents of real sponsorship records. No live query or mutation was performed. Findings below distinguish source-confirmed structures from items that remain unverified.

## 1. Executive result

**The repository has a secure pending-to-pledged path and a reusable owner-scoped journal, approval, evidence and STOP/audit foundation. It does not yet have the data model needed to produce a complete sponsorship impact assessment or reconcile sponsorship settlements to accounting records.**

The most consequential missing capability is an immutable, owner-bound relationship between a sponsorship instrument/settlement leg and its journal entry, together with a versioned classification-policy registry and settlement evidence model. Existing journal entries are tenant-scoped and balanced, but they do not carry a sponsorship source reference, policy version, classification or recognition event.

The existing sponsorship table supports only `pending` and `pledged`. No source-confirmed sponsorship settlement, restriction, classification, recognition or dispute lifecycle table was found in the inspected tree. The existing wallet/Bitcoin path is not a general fiat or bank sponsorship settlement adapter.

Accordingly, S4.85 fixtures can be specified, but several fixture cases cannot yet be represented as authoritative application records without a future schema and service design. Do not implement the report by inferring these relationships from sponsor names, purpose text, amounts, timestamps or workspace JSON.

## 2. Source-confirmed inventory

| Domain | Source-confirmed structure | What it safely supports | Assessment limitation |
|---|---|---|---|
| Owner identity | `users(id, uid, email, created_at)` | Internal user ID joined to authenticated UID | No recipient legal-entity registry was identified in inspected schema |
| Private evidence | `storage_objects(id, user_id, object_key, content_type, file_name, byte_size, content_sha256, created_at)` | Owner-bound evidence metadata; nullable legacy digest; immutable digest trigger | Does not itself prove a sponsorship relationship or settlement |
| Pending sponsorship | `jerry_sponsorship_submissions` | Owner-bound pending offer, amount/currency, purpose, terms, evidence, idempotency and payload hash | Only pending/pledged states; no installment, settlement, restriction or recognition rows |
| Pledge | Pledge columns on submissions: approval ID, scope/terms/evidence digests, actor UID, timestamp | Exact approved pending-to-pledged binding | Commitment only; no cash or journal posting |
| Shared approval | `jerry_security_approvals` and `jerry_security_approval_audit` | Owner/action/scope hash, amount, decision, expiry/consumption/reservation and hash-linked approval audit | Amount is `double precision`; no reviewer qualification or classification-policy activation registry |
| General security audit | `jerry_security_audit` | Owner/actor/event/details and hash-chain fields | Audit events are not a substitute for immutable source-reference foreign keys |
| Double-entry journal | `journal_accounts`, `journal_entries`, `journal_lines` | Owner-scoped accounts and entries, integer atomic units, idempotency, per-asset balance and reversal link | No sponsorship ID, settlement leg ID, policy version, classification, recognition event or source-reference table |
| Execution control | `jerry_execution_control` and SECURITY DEFINER lease functions | Shared STOP row/epoch and same-transaction lease | Report must read it as control evidence, not treat it as proof of source completeness |
| Legacy wallet ledger | `ledger_transactions` | Owner-scoped operational transaction records and Bitcoin verification metadata | Uses floating-point amount/fee/USD fields; not an authoritative multi-asset accounting journal |
| Wallet journal outbox | Existing outbox and review tables | Existing wallet journal dispatch/review path | Not proven to be a sponsorship settlement source or general bank/fiat adapter |

## 3. Detailed findings

### 3.1 Owner and legal-entity scope

**Present**
- `users.uid` is unique and resolves to the internal `users.id`.
- Sponsorship submissions reference `owner_user_id`.
- Storage metadata is owner-bound, and migration 0028 creates a composite evidence-owner foreign key.
- Journal tables use `user_id` and composite tenant foreign keys for entries, accounts and lines.

**Missing or unverified**
- No source-confirmed legal-entity/recipient registry and immutable owner-to-entity relationship was found in the inspected schema.
- No entity-level policy ownership, entity succession or jurisdiction record was identified.
- A report cannot safely populate the required recipient legal-entity ID from sponsor display text or an unverified workspace field.

**Gate:** identify an existing authoritative legal-entity source before defining assessment scope. If none exists, keep recipient entity scope explicitly unavailable/incomplete; do not add a competing entity registry in this stage.

### 3.2 Sponsorship submissions and pledge

**Present**
- Migration 0028 creates `jerry_sponsorship_submissions` with owner, sponsor name, positive `numeric(20,4)` amount, 3-character currency code, purpose, JSON terms, owner-bound evidence, pending status, idempotency key and creation timestamp.
- Migration 0029 adds payload hash and restricts runtime access to SELECT/INSERT, denying runtime UPDATE/DELETE/TRUNCATE.
- Migration 0031 adds pledge approval/scope/terms/evidence digests, actor and timestamp; constrains lifecycle to pending/pledged; and provides a narrow SECURITY DEFINER transition function.
- `createPendingSponsorshipSubmission` uses one PoolClient transaction for STOP lease, owner resolution, evidence-owner check, insert and shared audit.
- `pledgeSponsorshipSubmission` re-downloads/re-hashes evidence before transaction, then revalidates immutable metadata and performs STOP lease, approval consumption, DB transition and shared audit on one client.
- Pledge path currently rejects non-USD until independently verified FX support exists.

**Missing**
- No first-class sponsor legal entity ID, recipient entity ID, agreement/instrument record, deliverable/milestone schedule or obligation/due-date table was identified.
- No installment/partial-receipt model exists in the sponsorship submission schema.
- No sponsorship-specific dispute, refund, chargeback, cancellation, expiry or reversal lifecycle exists.
- The submission's `amount` is a proposal/commitment amount; it is not a verified receipt or realized revenue.
- The existing pending list query is bounded by a limit (maximum 100) and exposes no cursor/watermark contract for complete report scans.

**Gate:** preserve the current submission and pledge semantics. Do not widen the status enum or use arbitrary JSON fields as authoritative lifecycle state. Define any future instrument/installment lifecycle only after source schema and owner approval requirements are separately reviewed.

### 3.3 Evidence integrity

**Present**
- Storage metadata contains owner, immutable object key, byte size and nullable SHA-256.
- Migration 0030 adds digest format validation and rejects digest mutation.
- Evidence verifier checks owner-derived object key, UUID-shaped object ID, non-null 64-hex digest, bounded byte size, signed private GET, downloaded byte count and recomputed SHA-256.
- Pledge path compares the verified object ID/key/size/digest against the row again inside its transaction.

**Limitations**
- Legacy NULL digests remain unverified; they must not be backfilled by assumption.
- The helper verifies one supplied object, not a complete evidence inventory or source pagination.
- No immutable evidence-to-settlement-leg relation exists in the inspected sponsorship schema.
- A report cannot claim a settlement is verified solely because a sponsorship evidence file passed content hashing.

**Gate:** retain separate evidence-integrity and settlement-attestation states. A content digest proves byte identity against stored metadata, not the truth of a bank receipt or provider transaction.

### 3.4 Approval and audit

**Present**
- Shared approval records bind owner UID, action, amount, JSON scope and scope hash; status, decision actor/time, consumption and reservation are persisted.
- Shared approval audit is hash-linked; general shared security audit is also hash-linked.
- Migrations 0026/0027 harden audit append-only behavior and separate audit ownership from runtime logins.
- Shared audit and approval helpers support caller-owned transactions.
- Approval decision and consumption paths enforce owner identity and exact action/scope constraints; financial action consumption is fenced to the transaction-scoped primitive.

**Limitations**
- The approval table's `amount_usd` is double precision, unlike sponsorship `numeric(20,4)` and journal atomic integer amounts. Conversion/rounding must not be used as an accounting source.
- No qualified reviewer credential/attestation registry or immutable policy-review record was found.
- No generic approved policy activation, suspension, revocation or reinstatement lifecycle is present in the inspected approval schema.
- Hash-linked audit establishes recorded events, not a complete source inventory or independent reviewer qualification.

**Gate:** use the shared approval/audit infrastructure. Do not create a second approval or audit engine. Policy activation/revocation remains blocked until its own approved lifecycle and reviewer evidence exist.

### 3.5 Journal and accounting

**Present**
- Migration 0004 creates tenant-scoped accounts, entries and lines.
- Journal line debit/credit values are non-negative BIGINT atomic units; line constraints require one side per row.
- Posted entries require at least two lines and balance separately per asset.
- Posted entries and lines are immutable; corrections use linked reversal entries.
- Entry idempotency is owner-scoped.
- Current journal API exposes caller-transaction post and reverse primitives that acquire the shared STOP lease on the caller's PoolClient.

**Critical missing relationships**
- No sponsorship submission/instrument ID on journal entries.
- No settlement transaction/output/installment ID on journal entries.
- No immutable source-reference bridge table was found in the repository tree.
- No classification-policy version/digest, account-mapping version, recognition event, restriction/release event or accounting framework/jurisdiction binding is present on journal records.
- No DB-level invariant currently proves that a sponsorship settlement leg maps to exactly one posted journal entry, or that a journal entry maps to no more than one settlement leg.
- No source-confirmed accounting rule handles gross/net/fees, withholding, partial receipt allocation, restricted contributions, reimbursements, repayable support or in-kind amounts.

**Gate:** do not post sponsorship funds into the journal or claim sponsorship revenue until an immutable source-reference model and separately approved accounting classification/amount mapping exist. Preserve the journal's existing immutable posting/reversal model.

### 3.6 Settlement rails and wallet projections

**Present from earlier source inventory**
- Existing inbound settlement verification is Bitcoin Mainnet-specific, checks transaction/output against configured receiving address, confirmation depth and reorg state, and uses a separate owner approval stage.
- Existing journal wallet path is asset-specific and does not establish a bank transfer/card/fiat sponsorship settlement adapter.
- Wallet/ledger projection records are not the accounting source of truth.

**Missing**
- No sponsorship-specific binding from an approved pledge to a provider rail transaction and exact output/leg identity.
- No generic authenticated bank/card provider attestation, beneficiary verification, finality, fee and reversal adapter.
- No verified multi-rail or FX conversion path for sponsorship receipts.
- No demonstrated atomic link among settlement finality, source-reference insertion, journal posting, wallet projection and audit.

**Gate:** treat all unsupported or unverified claims as unverified. Do not generalize Bitcoin confirmation rules to bank transfers or other rails.

### 3.7 Snapshot, pagination and source coverage

**Present**
- Owner-scoped list methods exist for pending submissions and storage objects.
- Journal query helpers can return owner-scoped balances and entries.

**Missing or not established**
- No shared read-only assessment query layer or source inventory registry was found.
- No assessment-level snapshot/watermark protocol, per-source cursor contract, source digest manifest or page-count reconciliation exists.
- Existing list APIs with a capped LIMIT are not proof of complete report coverage.
- No canonical assessment manifest, immutable report version or idempotent report package storage exists.

**Gate:** future implementation must query from a pinned schema/commit using a consistent snapshot or documented source watermarks and independently verify every cursor is exhausted. A partial source cannot yield a complete assessment.

## 4. S4.85 fixture feasibility matrix

| S4.85 fixture/scenario | Current representation | Feasibility |
|---|---|---|
| Two-owner isolation | users, owner FKs, owner-scoped submission/evidence/journal | Representable for existing domains; cross-domain test still needed |
| Pending proposal | sponsorship submission | Representable |
| Pledged commitment | submission pledge fields + shared approval | Representable |
| Unverified settlement claim | No sponsorship settlement record identified | Synthetic contract only until settlement schema exists |
| Verified settled receipt | Bitcoin wallet path exists, no sponsorship binding | Not representable as a complete sponsorship source relationship |
| Restricted balance | No sponsorship restriction ledger/source identified | Not representable authoritatively |
| Recognized journal entry | Journal entry exists without sponsorship/policy source reference | Journal can be represented; sponsorship attribution cannot be verified |
| Reversal | Journal reversal_of exists | Representable for journal alone; sponsorship receipt linkage absent |
| Partial installments | No installment table | Not representable authoritatively |
| Multi-asset journal | Journal supports per-asset lines | Journal-only fixture representable; sponsorship pledge currently USD-only |
| Duplicate provider transaction leg | Wallet ledger transaction ref uniqueness exists, but no generic sponsorship leg identity | Partial; source identity model missing |
| Orphan journal source reference | No sponsorship source-reference table | Cannot test real FK/orphan semantics until schema exists |
| Legacy NULL evidence digest | storage_objects.content_sha256 nullable | Representable |
| Tampered evidence bytes | verifier can compare bytes to digest | Representable with isolated storage emulator |
| Cross-owner evidence | composite evidence-owner FK | Direct invalid FK insert should be rejected; service query must still be tested for safe failure |
| Candidate free-text match | No authoritative relation | Representable as a synthetic unresolved finding only |
| Wrong policy digest | No policy registry/binding | Synthetic contract only |
| STOP state | shared execution-control row and lease | Representable in disposable DB |
| Incomplete pagination | No assessment query/cursor service | Test harness can simulate source adapter failure; no production query implementation yet |
| Empty complete scope | Requires source inventory and snapshot contract | Not yet provable across all required domains |

## 5. Blocking gaps ranked

### P0 — required before authoritative impact totals

1. **Sponsorship-to-journal immutable source reference:** owner-bound FK/unique constraints connecting exact sponsorship submission, settlement leg and posted journal entry; include source type, stable provider/rail identity, asset, atomic amount, evidence digest and idempotency identity.
2. **Settlement source and lifecycle model:** distinct claimed, verified, disputed, reversed/refunded and partial/installment states, with authenticated rail attestation and finality evidence.
3. **Classification and account-mapping version registry:** immutable policy/mapping digests and effective dates; do not invent account codes or revenue classifications.
4. **Restriction and recognition event lineage:** immutable events that connect a settled source to classification, restriction/release and recognition without editing posted journal entries.
5. **Consistent snapshot/source coverage:** complete source inventory, read-only owner-scoped query layer, pagination exhaustion and reproducible source manifests.

### P1 — required for a defensible decision package

6. Recipient legal-entity identity and jurisdiction source.
7. Instrument/obligation, deliverable and installment schedule model.
8. Independent reviewer evidence and policy lifecycle events.
9. Refund/chargeback/dispute and reversal lineage across provider, source reference and journal.
10. Report package persistence/versioning and deterministic canonicalization implementation.

### P2 — presentation and operational quality

11. Redacted executive/CSV/PDF exports with shared manifest digest.
12. Finding disposition workflow and source diagnostics.
13. Assessment access/export audit using existing audit infrastructure.

These priorities are a dependency assessment, not authorization to create migrations or select accounting policy.

## 6. Recommended implementation sequence

1. Pin and independently review the complete live source schema/migration state without writing to production.
2. Decide whether an existing legal-entity source can be reused.
3. Design the immutable settlement source-reference relation and exact cardinality/amount invariants.
4. Define settlement attestation requirements by rail; do not presume fiat support.
5. Obtain qualified accounting/legal decisions for classification and mapping; do not infer them from product code.
6. Design restriction, recognition, reversal and installment lineage on top of the approved classification model.
7. Build read-only owner-scoped snapshot queries and pagination controls.
8. Implement the synthetic fixtures only after the schema exists in a disposable database; retain independent expected-result oracle.
9. Implement manifest/report generation and prove all S4.85 scenarios on exact commit.
10. Keep any future policy mutation in a separate approval-bound, same-client STOP-fenced stage.

## 7. Non-goals and safety boundary

This inventory creates no migration, schema, service, API, report, assessment record, test fixture rows or accounting policy. It does not query or change a live database, approve an obligation, verify a settlement, post/reverse a journal entry, alter a wallet or restriction, contact a sponsor/provider, move funds, deploy, access credentials or operate a phone.

Pending and pledged remain distinct from settled cash. Settled receipts remain distinct from recognized revenue. Restricted amounts remain unavailable for unrestricted spending. Emergency STOP continues to block protected mutations.

## 8. Acceptance criteria for this inventory stage

- Every source-confirmed structure is tied to an inspected repository file or migration.
- Missing fields/relationships are explicitly marked missing or unverified, not inferred.
- Fixture feasibility is classified honestly.
- No accounting treatment, account code, legal entity or provider rail is invented.
- No production state is accessed or changed.
- The next implementation stage is blocked on P0 design decisions rather than prematurely building a report that would produce false completeness.
