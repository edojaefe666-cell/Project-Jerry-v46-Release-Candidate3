# Jerry Phase 4 → Phase 5 delivery contract

Status: engineering plan; not a claim of implementation or release completion.

## Phase 4 — Approved Autonomous Operations

Phase 4 converts a validated eight-level goal plan into a durable, owner-visible execution draft. Its acceptance contract is:

1. Preserve every action's instruction, tool/resource references, deadline, dependency and measurable completion check.
2. Reject ambiguous, missing, duplicate, cyclic or cross-plan dependencies and identifier collisions.
3. Persist drafts in the authenticated owner's workspace and make them visible in the Android Goals & Plans workflow.
4. Keep generated work proposed. Goal approval is not task approval.
5. Require exact, scoped, expiring owner approval for financial commitments, external actions and deployments. Bind approvals to the complete immutable action payload.
6. Ensure the emergency stop blocks dispatch and execution, cancels queued/in-flight work where possible, and never destroys memory or audit evidence.
7. Verify owner isolation, idempotency, restart persistence, cancellation races, stale approvals, retries and audit history.
8. Pass backend release verification and Android build/unit/lint plus Android 10 emulator acceptance before declaring Phase 4 complete.

Phase 4 is not complete while the PR is conflicted, required CI is failing/cancelled, or Android 10 acceptance is unverified.

## Phase 5 — Evidence-Gated Task Execution and Monitoring

Current implementation: the Phase 5 read-only dry-run foundation is now present on the stacked book-learning branch. It closes the visibility gap between persisted goal tasks and a deterministic, evidence-gated readiness decision. This is not a declaration that live dispatch is enabled or that Phase 4 is accepted.

Implemented in this branch:

- Deterministic dry-run scheduler reads canonical tasks for the authenticated owner's tenant only.
- A task is preview-ready only if it is already authorized/queued, every dependency is completed and independently verified, the emergency stop is inactive, and the task is not high-impact.
- Financial, purchase, investment, contract, external communication, deployment and device-action tasks remain blocked for separate task-scoped approval and a capability-limited adapter.
- The preview returns a stable SHA-256 dry-run identity, task decisions, blockers and summary counts. The identity binds task version, status, dependency graph, task kind, authorization reference and resource budget. A task is not considered preview-ready unless its persisted authorization reference exists. It explicitly reports `dispatchPerformed: false` and `externalActionsPerformed: false`.
- Every preview is appended to the owner's security audit history with its decisions, stop epoch and explicit no-dispatch markers.
- The Android Tasks & Recovery screen can load the preview and offers owner-only pause, return-to-planning and cancel transitions for eligible planning-state tasks. These controls do not authorize execution.
- Regression tests cover dependency verification, high-impact blocks, emergency stop, tenant isolation, duplicate identities and deterministic output.

The admission boundary and an owner-facing admission endpoint are implemented; the worker runtime remains separately gated and is not wired into server startup:
- `admitTaskExecution` re-reads the tenant task, requires queued state and exact task authorization ID, checks every dependency is completed and verified, and maps task kinds to an explicit action allowlist.
- It reserves the exact owner approval, revalidates the task definition under the shared emergency-stop lease, and inserts one immutable admitted ledger row with payload/task/scope hashes and the current stop epoch.
- Stable owner/tenant/idempotency-derived reservation IDs make safe retries possible; an existing idempotency key is returned only when owner, task, action, approval and payload hashes all match.
- Financial approval scopes now carry exact USD amount, recipient and purpose, compare the stored approval amount during worker validation, and reject amounts exceeding or lacking an explicit task USD budget.
- Added unit tests for admission state, owner approval binding, dependency verification, action allowlists, financial amount/recipient/purpose and budget boundaries, plus a disposable-Postgres integration test for one-time admission and idempotent replay.

The guarded owner endpoint invokes the admission helper:
- `POST /api/jerry/tasks/:taskId/admit` is authenticated, tenant-scoped from the verified owner UID, checks the shared emergency stop, validates a strict request shape, requires an idempotency header, and accepts only the exact action/payload/approval ID.
- It is disabled unless `JERRY_TASK_ADMISSION_ENABLED=true`; the default is disabled. A disabled response confirms no approval reservation or admission occurred.
- When explicitly enabled, the endpoint persists an admitted ledger row and its append-only hash-chained security audit event in the same PostgreSQL transaction, but returns `dispatchPerformed:false` and `externalActionsPerformed:false`. It does not invoke a provider or worker.
- `/api/jerry/execute-task` remains fail-closed. No worker poller/dispatcher is wired into the server process, so this endpoint cannot initiate external execution.

