# S4.82 — Sponsorship Classification Policy Suspension and Revocation Contract

## Purpose and status

This design defines how a future classification policy may be suspended, retired, or revoked without corrupting historical sponsorship evidence or accounting records. It is design-only. It creates no policy lifecycle endpoint, migration, database state, approval, suspension, or revocation.

Suspension is a protective control over future use. It is not a retroactive accounting correction, contract cancellation, settlement reversal, or authorization to withhold or spend funds.

## Distinct lifecycle actions

These actions must not be conflated:

- **Cancel an unconsumed activation approval:** withdraw an owner authorization before it has been used. The current shared approval store does not provide a general cancellation/revocation transition. A future operation must use the existing approval infrastructure with a narrowly scoped owner authorization and append-only audit; it must not directly rewrite approval status.
- **Suspend a policy version:** immediately block new instrument bindings and new classification/recognition/release actions that rely on the policy, pending investigation or review. Suspension does not erase the policy or invalidate the historical fact that it was previously active.
- **Retire a policy version:** stop new bindings from a specified effective time because a successor policy replaces it. Retirement is prospective and must preserve existing instrument bindings unless an explicit reviewed continuity plan says otherwise.
- **Revoke a policy version:** declare that the policy must no longer be relied upon due to a material defect, invalid review, fraud, legal issue, or other substantiated reason. Revocation blocks future use and requires impact assessment; it does not automatically rewrite past transactions.
- **Reinstate a suspended policy:** a distinct, fresh owner-approved action after the cause is resolved and the review evidence is current. Never automatically reinstate on a timer or on Emergency STOP release.

## Required policy lifecycle record

A future append-only policy event stream should record:

- policy version ID and immutable policy digest;
- prior lifecycle state and resulting state;
- action type: suspension, retirement, revocation, reinstatement or cancellation;
- reason code and bounded factual explanation;
- effective timestamp and recorded timestamp;
- initiating actor and owner decision identity;
- exact existing approval ID and scope hash, where owner authorization is required;
- reviewer/incident evidence reference and digest;
- affected instrument/receipt/journal impact assessment reference;
- superseding policy ID, if any;
- event idempotency key and event digest.

Do not overwrite the original activation event or edit the approved policy document. A correction creates a new immutable version or append-only lifecycle event. Avoid storing secrets or unnecessary sensitive personal information in audit details.

## Authorization and transaction boundary

A future owner-directed suspension/revocation flow must use Jerry's existing shared high-impact approval and audit systems; it must not create a parallel approval engine.

- The owner approval must bind the exact operation, policy-version ID, policy digest, reason/evidence digest, effective time, and any successor policy or impact-assessment digest.
- The approval must be fresh, approved, unconsumed and unreserved, and consumed only through the existing transaction-scoped approval primitive with exact scope.
- The activation/cancellation/suspension/revocation mutation must use one explicit PostgreSQL transaction and one PoolClient.
- Acquire the canonical shared Emergency STOP lease on that same client before mutation. If STOP is active or unavailable, fail closed. Do not bypass STOP because a suspension is protective; use the existing emergency-control process for immediate system-wide halting rather than an unapproved side channel.
- Revalidate owner scope, policy digest, current lifecycle state, active successor pointer, and evidence ownership inside the transaction.
- Append the lifecycle event using the existing transaction-scoped shared audit writer on the same client.
- Commit all state and audit together or roll back all changes. No external effects before commit.
- A safety incident may require Emergency STOP through its existing control path; STOP itself is not a substitute for policy-specific suspension evidence or owner governance.

The current approval store has no generic revocation transition for approved-but-unconsumed approvals. Do not implement cancellation by direct SQL status edits or assume the existing API supports it. A future narrowly scoped operation must be designed, source-reviewed, and tested before use.

## Treatment of affected sponsorship records

Suspension or revocation must freeze *new use* of the affected policy, while preserving a read-only view of existing records. It must not automatically mutate the sponsorship lifecycle status, pledge, settlement, journal or wallet.

