# S4.81 — Classification Policy Activation Approval Evidence Contract

## Purpose and status

This document defines the evidence contract a future sponsorship classification policy activation must satisfy. It is design-only. It does not activate a policy, create an approval, assert that a reviewer has reviewed anything, or select an accounting treatment.

The existing shared approval store is the sole owner-authorization system. This proposal does not introduce a second approval workflow. A qualified accounting review is separate evidence and must not be represented as owner approval.

## Source-grounded constraints in the existing approval store

Source inspection of `src/db/approvalStore.ts` establishes:

- Approval scopes are canonicalized and SHA-256 hashed before storage.
- Shared approvals have an action, owner UID, status, creation/decision timestamps, deciding actor, optional amount, scope JSON and scope hash.
- `high_impact_change` is an existing action that can carry an explicit scope.
- Approval creation currently records the owner UID as the actor for the `approval.created` audit event.
- The owner can decide an approval; the current decision path requires the deciding actor UID to equal the approval owner UID.
- Approval decisions are limited by a 15-minute creation TTL in the current implementation.
- Transaction-scoped consumption checks owner, action, approved status, unconsumed/unreserved state, freshness and exact expected scope hash.
- Consumption appends the existing approval audit event in the caller transaction.
- The standalone consumption wrapper refuses financial actions; those must use the transaction-scoped primitive inside a STOP-fenced domain transaction.
- The existing approval interface does not itself provide a qualified-accountant credential registry, independent review attestation, policy activation lifecycle, or a general revocation workflow for already-approved policies.

These constraints must be rechecked against the exact source commit before implementation. The design must not overstate what the existing approval system proves.

## Required evidence bundle

A future policy activation request must bind all of the following immutable evidence:

### A. Policy identity and integrity

- policy-version UUID and stable policy family/key;
- recipient legal-entity identity and reporting framework/jurisdiction;
- exact policy document digest (SHA-256 over a canonical, versioned representation);
- exact classification-definition set digest;
- exact account-mapping set digest;
- effective date and any sunset date;
- superseded policy-version ID, if any;
- canonicalization algorithm/version and digest format.

The digest must cover every material field, including recognition triggers, restrictions, account mapping, asset/currency rules, fees, FX, release rules and reversal treatment. A display label or mutable URL is not a sufficient policy binding.

### B. Qualified accounting review evidence

- reviewer identity and organization;
- reviewer qualification/credential evidence appropriate to the entity and jurisdiction;
- scope of review and accounting framework applied;
- review date, report/version identifier and immutable report digest;
- exceptions, assumptions, limitations and unresolved questions;
- explicit conclusion on the proposed classification and mapping set;
- evidence that the reviewer was not represented as the owner approver.

The reviewer evidence is an attestation supplied and verified through an approved process. Jerry must not invent credentials, infer a review from a document upload, or claim independent assurance based solely on a user-entered name. A future verifier must establish authenticity, authority, and current validity of the credential/attestation. Until that capability exists, policy activation remains blocked.

### C. Owner authorization

Use the existing shared high-impact approval record, with an exact scope equivalent to:

```json
{
  "operation": "sponsorship_classification_policy_activation",
  "policyVersionId": "<immutable UUID>",
  "policyDigest": "<64 lowercase hex>",
  "classificationSetDigest": "<64 lowercase hex>",
  "accountMappingSetDigest": "<64 lowercase hex>",
  "recipientEntityId": "<immutable entity ID>",
  "reportingFramework": "<approved framework identifier>",
  "jurisdiction": "<approved jurisdiction identifier>",
  "reviewAttestationDigest": "<64 lowercase hex>",
  "effectiveAt": "<UTC timestamp>",
  "supersedesPolicyVersionId": "<UUID or null>"
}
```

The scope above is illustrative, not a live approval and not an approved policy. The eventual implementation must use the same canonicalization rules as the shared approval store and pass the exact same scope object to the transaction-scoped consumption function. No subset matching, fuzzy matching, regenerated digest, or owner-UID-only check is acceptable.