Owner-visible execution history and reconciliation review are also implemented:
- Authenticated `GET /api/jerry/tasks/executions/history` returns only the verified owner's execution ledger rows, attempt records, lifecycle event names/timestamps, provider reference, failure code and owner review notes. It does not return immutable action payloads or approval secrets.
- The Android Tasks & Recovery screen can load this history, inspect attempts and lifecycle evidence, and record a bounded owner note as either `reviewed` or `needs_follow_up`.
- For quarantined executions, the same screen can submit and reload owner-attested reconciliation evidence, including decision, source, reference, SHA-256 digest, observation time and owner statement. It explicitly warns that Jerry does not independently verify the referenced evidence.
- Migration `0039_task_execution_owner_review_notes.sql` adds an append-only owner review-note table. Each note and its hash-chained security audit event commit in one transaction.
- Review annotations do not change ledger status, consume or create approvals, authorize retries, or dispatch work. A `reconciliation_required` record remains quarantined until an independently verified reconciliation workflow is designed and approved.
- A disposable-Postgres integration test covers owner isolation, execution history, event/attempt visibility, note persistence and audit evidence.

Read-only provider receipt lookup contract:
- Added `taskExecutionReceiptLookupProviderRegistry.ts` defining a separate read-only adapter interface that can query a provider using the original execution ID, idempotency key, action and optional external reference.
- A lookup adapter must return the original signed receipt and signature. Unsigned status text is not evidence. The contract explicitly forbids creating/replaying a transaction during lookup.
- Registry is empty by default, rejects malformed/duplicate registrations, restricts adapters to declared actions and blocks ambiguous action ownership. It is separate from the task execution provider registry.
- Added unit tests for empty defaults, action scoping, duplicate/malformed registrations and ambiguity; included them in the standard test command.
- No lookup provider implementation is registered, no provider is polled, and this interface does not grant execution authority. Retrieved receipts still require the persisted trust-root verification and owner-bound receipt ledger.

Read-only provider receipt lookup:
- Added a narrow adapter contract that exposes only `lookupReceipt`; it has no task-execution method and is held in an empty-by-default server registry.
- Added an orchestration service that reads the owner-scoped quarantined execution, derives the provider identity from durable trusted keys, and sends only the existing execution ID, idempotency key, action, and optional provider reference to the read-only adapter.
- Adapter output must include the original signed receipt. The orchestration layer rejects provider, execution, idempotency, or action mismatches before invoking the existing cryptographic verifier and immutable receipt store.
- Added an authenticated owner-triggered lookup endpoint with a ten-second timeout and owner UI control. It never calls the task dispatcher, submits a payment, replays an action, changes ledger status, or authorizes retry. The lookup holds Jerry's shared emergency-stop lease for the complete provider request; if the stop is engaged or the control row is unavailable, no provider request is made.
- No provider adapter is registered by default. Until a reviewed read-only adapter and matching trusted public key are deliberately configured, lookup fails closed. No live provider credentials or integration are configured.
- Unit coverage checks empty registry behavior, quarantine gating, no-adapter behavior, exact execution binding, mismatched receipt rejection, and verifier/store handoff. Full suite remains pending CI.
- Provider requests and durable trust-root loading now share an abort-aware race with listener cleanup. An adapter that ignores `AbortSignal` cannot hold the owner request or emergency-stop lease indefinitely; cancellation during trust-root loading prevents receipt persistence. The lookup path remains read-only and does not change the task ledger.

Owner-facing signed receipt intake and reconciliation:
- Added authenticated GET/POST `/api/jerry/tasks/executions/:executionId/trusted-receipts` endpoints. Receipt submissions accept only the exact signed receipt schema plus an Ed25519 signature; execution ownership is derived from the authenticated session.
- The client cannot nominate the expected provider. The server resolves it from persisted, currently valid, unrevoked trust roots matching the execution action. Zero configured providers or multiple distinct providers for an action fail closed; multiple active key IDs for one provider support key rotation.
- The receipt store re-reads and locks the owner-scoped execution, requires `reconciliation_required`, checks exact execution/idempotency/action binding, verifies the signature against reloaded trust roots, and appends the receipt ledger plus hash-chained audit in one transaction. Replay is rejected by the immutable receipt uniqueness constraint.
- Added owner UI to paste a provider-signed receipt and signature, submit for verification, and inspect recorded receipt metadata. The UI explicitly warns that signature validity does not prove provider-service authenticity or real-world settlement.
- No live provider polling or adapter endpoint is enabled. This is an owner-submitted signed receipt intake path; providers must separately deliver signed receipts through their own trusted channels. Receipt intake never changes ledger status or authorizes retry.
- Disposable-Postgres integration coverage now checks unique provider resolution and blocks ambiguous provider configuration. Current CI and database integration execution remain unverified.

Durable provider trust-root storage:
- Migration `0043_trusted_provider_key_registry.sql` adds append-only platform trust-root records and a separate append-only revocation ledger. Public keys, key fingerprints, allowed action scopes, validity windows and provisioning actor are recorded; private keys are never stored.
- `taskExecutionTrustedKeyStore.ts` provides privileged backend operations to register validated Ed25519 public keys, append revocations, reload the current registry after process restart, and inspect the key/revocation history.
- Registry loading applies revocations before any receipt can be verified. Missing tables/configuration or invalid key material fail closed; the registry remains empty when no keys have been provisioned.
- The integration test now covers database-backed key registration, process-style registry reload, revocation propagation and immutable history. It uses only generated test keys and a disposable database; this integration test has not yet run successfully.
- No public HTTP endpoint exposes trust-root provisioning. These functions are internal backend controls and require deliberate privileged composition; no provider roots are configured.

