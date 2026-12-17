# S4.84 — Sponsorship Policy Impact Assessment Report Format Contract

## Purpose and status

This document specifies the human-readable and machine-verifiable report format for the read-only policy impact assessment defined in S4.83. It standardizes how Jerry presents scope, source coverage, findings, reconciliation totals, unresolved relationships, evidence manifests and reproducibility.

This is a format contract only. It does not execute an assessment, query live data, create report records, or authorize policy changes. All examples below are illustrative placeholders, not actual Jerry data or accounting decisions.

## 1. Report package

A completed assessment package consists of four linked artifacts:

1. **Executive report** — decision-oriented summary, completeness status, material findings, amounts by asset/state, caveats and actions requiring human review.
2. **Machine manifest** — canonical structured representation of assessment identity, scope, sources, snapshot, counts, findings, totals, limitations and artifact digests.
3. **Evidence index** — immutable references and digests for each source record and supporting evidence, with access classification; no secrets or unnecessary personal data.
4. **Reconciliation appendix** — record-level linkage results, per-source count controls, amount/asset checks, duplicates, orphan references and unresolved exceptions.

The executive report is a projection of the machine manifest, not an independent source of truth. Every displayed count, amount, severity and status must be traceable to manifest entries. A PDF or dashboard export must include the manifest digest and assessment ID.

## 2. Required report sections

### A. Cover and decision context

Display:
- assessment ID and version;
- report title and generation timestamp (UTC);
- owner/tenant and recipient legal-entity identifiers, appropriately masked in user-facing exports;
- target policy version ID and policy/classification/mapping digests;
- proposed action and reason code;
- assessment status: complete, incomplete, or invalid;
- assessment schema, query version and source commit;
- snapshot boundary/watermark and time window;
- preparer and independent reviewer status (never imply a review that has not occurred).

The cover must state: “Impact assessment only — not owner approval, legal advice, accounting opinion, contract cancellation, settlement verification, or authority to move or spend funds.”

### B. Executive summary

Report, without obscuring uncertainty:
- source coverage: required, successful, incomplete, unavailable and failed sources;
- confirmed affected records by lifecycle state;
- unresolved candidates and broken/missing relationships;
- critical/high/moderate/informational finding counts;
- accepted commitments/outstanding obligations requiring review;
- verified settled receipts, unverified claims and disputed/reversed receipts;
- restricted/deferred balances requiring protection;
- recognized journal entries potentially affected;
- explicit blockers and decisions still needed.

Do not present one headline “total sponsorship value” that blends pending proposals, pledges, unverified claims, settled cash, restricted balances and recognized revenue.

### C. Source coverage matrix

One row per required source or independently paginated source partition:

| Field | Meaning |
|---|---|
| source_id | Stable logical source identifier |
| source_kind | Table, view, journal, audit stream, object metadata, provider evidence index, etc. |
| source_version | Schema/migration or API version |
| query_id/query_version | Exact query/filter definition |
| owner_scope | Owner/tenant scope applied and verified |
| snapshot_ref | Snapshot or source watermark |
| started_at/finished_at | UTC scan boundaries |
| rows_seen | Rows returned by the source |
| rows_validated | Rows passing structural and ownership checks |
| pages_expected/pages_read | Pagination accounting, if applicable |
| cursor_exhausted | True only when source pagination is complete |
| status | complete, partial, unavailable, failed, not_applicable |
| error_ref | Sanitized diagnostic reference, if any |
| source_digest | Digest of canonical source result manifest |

A source marked partial, unavailable or failed cannot be counted as successfully covered. A source with an unexhausted cursor is incomplete even if the first page returned zero rows. The report must list required-but-not-applicable sources with a reason approved by the assessment specification, not silently omit them.

### D. Findings register

Each finding must include:

- finding ID and stable idempotency identity;
- severity: critical, high, moderate or informational;
- confidence/relationship class: verified, corroborated, candidate or missing/broken;
- domain and lifecycle state;
- affected immutable record IDs and owner/entity references;
- source references and evidence digests;
- policy/instrument/journal links and whether each edge is verified;
- amount and asset/currency as separate fields, only when determinable;
- observed facts, expected invariant, and exact discrepancy;
- uncertainty, missing evidence and source limitations;
- disposition: preserve, block future use, owner review, legal review, accounting review, security incident, or no action;
- whether the item contributes to verified totals (true only for eligible verified links);
- reviewer disposition and timestamp, if supplied.

Findings must describe observed facts separately from interpretation and recommended review. Severity is triage, not an accounting conclusion. Never infer misconduct, fraud or liability from a mismatch alone.

