# Owner Recovery Credential Provisioning

Status: RECOMMENDATION ONLY — NOT PROVISIONED

Related design: `docs/OWNER_FIRST_DEVICE_RECOVERY_DESIGN.md`

## Approved method

Use a high-entropy recovery code generated offline by a trusted local cryptographic random-number generator. The code must be independent of Firebase, the Jerry app, GitHub, and the Android device being enrolled.

Recommended minimum entropy: 256 bits (32 cryptographically random bytes), encoded for reliable manual transfer with a checksum or unambiguous encoding. It should be generated only when the owner explicitly authorizes provisioning.

The owner keeps the raw code in an offline password manager or another separately protected offline record. It must not be committed to source control, placed in app preferences, sent through ordinary chat, or written to application logs.

## Server-side representation

The current repository already uses Node.js. Prefer Node's built-in `node:crypto` scrypt implementation for the credential verifier rather than introducing an unreviewed dependency solely for this feature.

- Generate a unique random salt per credential.
- Derive a verifier using documented, benchmarked scrypt parameters and a fixed output length.
- Store only the salt, verifier, KDF parameters/version, credential identifier, owner binding, created/expiry/revocation/consumption timestamps, and audit metadata.
- Compare derived verifiers with `timingSafeEqual` after checking equal buffer lengths.
- Never store or log the raw recovery code.
- Keep the KDF parameters versioned so future rotation is possible.
- Benchmark on the actual free Render service limits before selecting parameters; fail closed if verification cannot complete safely.

A 256-bit random code is not a human-chosen password. Do not weaken the KDF or shorten the code to make it easier to memorize.

## Provisioning operation

Provisioning is a separate owner-authorized operation, not an HTTP endpoint and not part of device registration.

A future one-time local provisioning utility should:
1. Run only on an owner-controlled trusted machine.
2. Generate the raw code locally and show it once.
3. Derive the salted, domain-separated SHA-256 verifier locally.
4. Submit only the verifier, salt, algorithm/version, owner binding, and expiry to a narrowly scoped, parameterized database insert.
5. Never put the raw code in shell history, process arguments, telemetry, GitHub Actions logs, Render logs, or source files.
6. Verify that exactly one credential row exists and that the raw code is not present in the database.
7. Ensure the credential cannot be provisioned twice while any device registration already exists.
8. Require a separate explicit owner authorization before any live database write.

Do not place the raw code in a Render environment variable as the primary design: environment variables are not naturally single-use and do not provide durable atomic consumption or replay protection. Do not create a public credential-creation API.

## Lifecycle

- Single use: credential consumption and first-device activation must be one atomic transaction.
- Short validity window: set expiry at provisioning; choose a conservative window that allows the owner to complete enrollment.
- Revoke: provide a separate owner-controlled revocation procedure before use.
- After successful consumption, the credential cannot authorize another device.
- If the credential is lost or expires before use, do not silently reissue it; require a newly reviewed and explicitly authorized provisioning event.
- After the first device is active, use normal existing-device approval for all subsequent devices.

## Explicit non-goals

Credential provisioning does not release Emergency STOP, enable task execution, create approvals, grant financial authority, alter owner settings, deploy software, or authorize any autonomous action.

## Open gates

No credential has been generated or provisioned. No database schema, record, secret, environment variable, or deployed service has been changed. Before implementation, review the scrypt cost parameters, operational recovery procedure, local provisioning tool, audit schema, rate limits, and concurrency/rollback tests.