Recovery assessment and key lifecycle hardening:
- Trust roots now support deliberate key rotation by registering a new key ID and explicit revocation of an existing key. Revocation blocks verification at and after the revocation time and rejects receipts issued at or after that time.
- Receipt verification now requires a caller-pinned expected provider name; the verifier no longer treats the provider name inside an untrusted receipt as the expected identity.
- `taskExecutionRecoveryAssessment.ts` classifies signed outcomes into safe owner-review dispositions. A reported settlement means do not retry; acceptance means wait for final evidence; rejection/not-found require owner review; missing evidence stays blocked.
- Every disposition hard-codes retry, dispatch, ledger transition and independent outcome confirmation to false. A future recovery must be a separately created task with a new exact owner approval after reconciliation. This assessment does not alter ledger state.
- Added tests for key rotation/revocation and each fail-closed recovery classification. The standard test command includes the new recovery assessment test.

Trusted signed provider receipt verification has now been added as a separate evidence layer:
- `taskExecutionTrustedReceipt.ts` defines an explicit Ed25519 trust-root registry and verifies canonical signed receipts bound to provider name, key ID, execution ID, exact idempotency key, action, receipt ID, outcome and a short expiry window.
- Trust roots are empty by default. Keys must be provisioned deliberately by reviewed composition code; a key or provider name supplied by the receipt itself is never trusted automatically. RSA and other non-Ed25519 keys are rejected.
- Verification rejects unknown/revoked/out-of-window keys, provider/action mismatches, altered signatures, mismatched execution/idempotency binding, future receipts and expired or overlong receipts.
- Receipt issue time must also fall within the trusted key's validity interval; tests cover revocation and receipts issued before key activation.
- Migration `0042_task_execution_trusted_provider_receipts.sql` adds an append-only owner-bound receipt ledger with unique provider/key/receipt identity and database checks against the execution owner, action, idempotency key and quarantine state.
- `taskExecutionTrustedReceiptStore.ts` verifies and persists receipt/signature digests and non-secret receipt metadata with an atomic hash-chained audit event. Raw signed receipt content and signatures are not persisted.
- The disposable-Postgres integration test also attempts to replay the exact same provider/key/receipt identity and asserts that the unique ledger constraint rejects it without appending a second successful-verification audit event. This integration test remains unexecuted in the current environment.
- A valid signature establishes that the receipt was signed by the holder of a deliberately trusted key. It does not independently establish that the provider service itself is genuine or that a real-world payment/action settled. The audit explicitly records both limitations.
- Receipt outcomes are evidence only. Even a signed `not_found` or `rejected` receipt does not clear quarantine, change execution status, authorize retry or dispatch work.
- The default registry remains empty and no provider trust roots or live receipt endpoints are configured. The disposable-Postgres integration test uses a generated test-only Ed25519 key and fake receipt; it has not yet been executed successfully in this environment.

Byte-level evidence integrity checks are now implemented separately from reconciliation attestations:
- Migration `0041_task_execution_evidence_integrity.sql` adds an append-only verification ledger bound by database trigger to the owner, execution, reconciliation record and claimed digest.
- Authenticated owner endpoints accept the exact UTF-8 evidence text (1 byte to 64 KiB), calculate SHA-256 server-side, persist only the computed digest, byte count and match/mismatch result, and expose owner-scoped check history.
- The raw evidence text is not persisted. The check and hash-chained audit event commit in one transaction.
- A digest match proves only that the supplied bytes match the previously claimed digest. It does not prove that the source is genuine, the evidence is complete or truthful, or the external action occurred.
- Mismatches are recorded as immutable failures rather than silently corrected. Neither match nor mismatch changes execution status, clears quarantine, authorizes retry, or dispatches anything.
- Android Tasks & Recovery exposes the content-digest check and prior check history, with explicit source-authenticity and execution-outcome warnings.
- Unit tests cover exact UTF-8 hashing, mismatches, empty input and the 64 KiB byte limit.
- The disposable-Postgres admission integration test now exercises matching and mismatching evidence content, owner-isolated check history, atomic audit evidence, and confirms that neither result clears quarantine. This integration test has not yet been run successfully in the current environment.

