import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const emulatorTestEnabled = process.env.NODE_ENV === 'test'
  && process.env.JERRY_FIREBASE_AUTH_EMULATOR_TEST === '1';
const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '';
const emulatorLoopback = /^(localhost|127\\.0\\.1|\\[::1\\]):\\d{1,5}$/.test(emulatorHost);
const emulatorProjectId = process.env.JERRY_FIREBASE_TEST_PROJECT_ID?.trim();

const realIntegrationTestEnabled = process.env.NODE_ENV === 'test'
  && process.env.JERRY_FIREBASE_INTEGRATION === '1'
  && Boolean(process.env.NODE_TEST_CONTEXT);
const realTestProjectId = process.env.JERRY_FIREBASE_TEST_PROJECT_ID?.trim();

if (emulatorTestEnabled && (!emulatorLoopback || !emulatorProjectId)) {
  throw new Error(
    'Firebase Auth Emulator test requires a loopback FIREBASE_AUTH_EMULATOR_HOST and explicit JERRY_FIREBASE_TEST_PROJECT_ID.',
  );
}

if (realIntegrationTestEnabled
  && (!realTestProjectId || realTestProjectId === firebaseConfig.projectId)) {
  throw new Error(
    'Real Firebase integration tests require a dedicated JERRY_FIREBASE_TEST_PROJECT_ID different from the app Firebase project.',
  );
}

if (process.env.JERRY_FIREBASE_TEST_PROJECT_ID
  && !emulatorTestEnabled
  && !realIntegrationTestEnabled) {
  throw new Error(
    'JERRY_FIREBASE_TEST_PROJECT_ID is restricted to an explicitly enabled Firebase test process.',
  );
}

const selectedProjectId = realIntegrationTestEnabled
  ? realTestProjectId!
  : emulatorTestEnabled
    ? emulatorProjectId!
    : firebaseConfig.projectId;

if (!getApps().length) {
  initializeApp({ projectId: selectedProjectId });
} else if (getApps()[0]?.options.projectId !== selectedProjectId) {
  throw new Error('Existing Firebase Admin app does not match the selected isolated project.');
}

export const adminAuth = getAuth();
