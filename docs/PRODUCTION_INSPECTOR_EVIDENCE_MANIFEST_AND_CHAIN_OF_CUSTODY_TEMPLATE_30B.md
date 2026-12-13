# Production Read-Only Inspector — Evidence Manifest and Chain-of-Custody Template

Stage: **2AZ.3.30B — DOCUMENTATION-ONLY TEMPLATE**
Disposition: **BLANK MANIFEST AND CUSTODY CONTROLS DEFINED — NO EVIDENCE SUBMITTED OR ACCEPTED**

## 1. Purpose and boundary

This document defines a reusable, one-record-per-artifact manifest and custody record for future F01/F02/F03 evidence. It is a blank template and process specification. It does not assert that an artifact exists, has been collected, is authentic, is complete, or has been accepted.

Do not place credentials, private keys, access tokens, production connection strings, raw sensitive database contents, personal identity documents or other secrets in this repository or in a manifest. Store protected evidence only in a separately approved, access-restricted, tamper-evident evidence repository. The manifest should contain a protected reference and cryptographic digest, not the sensitive payload.

No production connection, query, evidence collection, implementation, test execution, privilege change, merge or deployment is authorized by this template.

## 2. Manifest lifecycle and state vocabulary

Each artifact has one stable Evidence ID. Corrections or replacement artifacts receive a new version and digest; do not overwrite the historical record. Link superseding records explicitly.

Permitted artifact workflow states:

- **PLANNED** — requirement and expected source identified; no artifact received.
- **EVIDENCE SUBMITTED** — artifact received into protected custody for review; integrity and acceptance are not yet established.
- **UNDER REVIEW** — provenance, scope, completeness and technical content are being checked.
- **ACCEPTED** — authorized reviewer accepted this exact artifact digest for the stated scope.
- **REJECTED** — artifact failed an acceptance check; preserve reason and history.
- **SUPERSEDED** — replaced by a new version; retain old record and link.
- **WITHDRAWN** — removed from active consideration with authority, reason and audit trail.

Artifact state is not the same as finding state. F01/F02/F03 remain OPEN until all finding-level closure criteria and approvals are met. Submission is not acceptance; acceptance of an individual artifact is not closure of a finding.

## 3. Blank evidence manifest record

Create one copy of this record per artifact. Replace placeholders only after the artifact is received and verified.

| Field | Required value |
|---|---|
| Evidence ID | [Unique stable ID, e.g. U-F01-01-A001] |
| Artifact title / description | [Concise description] |
| Finding and requirement mapping | [F01/F02/F03; closure-register section; dossier Evidence ID] |
| Artifact version | [Immutable version identifier] |
| Artifact state | [PLANNED / EVIDENCE SUBMITTED / UNDER REVIEW / ACCEPTED / REJECTED / SUPERSEDED / WITHDRAWN] |
| Source system / authoritative source | [System, repository or authority; no secret URL/token] |
| Producer | [Natural person or controlled service identity; verified through protected process] |
| Collection method | [Exact documented method/tool/version and invocation reference, excluding secrets] |
| Collection timestamp | [UTC timestamp, ISO 8601] |
| Trusted-time basis | [Clock source, synchronization/attestation reference, uncertainty if known] |
| Scope | [Exact environment, target class, object/query/fixture and exclusions; never expose credentials] |
| Build/runtime identity | [Commit, build ID, image digest, OS, Node/driver/TLS/OpenSSL/PostgreSQL versions as applicable] |
| Artifact media type / size | [Media type and byte count] |
| Cryptographic digest | [SHA-256 of exact artifact bytes] |
| Signature / attestation | [Signature type, signer key/certificate reference in protected system, verification result] |
| Protected custody location | [Opaque reference to approved evidence store; not a public URL] |
| Custody record ID | [Immutable custody/audit event identifier] |
| Handling / redaction | [Redactions, transformations, original custody reference and justification] |
| Completeness statement | [Expected files/records, counts, pagination and known limitations] |
| Dependencies | [Related Evidence IDs and exact digest/version references] |
| Revalidation triggers | [Runtime, policy, build, query, role, certificate, fixture or scope changes] |
| Reviewer | [Verified natural-person identity and role via protected approval system] |
| Review timestamp / trusted-time basis | [UTC timestamp and basis] |
| Reviewer disposition | [PENDING / ACCEPTED / REJECTED / INDETERMINATE] |
| Decision rationale | [Specific checks, limitations and acceptance criteria] |
| Approval artifact | [Protected signed approval reference and digest] |
| Supersedes / superseded by | [Evidence ID + version + digest, or NONE] |

## 4. Chain-of-custody event record

Append an immutable event for every transfer, copy, access, validation, redaction, export, review, rejection, acceptance, withdrawal or supersession.