Owner-attested reconciliation evidence intake is now implemented as a separate, append-only review artifact:
- Migration `0040_task_execution_reconciliation_evidence.sql` stores the owner decision (`confirmed_effect`, `confirmed_no_effect`, or `unresolved`), evidence source/reference, SHA-256 digest, observation time and bounded owner statement.
- Database constraints and a trigger bind each record to the same authenticated owner and a quarantined `reconciliation_required` execution. Evidence records reject update/delete; duplicate evidence digest + decision pairs are rejected.
- Authenticated owner endpoints accept and list reconciliation evidence. The write and hash-chained audit event commit in one transaction.
- These are explicitly owner-attested records, not provider-verified facts. Even `confirmed_no_effect` does not clear quarantine, change the original execution, create a new approval, authorize retry, or dispatch anything. Any future retry must be a separate reviewed workflow with independently verifiable no-effect evidence and a fresh exact-scope owner approval.

The remaining Phase 5 release gate is current-branch lint/build/test verification, a successful disposable-Postgres integration run, Android 10 emulator acceptance, and confirmation that the worker/ledger recovery gates still pass. GitHub Actions currently fails before job steps are reported, so no current-branch CI pass is established. Live dispatch remains disabled by design until Phase 4 acceptance and separate adapter-specific security reviews are completed.

1. Materialize approved Phase 4 action drafts into canonical, owner-scoped Task Engine records with stable IDs and dependency edges.
2. Implement a deterministic dispatcher that selects only ready tasks whose dependencies are verified complete.
3. Require a task-specific, authenticated, unexpired approval for every high-impact action. Never infer approval from a goal decision, a broad standing permission, or an AI response.
4. Bind execution authorization to owner, task ID, action type, exact payload hash, destination, limits, expiry and idempotency key.
5. Use isolated, capability-limited adapters. If no suitable adapter exists, leave the task blocked; never simulate success.
6. Persist append-only execution attempts, adapter evidence, timestamps, status transitions and failure reasons. Treat timeouts and uncertain external outcomes as uncertain, not successful.
7. Reconcile interrupted work after restart without duplicating external side effects. Use leases, idempotency and explicit uncertain-outcome handling.
8. Enforce the owner emergency stop at admission, immediately before dispatch, during execution cancellation and before accepting results. Fail closed if the control plane is unavailable.
9. Keep money movement, trading, purchases, subscriptions, publishing, messaging and deployment disabled unless separately approved with exact scope and risk limits.
10. Provide owner-facing Android controls for review, approve/reject, pause, cancel, retry where safe, inspect evidence and view audit history.
11. Add tests for tenant isolation, replay, duplicate dispatch, stale approval, altered payload, dependency cycles, stop/resume epoch changes, worker crashes, partial completion and uncertain outcomes.
12. Verify backend release suite, Android build/unit tests/lint, Android 10 emulator acceptance, and a physical-device smoke test before release.

## Release gates

- Phase 4 must pass before Phase 5 dispatch is enabled.
- Phase 5 must first ship in dry-run mode; dry-run records plans and simulated adapter decisions but never claims external execution.
- Enable each real adapter separately, only after its threat model, permissions, rollback, audit evidence and owner approval contract pass review.
- No production migration, paid service, spending, deployment or live external action is authorized by this plan.


Trusted provider key lifecycle audit:
- Added migration `0044_trusted_provider_key_audit.sql` with a platform-wide append-only audit ledger for trusted provider key registration and revocation.
- Registration now inserts the public trust root and its `key_registered` audit event in the same database transaction. Revocation inserts the revocation row and `key_revoked` audit event in the same transaction.
- Audit events bind provider name, key ID, actor, public-key fingerprint, allowed actions, event time, and revocation reason where applicable. They do not copy private keys or provider credentials.
- Database triggers reject update/delete of lifecycle audit records. A read-only query returns the immutable event history.
- Disposable-Postgres integration coverage asserts both registration and revocation audit events are present. This test has not yet run successfully in CI.


Trusted-key audit transaction failure tests:
- Added a focused unit test with a fault-injected PostgreSQL client. It forces the audit insert to fail during both key registration and key revocation.
- Each case asserts the lifecycle operation issues ROLLBACK, never COMMIT, and releases its database client. This protects the atomic trust-root-plus-audit invariant independently of the disposable-Postgres integration suite.
- The test is included in the standard package test command. Execution remains pending because GitHub Actions has not started the job steps on the current branch.


Trusted-provider revocation hardening:
- Revocation timestamps more than 30 seconds in the future are rejected, preventing a privileged caller from scheduling a window in which a compromised key remains trusted.
- The key row is locked with `FOR UPDATE` before checking revocation history, serializing concurrent revocation attempts.
- A second revocation is rejected as an irreversible-state conflict; the transaction rolls back without adding a duplicate revocation or audit event.
- Unit tests cover duplicate revocation rollback and rejection of future-dated revocations.


Trusted-provider audit retrieval bounds:
- Trust-root lifecycle audit reads default to the newest 100 events and accept an explicit integer limit from 1 through 500.
- Results use deterministic descending event-time and audit-ID ordering, with the limit parameterized in SQL.
- Invalid, fractional, non-finite, zero, negative, and over-limit requests are rejected before database access.
- This bounds administrative read load without changing the append-only audit evidence.


