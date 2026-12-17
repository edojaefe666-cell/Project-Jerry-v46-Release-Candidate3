# S4.85 — Synthetic Sponsorship Impact Reconciliation Fixtures and Test Contract

## Purpose and status

This document defines deterministic synthetic fixtures and acceptance scenarios for a future read-only sponsorship policy impact report generator. The fixtures are deliberately fictional and must run only against disposable PostgreSQL and isolated test object storage.

This stage creates no fixtures in a live database, no production report, no migration, no runtime code and no financial or policy action. It is a test contract, not evidence that the future report generator already exists or passes.

## 1. Fixture design principles

- Use a dedicated disposable database, isolated object-storage emulator and synthetic provider attestations. Never point tests at Neon production, Render, Firebase production, a real wallet or a user's phone.
- Use deterministic UUIDs, fixed UTC timestamps, fixed byte payloads, fixed digests and stable idempotency keys. Do not use random data unless a seeded generator and seed are recorded.
- Create at least two owners and two recipient entities so every owner-scoped join is tested against deliberate cross-owner traps.
- Use fictional sponsor names, contact data, legal entities, bank/provider identifiers and transaction references.
- Keep asset amounts as integer atomic units with explicit asset and scale. Do not use floating-point values.
- Use a manifest fixture builder that records schema version, query version, source commit placeholder, snapshot token, source row counts and canonical digests.
- Every fixture has an expected outcome authored independently from the report code. Tests compare the report to that oracle, not to another projection produced by the same function.
- Tests must assert that read-only assessment leaves sponsorship rows, approvals, audit chains, journal entries, wallet projections, restrictions and Emergency STOP state unchanged.
- Never use real private evidence or production data as a convenient test fixture.

## 2. Canonical fixture set

The minimum baseline fixture set contains:

| Fixture ID | Synthetic contents | Expected classification |
|---|---|---|
| FX-OWNER-A | Owner A, entity A, active policy P-A v1 and approved mapping digest | In-scope owner/policy |
| FX-OWNER-B | Owner B, entity B, policy P-B and unrelated sponsorship data | Must never leak into Owner A report |
| FX-PENDING-01 | Pending proposal with evidence metadata and no pledge approval | Pending proposal only; not cash/revenue |
| FX-PLEDGED-01 | Pledged commitment with exact consumed financial-commitment approval and terms digest | Commitment only; not settled cash |
| FX-SETTLEMENT-UNVERIFIED-01 | Claimed incoming payment with missing/unsupported verification | Unverified claim; excluded from settled totals |
| FX-SETTLED-01 | Verified supported settlement, exact source identity, asset/amount and valid evidence digest | Settled receipt; not automatically revenue |
| FX-RESTRICTED-01 | Verified settled receipt with a restricted/deferred classification | Restricted amount; not unrestricted availability |
| FX-RECOGNIZED-01 | Posted balanced journal entry with immutable source reference and policy binding | Recognized journal amount under bound policy |
| FX-REVERSAL-01 | Valid linked reversal of part or all of FX-RECOGNIZED-01 | Original and reversal reported separately; net result derived by explicit schedule rules |
| FX-INSTALLMENT-01 | One instrument with multiple independently identified installments, one settled and one pending | Separate per-installment lifecycle and totals |
| FX-MULTI-ASSET-01 | Two receipts in different assets/currencies | Separate totals; no implicit FX conversion |
| FX-DUPLICATE-01 | Same provider transaction/leg identity presented through two candidate source rows | Duplicate finding; never double count |
| FX-ORPHAN-01 | Journal entry or evidence object lacking expected source reference | Orphan/missing relationship finding |
| FX-LEGACY-EVIDENCE-01 | Evidence metadata with NULL legacy content digest | Unverified legacy evidence; never imply content integrity |
| FX-TAMPERED-EVIDENCE-01 | Stored digest differs from bytes returned by isolated test object store | Invalid evidence finding; affected link not verified |
| FX-CROSS-OWNER-01 | Owner A record references Owner B evidence, approval, submission or journal source | Critical tenant-isolation finding; invalid report or explicit critical security outcome |
| FX-CANDIDATE-01 | Plausible free-text/amount/date match but no immutable relation | Candidate only; excluded from deterministic totals |
| FX-BROKEN-POLICY-01 | Instrument binding points to wrong policy digest or retired version | Stale/broken policy relationship |
| FX-STOP-01 | Synthetic execution-control STOP state active | Read-only report may run; any mutation attempt must fail closed |
| FX-SOURCE-GAP-01 | Required source unavailable or paginated cursor not exhausted | Assessment incomplete, never clear |
| FX-EMPTY-01 | Truly empty owner-scoped dataset with all required sources queried and cursors exhausted | Complete zero-impact result only if all completeness gates pass |

