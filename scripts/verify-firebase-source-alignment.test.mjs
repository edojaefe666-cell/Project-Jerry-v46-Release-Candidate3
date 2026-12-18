import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const androidStrings = readFileSync(
  new URL('../android-native/app/src/main/res/values/strings.xml', import.meta.url),
  'utf8',
);

test('Firebase web configuration is internally consistent without selecting a project identity', () => {
  assert.match(config.projectId, /^[a-z0-9][a-z0-9-]{4,28}[a-z0-9]$/);
  assert.equal(config.authDomain, `${config.projectId}.firebaseapp.com`);
  assert.match(config.appId, /^1:\\d+:web:[a-f0-9]+$/i);
  const senderId = config.appId.split(':')[1];
  assert.equal(config.messagingSenderId, senderId);
  assert.equal(config.oAuthClientId.split('-')[0], senderId);
  assert.match(config.oAuthClientId, /^[0-9]+-[a-z0-9]+\\.apps\\.googleusercontent\\.com$/);
  assert.match(config.apiKey, /^AIza[A-Za-z0-9_-]{30,}$/);
});

test('Android Google sign-in uses the exact public web OAuth client from the web config', () => {
  const match = androidStrings.match(
    /<string name="default_web_client_id"[^>]*>([^<]+)<\\/string>/,
  );
  assert.ok(match, 'default_web_client_id resource must exist');
  assert.equal(match[1], config.oAuthClientId);
  assert.doesNotMatch(androidStrings, /client_secret|private_key/i);
});
