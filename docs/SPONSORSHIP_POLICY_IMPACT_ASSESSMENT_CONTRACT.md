# S4.83 — Sponsorship Classification Policy Impact Assessment Contract

## Purpose and status

This design defines a reproducible, owner-scoped impact assessment required before a sponsorship classification policy is revoked, suspended for a material defect, retired, or replaced. It identifies affected commercial records, settlement evidence, restrictions, accounting entries, approvals and audit history.

Design only: no live scan, database query, policy mutation, migration, report of actual affected records, or remediation is performed by this stage. A future report must distinguish verified matches from unresolved/incomplete coverage; it must never claim “no impact” merely because a query returned no rows.

## 1. Assessment identity and immutable scope

Each assessment must be a durable, versioned evidence package containing:

- assessment UUID, owner/tenant identity and recipient legal-entity ID;
- target policy-version ID, exact policy digest, classification-set digest and account-mapping-set digest;
- proposed action (suspend, revoke, retire, replace, reinstate) and bounded reason/evidence digest;
- assessment schema/query version and code commit;
- database snapshot boundary (transaction snapshot or consistent watermark), start/end times and source-system watermarks;
- explicit list of source tables, APIs, object stores, journal and audit streams examined;
- per-source query/filter version, row counts, pagination/cursor completion, errors and inaccessible sources;
- counts and immutable IDs of matched records, plus digest of canonical result manifest;
- unresolved references, ambiguous joins, missing evidence and coverage limitations;
- preparer identity, independent reviewer identity/evidence, owner decision and exact approval scope hash;
- append-only status history and idempotency key.

The manifest must bind the complete assessment, not merely its displayed summary. Any change to target policy, source scope, query version, snapshot boundary, results, exclusions or unresolved items produces a new assessment version and digest. Never overwrite a prior assessment.

## 2. Required impact domains

The future assessment must inspect the following domains and correlate by immutable owner-scoped IDs and digests, not display names or free-text descriptions.

### A. Policy and instrument bindings
- policy activation, suspension, retirement, revocation and reinstatement events;
- classification definitions, mapping versions and successor relationships;
- pending submissions, accepted/pledged instruments, exact offer/terms digests and approvals;
- every instrument explicitly bound to the target policy, including legacy or partially populated bindings;
- instruments whose binding is missing or inconsistent but whose terms/evidence suggest a possible relationship (report as unresolved candidates, not confirmed matches).

### B. Sponsorship lifecycle and obligations
- pending, pledged, expired, cancelled, disputed and otherwise unresolved submissions;
- commitments, conditions, milestones, deliverables, due dates and repayment/clawback clauses;
- owner approvals, reservations, consumption events and audit references;
- partial, split or installment schedules and amounts already received versus outstanding;
- sponsor-facing obligations or communications, if any exist, without initiating new contact.

A pledge remains a commitment, not cash, revenue or spendable funds. Impact assessment must not infer acceptance from a pending record or a communication alone.

### C. Evidence and settlement
- evidence object ID, owner, object key, byte size, content digest, upload and verification metadata;
- settlement claims, provider/rail, stable transaction and leg identity, destination, asset, amount and finality;
- settlement verification status, confirmation/reorg history, reversals, refunds, chargebacks and disputes;
- evidence download/re-hash result and evidence availability/retention state.

Unverified, missing, legacy-digest-null, inaccessible, altered or unsupported-rail evidence must be separately identified. A file upload is not proof of settlement. Do not contact providers or retrieve remote evidence as part of a read-only assessment unless a separately authorized verification operation is in scope.

### D. Journal, wallet and accounting projections
- immutable source-reference rows and exact sponsorship/pledge/settlement linkage;
- journal entries, lines, per-asset debit/credit totals, idempotency keys, posted/reversed state and linked reversal entries;
- classification policy version, account mapping, recognition event and evidence digest;
- restricted/deferred/repayable balances and release-from-restriction events;
- wallet projections and reconciliation differences, without treating display balance as the accounting source;
- P&L/revenue projections and the source journal evidence behind every included amount.

