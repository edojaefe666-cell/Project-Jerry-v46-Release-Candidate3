# Production Read-Only Inspector — Consolidated Documentation Consistency Audit

Stage: 2AZ.3.29V  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Audit mode: Read-only documentation and source-guard inspection  
Disposition: **CONDITIONAL ACCEPT — CORE POLICY ALIGNMENT CONFIRMED; FOUR DOCUMENTATION RECONCILIATION ITEMS OPEN**  
Audit date: 2026-12-13

## 1. Scope and limitations

This audit compares the Stage 2AZ.3.29U evidence dossier and Stage 2AZ.3.29T closure requirements with the existing normative design, detailed technical security contract, 29S compatibility design/review, security findings closure, production migration evidence readiness checklist, implementation traceability and current test-only inspector source.

Inspected artifacts:

- `docs/PRODUCTION_INSPECTOR_CONSOLIDATED_EVIDENCE_AND_APPROVAL_DOSSIER.md`
- `docs/PRODUCTION_INSPECTOR_COMPATIBILITY_FINDING_CLOSURE_REQUIREMENTS.md`
- `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`
- `docs/PRODUCTION_INSPECTOR_SECURITY_FINDINGS_CLOSURE.md`
- `docs/PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN_REVIEW.md`
- `docs/PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN.md`
- `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`
- `docs/PRODUCTION_INSPECTOR_DETAILED_TECHNICAL_SECURITY_CONTRACT.md`
- `docs/PRODUCTION_MIGRATION_EVIDENCE_READINESS.md`
- `scripts/inspect-sql-migration-ledger.ts`

This is an AI-assisted documentation/source-text cross-check. It is not an independent human security review, cryptographic validation, runtime test, PostgreSQL catalog test, DBA/PKI approval or production-readiness assessment. No code or test was executed. No database or production endpoint was contacted.

## 2. Overall alignment results

| Control area | Audit result | Observation |
|---|---|---|
| Finding status | Aligned | F01, F02 and F03 remain OPEN throughout the 29S/29T/29U records. |
| Production authorization | Aligned | Dossier and source contracts require separate owner/DBA authorization; no authorization is implied. |
| Implementation authorization | Aligned | Separate owner decision remains required. |
| Existing test-only inspector guard | Aligned | Design and compatibility documents preserve `NODE_ENV=test` and disposable database-name checks. |
| Five-state future status contract | Aligned with explicit implementation boundary | Normative design includes INDETERMINATE; current test utility retains its four-state type and is not a production inspector. |
| PostgreSQL support scope | Aligned | PostgreSQL 16/17 are candidates only; existing CI does not prove future inspector compatibility. PostgreSQL 18 is not selected. |
| Primary-only consistency profile | Aligned | Standby remains excluded; no isolation downgrade or endpoint switch. |
| Transaction profile | Aligned | One bounded `SERIALIZABLE READ ONLY DEFERRABLE` transaction is the proposed primary profile. |
| TLS identity and revocation | Aligned at policy level | Verify-full-equivalent identity and mandatory fail-closed revocation remain required; actual runtime enforcement remains open. |
| CRL lifecycle and OCSP assumptions | Aligned | Exact CRL lifecycle proof remains open; no unsupported libpq OCSP assumption. |
| Catalog SQL and least privilege | Aligned at requirement level | Exact query registry, dependencies, visibility and DBA privilege matrix remain open. |
| Evidence integrity | Aligned | Exact artifact digests, provenance, protected evidence storage and independent review are required. |
| Separation of duties | Substantively aligned; recording detail needs tightening | Dossier calls for distinct approvers but does not provide a uniform per-decision identity-binding record. |
| Test coverage index | Partially aligned | Dossier summaries do not enumerate every important test dimension from the compatibility design. |
| State vocabulary | Minor inconsistency | 29T uses “EVIDENCE SUBMITTED”; 29U uses “SUBMITTED”. |

## 3. Findings

### 29V-A01 — Evidence state vocabulary is not identical

**Severity:** Low  
**Status:** OPEN

The 29T closure state model uses **EVIDENCE SUBMITTED**. The 29U evidence-index disposition column uses **SUBMITTED**. The intended meaning appears equivalent, but a controlled dossier should use one exact state token so automated or human review cannot mistake two labels for distinct states.

**Required reconciliation:**
- Use the exact 29T token **EVIDENCE SUBMITTED** in the dossier.
- Preserve OPEN, ACCEPTED, REJECTED and NOT APPLICABLE — APPROVED with identical definitions.
- Confirm no finding can close solely because evidence was submitted.

**Acceptance evidence:** updated dossier fetched back; exact state vocabulary cross-checked against the 29T register.

### 29V-A02 — Dossier TLS/CRL test index does not enumerate the full approved candidate negative-test matrix

**Severity:** Medium  
**Status:** OPEN

The dossier's U-F01-05 and U-F02-04 summaries capture core cases, but they do not explicitly enumerate all material dimensions present in the 29R compatibility design. Examples include SAN mismatch, revoked intermediate certificates, CRL directory indexing/rehash, trust-root rotation, server-certificate rotation, DNS/endpoint mismatch, GSS preference, and exact runtime/configuration mismatch.

A summary may point to a canonical matrix, but the dossier currently does not explicitly bind its evidence index to the complete 29R test matrix. The summary must not accidentally narrow the acceptance scope.