The approval action should be the existing `high_impact_change` action unless source review establishes a better existing action. Do not add a new approval type merely for this feature. The owner must personally decide the exact scope; an operator, sponsor, reviewer, service account, or background job cannot approve on the owner's behalf.

### D. Activation event and audit

A future activation must atomically:

1. begin one explicit PostgreSQL transaction on one PoolClient;
2. acquire the canonical shared Emergency STOP lease on that same client;
3. revalidate policy immutability, policy/review digests, owner scope and current activation state;
4. consume the exact fresh, approved, unreserved owner approval through the existing transaction-scoped approval primitive;
5. append the activation event through the existing shared audit writer on the same client;
6. mark the policy version active and retire/supersede the prior version according to the approved effective-date rules;
7. commit, or roll back all changes together.

No external communication or financial side effect is part of policy activation. If STOP is active or unavailable, activation fails closed. STOP release must not automatically replay a blocked activation.

The activation audit event should record the policy ID/version/digests, owner approval ID and scope hash, review attestation digest, actor, effective timestamp, superseded version and result. Never store credentials, private keys, or unnecessary sensitive reviewer data in the audit payload.

## Freshness, expiry and revocation

- The existing approval store currently uses a 15-minute freshness window. A future activation must honor that limit unless a separately reviewed change to the shared approval system is made. It must not silently lengthen the TTL for this feature.
- If the approval expires, its scope changes, policy/review evidence changes, the reviewer credential is no longer valid, or a material assumption changes, obtain a new review and a new owner approval.
- The current approval store does not provide a general revocation transition for an already-approved activation authorization. Do not pretend that editing a status field or retiring a policy is an existing supported revocation operation.
- A future design must define a separately audited owner-only cancellation/revocation path for an unconsumed approval, and a policy suspension/retirement path for an already activated version. These are distinct events.
- Revocation/suspension must not rewrite historical approval, activation, journal or audit records. It must create append-only events and prevent new instrument bindings using the affected policy.
- Existing sponsorship instruments bound to a suspended policy require an explicit reviewed migration/continuity decision. Do not silently reclassify prior receipts or rewrite historical postings.
- Revocation cannot reverse a financial commitment, settlement, or journal entry by itself. Those require their own authorized lifecycle and reversal process.

## Fail-closed validation matrix

A future activation implementation must reject:

| Condition | Required result |
|---|---|
| Missing legal entity, framework or jurisdiction | Reject; owner decision required |
| Missing or unverifiable qualified review | Reject; no inferred assurance |
| Review report digest differs | Reject |
| Policy, classification or mapping digest differs | Reject |
| Approval is pending, rejected, expired, consumed or reserved | Reject |
| Approval belongs to another owner or action | Reject |
| Approval scope hash differs by even one material field | Reject without consuming it |
| Effective date or superseded version changed after approval | Reject |
| Policy version already activated, retired or suspended | Reject duplicate/invalid transition |
| STOP active or control state unavailable | Reject |
| Audit append or policy update fails | Roll back approval consumption and activation |
| Reviewer credential expires or attestation is withdrawn | Block activation pending new review |

## Test requirements before implementation

Use disposable PostgreSQL only. Include tests for exact scope match and mismatch, altered policy/review/mapping digests, expired and reserved approvals, cross-owner access, duplicate activation, stale supersedes pointer, reviewer evidence unavailable/withdrawn, STOP race, rollback after approval consumption, rollback after audit append, concurrent activations, policy suspension, and preservation of historical instrument bindings.

Tests must verify that mismatched approvals remain unconsumed and that no partial activation or audit record survives a rollback.

## Explicit non-goals

No approval is created or decided in this stage. No reviewer is contacted or represented as having reviewed the policy. No migration, runtime code, API route, activation record, account mapping, journal posting, settlement adapter, revenue recognition, sponsor communication, financial commitment, payment, production database change, deployment, credential change or phone operation is performed.

## Gate

Policy activation remains blocked until the owner supplies or approves the legal entity/reporting context, qualified accounting review is independently authenticated, and the exact immutable policy package is ready for owner approval. Settlement rail verification remains a separate prerequisite for any receipt or revenue workflow.
