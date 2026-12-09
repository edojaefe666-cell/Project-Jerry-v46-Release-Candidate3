import fs from 'node:fs';
import path from 'node:path';

const PLACEHOLDER = /(?:[.]invalid$|localhost$|example[.](?:com|net|org)$|changeme|placeholder|your[-_])/i;

function has(value) { return typeof value === 'string' && value.trim().length > 0; }
function validPositiveInteger(value) {
  return /^[0-9]+$/.test(String(value ?? '').trim())
    && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

export function validateBackendConfiguration({ env, firebaseConfig }) {
  const missing = [];
  const invalid = [];
  const requireValue = (key) => { if (!has(env[key])) missing.push(key); };
  const checkPostgresUrl = (key) => {
    requireValue(key);
    if (!has(env[key])) return;
    try {
      const u = new URL(env[key]);
      if (!['postgres:', 'postgresql:'].includes(u.protocol) || !u.hostname || !u.username || !u.password) throw new Error();
    } catch { invalid.push(key + ' must be a valid PostgreSQL URL with credentials.'); }
  };

  requireValue('JERRY_BACKEND_ORIGIN');
  if (has(env.JERRY_BACKEND_ORIGIN)) {
    try {
      const u = new URL(env.JERRY_BACKEND_ORIGIN);
      if (u.protocol !== 'https:' || !u.hostname || u.username || u.password ||
          u.pathname !== '/' || u.search || u.hash || PLACEHOLDER.test(u.hostname) ||
          ['localhost', '127.0.0.1', '0.0.0.0'].includes(u.hostname) || !u.hostname.includes('.')) throw new Error();
    } catch { invalid.push('JERRY_BACKEND_ORIGIN must be a clean, real HTTPS origin.'); }
  }

  checkPostgresUrl('DATABASE_URL');
  checkPostgresUrl('MIGRATION_DATABASE_URL');
  requireValue('JERRY_OWNER_UID');

  // Firebase Admin uses Application Default Credentials from Render's mounted
  // secret file. Never pass or parse service-account JSON in CI environment.
  requireValue('GOOGLE_APPLICATION_CREDENTIALS');
  if (has(env.GOOGLE_APPLICATION_CREDENTIALS)) {
    const credentialPath = env.GOOGLE_APPLICATION_CREDENTIALS.trim();
    if (!path.isAbsolute(credentialPath) || PLACEHOLDER.test(credentialPath) ||
        credentialPath.includes('..') || !credentialPath.endsWith('.json')) {
      invalid.push('GOOGLE_APPLICATION_CREDENTIALS must be an absolute mounted JSON secret-file path.');
    }
  }

  const configuredProject = env.JERRY_FIREBASE_PROJECT_ID;
  if (has(configuredProject) && configuredProject !== firebaseConfig?.projectId) {
    invalid.push('JERRY_FIREBASE_PROJECT_ID must match the checked-in Firebase web project.');
  }

  for (const key of ['JERRY_DAILY_PROVIDER_TOKEN_LIMIT', 'JERRY_DAILY_PROVIDER_OPERATION_LIMIT',
    'JERRY_DAILY_PROVIDER_COST_LIMIT_MICRO_USD']) {
    requireValue(key);
    if (has(env[key]) && !validPositiveInteger(env[key])) invalid.push(key + ' must be a positive integer.');
  }

  requireValue('JERRY_PROVIDER_MODEL_PRICING_JSON');
  if (has(env.JERRY_PROVIDER_MODEL_PRICING_JSON)) {
    try {
      const pricing = JSON.parse(env.JERRY_PROVIDER_MODEL_PRICING_JSON);
      if (!pricing || typeof pricing !== 'object' || Array.isArray(pricing)) throw new Error();
      const entries = Object.entries(pricing);
      if (!entries.length) throw new Error();
      for (const [key, value] of entries) {
        if (!/^(google|openai|anthropic)\/[^\s]+$/.test(key) ||
            !value || typeof value !== 'object' || Array.isArray(value) ||
            !Number.isSafeInteger(value.inputMicroUsdPerMillionTokens) ||
            value.inputMicroUsdPerMillionTokens < 1 ||
            !Number.isSafeInteger(value.outputMicroUsdPerMillionTokens) ||
            value.outputMicroUsdPerMillionTokens < 1) throw new Error();
      }
      // Cover both the provider router's checked-in Google default and the
      // direct Gemini model currently invoked by server routes.
      for (const model of ['google/gemini-2.5-flash', 'google/gemini-4-hydrogen']) {
        if (!Object.hasOwn(pricing, model)) throw new Error();
      }
    } catch {
      invalid.push('JERRY_PROVIDER_MODEL_PRICING_JSON must contain valid provider/model entries with positive integer inputMicroUsdPerMillionTokens and outputMicroUsdPerMillionTokens rates, including the active Google models.');
    }
  }

  const storageKeys = ['AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_ENDPOINT_URL_S3'];
  const storageCount = storageKeys.filter((key) => has(env[key])).length;
  if (storageCount !== 0 && storageCount !== storageKeys.length) {
    invalid.push('Object-storage credentials must be configured together: ' + storageKeys.join(', ') + '.');
  }

  if (env.JERRY_PAID_SERVICES_ENABLED !== '0') {
    invalid.push('JERRY_PAID_SERVICES_ENABLED must remain 0 during this preflight.');
  }
  return { missing, invalid };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const config = JSON.parse(fs.readFileSync('firebase-applet-config.json', 'utf8'));
  const result = validateBackendConfiguration({ env: process.env, firebaseConfig: config });
  for (const key of result.missing) console.error('MISSING: ' + key);
  for (const issue of result.invalid) console.error('INVALID: ' + issue);
  if (result.missing.length || result.invalid.length) {
    console.error('Backend configuration preflight failed. Secret values were not displayed.');
    process.exitCode = 1;
  } else {
    console.log('Backend configuration preflight passed. Secret values were not displayed.');
  }
}
