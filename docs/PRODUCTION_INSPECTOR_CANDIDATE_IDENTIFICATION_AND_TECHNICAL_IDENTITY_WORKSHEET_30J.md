# Production Read-Only Inspector — Candidate Identification and Technical Identity Worksheet

Stage: **2AZ.3.30J — DOCUMENTATION-ONLY WORKSHEET**
Disposition: **BLANK WORKSHEET PREPARED — NO CANDIDATES SELECTED OR APPROVED; F01/F02/F03 OPEN**

## 1. Purpose and authority boundary

This worksheet provides controlled blank records for future authorized identification and review of candidate technical identities. It does not select, recommend, procure, configure, test, connect to, or approve any provider, runtime, database, PKI mechanism, SQL query set, evidence repository, or production target.

All candidate fields are intentionally **NOT SELECTED**, **NOT VERIFIED**, or **NOT APPROVED**. A candidate being recorded later is not an approval. Any decision must be made by the authority identified in the Stage 30I decision register and recorded against an exact immutable revision and scope.

Do not place credentials, private keys, access tokens, production connection strings, personal identity documents, or protected evidence in this repository.

## 2. Candidate record status vocabulary

- **NOT IDENTIFIED** — no candidate recorded.
- **IDENTIFIED — UNVERIFIED** — a candidate reference exists but its identity and provenance have not been independently verified.
- **UNDER REVIEW** — authorized reviewers are examining the exact candidate revision.
- **VERIFIED — IDENTITY ONLY** — identity and provenance are verified; suitability and approval are not implied.
- **APPROVED FOR STATED SCOPE** — all required authorities approved the exact candidate identity, revision, scope and conditions.
- **REJECTED** — authorized review rejected the candidate; rationale is recorded.
- **SUPERSEDED** — replaced by a later candidate record; preserve history.

Never treat identification or identity verification as technical compatibility, security acceptance, test success, evidence acceptance, or production authorization.

## 3. Candidate worksheet register

| ID | Candidate family | Required identity fields (complete only when authorized) | Required proof / review | Decision authority | Current state |
|---|---|---|---|---|---|
| C-01 | PKI trust and issuer hierarchy | Organization/authority; trust-anchor fingerprint; issuer chain identifiers; certificate policy/version; source URI or protected reference; effective dates | Authentic source provenance; trust-anchor and chain fingerprint verification; rotation/revocation authority; independent PKI review | PKI/security authority | NOT IDENTIFIED |
| C-02 | Revocation mechanism and source | Explicit CRL-only or specifically named supported alternative; source identity; issuer scope; publication/distribution method; version; freshness policy; outage semantics | Signed/versioned policy decision; exact-stack support proof; authenticity, issuer, freshness, trusted-time and fail-closed negative-test plan | PKI/security authority, with owner/DBA consultation | NOT IDENTIFIED |
| C-03 | Runtime and application build | Node.js exact version; runtime distribution; OS/container/image digest; architecture; build provenance; application commit and package-lock digest | Reproducible build identity; provenance/signature; support lifecycle; exact dependency inventory | Runtime technical authority | NOT IDENTIFIED |
| C-04 | PostgreSQL client and TLS path | Exact driver/package/version; pure-JS or native/libpq path; TLS implementation; OpenSSL/libpq versions and build identity; effective connection/TLS options | Runtime inspection evidence; dependency provenance; proof of actual option support and fail-closed behavior; independent security review | Runtime technical authority and PKI/security authority | NOT IDENTIFIED |
| C-05 | PostgreSQL server compatibility scope | Exact major/minor versions; distribution/build/image digest; platform; primary-role policy; update/patch policy | DBA-supported-version statement; exact catalog/query compatibility plan; per-version disposable test plan | DBA | NOT IDENTIFIED |
| C-06 | Static SQL registry | Immutable registry revision; query IDs and SHA-256 hashes; exact SQL text reference; parameters; objects/dependencies; output schema; bounds | DBA/schema-owner review; side-effect/dependency analysis; exact-role privilege mapping; version compatibility and completeness tests | DBA and schema owner | NOT IDENTIFIED |
| C-07 | Inspector database role | Exact role identifier (non-secret); ownership status; direct/inherited memberships; attributes; per-query effective privileges; PUBLIC exposure | DBA-signed role/grant manifest; all nine privilege dimensions; positive/negative tests; proof of catalog visibility/completeness | DBA | NOT IDENTIFIED |
| C-08 | Evidence repository and custody | Repository/service identity; immutable retention/versioning controls; access model; region/location policy; retention/deletion; audit log reference; custodian role | Owner/security/records review; tamper-evidence and access-control proof; approved retention and custody procedure | Accountable owner / evidence-governance authority | NOT IDENTIFIED |
| C-09 | Trusted time and signing/attestation | Time-source identity; synchronization/uncertainty policy; signing/attestation mechanism and key identity reference (never key material) | Authority and provenance; clock uncertainty/failure policy; signature validation and rotation/revocation review | PKI/security authority and evidence-governance authority | NOT IDENTIFIED |