Trusted-key revocation consistency (Phase 5.18):
- The in-memory Ed25519 receipt registry now enforces the same future-time boundary as durable revocation: canonical UTC timestamps only, with no effective time more than 30 seconds ahead of server time.
- Duplicate revocation is an explicit irreversible-state error rather than a silent success, matching the durable trust-root store.
- Added regression tests for future-dated and duplicate in-memory revocation. These checks prevent an alternate in-process verification path from weakening the durable key-lifecycle policy.
- This does not provision keys, enable providers, or authorize task retry/dispatch.


Trusted-provider key identity and rotation hardening (Phase 5.19):
- A public signing key is now treated as one immutable trust identity across provider/key IDs. Re-registering the same key material under a replacement ID is rejected, even if the prior identity has expired or been revoked.
- Registration canonicalizes the Ed25519 SubjectPublicKeyInfo PEM before persistence and fingerprinting, preventing alternate PEM whitespace/formatting from creating a second identity for the same key.
- Migration `0045_unique_trusted_provider_key_fingerprint.sql` adds a unique database index over the durable public-key fingerprint. It deliberately aborts if existing records already contain duplicate fingerprints so an operator must reconcile them explicitly rather than silently deleting or selecting trust roots.
- The in-memory receipt registry applies the same no-key-reuse rule, closing the alternate verifier path. Rotation therefore requires a newly generated Ed25519 key and a distinct key ID; old/new key overlap remains possible only with distinct key material and their independently configured validity windows.
- Added regression tests for durable registration rejection on duplicate fingerprints and in-memory rejection of the same key under another identity. Existing rotation tests continue to cover new-key overlap and immediate old-key revocation.
- Restart recovery continues to rebuild the verifier from the durable key table plus append-only revocation ledger. Expired keys remain unusable by receipt verification/provider resolution; revoked identities cannot be reactivated or overwritten.
- This phase does not provision production keys, enable provider adapters, change execution ledger state, authorize retries, or enable dispatch. Current-branch CI, database migration execution, and Android release verification remain required before acceptance.


Stage 6 research evidence hardening:
- Research claim annotations must now include an exact evidenceQuote between 12 and 1,000 characters.
- The quote must occur verbatim in the retrieved source extract associated with the exact source URL. A real URL alone is no longer sufficient to contribute support or contradiction to the deterministic evidence assessment.
- Missing, too-short, too-long, forged, or paraphrased-but-not-verbatim quotes are excluded; if the remaining eligible evidence is insufficient, the claim remains `insufficient`.
- This is source-grounding validation, not semantic proof: a quoted passage may still be misinterpreted by the model. Claim support/contradiction remains an untrusted annotation and must be reviewed; no research result authorizes financial commitments or external actions.
- Pipeline and owner research-service fixtures now exercise verbatim source quotes and fabricated quote rejection. Test execution remains pending until a functioning CI runner is available.


Stage 6.2 research relevance gate:
- In addition to exact verbatim quotation presence, the research review pipeline now requires a conservative lexical overlap between meaningful claim terms and the quoted passage (at least half of distinct claim terms, rounded up).
- This rejects obvious unrelated passages even when the quotation is genuinely present in a retrieved source. A regression test covers a real quote attached to an unrelated claim.
- This gate is deliberately not described as semantic verification: token overlap cannot prove entailment, distinguish all negation/polarity, establish causality, or detect omitted context. Model support/contradiction labels remain untrusted and owner review is still required before reliance.
- No forecast probabilities, guarantees, financial commitments, or external actions are authorized by research output.


Stage 6.3 explicit-polarity consistency:
- Research annotations are now checked for explicit negation in the claim and its exact source quotation.
- If the claim and quotation have different explicit-negation status, the annotation is accepted only as contradiction; if their status matches, it is accepted only as support. Ambiguous or contradictory labels are excluded.
- Regression tests cover a positive claim paired with a negated quotation, an explicit contradiction, and a matching negative claim.
- This is a narrow lexical safety check, not full semantic reasoning. It does not resolve negation scope, double negatives, sarcasm, modality, causal claims, or omitted context. Claims with only contradictory evidence remain unresolved rather than verified.


Stage 6.4 publisher independence and duplicate-content safeguards:
- Evidence may carry a SHA-256 fingerprint of normalized retrieved source text. Identical fingerprints are counted once even when copied to different domains.
- Publisher host comparison collapses a parent host and its subdomains, but deliberately does not guess registrable domains across public-suffix boundaries. This avoids treating news.example.org and example.org as independent publishers.
- Malformed fingerprints are excluded. Sources without fingerprints retain the existing domain-only behavior for compatibility.
- Tests cover parent/subdomain grouping, identical syndicated copies, malformed fingerprints, and end-to-end normalized-copy handling.
- This is exact normalized-content deduplication, not fuzzy plagiarism detection. Lightly edited syndication, publisher aliases, shared ownership, and common wire-service origins can still appear independent. Such cases require authoritative publisher metadata or a maintained ownership/syndication registry before stronger independence claims.