**Required reconciliation:**
- Explicitly reference the canonical TLS/CRL test matrix in `PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN.md` §3.4.
- Add a traceable test-ID mapping for every positive/negative case required by that section, including applicable revoked leaf/intermediate and CRL directory handling.
- Require exact driver/libpq/OpenSSL build identity in every test package.
- Keep all tests disposable/local only; no production certificate or endpoint testing is authorized by the dossier.

**Acceptance evidence:** updated evidence index and test-ID mapping; fetched-back verification against §3.4.

### 29V-A03 — Dossier catalog completeness summary is less explicit than the detailed F03 contract

**Severity:** Medium  
**Status:** OPEN

U-F03-05 names partitions, inheritance, columns, indexes, constraints, sequences and unknown kinds, but does not explicitly repeat generated and dropped columns, nor the prohibited sequence operations. The detailed 29T/29R requirements are more specific. The dossier should preserve those details or point to the complete authoritative test matrix.

**Required reconciliation:**
- Explicitly include generated and dropped columns.
- Explicitly include sequence ownership/dependency behavior and prohibit `nextval`, `setval` or other mutating sequence operations.
- Include object types/dependencies, role visibility, pagination/truncation and unknown-catalog-shape tests.
- Map every case to a stable test ID and PostgreSQL version.
- Keep hidden/incomplete metadata as INDETERMINATE; do not grant broad privileges merely to make the test pass.

**Acceptance evidence:** updated F03 index and versioned test-ID matrix; fetched-back comparison against 29T and 29R.

### 29V-A04 — Approval register should bind distinct natural-person identities and scopes consistently

**Severity:** Low/Medium  
**Status:** OPEN

The dossier correctly says approvers must be distinct natural persons where separation of duties requires it and that multiple accounts held by one person do not satisfy the rule. However, its approval rows use varying formulations such as “distinct approvers”, “reviewer independent of implementer” and “record actual people; distinct where required”. This is directionally aligned with the technical contract's explicit requirement for distinct verified owner and DBA identities and independent review, but a single normalized record is needed.

**Required reconciliation:**
- For every approval row, record the natural person, verified organizational role/authority, scope, decision, evidence digest, timestamp and conditions/expiry.
- Explicitly record the distinct-person check for owner versus DBA and reviewer versus implementer/author/grant author, as applicable.
- Record when a role is not applicable and who approved that disposition; do not silently omit it.
- Do not place signatures, identity documents, credentials or secrets in the public repository; reference protected signed approval artifacts by evidence ID and digest.
- Approval of a design/evidence dossier must never imply implementation or production authorization.

**Acceptance evidence:** normalized approval-record schema and approval matrix, fetched back and cross-checked with the detailed security contract.

## 4. Safeguards and boundaries confirmed

The audit confirms the following requirements remain intact in the inspected source text:

1. The current CLI remains guarded by `NODE_ENV=test` and disposable database-name prefixes; no guard weakening is proposed.
2. The existing CLI uses a four-state `PASS | WARN | FAIL | ERROR` report. It must not be represented as implementing the future five-state contract; the future design requires INDETERMINATE for safety/completeness uncertainty.
3. The existing CLI performs repository filename/manifest/ledger-name reconciliation and does not prove historical SQL bytes, schema equivalence or production readiness.
4. PostgreSQL 16/17 disposable CI is not proof of production inspector compatibility.
5. The future initial consistency profile remains primary-only, with a bounded SERIALIZABLE READ ONLY DEFERRABLE snapshot and no standby downgrade or target switch.
6. TLS hostname/chain validation and current certificate revocation are mandatory policy requirements; exact runtime/CRL behavior remains unproven.
7. The exact query set and dedicated least-privilege role remain unselected and require DBA/security review.
8. Backup/PITR and restore readiness remain mandatory by default under the existing readiness contract; any exception requires separate written owner and DBA approval before credential provisioning.
9. Production connection, credentials, query, implementation, merge and deployment remain separately gated.

## 5. Audit disposition

**CONDITIONAL ACCEPT — CORE POLICY ALIGNMENT CONFIRMED; FOUR DOCUMENTATION RECONCILIATION ITEMS OPEN.**

No material contradiction was found that authorizes relaxing a normative security control. The four findings are documentation completeness/normalization issues and should be reconciled before the dossier is treated as the final evidence intake checklist.

No finding 29S-F01/F02/F03 is closed by this audit. No evidence artifact has been submitted or accepted. No provider, PKI, runtime, PostgreSQL minor, SQL registry or production role has been selected. No implementation or production access is authorized.

## 6. Required next stage

Stage 2AZ.3.29W should reconcile only 29V-A01 through 29V-A04 in the dossier and its traceability references:

- Normalize state vocabulary.
- Bind the dossier to the complete canonical TLS/CRL test matrix.
- Expand F03 catalog/sequence coverage.
- Normalize approval identity/scope/separation-of-duties recording.

Do not alter the normative design, reduce acceptance criteria, execute tests, modify the existing inspector, or authorize production activity as part of that documentation reconciliation.

**Final boundary: AUDIT COMPLETE; FOUR FOLLOW-UP DOCUMENTATION ITEMS OPEN; ALL THREE ORIGINAL COMPATIBILITY FINDINGS REMAIN OPEN; IMPLEMENTATION AND PRODUCTION ACCESS NOT AUTHORIZED.**
