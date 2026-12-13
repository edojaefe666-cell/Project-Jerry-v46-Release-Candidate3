import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import {
  decryptIntegrationCredential,
  encryptIntegrationCredential,
  type IntegrationCredentialContext,
} from './integrationCredentialCrypto.ts';

const context: IntegrationCredentialContext = {
  ownerUid: 'owner-uid-123',
  provider: 'google_search_console',
  integrationId: 'integration_123',
};

function withKey(run: () => void): void {
  const previousKey = process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
  const previousVersion = process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION;
  const previousKeyring = process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING;
  delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING;
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString('base64url');
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '1';
  try {
    run();
  } finally {
    if (previousKey === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
    else process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = previousKey;
    if (previousVersion === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION;
    else process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = previousVersion;
    if (previousKeyring === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING;
    else process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING = previousKeyring;
  }
}

test('integration credentials encrypt and decrypt with matching owner context', () => {
  withKey(() => {
    const plaintext = 'refresh-token-secret-value';
    const envelope = encryptIntegrationCredential(context, plaintext);
    assert.equal(envelope.schemaVersion, 1);
    assert.equal(envelope.algorithm, 'A256GCM');
    assert.equal(JSON.stringify(envelope).includes(plaintext), false);
    assert.equal(decryptIntegrationCredential(context, envelope), plaintext);
  });
});

test('credential ciphertext cannot be decrypted for another owner or integration', () => {
  withKey(() => {
    const envelope = encryptIntegrationCredential(context, 'secret');
    assert.throws(() => decryptIntegrationCredential({ ...context, ownerUid: 'other-owner' }, envelope));
    assert.throws(() => decryptIntegrationCredential({ ...context, integrationId: 'integration_456' }, envelope));
    assert.throws(() => decryptIntegrationCredential({ ...context, provider: 'cloudflare' }, envelope));
  });
});

test('credential ciphertext authentication rejects tampering', () => {
  withKey(() => {
    const envelope = encryptIntegrationCredential(context, 'secret');
    const bytes = Buffer.from(envelope.ciphertext, 'base64url');
    bytes[0] ^= 1;
    assert.throws(() => decryptIntegrationCredential(context, {
      ...envelope,
      ciphertext: bytes.toString('base64url'),
    }), /authentication failed/);
  });
});

test('missing key configuration fails closed', () => {
  const previousKey = process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
  const previousVersion = process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION;
  const previousKeyring = process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING;
  delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING;
  delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
  delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION;
  try {
    assert.throws(() => encryptIntegrationCredential(context, 'secret'), /unavailable/);
  } finally {
    if (previousKey !== undefined) process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = previousKey;
    if (previousVersion !== undefined) process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = previousVersion;
    if (previousKeyring !== undefined) process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING = previousKeyring;
  }
});

test('unsupported key versions fail closed', () => {
  withKey(() => {
    const envelope = encryptIntegrationCredential(context, 'secret');
    process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '2';
    assert.throws(() => decryptIntegrationCredential(context, envelope), /key version is unavailable/);
  });
});

test('versioned keyring decrypts retained old versions and encrypts with the active version', () => {
  const previousKey = process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
  const previousVersion = process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION;
  const previousKeyring = process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING;
  try {
  const oldKey = randomBytes(32);
  const newKey = randomBytes(32);
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING = JSON.stringify({
    1: oldKey.toString('base64url'),
    2: newKey.toString('base64url'),
  });
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '1';
  delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
  const oldEnvelope = encryptIntegrationCredential(context, 'older-secret');
  assert.equal(oldEnvelope.keyVersion, 1);

  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '2';
  const newEnvelope = encryptIntegrationCredential(context, 'new-secret');
  assert.equal(newEnvelope.keyVersion, 2);
  assert.equal(decryptIntegrationCredential(context, oldEnvelope), 'older-secret');
  assert.equal(decryptIntegrationCredential(context, newEnvelope), 'new-secret');

  process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING = JSON.stringify({
    2: newKey.toString('base64url'),
  });
  assert.throws(() => decryptIntegrationCredential(context, oldEnvelope), /key version is unavailable/);
  } finally {
    if (previousKey === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY; else process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = previousKey;
    if (previousVersion === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION; else process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = previousVersion;
    if (previousKeyring === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING; else process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING = previousKeyring;
  }
});

test('malformed keyrings and missing active versions fail closed', () => {
  const previousKey = process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
  const previousVersion = process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION;
  const previousKeyring = process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING;
  try {
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING = '{not-json';
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '1';
  delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
  assert.throws(() => encryptIntegrationCredential(context, 'secret'), /keyring JSON is invalid/);

  process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING = JSON.stringify({
    2: randomBytes(32).toString('base64url'),
  });
  assert.throws(() => encryptIntegrationCredential(context, 'secret'), /key version is unavailable/);
  } finally {
    if (previousKey === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY; else process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = previousKey;
    if (previousVersion === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION; else process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = previousVersion;
    if (previousKeyring === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING; else process.env.JERRY_INTEGRATION_ENCRYPTION_KEYRING = previousKeyring;
  }
});
