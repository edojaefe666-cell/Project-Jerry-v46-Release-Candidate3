# Project Jerry — exact-head signed Android release verification

**Date:** 2026-12-30  
**PR:** [#260](https://github.com/edojaefe666-cell/Project-Jerry-v46-Release-Candidate3/pull/260)  
**Reviewed head:** `63ce10784e2639a3165207b4fb7034e51bd9264c`  
**Workflow:** [Android Native Verification run #6515](https://github.com/edojaefe666-cell/Project-Jerry-v46-Release-Candidate3/actions/runs/52793346487)

## Automated verification

Manual workflow run #6515 completed successfully with connected release signing enabled.

- API 29 job `163412012786`: success, including debug build, unit tests, lint, connected release configuration/signing preparation, and API 29 emulator smoke verification.
- API 35 job `163412012404`: success, including debug and release build, unit tests, lint, connected release configuration/signing preparation, release APK signature verification, artifact publication, and API 35 emulator instrumentation/smoke verification.
- API 35 recovery-dialog Activity recreation and one-shot cancellation instrumentation test: passed.

## Published artifact and independent checksum verification

- Artifact ID: `18260613142`
- Artifact ZIP SHA-256: `074282bd5095194becd4d0fd723e2d9f762285fa991bc11edddf8a57b169c66d`
- The downloaded ZIP was independently hashed and matched the artifact digest.
- Release APK path in artifact: `release/app-release.apk`
- Release APK size: `13,708,377` bytes
- Release APK SHA-256: `a86fbf6c0433339d612bb015a356dfa8a4c00f9f8d612954e2349a5ba8387826`
- The extracted APK was independently hashed and matched the checksum file included in the artifact.

## Signing certificate

- APK signature report: one signer; APK Signature Scheme v2 verified successfully.
- Signer certificate SHA-256: `8aee0040281b8706123dfbde8327603e7f24e289f4f2a665579fe62e2e9aaead`
- The fingerprint matches the previously owner-confirmed Jerry release-signing fingerprint.

## Limits and release disposition

Exact-head API 29/API 35 CI and emulator checks are green. The connected signed release APK is built, signature-verified by the workflow, and its checksum independently matched after artifact extraction.

This evidence does not prove physical-device installation, in-place upgrade compatibility, owner custody of the signing private key, or preservation of existing device data.

**Stage 2 remains NOT COMPLETE.** Real customer acceptance, provider test-account execution, settlement, positive reconciled contribution, owner payout, broader autonomous operations, cross-platform release scope, operational/security assurance, and final owner release approval remain open.

PR #260 remains open, draft and unmerged. No merge, deployment, customer contact, spending, payment, payout, or APK installation occurred.
