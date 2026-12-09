import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBackendConfiguration } from './verify-backend-configuration.mjs';

const rate = { inputMicroUsdPerMillionTokens: 100, outputMicroUsdPerMillionTokens: 200 };
const env = {
  JERRY_BACKEND_ORIGIN: 'https://api.jerry.example.ng',
  DATABASE_URL: 'postgresql://app:secret@db.example.ng/app',
  MIGRATION_DATABASE_URL: 'postgresql://migrate:secret@db.example.ng/app',
  JERRY_OWNER_UID: 'owner-uid',
  JERRY_FIREBASE_PROJECT_ID: 'jerry-ai-8061a',
  GOOGLE_APPLICATION_CREDENTIALS: '/etc/secrets/firebase-service-account.json',
  JERRY_DAILY_PROVIDER_TOKEN_LIMIT: '10000',
  JERRY_DAILY_PROVIDER_OPERATION_LIMIT: '100',
  JERRY_DAILY_PROVIDER_COST_LIMIT_MICRO_USD: '500000',
  JERRY_PROVIDER_MODEL_PRICING_JSON: JSON.stringify({
    'google/gemini-2.5-flash': rate,
    'google/gemini-4-hydrogen': rate,
  }),
  JERRY_PAID_SERVICES_ENABLED: '0',
};
const firebaseConfig = { projectId: 'jerry-ai-8061a' };

test('accepts complete safe backend configuration using mounted Firebase credentials', () => {
  assert.deepEqual(validateBackendConfiguration({ env, firebaseConfig }), { missing: [], invalid: [] });
});

test('reports missing configuration by key without exposing values', () => {
  const result = validateBackendConfiguration({ env: { ...env, DATABASE_URL: '', JERRY_OWNER_UID: '' }, firebaseConfig });
  assert.ok(result.missing.includes('DATABASE_URL'));
  assert.ok(result.missing.includes('JERRY_OWNER_UID'));
  assert.equal(JSON.stringify(result).includes('secret'), false);
});

test('rejects insecure or placeholder backend origins', () => {
  for (const origin of ['http://api.example.ng', 'https://localhost', 'https://jerry.invalid', 'https://api.example.ng/path']) {
    const result = validateBackendConfiguration({ env: { ...env, JERRY_BACKEND_ORIGIN: origin }, firebaseConfig });
    assert.ok(result.invalid.some((x) => x.includes('JERRY_BACKEND_ORIGIN')));
  }
});

test('rejects Firebase project mismatch and unsafe credential-file paths', () => {
  const mismatch = validateBackendConfiguration({ env: { ...env, JERRY_FIREBASE_PROJECT_ID: 'other' }, firebaseConfig });
  assert.ok(mismatch.invalid.some((x) => x.includes('match the checked-in Firebase web project')));
  const unsafePath = validateBackendConfiguration({ env: { ...env, GOOGLE_APPLICATION_CREDENTIALS: '../service-account.json' }, firebaseConfig });
  assert.ok(unsafePath.invalid.some((x) => x.includes('mounted JSON secret-file path')));
});

test('rejects non-positive provider limits and pricing that does not match runtime schema', () => {
  const result = validateBackendConfiguration({
    env: { ...env, JERRY_DAILY_PROVIDER_TOKEN_LIMIT: '0',
      JERRY_PROVIDER_MODEL_PRICING_JSON: JSON.stringify({
        'google/gemini-2.5-flash': { input: 1, output: 2 },
        'google/gemini-4-hydrogen': rate,
      }) },
    firebaseConfig,
  });
  assert.ok(result.invalid.some((x) => x.includes('JERRY_DAILY_PROVIDER_TOKEN_LIMIT')));
  assert.ok(result.invalid.some((x) => x.includes('JERRY_PROVIDER_MODEL_PRICING_JSON')));
});

test('requires prices for both active Google models', () => {
  const result = validateBackendConfiguration({
    env: { ...env, JERRY_PROVIDER_MODEL_PRICING_JSON: JSON.stringify({ 'google/gemini-2.5-flash': rate }) },
    firebaseConfig,
  });
  assert.ok(result.invalid.some((x) => x.includes('active Google models')));
});

test('keeps paid services disabled and requires complete optional storage credentials', () => {
  const result = validateBackendConfiguration({ env: { ...env, JERRY_PAID_SERVICES_ENABLED: '1', AWS_ACCESS_KEY_ID: 'a' }, firebaseConfig });
  assert.ok(result.invalid.some((x) => x.includes('JERRY_PAID_SERVICES_ENABLED')));
  assert.ok(result.invalid.some((x) => x.includes('Object-storage credentials')));
});
