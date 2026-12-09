import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBackendConfiguration } from './verify-backend-configuration.mjs';

const account = JSON.stringify({ type: 'service_account', project_id: 'jerry-ai-8061a',
  client_email: 'firebase-admin@example.iam.gserviceaccount.com', private_key: 'not-a-real-key' });
const env = {
  JERRY_BACKEND_ORIGIN: 'https://api.jerry.example.ng',
  DATABASE_URL: 'postgresql://app:secret@db.example.ng/app',
  MIGRATION_DATABASE_URL: 'postgresql://migrate:secret@db.example.ng/app',
  JERRY_OWNER_UID: 'owner-uid',
  JERRY_FIREBASE_PROJECT_ID: 'jerry-ai-8061a',
  JERRY_FIREBASE_SERVICE_ACCOUNT_JSON: account,
  JERRY_DAILY_PROVIDER_TOKEN_LIMIT: '10000',
  JERRY_DAILY_PROVIDER_OPERATION_LIMIT: '100',
  JERRY_DAILY_PROVIDER_COST_LIMIT_MICRO_USD: '500000',
  JERRY_PROVIDER_MODEL_PRICING_JSON: JSON.stringify({ 'google/gemini-4-hydrogen': { input: 1, output: 2 } }),
  JERRY_PAID_SERVICES_ENABLED: '0',
};

test('accepts complete safe backend configuration', () => {
  assert.deepEqual(validateBackendConfiguration({ env, firebaseConfig: { projectId: 'jerry-ai-8061a' } }), { missing: [], invalid: [] });
});

test('reports missing configuration by key without exposing values', () => {
  const result = validateBackendConfiguration({ env: { ...env, DATABASE_URL: '', JERRY_OWNER_UID: '' }, firebaseConfig: { projectId: 'jerry-ai-8061a' } });
  assert.ok(result.missing.includes('DATABASE_URL'));
  assert.ok(result.missing.includes('JERRY_OWNER_UID'));
  assert.equal(JSON.stringify(result).includes('secret'), false);
});

test('rejects insecure or placeholder backend origins', () => {
  for (const origin of ['http://api.example.ng', 'https://localhost', 'https://jerry.invalid', 'https://api.example.ng/path']) {
    const result = validateBackendConfiguration({ env: { ...env, JERRY_BACKEND_ORIGIN: origin }, firebaseConfig: { projectId: 'jerry-ai-8061a' } });
    assert.ok(result.invalid.some((x) => x.includes('JERRY_BACKEND_ORIGIN')));
  }
});

test('rejects Firebase project mismatch and malformed service account', () => {
  const result = validateBackendConfiguration({ env: { ...env, JERRY_FIREBASE_PROJECT_ID: 'other', JERRY_FIREBASE_SERVICE_ACCOUNT_JSON: '{}' }, firebaseConfig: { projectId: 'jerry-ai-8061a' } });
  assert.ok(result.invalid.some((x) => x.includes('match the checked-in Firebase web project')));
  assert.ok(result.invalid.some((x) => x.includes('service-account JSON')));
});

test('rejects non-positive provider limits and missing model pricing', () => {
  const result = validateBackendConfiguration({ env: { ...env, JERRY_DAILY_PROVIDER_TOKEN_LIMIT: '0', JERRY_PROVIDER_MODEL_PRICING_JSON: '{}' }, firebaseConfig: { projectId: 'jerry-ai-8061a' } });
  assert.ok(result.invalid.some((x) => x.includes('JERRY_DAILY_PROVIDER_TOKEN_LIMIT')));
  assert.ok(result.invalid.some((x) => x.includes('pricing')));
});

test('keeps paid services disabled and requires complete optional storage credentials', () => {
  const result = validateBackendConfiguration({ env: { ...env, JERRY_PAID_SERVICES_ENABLED: '1', AWS_ACCESS_KEY_ID: 'a' }, firebaseConfig: { projectId: 'jerry-ai-8061a' } });
  assert.ok(result.invalid.some((x) => x.includes('JERRY_PAID_SERVICES_ENABLED')));
  assert.ok(result.invalid.some((x) => x.includes('Object-storage credentials')));
});
