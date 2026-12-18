# Stage 5 — Integrations consolidation readiness

Status: PREPARATION ONLY — awaiting the canonical Stage 4 recovery/audit head.

This branch is deliberately based on the verified repository `main` commit
`2326112a04f6d4088ffe2c86b3b13220c14ef1c5`, not on an incomplete Stage 4
candidate. It records the Stage 5 source inventory and integration contract.
It is not the implementation PR and must not be merged as a substitute for
Stage 5. Once Stage 4 is complete, rebase/reconstruct the Stage 5 integration
on that exact canonical Stage 4 head, then open the single canonical Stage 5 PR
against Stage 4.

## Canonical source-to-stage mapping

| Source PR | Source branch | Unique capability to preserve | Integration notes |
| --- | --- | --- | --- |
| #41 | `feature/digital-dominance-growth-engine` | Digital Dominance SEO/social growth engine | Preserve engine and tests; reconcile shared Android workflow, emulator script, package scripts and Vite config with later source branches. |
| #42 | `feature/digital-dominance-multi-property` | Multi-property portfolio orchestration | Depends on #41 lineage; preserve portfolio logic/spec/tests, remove duplicate shared-file edits. |
| #45 | `feature/global-sales-command-foundation` | Global Sales Command, competitor intelligence, research connectors, SEO audit/crawl, social content planning | Large 42-file capability set; preserve unique modules, repositories, routes, tests and docs. Inspect migrations 0016/0017 against canonical migration history before inclusion. |
| #47 | `feature/digital-dominance-credential-vault` | Persistent owner-scoped integration credential vault | Preserve migration 0039, credential store and tests. |
| #51 | `feature/google-oauth-owner-callback` | Google OAuth authorization-code callback and ID-token verification | Preserve callback and token verification; reconcile with PKCE/keyring interfaces from #170. Its base `feature/integration-keyring-rotation` is a prerequisite lineage to inspect, not a reason to discard #51. |
| #170 | `review/integration-keyring-rebased-20261218` | OAuth PKCE, versioned encryption keyring and OAuth-state store | Preserve migration 0040, crypto/state modules and tests; reconcile duplicate package/workflow/Android/emulator edits. |
| #172 | `review/digital-dominance-domain-proof-current-base-20261218` | Owner-bound DNS TXT domain verification and Digital Dominance brain integration | Depends on #42 lineage; preserve migration 0038, store, brain integration, route and tests. |
| #199 | `security/harden-oauth-state-persistence-20261218` | OAuth redirect validation and runtime database privilege hardening | Preserve all unique SQL/runtime checks; reconcile its changes to #170's state store and OAuth state implementation. |

Closed predecessor lineage to audit before source closure: #43/#44 (domain-verification predecessors), #46/#48/#50 (credential/keyring predecessors). The source PRs above remain open until their unique code, tests, migrations and docs are verified in the final canonical PR.

## Required dependency and assembly order

1. Stage 4 must first publish its canonical recovery/audit PR and an exact reviewed head SHA.
2. Reconstruct the Stage 5 branch from that Stage 4 head; do not use this preparation branch's main-based ancestry as the final base.
3. Integrate the Digital Dominance line in order: #41 → #42 → #172.
4. Integrate credential/OAuth line in order: #47 → #170 → #199, then port #51's Google callback against the final PKCE/keyring contract. Inspect the #51 parent branch `feature/integration-keyring-rotation` and preserve any unique implementation not already represented by #170.
5. Integrate #45's Global Sales Command capability set, resolving overlapping files against the canonical tree and migration history.
6. Reconcile shared files once: `package.json`, `server.ts`, `.env.example`, `.github/workflows/android-native.yml`, `scripts/android-emulator-smoke.sh`, `android-native/app/src/androidTest/java/com/projectjerry/android/ui/MainActivitySmokeTest.kt`, `scripts/transpile-android-webview.mjs`, and `vite.config.ts`.
7. Keep one implementation per capability; do not retain parallel credential stores, OAuth state stores, duplicate routers, or duplicate DNS/domain verification paths.

## Migration safety

Known source migrations:
- #172: `0038_digital_dominance_domain_verification.sql`
- #47: `0039_integration_credential_vault.sql`
- #170/#199: `0040_integration_oauth_state.sql`
- #45: `0016_global_sales_competitor_ledger.sql` and `0017_gsc_seo_crawl_approvals.sql`

Do not renumber, reorder, edit an already-applied migration, or assume that numeric filename order alone proves safe ancestry. Compare every migration against Stage 4's migration ledger and the canonical repository migration history. If #45's 0016/0017 are already occupied or have incompatible content, create a new forward-only migration with a documented mapping; never rewrite deployed history. Preserve grants, owner scoping, RLS/privileges, append-only audit requirements and STOP/approval enforcement inherited from earlier stages.

## Security acceptance criteria

- OAuth uses one-time, expiring state; PKCE S256; nonce hash verification; exact redirect URI allowlisting; exact provider and scope validation; issuer, audience, expiry and signature verification.
- Secrets and refresh tokens remain server-side and encrypted at rest using the configured versioned keyring. No credentials, tokens, raw OAuth state, PKCE verifier or client secret enter browser bundles, Android assets, logs or committed files.
- Runtime DB role has only required privileges; migrations use the authorized migration role. Validate grants for OAuth state and credential tables.
- All integration actions are owner-bound, fail closed when owner/configuration is missing, rate-limited where appropriate, and respect shared execution control / Emergency STOP / approval gates.
- Domain verification checks owner identity and DNS TXT proof; no verification by client-supplied assertion alone.
- SEO crawling enforces public-address DNS validation, pinned HTTPS transport, redirect restrictions, bounded response size/time, owner approval, and immediate cancellation on STOP. Interface contracts alone are not proof that a production adapter is safe.
- Social/content and sales capabilities remain draft/read-only unless a separate explicit approval path authorizes external writes. No publishing, account mutation, or paid service activation is implied by this stage.

## Required verification before canonical PR is reviewable

- Full relevant TypeScript lint/typecheck and complete repository test command from the final merged tree.
- Focused tests for credential encryption/decryption, key version rotation, OAuth state one-time consumption/expiry, PKCE, Google ID-token signature/issuer/audience/expiry/nonce, redirect validation, owner isolation, DB privileges, domain proof, crawler DNS/redirect/SSRF/limits/STOP behavior, sales ledger, research connectors, and social draft non-publication.
- Migration ordering/duplicate-prefix audit against Stage 4 and clean-database migration test.
- Android API 29 smoke/instrumentation where touched by shared workflow or test scripts.
- Inspect exact final diff, ensure no secrets, and verify every source PR's unique paths/behaviors are represented by tests or documented deliberate exclusion.
- Record source PR → canonical PR mapping and final head SHA in the canonical PR body.
- Keep all source PRs open until this evidence is complete. Do not merge or close them as part of preparation.

## Explicit non-goals

No production deployment, production database migration, OAuth account connection, key generation/rotation, external publishing, paid resource creation, Firebase configuration change, or Emergency STOP state change is authorized by this preparation.