### E. Reconciliation and amount schedules

Provide separate schedules, grouped by asset/currency and lifecycle state:

1. pending submissions (proposal values only);
2. pledged commitments (outstanding obligations, not cash);
3. settlement claims awaiting verification;
4. verified settled receipts;
5. disputed, refunded, reversed or charged-back amounts;
6. restricted/deferred/repayable balances;
7. recognized journal amounts by policy and classification;
8. journal reversals/corrections;
9. wallet projection comparisons;
10. P&L/revenue projection comparisons.

For every schedule show:
- item count;
- gross amount;
- fees/withholding where separately evidenced;
- net amount where defined by an approved source model;
- reversed/disputed amount separately;
- remaining/outstanding amount only where the underlying schedule supports it;
- included/excluded/unresolved count and reason;
- source IDs and reconciliation status.

Amounts are integer atomic units with an explicit asset/currency and scale. Rendered decimal strings are derived display values only. Never add unlike assets or currencies. Do not apply an FX rate in the report unless the rate source, timestamp, conversion policy and approval are part of the verified evidence. A reference quote is not a settlement receipt.

The report must not combine:
- pending proposal value with accepted pledge value;
- pledged commitments with settled receipts;
- settled receipts with recognized revenue;
- restricted balances with unrestricted availability;
- wallet projections with journal totals as if they were separate cash;
- original postings with their reversals as if both remained active.

### F. Relationship and evidence appendix

For each relationship edge, show:
- from-type/from-ID and to-type/to-ID;
- relation name;
- confidence class;
- enforcement basis (FK, unique constraint, digest validation, provider attestation, corroborating records, or candidate heuristic);
- validation timestamp and verifier version;
- evidence reference and digest;
- failure or limitation reason.

For evidence objects show metadata and verification state only. Private object keys, signed URLs, credentials, raw bank details and sensitive personal data must not appear in ordinary exports. Access to underlying evidence follows existing authorization and privacy controls.

### G. Exceptions and unresolved work

List:
- orphaned submissions, pledges, evidence, settlement references and journal entries;
- duplicate provider identities and duplicate source links;
- owner/entity mismatches and cross-tenant findings;
- missing or legacy evidence digests;
- inaccessible evidence or unavailable sources;
- ambiguous/candidate matches;
- amount/asset/precision mismatches;
- stale policy or approval bindings;
- disputed receipts, reversals and unexplained wallet/P&L differences.

Every exception must have an owner, disposition state, source references and next review requirement where those facts exist. Do not invent a due date or assign a real person without authorization.

## 3. Machine manifest contract

The canonical manifest must be deterministic and versioned. Its logical top-level structure is:

~~~json
{
  "schema": "jerry.sponsorship-policy-impact-report",
  "schemaVersion": 1,
  "assessment": {
    "id": "<uuid>",
    "version": 1,
    "ownerRef": "<opaque owner reference>",
    "recipientEntityRef": "<immutable entity reference>",
    "targetPolicy": {
      "id": "<uuid>",
      "policyDigest": "<sha256>",
      "classificationSetDigest": "<sha256>",
      "accountMappingSetDigest": "<sha256>"
    },
    "proposedAction": "<suspend|revoke|retire|replace|reinstate>",
    "reasonCode": "<controlled code>",
    "queryVersion": "<version>",
    "sourceCommit": "<git commit>",
    "snapshot": {
      "kind": "<database-snapshot|watermark>",
      "reference": "<opaque snapshot reference>",
      "startedAt": "<UTC timestamp>",
      "finishedAt": "<UTC timestamp>"
    },
    "status": "<complete|incomplete|invalid>"
  },
  "coverage": {
    "requiredSources": 0,
    "completeSources": 0,
    "partialSources": 0,
    "unavailableSources": 0,
    "failedSources": 0,
    "paginationComplete": false,
    "sources": []
  },
  "counts": {
    "verifiedRecords": 0,
    "corroboratedRecords": 0,
    "candidateRecords": 0,
    "missingOrBrokenLinks": 0,
    "findingsBySeverity": {
      "critical": 0,
      "high": 0,
      "moderate": 0,
      "informational": 0
    }
  },
  "totals": {
    "byAssetAndLifecycle": [],
    "excludedOrUnresolved": []
  },
  "findings": [],
  "relationships": [],
  "evidenceIndex": [],
  "limitations": [],
  "review": {
    "preparerRef": "<opaque reference>",
    "independentReview": "<not_started|pending|completed|unavailable>",
    "reviewEvidenceDigest": null,
    "ownerDecision": "<not_requested|pending|approved|rejected>"
  },
  "artifacts": [],
  "manifestDigest": "<sha256>"
}
~~~

