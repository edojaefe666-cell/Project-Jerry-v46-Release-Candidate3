# Project Jerry development checkpoint — 30 November 2026

## Source selection
- Isolated branch: \`feature/jerry-command-workspace-dark-ui-2026-11-30\`
- Base commit: \`13d3e7314120006178aefceb35b2f4b6523363a3\` on \`feature/phase-4-approved-autonomous-operations\`
- Baseline evidence: GitHub Actions run \`46280158928\` (Jerry CI) completed successfully on 29 November 2026; its \`verify\` job concluded \`success\`.
- The newer draft PR #37 branch \`feature/book-learning-controlled-patch-delivery\` had failed Jerry CI and Android Native Verification runs on 30 November. Its workflow logs were not retrievable through the connected GitHub interface, so its failure cause was not inferred. This increment deliberately starts from the last green checkpoint rather than importing that unverified branch delta.

## Increment scope
- Replace the light dashboard styling with a dark navy, blue/cyan/violet workspace shell.
- Add a responsive left / center / right workspace composition with a persistent Jerry chat and insights rail.
- Reuse the existing authenticated \`/api/jerry/chat\` endpoint; no new backend route or external provider was added.
- Add a warm, casual-conversation-friendly persona to the immutable Brain instruction while retaining AI transparency and owner approval boundaries.
- Ensure Jerry avatar surfaces use the approved official avatar asset, not the unrelated legacy archive portrait.
- Make voice capture explicitly start/stop controlled and stop microphone resources when the Voice & Vision screen unmounts.
- Preserve USD-only fiat reporting, Bitcoin Mainnet BTC-only crypto policy, and owner approval for high-impact actions.

## Changed files
- \`src/App.tsx\`
- \`src/index.css\`
- \`src/components/OwnerAvatar.tsx\`
- \`src/components/JerryWorkspaceCompanion.tsx\` (new)
- \`src/components/VoiceVisionStudio.tsx\`
- \`src/lib/seedData.ts\`
- \`src/lib/brainInstruction.ts\`
- \`src/lib/brainInstruction.test.ts\`
- \`DEVELOPMENT_CHECKPOINT_2026-11-30.md\` (this file)

## Security and platform notes
- The existing chat route remains authenticated, execution-gated, and owner-rate-limited; the new rail calls that route only after sign-in, workspace load, and backend readiness.
- The rail sends bounded recent chat history and aggregate workspace counts, not wallet balances or private-file contents.
- No microphone starts from the new rail. Voice capture remains on the explicit Voice & Vision screen; speech capture is stoppable and is cleaned up on screen exit.
- No speaker-recognition enrollment, call answering, SMS sending, real payments, wallet transactions, deployment, or production changes were added.
- The official avatar is referenced from the existing app asset path and rendered only in Jerry avatar surfaces; no image data is written to logs.

## Validation status
- Local test suite: **not run** — this run had GitHub source access but no checked-out local workspace or installed dependency runtime.
- Full TypeScript check (\`bun run lint\`): **not run locally** for the same reason.
- Production build (\`bun run build\`): **not run locally** for the same reason.
- Dependency/security checks: **not run locally**; no package installation or lockfile mutation was attempted.
- CI for the new commit: **pending at checkpoint creation**; record the resulting GitHub Actions run in the run report.
- No production deployment or merge was performed.

## Next step
Review the new branch CI result, then perform browser/mobile visual verification and Android permission/capture lifecycle checks in a provisioned test environment before considering merge or release.