Do not sum duplicate representations across sponsorship records, wallet projections and journal entries. Journal entries are immutable: assessment records references and differences, never edits them.

### E. Controls and audit
- shared approval IDs, owner/action/scope hashes, status, expiry, reservation/consumption and actor;
- hash-linked shared security audit events and relevant general audit entries;
- Emergency STOP state/epoch and any related execution-control events relevant to the assessment window;
- runtime role/privilege and migration-version evidence needed to assess whether records could have been mutated outside approved paths;
- source-reference uniqueness, tenant ownership and integrity-constraint results.

A STOP state or audit record is evidence about controls, not proof that all sponsorship records have been found.

## 3. Relationship and completeness rules

Use a documented graph of immutable identifiers:

`owner -> legal entity -> policy version -> classification definition/mapping -> instrument -> submission/pledge -> settlement source -> evidence -> journal entry/source reference -> recognition/restriction/reversal`.

Every edge must be classified as:
- **verified**: enforced FK or independently validated immutable binding;
- **corroborated**: multiple consistent records but no enforcing relation;
- **candidate**: plausible match requiring review;
- **missing/broken**: expected link absent, invalid or inaccessible.

Only verified links may be used for deterministic impact totals. Corroborated and candidate links must be disclosed separately and must not be silently upgraded to verified.

Completeness gates:
1. All required sources are enumerated and queried under a consistent snapshot or documented watermark.
2. Every paginated source is exhausted and cursor completion recorded.
3. Every source returns a success marker or a specific limitation; silent query failure is forbidden.
4. Tenant/owner scope is validated for every record and cross-owner rows are treated as security incidents, not excluded silently.
5. Counts reconcile between source records, relation joins and canonical manifest.
6. Missing foreign keys, duplicate identities, orphan journal rows and unresolved candidate matches are quantified.
7. Evidence digests and journal/source-reference identities are checked where available.
8. The report includes query version, code commit and exact snapshot boundary so it can be reproduced.

If any required source is unavailable, the assessment status is `incomplete`, not `clear`. “Zero confirmed matches” is not “zero impact” when unresolved candidates or missing sources remain.

## 4. Impact classification and severity

Each affected item receives a non-destructive finding:

- **Critical**: cross-tenant linkage, duplicate source identity, inconsistent immutable digest, unauthorized mutation evidence, or journal/source ownership mismatch.
- **High**: accepted commitment or due obligation; verified settlement with no valid classification; recognized entry with potentially invalid policy mapping; restricted balance at risk of improper release; disputed/reversed receipt.
- **Moderate**: pending/unaccepted proposal, unverified settlement claim, missing evidence or incomplete policy binding with plausible impact.
- **Informational**: historical, fully linked record with no action required under the reviewed continuity decision.

Severity is a triage label, not an accounting conclusion or authorization. Every finding records facts, source references, confidence class, impact amount/asset if determinable, uncertainty and recommended human review. Amounts must never be aggregated across assets without an approved conversion methodology.

## 5. Required disposition by record class

| Finding | Assessment disposition |
|---|---|
| Pending submission | Identify and preserve; block future acceptance under affected policy until valid successor/review/approval. |
| Pledged commitment | Flag contractual obligations and due dates for owner/legal review; do not cancel or rewrite. |
| Unverified settlement claim | Keep unverified; preserve evidence and verification history; do not recognize. |
| Verified settled receipt | Preserve receipt; determine classification impact separately; settlement is not automatically revenue. |
| Restricted/deferred balance | Keep restriction; prohibit automatic release or reclassification. |
| Classified but unrecognized receipt | Flag policy/mapping dependency; block new recognition until reviewed. |
| Recognized journal entry | Preserve immutable entry; assess whether a separately approved correction may be needed. |
| Reversal/refund/chargeback | Trace to original receipt and journal; flag unresolved or unmatched reversals. |
| Missing or inconsistent binding | Mark unresolved; do not infer policy or sponsor identity from free text. |
| Duplicate or cross-owner reference | Critical finding; preserve evidence and escalate through existing security incident process. |

