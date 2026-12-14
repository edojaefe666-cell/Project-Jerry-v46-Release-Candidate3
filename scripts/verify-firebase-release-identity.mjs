import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

export function validateFirebaseReleaseIdentity(env, config, readFile = readFileSync) {
  const fail = (message) => {
    throw new Error(`Firebase release preflight failed: ${message}`);
  };

  if (env.JERRY_FIREBASE_INTEGRATION !== '1') {
    fail('real Firebase integration must be explicitly enabled');
  }

  const projectId = env.JERRY_FIREBASE_PROJECT_ID?.trim();
  if (!projectId || projectId !== config.projectId) {
    fail('CI project ID does not match the checked-in Firebase project');
  }

  const apiKey = env.JERRY_FIREBASE_WEB_API_KEY;
  if (!apiKey || apiKey !== config.apiKey) {
    fail('CI web API key does not match the checked-in Firebase configuration');
  }

  const email = env.JERRY_FIREBASE_TEST_EMAIL?.trim();
  if (!email || !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email)) {
    fail('a valid Firebase test email is required');
  }

  const credentialsPath = env.GOOGLE_APPLICATION_CREDENTIALS;
  if (!credentialsPath) fail('service-account file path is missing');

  let credentials;
  try {
    credentials = JSON.parse(readFile(credentialsPath, 'utf8'));
  } catch {
    fail('service-account JSON is missing or malformed');
  }

  if (
    credentials?.type !== 'service_account' ||
    typeof credentials.project_id !== 'string' || !credentials.project_id.trim() ||
    typeof credentials.client_email !== 'string' || !credentials.client_email.trim() ||
    typeof credentials.private_key !== 'string' ||
    !credentials.private_key.includes('-----BEGIN PRIVATE KEY-----') ||
    !credentials.private_key.includes('-----END PRIVATE KEY-----')
  ) {
    fail('service-account JSON is missing required fields or has an invalid key format');
  }

  // Cross-project credentials are intentionally not rejected here.
  // The real Firebase integration test verifies effective target-project access.
  return true;
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : '';
if (invokedPath === import.meta.url) {
  validateFirebaseReleaseIdentity(process.env, firebaseConfig);
  process.stdout.write('Firebase release identity preflight passed.\\n');
}