| Existing record | Required behavior on policy suspension/revocation |
|---|---|
| Pending submission, not yet accepted | Preserve evidence and terms. Block new pledge/acceptance using the suspended policy. Require a current approved policy and fresh exact owner approval before any later acceptance. |
| Pledged / accepted commitment, not settled | Preserve exact accepted terms and approval evidence. Do not silently cancel, renegotiate, release, or default. Flag for owner/legal review of contractual obligations and any successor-policy treatment. |
| Settlement submitted, not verified | Keep unverified; block classification/recognition under the suspended policy. Preserve provider evidence and verification attempts. |
| Settled receipt, not classified | Preserve proof of receipt. Freeze new classification under the affected policy until a reviewed replacement or exception decision is approved. Receipt does not become revenue or spendable cash by virtue of suspension. |
| Classified, not recognized | Preserve historical classification binding and evidence. Block new recognition/release actions until impact review determines whether the binding remains valid or needs a prospective correction. |
| Previously recognized journal entry | Never edit or delete the posted entry. Determine whether the original treatment remains supportable. If correction is required, use an independently reviewed, separately approved, linked reversal/correcting entry in the existing journal, preserving source references and audit history. |
| Restricted or deferred balance | Keep restrictions in force. Do not release, reclassify to unrestricted, or make spendable solely because the policy is suspended or revoked. |
| Refund, clawback, chargeback, dispute or reorg | Continue to use the existing independently evidenced reversal/dispute lifecycle. Policy suspension does not remove the obligation to process valid reversals. |
| In-kind contribution or non-cash benefit | Preserve valuation and evidence; block new recognition/revaluation until the applicable review is complete. |
| Multiple/partial installments | Track each verified source independently. Freeze only future use of the affected policy; do not duplicate, discard or aggregate historical receipts. |

## Continuity and replacement policy

A successor policy must be a new immutable version with its own qualified review, exact mapping digests, and fresh owner approval. It must not inherit approval merely because it supersedes the previous version.

Existing sponsorship instruments must retain the policy version and classification they were originally bound to. Any migration to a successor policy must be explicit, instrument-specific, evidence-backed and separately approved. It must not rewrite original instrument terms or historical journal entries.

If contractual or legal obligations require continuing performance under the old instrument, the system must preserve that obligation and surface it for owner/legal review. A policy revocation does not itself terminate a contract or release Jerry from obligations.

## Reversal and correction safeguards

- Never delete or mutate posted journal entries, source-reference rows, settlement attestations, approval events or audit records.
- A correcting entry must reference the original journal entry, sponsorship source, policy version, reason, evidence, and its own exact approval.
- Use the existing caller-transaction journal API, exact idempotency keys, canonical STOP lease and shared audit on one client.
- Do not reverse a valid receipt merely because the classification policy is under review.
- Do not recognize a reversal, refund, clawback, or liability release without verified source evidence and an approved accounting treatment.
- Reversal entries must balance per asset and retain original asset/atomic-unit precision. FX corrections require their own approved and evidenced conversion model.
- Any corrected classification must preserve both original and corrected versions, with a traceable relationship and effective date.

## Fail-closed rules

Reject or block new policy use when:

- policy state is suspended, revoked, retired, or not yet effective;
- policy digest or classification/mapping digest differs from the approved version;
- qualified review evidence is missing, expired, withdrawn or unverifiable;
- owner approval is missing, stale, mismatched, consumed, reserved or belongs to another owner;
- the proposed successor policy lacks its own review and owner approval;
- an instrument or receipt cannot be linked unambiguously to its original policy version;
- the requested action attempts to rewrite a posted journal entry or historical approval/audit record;
- the Emergency STOP control is active or unavailable;
- audit append, evidence verification, or transaction commit fails.

Read-only access to historical records should remain available where authorization permits, even while new actions are blocked.

## Required test matrix before implementation

Use disposable PostgreSQL only. Test:

1. owner-only exact-scope suspension, revocation, cancellation and reinstatement;
2. wrong owner, wrong policy ID, wrong digest and wrong reason/evidence digest;
3. expired, reserved, consumed, rejected and mismatched approvals remain unusable;
4. STOP active/unavailable and concurrent STOP transition;
5. audit failure and transaction rollback after approval consumption;
6. concurrent suspend/retire/reinstate attempts and stale lifecycle versions;
7. prevention of new bindings to suspended/revoked/retired policies;
8. preservation of pending submissions, pledges, unverified receipts, settled receipts and restrictions;
9. preservation of journal immutability and source references;
10. separately approved, linked correction/reversal behavior;
11. successor policy cannot inherit old approval or silently rewrite existing instruments;
12. idempotent retries do not create duplicate lifecycle events or consume multiple approvals.

## Explicit non-goals

No current policy is suspended, retired or revoked. No approval is created or consumed. No contract or pledge is cancelled. No receipt, wallet balance, restriction, journal entry or revenue figure is changed. No migration, runtime code, API, database mutation, sponsor communication, legal notice, payment, production deployment, credential change or phone operation is performed.

## Gate

Implementation remains blocked until the owner-approved legal-entity/reporting context and qualified accounting review exist, the existing approval store has a reviewed owner-only cancellation/revocation design, and the policy registry's immutable lifecycle model is approved. Any correction to recognized transactions additionally requires a separately reviewed accounting decision and independently verified settlement/source evidence.
