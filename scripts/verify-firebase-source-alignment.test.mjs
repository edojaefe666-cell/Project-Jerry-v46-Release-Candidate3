import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('../firebase-applet-config.json', import.meta.url), 'utf8'));
const androidStrings = readFileSync(
  new URL('../android-native/app/src/main/res/values/strings.xml', import.meta.url),
  'utf8',
);

const APPROVED_PROJECT_ID = 'jerry-ai-8061a';
const APPROVED_SENDER_ID = '277603458649';
const APPROVED_WEB_CLIENT_ID =
  '277603458649-nqalklrjhju227s3racu10m443hgfs75.apps.googleusercontent.com';

test('web Firebase configuration uses the owner-approved Jerry production project', () => {
  assert.equal(config.projectId, APPROVED_PROJECT_ID);
  assert.equal(config.authDomain, `${APPROVED_PROJECT_ID}.firebaseapp.com`);
  assert.equal(config.storageBucket, `${APPROVED_PROJECT_ID}.firebasestorage.app`);
  assert.equal(config.messagingSenderId, APPROVED_SENDER_ID);
  assert.match(config.appId, new RegExp(`^1:${APPROVED_SENDER_ID}:web:[a-f0-9]+$`, 'i'));
  assert.equal(config.oAuthClientId, APPROVED_WEB_CLIENT_ID);
  assert.match(config.apiKey, /^AIza[\\w-]{30,}$/);
});

test('Android Google sign-in resource uses the same public web OAuth client', () => {
  const match = androidStrings.match(
    /<string\\s+name="default_web_client_id"[^>]*>([^<]+)<\\/string>/,
  );
  assert.ok(match, 'default_web_client_id resource must exist');
  assert.equal(match[1], APPROVED_WEB_CLIENT_ID);
  assert.match(match[1], /^[0-9]+-[a-z0-9-]+\\.apps\\.googleusercontent\\.com$/);
  assert.doesNotMatch(androidStrings, /client_secret|private_key/i);
});
