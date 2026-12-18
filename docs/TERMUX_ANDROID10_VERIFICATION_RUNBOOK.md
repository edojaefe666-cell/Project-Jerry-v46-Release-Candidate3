# Project Jerry — Android 10 / Termux verification runbook

Status: prepared for owner-run verification. This document does not claim the commands have run.

## Scope and safety

- Target device: Android 10, ARM64 Infinix phone running Termux.
- Run from a clean checkout of branch `feature/android-independent-emergency-stop`.
- This runbook starts with a read-only preflight. It does not ask for Firebase production credentials, database credentials, wallet keys, or any other secrets.
- Do not run database migrations, `db:test:push`, production deploys, APK installation, or commands that change production Firebase configuration.
- Use only the Firebase Auth Emulator demo project ID `demo-jerry-auth`.
- Keep `JERRY_REQUIRE_DEVICE_PROOF_FOR_APPROVAL_DECISIONS` unset/off. Do not enable the production rollout flag during this verification.

## 1. Confirm checkout

From Termux, enter the repository directory and confirm branch and commit:

```bash
pwd
git status --short --branch
git rev-parse --abbrev-ref HEAD
git rev-parse HEAD
```

Expected branch: `feature/android-independent-emergency-stop`. Do not continue if there are uncommitted user changes; preserve them and report the status first.

## 2. Run the read-only preflight

```bash
bash scripts/termux-safe-preflight.sh
```

The script only reports Android API, architecture, storage, tool versions and required files. It does not install packages, access the network, or modify files.

Expected device properties: Android API 29 and `aarch64`. Node, npm, Git and Python were previously observed on this phone, but this run must confirm current values. A preflight PASS only means prerequisites/files are present; it does not mean Jerry builds or runs.

## 3. Check Bun availability before installing anything

```bash
pkg search '^bun$'
bun --version
```

If Termux lists a compatible `bun` package and Bun is not installed, install it explicitly:

```bash
pkg install bun
```

If no compatible package is available, stop and report the package-search output. Do not download random binaries or substitute an npm install that changes the lockfile. The repository's authoritative dependency lock is `bun.lock`.

The project lock includes native packages; installation on Android/Termux may fail if a dependency has no Android ARM64 build. Capture the exact error rather than changing package versions or lockfiles to work around it.

## 4. Install dependencies from the frozen lockfile

Only after confirming Bun is available:

```bash
bun install --frozen-lockfile
```

This installs local project dependencies. It is not a production deployment. If the frozen install fails, stop and preserve the complete error output. Do not run `bun install` without `--frozen-lockfile` and do not edit `bun.lock` on the phone.

## 5. Run focused local tests first

```bash
bun run lint
bun run test:auth:focused
```

The test command uses Node's test runner through the `tsx` loader. The dedicated script runs only the four named authentication/device-proof test files; it does not append file arguments to the much larger full test suite.

## 6. Start the local Firebase Auth Emulator

Check Java first:

```bash
java -version
```

If Java is absent, inspect Termux package availability before installing a supported OpenJDK package. Do not proceed if the emulator cannot run on the phone.

Terminal A:

```bash
npx --yes firebase-tools emulators:start --only auth --project demo-jerry-auth --config firebase.json
```

Wait until the Auth Emulator reports that it is listening on `127.0.0.1:9099`.

Terminal B, from repository root:

```bash
NODE_ENV=test JERRY_FIREBASE_AUTH_EMULATOR_TEST=1 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 JERRY_FIREBASE_TEST_PROJECT_ID=demo-jerry-auth bun run test:firebase:emulator
```

Expected test outcomes: owner token accepted, second valid emulator user denied as non-owner, malformed token rejected. A passing result verifies the local Firebase Auth Emulator integration only; it does not verify production Firebase signing keys or production revocation infrastructure.

Stop the emulator with Ctrl+C after the test.

## 7. Build check (only after focused tests pass)

```bash
bun run build
```

This is the web/Vite build, not an Android APK build. Do not claim native Android packaging or physical-device installation from this result.

## 8. Report results without secrets

Share only:
- `PREFLIGHT_RESULT` and Android API/architecture lines.
- Bun, Node and Java versions.
- The final pass/fail summary and first relevant error lines.
- `git rev-parse HEAD` and `git status --short --branch`.

Never share Firebase ID tokens, service-account JSON, private keys, passwords, `.env` contents, wallet secrets, or database connection strings.

## 9. Native Android verification route

The supported native verification route is the repository's GitHub Actions workflow `.github/workflows/android-native.yml`, which provisions Java 17, Android SDK platform/build tools 35, Gradle 8.9, and an API 29 x86_64 emulator. It builds debug/release APK candidates, runs JVM tests and Android instrumentation, then launches Jerry in the emulator. Previous workflow attempts failed before runner allocation, so none of these steps has yet been proven to run successfully.

When a successful workflow produces a `jerry-android-candidates-<commit>` artifact, download the debug APK only from that exact successful run. Verify its published SHA-256 checksum before installing it on the Android 10 phone. Do not install a stale candidate or an APK from a failed/incomplete run. The physical-phone test should then separately confirm install, launch, bundled UI load, local STOP/LOCKED behavior and device Keystore signing. The API 29 emulator does not replace this physical-device test.

## 10. PostgreSQL and Android gates remain separate

The PostgreSQL nonce/approval integration suite requires a disposable non-production PostgreSQL database and explicit test-only environment settings. Do not point it at a production database. No credentials are included in this runbook.

Android Keystore instrumentation requires an Android Gradle project, SDK/build tools, and an instrumentation-capable device/emulator workflow. The Termux web/source checks above do not replace that gate. Do not claim the native approval signing flow is verified until the instrumentation test and an Android 10 device test actually pass.


## 11. Interpret CI APK candidates safely

The Android workflow deliberately defaults `JERRY_BACKEND_ORIGIN` to `https://jerry-backend.invalid` when the repository variable is absent. The Gradle build embeds that value in `BuildConfig.BACKEND_ORIGIN`. Therefore, a candidate produced without an explicitly configured backend origin is a **disconnected diagnostic APK**: it can be used to inspect installation, launch, bundled UI rendering and local native STOP/LOCKED behavior, but backend STOP synchronization, approval APIs, task execution and other server-backed features cannot work. Do not interpret a successful local UI smoke test as cloud integration.

Do not add a production backend origin or signing secrets merely to make a diagnostic APK appear connected. A connected release requires a separate owner-approved configuration and review. For the first physical Android 10 smoke test, prefer a debug candidate built with the safe non-routable default and do not enter production credentials. Verify the checksum from the same successful workflow artifact before installation.