The assessment itself cannot authorize settlement, contract cancellation, reclassification, journal reversal, restriction release, payment, sponsor contact or policy activation.

## 6. Review and owner decision package

Before a policy action is considered, the assessment package must include:

- signed-off source inventory and completeness statement;
- verified impact manifest and separately enumerated unresolved candidates;
- critical/high finding explanations and linked evidence;
- aggregate totals by asset, lifecycle state and severity, without double counting;
- commitments/obligations requiring legal or owner attention;
- settled receipts, restricted balances and recognized entries requiring accounting review;
- proposed continuity/replacement plan, including treatment of existing instruments;
- explicit list of operations that are not recommended or remain blocked;
- independent reviewer identity and review-evidence digest;
- exact target action, policy digest and assessment digest for owner approval.

A reviewer may attest to completeness and factual reconciliation within their scope; that does not itself decide accounting treatment or authorize the policy action. Owner approval must bind the exact assessment digest and target action using the existing shared approval infrastructure. No approval can be inferred from prior generic approval.

## 7. Transaction and operational safeguards

The read-only assessment should use a consistent database snapshot and least-privilege read access. It must not acquire or hold the shared STOP row lock for a long-running scan, call remote providers, mutate state, or perform external side effects.

If a subsequent policy mutation is separately authorized, it must:
1. begin one explicit transaction on one PoolClient;
2. acquire the canonical shared STOP lease on that same client;
3. revalidate the assessment digest, source watermarks, target policy state and exact owner approval scope;
4. reject if relevant source data changed since assessment, or require a new assessment;
5. consume approval and append the lifecycle event through existing transaction-scoped primitives on the same client;
6. commit or roll back atomically.

A read-only assessment cannot guarantee no changes after its snapshot. The mutation must detect stale assessment evidence and fail closed. STOP active/unavailable blocks mutation; STOP release must not automatically replay blocked work.

## 8. Test and acceptance requirements

Use disposable PostgreSQL and synthetic fixtures only. Verify:
- complete source inventory and exhausted pagination;
- stable snapshot/watermark and reproducible result digest;
- owner isolation and detection of cross-owner references;
- verified/corroborated/candidate/missing edge classification;
- orphan, duplicate, inconsistent digest and journal mismatch detection;
- unavailable source forces `incomplete`, never `clear`;
- zero matches with unresolved candidates does not produce “no impact”;
- partial installments, multiple assets and reversals are not double counted;
- pending and pledged values remain excluded from cash/revenue/spending totals;
- evidence with legacy NULL digest or failed re-hash is flagged;
- journal entries remain immutable;
- stale assessment digest or changed source watermark blocks subsequent mutation;
- idempotent report generation and immutable prior assessment versions;
- read-only assessment cannot mutate sponsorship, approval, audit, journal or STOP state.

## 9. Explicit non-goals

No live impact assessment or production data query is performed. No sponsorship records are created or changed; no policy is suspended, revoked, retired or replaced; no approvals are created or consumed; no contracts are cancelled; no settlement is verified; no journal, wallet, P&L, revenue or restriction is changed. No migration, runtime service, dashboard, sponsor communication, provider contact, payment, production deployment, credential access or phone operation is performed.

## Gate to implementation

Before building an impact assessment service, inventory the actual sponsorship, evidence, approval, journal, source-reference and audit schemas at a pinned commit. Prove a read-only, owner-scoped consistent-snapshot query against disposable PostgreSQL. The service must expose incompleteness explicitly and must not authorize a policy action. Any later mutation requires a fresh exact-scope owner approval and same-client STOP-fenced transaction.