Stage 6.5 publisher identity and syndication registry:
- Added a server-owned, code-configured publisher registry with primary hosts, explicitly reviewed aliases, publisher IDs, optional shared syndication-family IDs, verification references, and verification timestamps.
- Resolution is exact-host only. Unknown hosts remain unregistered; the resolver does not infer identity from parent domains or search/model annotations.
- Registry validation rejects malformed records, duplicate publisher IDs, duplicate aliases, unsafe/invalid hosts, and oversized registries. The default registry is intentionally empty until an operator reviews authoritative ownership/syndication evidence and adds entries.
- Research evidence can carry registry-resolved publisher identity. Sources sharing one verified publisher ID or syndication-family ID count as one origin even when hosted on unrelated domains.
- Added registry validation/resolution tests and evidence-independence tests; registered them in the standard test script.
- Registry identity metadata must be loaded from trusted server-owned code/configuration only. Do not accept it from browser clients, AI annotations, search snippets, or user-submitted source records.
- Limitation: no publisher has been pre-certified in the default registry. Unknown sources continue to use conservative host-family grouping and must not be described as registry-verified. Registry records require ongoing review and dated authoritative references.


Stage 6.6 multi-provider research orchestration:
- Added a common read-only research search adapter interface and a deterministic multi-provider orchestrator. It queries up to eight configured adapters concurrently, merges in declared provider order, normalizes URLs, removes duplicate URLs, and bounds returned source text and result counts.
- Partial provider outages preserve usable results while reporting attempted providers, successful providers, and non-sensitive failure codes. If every configured adapter fails, the operation fails rather than returning an empty success.
- Owner cancellation is checked before and after provider fan-out, and the same AbortSignal is passed to each adapter. Each concrete adapter remains responsible for aborting its underlying network request.
- Added a Tavily adapter over the existing bounded client; it does not introduce another provider credential or silently register a second provider.
- Added tests for deterministic merge order, duplicate URLs, partial provider failure, total provider failure, cancellation, duplicate adapter rejection and Tavily adapter behavior.
- No second live search provider is configured by default. The framework supports independently configured adapters, but Jerry must not claim multi-provider corroboration until separate providers are actually configured and their source provenance is preserved.
- Provider failures are represented with generic codes rather than raw exception messages to avoid leaking upstream response data or credentials into owner-facing research reports.


Stage 6.7 retrieval provenance and immutable research lineage:
- Each merged source records the configured provider IDs that returned that exact normalized URL. Duplicate URLs merge their provider attribution without duplicating the source record.
- Retrieval-provider attribution is explicitly provenance only. Two search services returning the same article do not become two independent publishers and cannot inflate the evidence count.
- The multi-provider result cap is aligned with the existing five-source research review and memory contract, preventing a valid provider fan-out from producing a downstream oversized-review failure.
- Research memory source manifests persist sorted, deduplicated provider IDs. Provider provenance is included in the deterministic research-memory identity, so a changed retrieval lineage creates a distinct immutable snapshot.
- Memory validation rejects malformed provider IDs and caps the number of provider attributions. Legacy sources without provider metadata remain valid and are represented with an empty provider list.
- Tests cover duplicate URL provider attribution, persisted manifest provenance, malformed IDs, and identity changes when provenance changes.


Stage 6.8 provider availability and retrieval-run audit:
- The owner research service now accepts either the legacy source-array retrieval contract or the structured multi-provider result.
- Structured provider outcomes (attempted, succeeded, and failed provider IDs) are validated and persisted with the research memory snapshot. Failure details are restricted to a small non-sensitive code allowlist; raw upstream exception text is never persisted.
- Retrieval-run outcomes are included in the deterministic research-memory identity, so an otherwise identical evidence set collected during a degraded provider run is a distinct immutable snapshot.
- Service responses expose the retrieval summary so the owner can distinguish complete provider coverage from partial outages. Existing single-provider callers remain compatible and report no multi-provider summary.
- Tests cover service integration, durable summary persistence, invalid/inconsistent provider identities, failure-code allowlisting, and identity changes when provider availability changes.
- This is per-run provenance, not a historical reliability score. No provider is labeled trustworthy or ranked based on a small number of requests.


## Multi-provider live research configuration
Jerry's server supports three distinct search-provider integrations:
- Tavily (TAVILY_API_KEY) — existing bounded content-search integration.
- Brave Search (BRAVE_SEARCH_API_KEY) — Brave's independent web index via the Web Search API.
- Serper (SERPER_API_KEY) — Google organic results through Serper's Search API.

Configure credentials only as server-side secrets in the hosting environment (for example Render environment variables). Never place these values in Android assets, browser/Vite variables, source files, committed .env files, logs, API responses or client requests. The server creates adapters only for non-empty secret values and exposes provider IDs, never credentials.

The owner research review, research refresh, daily opportunity discovery and Opportunity Radar routes require at least two configured providers. The server returns an unavailable response and makes no search calls if fewer than two are configured. Results are queried concurrently, merged deterministically, and duplicate normalized URLs retain all provider retrieval attributions. Provider attribution is retrieval lineage only; it does not prove that the publishers are independent.

