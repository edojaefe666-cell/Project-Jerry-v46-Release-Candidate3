import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  normalizeCertificateFingerprint,
  validateApkSignerOutput,
  validateConnectedRelease,
} from './verify-android-connected-release.mjs';

const approvedFingerprint = '8aee0040281b8706123dfbde8327603e7f24e289f4f2a665579fe62e2e9aaead';
const base = {
  env: {
    JERRY_BACKEND_ORIGIN: 'https://api.jerry.example.ng',
    JERRY_FIREBASE_PROJECT_ID: 'jerry-prod-123',
    JERRY_GOOGLE_WEB_CLIENT_ID: '123456789-abc123.apps.googleusercontent.com',
    JERRY_ANDROID_EXPECTED_CERT_SHA256: approvedFingerprint,
    JERRY_ANDROID_KEYSTORE_FILE: '/tmp/jerry-release.jks',
    JERRY_ANDROID_KEY_ALIAS: 'jerry-release',
    JERRY_ANDROID_STORE_PASSWORD: 'store-password',
    JERRY_ANDROID_KEY_PASSWORD: 'key-password',
  },
  firebaseConfig: {
    projectId: 'jerry-prod-123',
    authDomain: 'jerry-prod-123.firebaseapp.com',
    appId: '1:123456789:web:abcdef012345',
    apiKey: 'AIza' + 'a'.repeat(35),
    oAuthClientId: '123456789-abc123.apps.googleusercontent.com',
  },
  nativeResources: '<string name="default_web_client_id">123456789-abc123.apps.googleusercontent.com</string>',
  keystoreExists: true,
};

const signerOutput = (fingerprint = approvedFingerprint) =>
  `Verifies\\nVerified using v2 scheme (APK Signature Scheme v2): true\\nNumber of signers: 1\\nSigner #1 certificate SHA-256 digest: ${fingerprint}\\n`;

test('accepts a complete connected release configuration with approved signer fingerprint', () => {
  assert.deepEqual(validateConnectedRelease(base), []);
});

test('rejects a missing or malformed expected certificate fingerprint', () => {
  for (const fingerprint of [undefined, '', 'abc', 'z'.repeat(64), 'a'.repeat(63)]) {
    const errors = validateConnectedRelease({
      ...base,
      env: { ...base.env, JERRY_ANDROID_EXPECTED_CERT_SHA256: fingerprint },
    });
    assert.ok(errors.some((error) => error.includes('JERRY_ANDROID_EXPECTED_CERT_SHA256')));
  }
});

test('normalizes upper-case and colon-separated certificate fingerprints', () => {
  const colonSeparated = approvedFingerprint.match(/.{2}/g).join(':').toUpperCase();
  assert.equal(normalizeCertificateFingerprint(colonSeparated), approvedFingerprint);
  assert.deepEqual(validateConnectedRelease({
    ...base,
    env: { ...base.env, JERRY_ANDROID_EXPECTED_CERT_SHA256: colonSeparated },
  }), []);
});

test('accepts exactly one APK signer matching the approved fingerprint', () => {
  assert.deepEqual(validateApkSignerOutput({
    output: signerOutput(),
    expectedFingerprint: approvedFingerprint,
  }), []);
});

test('rejects an APK signer fingerprint mismatch', () => {
  const other = 'b'.repeat(64);
  assert.ok(validateApkSignerOutput({
    output: signerOutput(other),
    expectedFingerprint: approvedFingerprint,
  }).some((error) => error.includes('does not match')));
});

test('rejects missing, malformed and multiple signer output', () => {
  for (const output of [
    'Verification succeeded but no certificate digest was printed.',
    'Signer #1 certificate SHA-256 digest: not-a-fingerprint',
    signerOutput() + `Signer #2 certificate SHA-256 digest: ${'c'.repeat(64)}\\n`,
  ]) {
    assert.ok(validateApkSignerOutput({
      output,
      expectedFingerprint: approvedFingerprint,
    }).length > 0);
  }
});

test('rejects failed apksigner execution even if output contains a matching digest', () => {
  assert.ok(validateApkSignerOutput({
    output: signerOutput(),
    expectedFingerprint: approvedFingerprint,
    exitCode: 1,
  }).some((error) => error.includes('did not exit successfully')));
});

test('rejects missing and placeholder backend origins', () => {
  for (const origin of [undefined, 'https://jerry-backend.invalid', 'http://api.jerry.example.ng',
    'https://api.jerry.example.ng/path', 'https://user:pass@api.jerry.example.ng',
    'https://localhost', 'https://api.jerry.example.ng?debug=1']) {
    const errors = validateConnectedRelease({ ...base, env: { ...base.env, JERRY_BACKEND_ORIGIN: origin } });
    assert.ok(errors.some((error) => error.includes('JERRY_BACKEND_ORIGIN')), String(origin));
  }
});

test('rejects Firebase project mismatch or malformed client configuration', () => {
  const errors = validateConnectedRelease({
    ...base,
    firebaseConfig: { ...base.firebaseConfig, projectId: 'other-project' },
  });
  assert.ok(errors.some((error) => error.includes('Firebase project ID')));
});

test('rejects OAuth client mismatch', () => {
  const errors = validateConnectedRelease({
    ...base,
    nativeResources: '<resources></resources>',
  });
  assert.ok(errors.some((error) => error.includes('JERRY_GOOGLE_WEB_CLIENT_ID')));
});

test('rejects incomplete signing material and missing keystore', () => {
  const errors = validateConnectedRelease({
    ...base,
    env: { ...base.env, JERRY_ANDROID_KEY_PASSWORD: '' },
    keystoreExists: false,
  });
  assert.ok(errors.some((error) => error.includes('JERRY_ANDROID_KEY_PASSWORD')));
  assert.ok(errors.some((error) => error.includes('keystore file')));
});

test('requires an Android versionCode newer than the installed 2.12.3 release', () => {
  const gradle = readFileSync(new URL('../android-native/app/build.gradle.kts', import.meta.url), 'utf8');
  assert.match(gradle, /applicationId\\s*=\\s*"com\\.projectjerry\\.android"/);
  assert.match(gradle, /minSdk\\s*=\\s*29/);
  assert.match(gradle, /versionName\\s*=\\s*"2\\.12\\.4-native-shell"/);
  const versionCode = Number(gradle.match(/versionCode\\s*=\\s*(\\d+)/)?.[1]);
  assert.ok(Number.isInteger(versionCode) && versionCode > 2,
    'Android in-place update versionCode must exceed installed 2.12.3 versionCode 2.');
});
