# Production Read-Only Inspector — Final Evidence Dossier Acceptance Review

Stage: 2AZ.3.29X  
Branch: `work/wp-01-owner-isolation-stage-2ae`  
Review date: 2026-12-13  
Disposition: **CONDITIONAL ACCEPT — DOSSIER STRUCTURE AND CORE TRACEABILITY ACCEPTABLE; TWO EVIDENCE-MAPPING GAPS REMAIN OPEN**

## 1. Scope and reviewed artifacts

Read-only review of the consolidated evidence dossier after Stage 2AZ.3.29W, against:

- `docs/PRODUCTION_INSPECTOR_COMPATIBILITY_FINDING_CLOSURE_REQUIREMENTS.md` (29T)
- `docs/PRODUCTION_INSPECTOR_CONSOLIDATED_DOCUMENTATION_CONSISTENCY_AUDIT.md` (29V)
- `docs/PRODUCTION_INSPECTOR_DOCUMENTATION_RECONCILIATION_29W.md` (29W)
- `docs/PRODUCTION_INSPECTOR_IMPLEMENTATION_TRACEABILITY.md`
- `docs/PRODUCTION_INSPECTOR_DETAILED_TECHNICAL_SECURITY_CONTRACT.md`
- `docs/PRODUCTION_INSPECTOR_POSTGRES_TLS_COMPATIBILITY_DESIGN.md` (29R)
- `docs/PRODUCTION_READ_ONLY_INSPECTOR_DESIGN.md`
- `docs/PRODUCTION_MIGRATION_EVIDENCE_READINESS.md`
- `scripts/inspect-sql-migration-ledger.ts` (source guard inspection only)

No tests or database connections were run. This is not independent human security approval, PKI certification, DBA approval, implementation verification or production authorization.

## 2. Acceptance checks passed

| Review area | Result | Basis |
|---|---|---|
| Authority hierarchy | PASS | Dossier expressly subordinates itself to normative design, technical contract and formal closure requirements. |
| Evidence integrity/provenance | PASS | Stable evidence IDs, digests, scope, origin, provenance, protected storage, reviewer and supersession controls are required. |
| Evidence status vocabulary | PASS | OPEN / EVIDENCE SUBMITTED / ACCEPTED / REJECTED / NOT APPLICABLE — APPROVED matches 29T. |
| F01/F02 TLS matrix linkage | PASS | U-F01-05 and U-F02-04 explicitly bind to all applicable 29R §3.4 cases and exact runtime/build identity. |
| F03 catalog scope | PASS with gap below | Object/column/partition/inheritance/sequence and completeness coverage is materially expanded. |
| Cross-finding dependencies | PASS | F02 runtime precedes F01 enforcement proof; F03 evidence binds to same runtime/version support matrix. |
| Approval identity and separation | PASS | Natural-person identity/authority, scope/digest, trusted time, protected record, delegation and distinct-person checks are specified. |
| Status and closure semantics | PASS | Dossier preserves OPEN states and does not equate evidence submission with acceptance or closure. |
| Implementation/production boundaries | PASS | Explicit separate authorization; no source/test/CI/production authorization implied. |
| Existing test-only source guard | PASS — source text only | Current inspector retains NODE_ENV=test and disposable database-name restriction; source was not modified. |

## 3. Remaining acceptance findings

### 29X-A01 — F01 must explicitly record the selected revocation mechanism decision

**Severity:** Medium  
**Status:** OPEN

The 29T closure requirements §3.1 require an explicit decision whether CRL-only is the approved mechanism or whether a separately supported OCSP/other mechanism is proposed. The dossier records CRL lifecycle and policy evidence and correctly warns not to assume OCSP support, but its evidence/approval index does not explicitly require this decision to be recorded as a signed, versioned policy choice.

**Required correction:**
- Add an explicit F01 policy decision record: CRL-only, or named alternative/additional mechanism.
- If OCSP or another mechanism is proposed, identify exact stack support, responder/issuer identity validation, freshness, outage behavior, revocation semantics and fail-closed negative tests; do not assume support.
- Bind the decision to the trust/CRL policy digest, exact runtime candidate and PKI/security + DBA + owner approvals.
- If CRL-only is chosen, record that decision explicitly and retain the full CRL coverage/freshness/rotation criteria.

