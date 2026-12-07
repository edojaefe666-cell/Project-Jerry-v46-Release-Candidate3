import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const emulatorTestEnabled = process.env.NODE_ENV === 'test'
  && process.env.JERRY_FIREBASE_AUTH_EMULATOR_TEST === '1';
const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '';
const emulatorLoopback = /^(localhost|127\\.0\\.1|\\[::1\\]):\\d{1,5}$/.test(emulatorHost);
const emulatorProjectId = process.env.JERRY_FIREBASE_TEST_PROJECT_ID?.trim();

if (emulatorTestEnabled && (!emulatorLoopback || !emulatorProjectId)) {
  throw new Error(
    'Firebase Auth Emulator test requires a loopback FIREBASE_AUTH_EMULATOR_HOST and explicit JERRY_FIREBASE_TEST_PROJECT_ID.',
  );
}

if (!getApps().length) {
  initializeApp({
    // Only the opt-in, NODE_ENV=test + loopback-emulator process may override
    // the repository app config. Production always uses firebase-applet-config.
    projectId: emulatorTestEnabled ? emulatorProjectId! : firebaseConfig.projectId,
  });
}

export const adminAuth = getAuth();