**Spending safeguards:** these APIs may incur charges. JERRY_PAID_SERVICES_ENABLED must remain disabled unless the owner has separately approved hosted provider spending under Jerry's financial authorization rules. Each configured provider consumes one owner daily provider-operation reservation (JERRY_DAILY_PROVIDER_OPERATION_LIMIT) before any provider requests begin. Failed or ambiguous requests retain their reservations. Do not buy credits, activate subscriptions, or enable paid services without explicit scoped owner approval. API keys alone do not override the paid-services gate.

Set only the keys for providers the owner has independently configured:
- TAVILY_API_KEY
- BRAVE_SEARCH_API_KEY
- SERPER_API_KEY
- JERRY_DAILY_PROVIDER_OPERATION_LIMIT (positive integer, owner-approved operational ceiling)

At least two of the three API keys are required for live multi-provider research. A provider is not considered live merely because its adapter exists in source code; it must have a valid server-side key and a successful request. The code does not provision accounts or keys and does not claim a live provider is working until an actual health/request check succeeds.


Stage 6.9 live provider adapters and server integration:
- Added real Brave Search Web API and Serper Google Search API adapters alongside the existing Tavily adapter. Credentials are accepted only through server environment variables; keys are never embedded in source or returned to clients.
- Added a server-side configured-provider factory. It registers only providers with non-empty server secrets and preserves deterministic provider ordering.
- Owner research review, research refresh, daily opportunity discovery and Opportunity Radar now require at least two configured live search providers. They fan out concurrently and expose attempted, successful and failed provider IDs.
- Added an authenticated GET /api/jerry/research/providers status endpoint. It reports configured provider IDs and the paid-services gate but deliberately does not claim live connectivity until an actual request has succeeded.
- Provider snippets are bounded, normalized source extracts, not verified facts. Existing evidence review gates still apply.
- The owner daily provider-operation budget is reserved once per configured adapter before requests begin. Failed/ambiguous requests retain their reservations. The global hosted-spend gate remains disabled unless separately enabled by the owner.
- Added adapter tests for Brave and Serper request endpoints, authentication headers, Nigeria/English targeting, result normalization, invalid responses, provider configuration and outage handling. Added Opportunity Radar multi-provider and partial-failure tests to the standard test suite.
- Live operation is not yet active: the owner must provision at least two provider API keys as private hosting secrets, set an owner-approved daily provider-operation limit, and separately authorize any paid provider spending. No accounts, subscriptions, credits or keys were purchased or provisioned by this change.




Stage 6.10 — owner-triggered provider connectivity verification:
- Added a bounded, explicit owner-triggered connectivity probe for configured research providers. It sends one fixed read-only search query per configured adapter and reports only provider ID, reachable/failed/cancelled state, source count, timestamp and allowlisted failure code.
- The probe does not return source text, API credentials or raw upstream exception messages. A reachable result proves only that the adapter returned a valid bounded source list; it does not establish publisher independence, source quality, factual correctness or semantic entailment.
- Added authenticated POST /api/jerry/research/providers/check. It requires at least two configured providers, an empty request body, the hosted provider-spend gate and an owner daily provider-operation reservation for each configured adapter. Requests are rate-limited and use the shared emergency-stop execution lease; client disconnect cancels the probe.
- No provider is automatically activated, no credentials are provisioned, and no spending gate is enabled by this change. Actual connectivity remains unverified until the owner configures server-side secrets and explicitly requests a check with the required gates enabled.
- Added tests for mixed provider outcomes, source/error redaction, duplicate adapter rejection and cancellation before adapter invocation. CI and Android release verification remain outstanding.


Stage 6.12 — bounded and cancellation-safe provider health checks:
- Connectivity probes now impose a per-provider deadline and race adapter completion against both timeout and cancellation. A non-cooperative adapter cannot hold the owner request open indefinitely; its underlying read-only operation may continue if the adapter ignores AbortSignal, so real adapters must still enforce transport-level cancellation.
- Probe output is accepted only when every returned source record has a safe HTTP(S) URL, bounded non-empty title/content, and a valid or absent publication date. Malformed records fail closed and are not counted as reachable.
- Check timestamps are validated before serialization. Timeout, malformed-response and cancellation outcomes expose only allowlisted status codes; no snippets, credentials or raw upstream errors are returned.
- Added regression tests for a never-resolving adapter, owner cancellation against an adapter that ignores abort, malformed source records and invalid timestamps.
- These checks establish bounded adapter responsiveness and response shape only. They do not establish source truth, publisher independence or semantic support. Live connectivity, CI, Android release checks and production activation remain unverified.




