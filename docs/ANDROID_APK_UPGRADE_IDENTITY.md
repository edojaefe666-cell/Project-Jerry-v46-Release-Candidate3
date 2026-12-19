# Android APK in-place upgrade identity gate

This check is a pre-install compatibility gate. It does not install, update, inspect, or modify a physical phone.

## Owner-supplied installed identity record

The owner must independently obtain the installed APK's identity and create a JSON record with exactly these fields:

```json
{
  "schemaVersion": 1,
  "ownerConfirmed": true,
  "capturedAt": "UTC timestamp ending in Z",
  "packageName": "installed Android application ID",
  "versionCode": 1,
  "versionName": "installed version name",
  "certificateSha256": "64 hexadecimal SHA-256 certificate fingerprint"
}
```

Do not infer these values from repository configuration, an old CI artifact, or a debug APK. The `ownerConfirmed` field is an explicit attestation that the record describes the APK currently installed on the target phone.

## Run the comparison

Use a release APK built with the owner-controlled release signing key:

```sh
bun run test:android-upgrade
bun run verify:android-upgrade --candidate /path/to/release.apk --installed-identity /path/to/installed-identity.json
```

The script reads candidate metadata with Android SDK `apkanalyzer` and verifies its signer with `apksigner`. It fails closed unless:
- both APKs use the same application ID;
- the candidate versionCode is strictly greater;
- both expose exactly one matching SHA-256 signing-certificate fingerprint;
- the installed identity record has the required schema and owner confirmation.

A passing result is only an identity compatibility check. It does not prove application behavior, data migration safety, backup validity, release backend correctness, or successful installation. Those remain separate release gates. Never use a CI debug APK as a substitute for the owner-signed release candidate.