**Acceptance evidence:** dossier field and approval mapping fetched back; no provider or mechanism is selected by this review.

### 29X-A02 — F03 privilege matrix evidence must enumerate the full privilege dimensions

**Severity:** Medium  
**Status:** OPEN

U-F03-03 and U-F03-04 require a DBA role/grant manifest and per-query effective privilege matrix, but the dossier's summary does not enumerate all dimensions explicitly listed in 29T §5.2. In particular, CONNECT, schema USAGE/CREATE, table SELECT and write privileges, sequence privileges, routine EXECUTE, role membership/admin options, ownership, PUBLIC grants and elevated role attributes should be directly traceable.

**Required correction:**
- Expand the U-F03-03/U-F03-04 minimum content to enumerate every 29T §5.2 privilege dimension.
- Bind each privilege to exact query ID, object/dependency, role and supported PostgreSQL version.
- Include positive and negative tests for direct/inherited grants, PUBLIC privileges, membership, superuser/elevated attributes, ownership and catalog visibility.
- Preserve the non-owner least-privilege rule; no broad grants to force visibility.

**Acceptance evidence:** expanded evidence index and query-to-privilege test mapping fetched back and compared with 29T §5.2.

## 4. Final readiness decision

**CONDITIONAL ACCEPT.** The dossier's overall architecture, authority hierarchy, evidence integrity, cross-finding sequencing, 29V reconciliation and approval controls are acceptable as an evidence-intake framework. It is not yet accepted as a fully complete closure checklist until 29X-A01 and 29X-A02 are reconciled.

No actual evidence has been submitted or accepted. 29S-F01/F02/F03 remain OPEN. No PKI mechanism, runtime, PostgreSQL minor, SQL registry, role or production endpoint is selected. The dossier is not evidence that tests have run or passed.

## 5. Preserved safety boundaries

- No modification or bypass of the existing test-only inspector guard.
- No implementation, tests, CI changes or dependency changes authorized.
- No credentials, production connection or production query authorized.
- No migration, repair, grant/role change, merge, release or deployment authorized.
- Any future tests remain disposable/local only until separately approved.
- Implementation and production inspection require separate explicit owner authorization; production inspection also requires distinct owner and DBA authorization for the exact target and time window.

## 6. Next recommended stage

Stage 2AZ.3.29Y — reconcile only 29X-A01 and 29X-A02 in the evidence dossier and traceability records, then perform a fetched-back focused acceptance check. Do not select a real PKI mechanism, grant set, runtime, provider or production target in that documentation-only stage.

**Stage 2AZ.3.29X review complete — CONDITIONAL ACCEPT; TWO DOSSIER COMPLETENESS ITEMS OPEN; ALL THREE TECHNICAL FINDINGS REMAIN OPEN; NO IMPLEMENTATION OR PRODUCTION ACCESS AUTHORIZED.**


## 7. Stage 2AZ.3.29Y follow-up — documentation findings reconciled

The two open dossier-completeness findings were reconciled in the dossier's §13 and the implementation traceability record:

- **29X-A01 — CLOSED (documentation requirement reconciled only):** U-F01-01/A-U-02 now require an explicit signed/versioned CRL-only or specifically named supported alternative/additional revocation-mechanism decision, with exact-stack support and fail-closed evidence. No mechanism is selected; OCSP support is not assumed.
- **29X-A02 — CLOSED (documentation mapping reconciled only):** U-F03-03/U-F03-04 now enumerate the full 29T §5.2 privilege dimensions and require exact query/dependency/role/version mapping plus disposable positive/negative tests.

The focused fetched-back review must still confirm the updated text against 29T §3.1 and §5.2. These are documentation-only closures. The evidence rows/approvals remain OPEN, and original 29S-F01/F02/F03 remain OPEN.