Stage 6.11 — predictive-signal provenance hardening:
- Predictive scenario signals now require 1–10 unique, credential-free HTTP(S) source URLs. Every URL in a signal must be valid; mixed valid/invalid attribution, duplicate canonical URLs (including fragment-only duplicates), and oversized source lists exclude that signal.
- Invalid attribution is surfaced as a limiting factor and cannot contribute to a directional assessment. Existing freshness checks, minimum two-signal requirement, low/moderate confidence labels and no-probability disclaimer remain in force.
- Added regression tests for unsafe mixed URL lists, duplicate references and source-list overflow. These deterministic checks improve provenance hygiene but do not prove that a source supports a signal or that a scenario will occur.




Stage 6.12 — publisher-family coverage accuracy:
- Research coverage summaries now group a publisher parent host and its subdomains into one source family, matching the deterministic claim-verification rule. This prevents a parent page and its newsroom subdomain from being displayed as independent publisher coverage.
- The implementation deliberately avoids guessing registrable domains across public-suffix boundaries; unrelated hosts such as separate .co.uk publishers remain distinct unless server-owned publisher metadata groups them.
- Added tests for parent/subdomain grouping and unrelated public-suffix peers. Coverage remains explicitly labelled unverified publisher diversity, not proof of factual support.


Stage 6.13 — independent publisher families for predictive signals:
- Predictive scenario aggregation now counts at most one signal per publisher host family. A publisher's parent domain and subdomains cannot be counted as separate corroborating signals.
- Signals that repeat an already-counted publisher family are excluded and surfaced as limiting factors. A directional scenario still requires at least two current, independently attributed signals.
- Added regression coverage where four signals across two parent/subdomain families yield only two usable signals and retain low confidence.
- This is conservative publisher-family deduplication, not proof that a source supports its signal or that publishers have independent ownership. No probabilities, guarantees or financial recommendations are introduced.


Stage 6.14 — research coverage URL and publication-date integrity:
- Research coverage now canonicalizes safe HTTP(S) URLs (including fragment removal) before matching requested citations to the retrieved-source manifest. Credential-bearing, non-HTTP(S), malformed and non-retrieved URLs are excluded.
- Publisher-family counts are based only on matched retrieved sources; parent/subdomain hosts remain one family and public-suffix boundaries are not guessed.
- Coverage now reports undated/malformed publication dates and future-dated records separately. Future dates are excluded from the displayed oldest/newest publication-date range; invalid dates are never silently presented as current.
- The reference timestamp is validated and injectable for deterministic tests. Added regression coverage for canonical URL matching, unsafe/unretrieved URLs, future dates, undated/malformed dates and invalid reference time.
- Coverage remains attribution metadata, not fact verification or semantic source support.


Stage 6.15 — bounded research coverage inputs:
- Research coverage now rejects source-manifest or citation collections larger than 500 records before iterating or allocating deduplication structures.
- Individual URLs are limited to 2,048 characters and publication-date strings to 100 characters; oversized values are excluded from coverage rather than parsed or persisted into the summary.
- Added regression tests for both collection caps and oversized URL/date fields.
- These limits bound this deterministic summary operation; upstream retrieval, request-body limits and database storage still require their own independent bounds. Coverage remains attribution metadata, not fact verification.


Stage 6.16 — conflicting source-manifest metadata:
- Canonical duplicate URLs with conflicting publication-date metadata are now treated as undated rather than trusting the first provider's record.
- Identical date metadata for canonical duplicates remains one source and one date observation.
- Added regression tests for conflicting and identical duplicate manifest records.
- This avoids order-dependent recency claims when multiple retrieval providers describe the same canonical source differently. It does not independently verify a publisher's publication date.

Stage 6.17 — strict publication-date parsing:
- Research coverage accepts only calendar dates in `YYYY-MM-DD` form or ISO-8601 timestamps with an explicit timezone (`Z` or numeric offset).
- Calendar rollover dates, invalid clock components, timezone-less timestamps and locale-dependent date strings are classified as undated instead of relying on permissive `Date.parse` behavior.
- Valid timezone-qualified timestamps are normalized to UTC for the reported oldest/newest range.
- Added regression coverage for valid date-only and offset timestamps, impossible dates, invalid time components, missing timezone and ambiguous locale strings.
- This validates date syntax and calendar plausibility only; it does not authenticate the publisher's stated publication date.

Stage 6.18 — consistent strict date validation across research:
- Applied the strict ISO publication-date parser to claim verification, predictive-signal observation dates and research coverage summaries. These paths no longer use permissive date parsing independently.
- Invalid, impossible, locale-dependent or timezone-less timestamp values cannot contribute to corroboration, conflict assessment or predictive direction; invalid claim-evidence dates are counted among excluded stale/invalid records, and invalid predictive dates are reported as limiting factors.
- Added regression tests showing ambiguous and impossible dates cannot turn a one-source claim into corroboration, and invalid predictive observation dates cannot produce a directional assessment.
- Valid dates and timezone-qualified timestamps retain UTC-normalized range handling.
- This is consistent syntax and calendar validation only; it does not authenticate source dates, establish publisher independence or prove semantic support.