## 4. Per-candidate controlled record template

Copy this section into a separately controlled record for each candidate. Keep sensitive evidence in the approved protected repository, not Git.

- Candidate ID:
- Candidate family:
- Candidate name / organization:
- Exact product, component or service:
- Exact version / revision:
- Immutable digest, fingerprint or stable identifier:
- Source and provenance reference:
- Date identified (UTC) and trusted-time basis:
- Intended scope and explicit exclusions:
- Dependencies and compatibility assumptions:
- Required capabilities:
- Unsupported or unverified capabilities:
- Security, lifecycle and operational risks:
- Evidence references in protected custody:
- Independent identity/provenance reviewer:
- Technical suitability reviewer:
- Required decision authority:
- Decision state:
- Decision rationale and conditions:
- Exact approved payload digest (if approved):
- Verified approver identity/authority references:
- Signed approval reference (protected location):
- Effective date, expiry/review date and revalidation triggers:
- Supersedes / superseded-by:
- Rejection or unresolved issue reference:

## 5. F03 privilege-dimension mapping checklist

Every dimension must be mapped to exact query IDs, object/dependency scope, role, PostgreSQL version and positive/negative evidence. Do not mark a dimension N/A without a documented DBA rationale and approval.

- [ ] CONNECT
- [ ] Schema USAGE and CREATE
- [ ] Table SELECT and any write privileges
- [ ] Sequence privileges
- [ ] Routine EXECUTE
- [ ] Direct/inherited role membership and admin options
- [ ] Object ownership
- [ ] PUBLIC grants
- [ ] Superuser and other elevated role attributes

Unknown object scope, hidden metadata, incomplete catalog visibility, unsupported catalog shape, query/hash drift, pagination gaps or unverified privilege inheritance must remain **INDETERMINATE**, never PASS.

## 6. Candidate review and approval gates

1. Confirm the applicable Stage 30I decision ID and authorized decision-maker before candidate evaluation.
2. Record candidate identity and immutable provenance without credentials or protected payloads.
3. Verify identity independently; distinguish identity verification from suitability.
4. Complete domain-specific compatibility, security, lifecycle and operational review.
5. Map exact candidate/version to the applicable F01/F02/F03 evidence and test requirements.
6. Record rejection, uncertainty, limitations and revalidation triggers explicitly.
7. Obtain separate approvals binding to the exact candidate revision, digest, scope and conditions.
8. Keep all execution, test, collection and production access gates separate and closed until separately authorized.

Stop if provenance is unavailable, candidate identity is ambiguous, version/build is mutable or unpinned, required capabilities are unsupported or unverified, approval authority is unclear, or any scope/digest mismatch exists. Do not substitute a more permissive candidate by default.

## 7. Current snapshot

- C-01 through C-09: **NOT IDENTIFIED**.
- No PKI, revocation, runtime, TLS, PostgreSQL, SQL registry, role, evidence repository or trusted-time candidate is selected.
- F01/F02/F03: **OPEN**.
- Stage 30I decisions D-01 through D-18: **NOT SELECTED** in the decision register.
- Candidate identity verification and suitability approvals: **NOT RECORDED**.
- Technical evidence: **NOT SUBMITTED OR ACCEPTED**.
- Evidence acquisition, implementation, test execution, credentials, production access, merge and deployment: **NOT AUTHORIZED**.
- Existing disposable-test guard: **MUST REMAIN UNCHANGED**.

## 8. Stage disposition

**Stage 2AZ.3.30J complete — blank candidate-identification and technical-identity worksheet prepared. No candidate, provider, mechanism, version, SQL registry, role, evidence repository or target has been selected or approved. No execution or production authorization is implied or granted.**