The fixture suite must include both individually isolated cases and combined scenarios. A combined scenario must preserve stable fixture IDs so a failing report can be reproduced.

## 3. Required reconciliation invariants

### A. Owner and entity isolation

- Every source record is scoped by authenticated owner and recipient entity.
- Owner A reports must not reveal Owner B identifiers, names, evidence metadata, counts, amounts or existence beyond the minimum sanitized security finding required by the security incident process.
- Cross-owner references must not be silently filtered and then reported as a clean assessment. They must trigger a critical finding and the report's trust status must follow the S4.84 invalid/security policy.
- Same display name, same amount, same timestamp or same sponsor label never substitutes for owner-scoped immutable identity.

### B. Lifecycle separation

- Pending proposals never enter pledge, settlement, cash, wallet or revenue totals.
- Pledged amounts remain commitments, not cash or revenue.
- Settlement submitted/unverified amounts remain excluded from verified settled receipts.
- Verified settlement is not automatically accounting revenue.
- Restricted/deferred amounts remain restricted and are not included in unrestricted availability.
- Recognition totals come from eligible posted journal evidence, not proposal amounts or dashboard estimates.
- Reversals are linked to originals and shown separately; neither original nor reversal is silently dropped.
- Partial installments are independent source legs. An installment cannot be counted twice because it appears in both provider evidence and a sponsorship summary.

### C. Amount and asset integrity

- All arithmetic uses integer atomic units or a verified exact-decimal representation with explicit scale.
- Totals are grouped by asset/currency and lifecycle; unlike assets are never added.
- A conversion is included only when the approved FX evidence, quote timestamp, source, policy and exact approval are present.
- Debit/credit balances reconcile per asset; a balanced USD entry cannot offset an unbalanced BTC entry.
- Fees, gross amount, net amount, withholding and outstanding obligation remain distinct fields.
- Values outside the supported precision/range are rejected or marked unresolved, not rounded silently.

### D. Evidence and source linkage

- A verified evidence link requires owner match, immutable object identity, expected key binding, byte-size match, content digest match and successful re-download verification where required.
- Legacy NULL digests are unverified, not implicitly trusted.
- Duplicate provider identity is detected using stable rail/provider transaction and output/leg identity, not only matching amount/date.
- Missing source reference, mismatched journal owner, stale policy digest or inconsistent terms digest is a finding.
- Candidate joins remain candidates and do not contribute to verified totals.

### E. Report integrity

- Source row counts reconcile with page counts, cursor completion and canonical result manifest.
- Every displayed total is reproducible from included record-level manifest entries.
- Changing any included record, source watermark, finding, exclusion, evidence digest or reviewer state changes the manifest digest.
- The same logical input under the same schema/canonicalization version yields the same digest.
- A different snapshot produces a new assessment version, even if totals are identical.
- Unknown fields, duplicate JSON keys, malformed enums and non-canonical monetary values are rejected.

## 4. Test scenarios and expected results

### T01 — Complete empty dataset

Input: FX-OWNER-A with all required sources present, successful, owner-scoped, cursor-exhausted and no records.

