import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateFirebaseReleaseIdentity } from './verify-firebase-release-identity.mjs';

const config = {
  projectId: 'jerry-test-project',
  apiKey: 'test-api-key-never-log',
};
const validServiceAccount = {
  type: 'service_account',
  project_id: 'separate-credential-project',
  client_email: 'ci@example.invalid',
  private_key: '-----BEGIN PRIVATE KEY-----\\nsynthetic-test-material\\n-----END PRIVATE KEY-----\\n',
};

function fixture(overrides = {}, credentials = validServiceAccount) {
  const dir = mkdtempSync(join(tmpdir(), 'jerry-firebase-preflight-'));
  const credentialsPath = join(dir, 'service-account.json');
  writeFileSync(credentialsPath, JSON.stringify(credentials), { mode: 0o600 });
  const env = {
    JERRY_FIREBASE_INTEGRATION: '1',
    JERRY_FIREBASE_PROJECT_ID: config.projectId,
    JERRY_FIREBASE_WEB_API_KEY: config.apiKey,
    JERRY_FIREBASE_TEST_EMAIL: 'firebase-ci@example.invalid',
    GOOGLE_APPLICATION_CREDENTIALS: credentialsPath,
    ...overrides,
  };
  return {
    env,
    cleanup() { rmSync(dir, { recursive: true, force: true }); },
  };
}

test('accepts aligned Firebase identity and structurally valid cross-project service account', () => {
  const f = fixture();
  try {
    assert.equal(validateFirebaseReleaseIdentity(f.env, config), true);
  } finally { f.cleanup(); }
});

test('rejects missing explicit integration opt-in', () => {
  const f = fixture({ JERRY_FIREBASE_INTEGRATION: 'true' });
  try {
    assert.throws(() => validateFirebaseReleaseIdentity(f.env, config), /explicitly enabled/);
  } finally { f.cleanup(); }
});

test('rejects a mismatched Firebase project without disclosing its value', () => {
  const f = fixture({ JERRY_FIREBASE_PROJECT_ID: 'wrong-private-project-name' });
  try {
    assert.throws(() => validateFirebaseReleaseIdentity(f.env, config), (error) => {
      assert.match(error.message, /project ID does not match/);
      assert.doesNotMatch(error.message, /wrong-private-project-name/);
      return true;
    });
  } finally { f.cleanup(); }
});

test('rejects a mismatched API key without disclosing either key', () => {
  const f = fixture({ JERRY_FIREBASE_WEB_API_KEY: 'wrong-api-key-secret' });
  try {
    assert.throws(() => validateFirebaseReleaseIdentity(f.env, config), (error) => {
      assert.match(error.message, /web API key does not match/);
      assert.doesNotMatch(error.message, /wrong-api-key-secret|test-api-key-never-log/);
      return true;
    });
  } finally { f.cleanup(); }
});

test('rejects an invalid test email', () => {
  const f = fixture({ JERRY_FIREBASE_TEST_EMAIL: 'not-an-email' });
  try {
    assert.throws(() => validateFirebaseReleaseIdentity(f.env, config), /valid Firebase test email/);
  } finally { f.cleanup(); }
});

test('rejects malformed service-account JSON', () => {
  const f = fixture();
  try {
    writeFileSync(f.env.GOOGLE_APPLICATION_CREDENTIALS, '{not-json');
    assert.throws(() => validateFirebaseReleaseIdentity(f.env, config), /missing or malformed/);
  } finally { f.cleanup(); }
});

test('rejects missing service-account fields', () => {
  const f = fixture({}, { type: 'service_account', project_id: 'x' });
  try {
    assert.throws(() => validateFirebaseReleaseIdentity(f.env, config), /missing required fields/);
  } finally { f.cleanup(); }
});

test('rejects a non-service-account credential type', () => {
  const f = fixture({}, { ...validServiceAccount, type: 'authorized_user' });
  try {
    assert.throws(() => validateFirebaseReleaseIdentity(f.env, config), /missing required fields/);
  } finally { f.cleanup(); }
});

test('does not disclose private-key material in validation errors', () => {
  const privateKey = 'PRIVATE_KEY_SHOULD_NEVER_APPEAR';
  const f = fixture({}, { ...validServiceAccount, private_key: privateKey });
  try {
    assert.throws(() => validateFirebaseReleaseIdentity(f.env, config), (error) => {
      assert.match(error.message, /invalid key format/);
      assert.doesNotMatch(error.message, new RegExp(privateKey));
      return true;
    });
  } finally { f.cleanup(); }
});
