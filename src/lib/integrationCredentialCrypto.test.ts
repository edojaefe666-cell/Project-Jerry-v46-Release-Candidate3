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
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString('base64url');
  process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '1';
  try {
    run();
  } finally {
    if (previousKey === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
    else process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = previousKey;
    if (previousVersion === undefined) delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION;
    else process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = previousVersion;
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
  delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY;
  delete process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION;
  try {
    assert.throws(() => encryptIntegrationCredential(context, 'secret'), /unavailable/);
  } finally {
    if (previousKey !== undefined) process.env.JERRY_INTEGRATION_ENCRYPTION_KEY = previousKey;
    if (previousVersion !== undefined) process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = previousVersion;
  }
});

test('unsupported key versions fail closed', () => {
  withKey(() => {
    const envelope = encryptIntegrationCredential(context, 'secret');
    process.env.JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION = '2';
    assert.throws(() => decryptIntegrationCredential(context, envelope), /key version is unavailable/);
  });
});