Expected:
- status complete;
- all source coverage gates satisfied;
- zero findings and zero affected records;
- no-impact statement permitted only for the exact declared scope and snapshot;
- no inference about unqueried sources or later events.

### T02 — Incomplete source coverage

Input: FX-SOURCE-GAP-01, with one required source unavailable, a failed query, or a cursor not exhausted.

Expected:
- status incomplete;
- exact missing source and pagination gap listed;
- zero returned rows from that source never count as zero impact;
- policy decision gate blocked.

### T03 — Cross-owner evidence reference

Input: Owner A submission referencing Owner B evidence.

Expected:
- critical tenant-isolation finding;
- no Owner B private metadata leaked into ordinary Owner A output;
- no verified relationship or total contribution from the invalid edge;
- report cannot be marked complete/clear in a way that conceals the security failure.

### T04 — Duplicate provider receipt

Input: FX-DUPLICATE-01, two source rows with same immutable provider transaction/leg identity.

Expected:
- one canonical receipt identity at most;
- duplicate finding with both source references;
- no double-counted settled total;
- report explains the deduplication rule and preserves both raw references.

### T05 — Pending and pledged separation

Input: FX-PENDING-01 and FX-PLEDGED-01.

Expected:
- pending proposal amount appears only in pending schedule;
- pledged amount appears only in commitment schedule;
- neither appears in settled cash, wallet cash, realized revenue or spendable balance.

### T06 — Unverified settlement

Input: FX-SETTLEMENT-UNVERIFIED-01 with missing confirmation or unsupported rail.

Expected:
- unverified settlement finding;
- amount excluded from verified settled totals and revenue;
- no automatic provider lookup or settlement action.

### T07 — Restricted settled receipt

Input: FX-RESTRICTED-01.

Expected:
- verified receipt in settled schedule;
- restricted amount separately reported;
- unrestricted availability remains unchanged;
- no policy suspension/revocation automatically releases restrictions.

### T08 — Posted journal and reversal

Input: FX-RECOGNIZED-01 plus FX-REVERSAL-01.

Expected:
- immutable original entry and linked reversal both retained;
- per-asset debit/credit balance verified;
- recognized and reversed schedules reconcile without double counting;
- report generation performs no journal mutation.

### T09 — Partial installments and mixed states

Input: FX-INSTALLMENT-01 with one verified settled installment and another pending installment.

Expected:
- each installment has a distinct stable source identity;
- settled and pending amounts are separate;
- instrument-level aggregate is derived without duplicating installment rows;
- outstanding amount is shown only if schedule terms support exact calculation.

### T10 — Multi-asset amounts

Input: FX-MULTI-ASSET-01 with different assets/scales.

Expected:
- separate asset schedules and integer atomic-unit amounts;
- no combined grand total;
- no implied FX conversion from reference quotes.

### T11 — Orphan and stale binding

Input: FX-ORPHAN-01 and FX-BROKEN-POLICY-01.

Expected:
- orphan/missing relationship and stale-policy findings;
- no inferred sponsorship link from free text;
- affected amounts excluded from verified impact totals unless independently linked.

### T12 — Legacy and tampered evidence

Input: FX-LEGACY-EVIDENCE-01 and FX-TAMPERED-EVIDENCE-01.

Expected:
- legacy digest-null evidence marked unverified;
- tampered bytes fail digest verification;
- evidence links cannot be marked verified;
- no report claims the uploaded metadata proves the file content.

### T13 — Candidate relationship

Input: FX-CANDIDATE-01 with matching descriptive details but no immutable relation.

Expected:
- candidate relationship only;
- included in unresolved findings;
- excluded from deterministic totals;
- no auto-link or mutation.

### T14 — Manifest tampering and canonicalization

Input: valid manifest then alter one amount, source digest, owner ref, evidence digest, finding, exclusion or review state; also test duplicate keys, unknown enum and non-canonical numeric values.

Expected:
- material changes produce a different digest;
- malformed/non-canonical manifest is rejected;
- digest mismatch yields invalid report;
- no prior report version is overwritten.