The structure is illustrative. Implementations must publish a complete versioned schema with strict field types, required/optional fields, controlled enums, maximum lengths, canonicalization and compatibility rules before producing authoritative reports. Unknown fields must not be silently dropped during digest verification.

## 4. Canonicalization, integrity and reproducibility

- Canonicalize the complete manifest using a documented, deterministic algorithm and version. Define UTF-8, Unicode normalization, key ordering, number representation, null handling, timestamp format and array ordering.
- Monetary amounts in the canonical manifest are integer strings or safe integers within the database's supported range; never floating-point values.
- Compute SHA-256 over the canonical manifest with the manifestDigest field omitted or explicitly null according to the schema version. The rule must be unambiguous and tested.
- Each evidence artifact has its own digest, byte size, media type, provenance and immutable reference. The report digest must bind the evidence index, not expose private content.
- Include query source commit, schema/migration versions, snapshot/watermark, source result digests and pagination completion.
- Re-running the same query against a different snapshot creates a new assessment version even if totals happen to match.
- Any change to source coverage, finding, amount, reviewer disposition, exclusion or artifact creates a new manifest digest and report version. Never silently replace a prior signed/exported report.
- A PDF/CSV/JSON export must be cross-linked by the same assessment ID and manifest digest; lossy formats must identify omitted fields and link to the canonical manifest.

## 5. Status semantics and release gates

**complete** means every required source was successfully examined under the declared snapshot, pagination was exhausted, ownership checks passed or all exceptions were explicitly recorded, and all reconciliation controls completed. It does not mean “no impact” or “safe to proceed.”

**incomplete** means at least one required source is unavailable, partial, failed, not fully paginated, or could not be reconciled. The report must list each gap and cannot support a “no impact” conclusion.

**invalid** means integrity, tenant isolation, digest, canonicalization, schema, or snapshot guarantees failed such that the report itself cannot be trusted. Invalid reports must not be used for owner approval.

A complete report with critical findings is still complete as a report, but policy action remains blocked pending resolution and review. A report cannot approve its own findings or activate a policy.

## 6. Privacy and access control

- Enforce owner/tenant access on every source lookup and export.
- Mask sponsor personal contact details and legal identifiers unless strictly needed by an authorized reviewer.
- Never include credentials, tokens, private keys, signed object URLs, full bank/card details or unnecessary personal data.
- Keep evidence content in its existing protected storage; export only authorized references and digests.
- Record report access/export events through existing audit facilities where supported; do not invent a parallel audit system.
- Do not make a report publicly accessible or share it with a sponsor, reviewer or third party without explicit authorization.

## 7. Validation and acceptance tests

Use synthetic fixtures and disposable PostgreSQL only. Required checks:

1. schema validation rejects missing required scope, malformed digest, unknown enum and invalid timestamp;
2. canonicalization yields stable digest for equivalent canonical inputs and different digest for any material change;
3. changing findings, exclusions, source rows, reviewer state or evidence index changes the manifest digest;
4. report totals reconcile to included record-level rows by asset and lifecycle state;
5. pending, pledged, unverified, settled, restricted, recognized and reversed categories remain distinct;
6. no cross-asset aggregation or floating-point arithmetic;
7. duplicates and reversals are not double-counted;
8. incomplete pagination/source failures force incomplete;
9. tenant mismatch or digest/canonicalization tampering forces invalid or a critical security finding as appropriate;
10. zero confirmed matches with candidates or unavailable sources cannot produce “no impact”;
11. PDF/CSV/JSON exports share the same assessment ID and manifest digest;
12. re-run on a new snapshot creates a new immutable version;
13. ordinary exports redact sensitive identifiers and never include signed URLs or secrets;
14. read-only report generation does not mutate policy, sponsorship, approval, journal, wallet, STOP or audit state.

## 8. Explicit non-goals

No report is generated from real sponsorship or production records. No live data query, migration, runtime service, API, dashboard, policy lifecycle change, approval creation/consumption, settlement verification, journal posting, revenue recognition, contract cancellation, sponsor/provider contact, payment, production deployment, credential access or phone operation is performed.

## Gate to implementation

Before implementation, pin the source schema and query commit; publish the complete machine schema and canonicalization test vectors; prove report generation against synthetic disposable PostgreSQL fixtures; and verify report-level totals against record-level manifests. Any subsequent policy mutation requires a separately authorized owner decision bound to the exact report digest, fresh source revalidation and same-client STOP-fenced transaction.
