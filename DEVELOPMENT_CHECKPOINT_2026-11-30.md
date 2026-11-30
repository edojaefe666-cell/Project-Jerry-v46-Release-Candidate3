# Project Jerry development checkpoint — 30 November 2026

## Source selection
- Isolated branch: \`feature/jerry-command-workspace-dark-ui-2026-11-30\`
- Base commit: \`13d3e7314120006178aefceb35b2f4b6523363a3\` on \`feature/phase-4-approved-autonomous-operations\`
- Baseline evidence: GitHub Actions run \`46280158928\` completed successfully on 29 November 2026 for that exact base SHA.
- A branch-creation run for the same base SHA (\`46398662986\`, 30 November) failed. Its job logs/annotations were unavailable through the connected GitHub interface, so the cause is unknown and CI reproducibility remains open.
- The newer draft PR #37 branch \`feature/book-learning-controlled-patch-delivery\` also had failed Jerry CI and Android Native Verification runs on 30 November. Its workflow logs were not retrievable; its unverified branch delta was not imported.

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
- The existing chat route remains authenticated, execution-gated, and owner-rate-limited; the new rail calls it only after sign-in, workspace load, and backend readiness.
- Hosted provider execution is guarded by the existing paid-service opt-in and explicit token/USD budget configuration. No provider setting or paid-service flag was enabled.
- The rail sends bounded recent chat history and aggregate workspace counts, not wallet balances or private-file contents.
- No microphone starts from the new rail. Voice capture remains on the explicit Voice & Vision screen; capture can be stopped and resources are released when the screen exits.
- No speaker-recognition enrollment, call answering, SMS sending, real payments, wallet transactions, deployment, or production changes were added.
- The approved avatar is referenced from the existing app asset path and rendered only in Jerry avatar surfaces; no image data is written to logs.

## Validation status
- Local test suite: **not run** — Node/npm are present, but Bun is unavailable and the repository uses a \`bun.lock\`; no dependency installation was attempted.
- Full TypeScript check (\`bun run lint\`): **not run locally** for the same reason.
- Production build (\`bun run build\`): **not run locally** for the same reason.
- Dependency/security checks: **not run locally**; no package installation or lockfile mutation was attempted.
- First code commit \`8796a7f\`: GitHub CI failed (\`46400547328\`). The log download returned a GitHub BlobNotFound response. Source review found a missing comma in the new Brain instruction array; it has been corrected in the follow-up commit. A fresh CI run is required to establish the result.
- No production deployment or merge was performed.

## Next step
Review the fresh CI result after the correction, then perform browser/mobile visual verification and Android permission/capture lifecycle checks in a provisioned test environment before considering merge or release.