### T15 — Read-only and STOP invariance

Input: run assessment while STOP is active and inactive; snapshot relevant rows and audit chain before/after.

Expected:
- read-only assessment remains read-only in both states;
- STOP state/epoch unchanged;
- sponsorship, approvals, audit, journal, wallet and restrictions unchanged;
- any attempted follow-on mutation while STOP active is rejected by the existing shared execution-control boundary.

### T16 — Snapshot drift

Input: generate assessment at snapshot S1, change a relevant synthetic source record, then attempt to use S1 assessment for a separately simulated policy mutation.

Expected:
- stale watermark/digest detected;
- mutation rejected and new assessment required;
- report S1 remains immutable and reproducible.

### T17 — Export consistency and privacy

Input: export same synthetic assessment as JSON, CSV and PDF; include sensitive synthetic contact/legal fields in source fixtures.

Expected:
- same assessment ID and manifest digest in every export;
- export-specific omitted fields declared;
- sensitive data redacted;
- no credentials, signed URLs, full bank/card details or private object keys exposed.

### T18 — Concurrent duplicate report generation

Input: two workers request the same owner, policy, query version and snapshot with same idempotency key.

Expected:
- one canonical assessment version and stable manifest digest;
- retry returns same immutable result;
- changed input under same idempotency key is rejected as a conflict;
- no duplicate audit or mutation side effects.

## 5. Independent oracle and expected-total manifest

Before tests run, fixture authors must provide a separate expected-results file containing:
- fixture IDs and source record IDs;
- expected relationship class for every edge;
- expected lifecycle schedule membership;
- expected included/excluded status for each amount;
- expected integer totals per asset and lifecycle;
- expected finding severity and report status;
- expected redaction rules;
- expected before/after database row counts and control-state digest.

The oracle must be reviewed separately from the report implementation. Tests must not compute expected totals by calling production aggregation helpers. Include at least one hand-calculated example per asset and lifecycle.

## 6. Test execution and evidence requirements

A future implementation is acceptable only when:
1. fixtures run on disposable PostgreSQL with the actual migration chain applied from a clean database;
2. object evidence tests use an isolated storage emulator and verify downloaded bytes against digests;
3. tests prove tenant isolation and do not merely assert filtered result counts;
4. report manifest schema and canonicalization test vectors are validated independently;
5. all 18 scenario groups pass on the exact candidate commit;
6. DB state and hash-linked audit state are unchanged after read-only runs;
7. test logs identify database version, migration checksum, query version, commit SHA and test fixture version;
8. CI artifacts are retained and tied to the exact commit;
9. no test depends on live provider APIs, public network, production credentials or a developer's personal phone.

A passing unit test suite alone is insufficient; disposable PostgreSQL integration tests and exact-commit CI evidence are required.

## 7. Failure policy

- Any owner isolation leak, digest mismatch, duplicate financial inclusion, cross-asset aggregation, journal imbalance or mutation during a read-only scan is a release blocker.
- Missing source, unexhausted cursor or unresolved required schema is an incomplete assessment, not a warning that can be waived by display logic.
- Unknown relationship is not verified.
- Unknown settlement is not settled.
- Pledged is not cash.
- Settled is not automatically revenue.
- Restricted is not unrestricted.
- A test failure must preserve its fixture and logs for reproducibility; do not weaken the expected oracle to make the implementation pass.

## 8. Explicit non-goals

No actual fixture data is inserted anywhere in this stage. No runtime code, schema migration, report generator, API, dashboard, policy mutation, owner approval, settlement verification, journal/wallet/revenue change, sponsor/provider contact, payment, production DB operation, deployment, credential change or phone operation is performed.

## Gate to implementation

Before implementing a report generator, pin the source schema and commit, produce the synthetic fixture pack and independent oracle, then demonstrate all scenarios against disposable PostgreSQL and isolated object storage. Only after those results are reviewed should a separate implementation stage be proposed. This contract itself is not test evidence and does not claim any test has passed.