| Field | Required value |
|---|---|
| Custody event ID | [Unique immutable event ID] |
| Evidence ID / version / digest | [Exact artifact binding] |
| Event type | [CREATE / RECEIVE / TRANSFER / ACCESS / VERIFY / COPY / REDACT / REVIEW / ACCEPT / REJECT / WITHDRAW / SUPERSEDE / EXPORT] |
| From custodian | [Verified identity/service] |
| To custodian | [Verified identity/service; N/A only with rationale] |
| Event timestamp | [UTC ISO 8601] |
| Trusted-time basis | [Clock source and attestation] |
| Storage location reference | [Protected repository object/version reference] |
| Integrity before / after | [SHA-256 values; explain any approved transformation] |
| Authorization reference | [Approval/ticket/policy digest authorizing event] |
| Purpose and scope | [Why access/transfer occurred and scope] |
| Result / exception | [Success, failure, anomaly, missing evidence] |
| Event signature / audit receipt | [Protected signed receipt reference and digest] |
| Previous event link | [Prior event ID or GENESIS] |

Custody records must be append-only or otherwise tamper-evident. Never silently edit or delete a historical event. Correct an error by adding a new event that references the erroneous record and explains the correction.

## 5. Integrity and acceptance checks

Before an artifact can move to ACCEPTED, the authorized reviewer must verify and record:

1. The Evidence ID maps to a real, open requirement and exact finding scope.
2. The source and producer are authoritative for the claimed fact.
3. The artifact bytes match the recorded SHA-256 digest; any signature/attestation is validated using an approved trust process.
4. Collection time and trusted-time basis are credible and recorded.
5. Build/runtime/configuration identity matches the claim; evidence from a different stack does not transfer.
6. Scope, exclusions, dependencies, completeness, deterministic ordering and output bounds are explicit.
7. Redactions preserve independent verifiability and original custody is retained in protected storage.
8. Custody history is continuous and authorized; unexplained gaps or integrity mismatches block acceptance.
9. The reviewer is authorized, independent where required, and the approval binds to the exact artifact digest and scope.
10. Any failure, uncertainty, hidden metadata, unsupported configuration, truncation, pagination gap or hash mismatch is recorded as REJECTED or INDETERMINATE as appropriate; it must never produce PASS by omission.

A repository commit, screenshot, narrative assertion or CI badge is not a substitute for protected source evidence, exact artifact digest, signed custody receipt or required technical review.

## 6. Approval and separation of duties

Approval records must identify a verified natural person, role and authority; exact scope and artifact/evidence digest; decision and rationale; timestamp and trusted-time basis; conditions, expiry and revocation status; and protected signed-artifact reference.

For production-inspector decisions, preserve the existing requirements: owner and DBA approvals bind to the same exact payload digest and are from distinct natural persons; operator and independent run reviewer are distinct; an implementer cannot independently approve their own implementation; delegation must be explicit and verifiable. PKI/security approval is required for the revocation policy decision. Never publish identity documents, signatures containing secrets, private keys or protected approval payloads in Git.

## 7. Evidence-family metadata requirements

- **F01:** bind trust hierarchy, issuer, trust-root/CRL source and digests, freshness/trusted-time policy, exact TLS enforcement component, fixture/test IDs and pre-authentication rejection behavior.
- **F02:** bind exact Node, driver, native/bundled libpq path if applicable, OpenSSL, OS/image, build, dependency graph, effective TLS options and test outputs.
- **F03:** bind stable SQL ID/digest, dependencies, output schema/bounds, PostgreSQL version, dedicated role, all nine privilege dimensions, visibility assumptions, exact-role disposable test output and DBA review.
- **Cross-finding:** bind shared runtime/configuration identities and dependencies so F01/F02/F03 evidence cannot be mixed across incompatible builds or scopes.

## 8. Blank approval / disposition record

- Evidence ID and version: [ ]
- Exact SHA-256 digest: [ ]
- Scope and requirement: [ ]
- Reviewer natural-person identity and authority: [ ]
- Independence / conflict-of-interest check: [ ]
- Checks performed and references: [ ]
- Disposition: [PENDING / ACCEPTED / REJECTED / INDETERMINATE]
- Rationale and limitations: [ ]
- Conditions / expiry / revocation: [ ]
- UTC timestamp and trusted-time basis: [ ]
- Protected signed approval reference and digest: [ ]

## 9. Prohibited shortcuts

- Do not treat a planned artifact as submitted.
- Do not treat EVIDENCE SUBMITTED as ACCEPTED.
- Do not accept an artifact solely because its hash is present; verify provenance, scope and custody.
- Do not infer production behavior from disposable tests or repository source review.
- Do not combine evidence from different runtime/build/configuration identities.
- Do not omit failed, missing, redacted, truncated or indeterminate results.
- Do not store secrets or sensitive production data in Git.
- Do not change the existing test-only guard or access production without separate explicit authorization.

## 10. Current disposition

All records in this document are blank templates. No evidence artifact has been received, hashed, verified, reviewed or accepted by Stage 30B. The protected evidence repository, custodian, runtime, PKI, database provider, SQL registry and dedicated role remain unselected.

**Stage 2AZ.3.30B complete — manifest and chain-of-custody template defined at documentation level only. F01/F02/F03 remain OPEN. No evidence accepted; no implementation, test execution, production access, merge or deployment authorized.**
