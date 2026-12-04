import { createPrivateKey, createPublicKey, randomBytes, sign, type KeyObject } from 'node:crypto';

const MAX_ASSERTION_TTL_SECONDS = 60;

export interface EmergencyStopRecoveryAssertionInput {
  ownerUid: string;
  deviceId: string;
  requestId: string;
  nonce: string;
  stopEpoch: number;
}

export interface EmergencyStopRecoverySigningConfig {
  privateKeyPem: string;
  keyId: string;
  issuer: string;
  audience: string;
  publicKeyPem: string;
  nowSeconds?: number;
}

export interface EmergencyStopRecoveryAssertion {
  assertion: string;
  expiresAt: number;
  keyId: string;
}

function base64Url(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

function isSafeHttpsIssuer(value: string): boolean {
  if (typeof value !== 'string' || value.length === 0 || value.length > 256 ||
      value.trim() !== value || /[\s\u0000-\u001f\u007f]/.test(value)) {
    return false;
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname.length > 0 &&
      (url.port === '' || (Number(url.port) >= 1 && Number(url.port) <= 65535)) &&
      !value.includes(String.fromCharCode(92)) &&
      url.username.length === 0 &&
      url.password.length === 0 &&
      url.search.length === 0 &&
      url.hash.length === 0;
  } catch {
    return false;
  }
}

function loadSigningKey(pem: string, publicPem: string): KeyObject {
  if (typeof pem !== 'string' || !pem.includes('PRIVATE KEY')) {
    throw new Error('Emergency-stop recovery signing key is not configured.');
  }
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== 'ec' ||
      key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Emergency-stop recovery signing key must be an EC P-256 key.');
  }
  if (!publicPem.includes('PUBLIC KEY')) {
    throw new Error('Emergency-stop recovery public-key pin is not configured.');
  }
  const publicKey = createPublicKey(publicPem);
  if (publicKey.type !== 'public' || publicKey.asymmetricKeyType !== 'ec' ||
      publicKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Emergency-stop recovery public key must be EC P-256.');
  }
  const derived = createPublicKey(key).export({ type: 'spki', format: 'der' });
  const configured = publicKey.export({ type: 'spki', format: 'der' });
  if (!Buffer.from(derived).equals(Buffer.from(configured))) {
    throw new Error('Emergency-stop recovery public key does not match the signing key.');
  }
  return key;
}

/**
 * Signs a short-lived assertion only for an already-committed cloud recovery.
 * Callers must invoke this after the shared STOP transition has committed and
 * after owner reauthentication, Android Keystore proof, active-device checks,
 * and one-time challenge consumption have all succeeded.
 *
 * This module never creates or persists key material. The PEM must come from
 * server-side secret management; never expose it to a client or log it.
 */
export function issueEmergencyStopRecoveryAssertion(
  input: EmergencyStopRecoveryAssertionInput,
  config: EmergencyStopRecoverySigningConfig,
): EmergencyStopRecoveryAssertion {
  const now = config.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(now) || now <= 0 ||
      !input || typeof input.ownerUid !== 'string' ||
      !input.ownerUid.trim() || input.ownerUid.length > 160 ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(input.deviceId) ||
      !/^[a-f0-9]{32}$/.test(input.requestId) ||
      !/^[A-Za-z0-9_-]{43}$/.test(input.nonce) ||
      !Number.isSafeInteger(input.stopEpoch) || input.stopEpoch <= 0) {
    throw new Error('Emergency-stop recovery assertion binding is invalid.');
  }
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(config.keyId) ||
      !isSafeHttpsIssuer(config.issuer) ||
      config.audience !== 'com.projectjerry.android/emergency-stop-local-recovery') {
    throw new Error('Emergency-stop recovery assertion signing configuration is invalid.');
  }

  const key = loadSigningKey(config.privateKeyPem, config.publicKeyPem);
  const expiresAt = now + MAX_ASSERTION_TTL_SECONDS;
  const header = { alg: 'ES256', typ: 'JWT', kid: config.keyId };
  // Keep claim names in lockstep with EmergencyStopRecoveryAssertionVerifier.
  const claims = {
    iss: config.issuer,
    aud: config.audience,
    purpose: 'jerry-local-emergency-stop-recovery-v1',
    ownerUid: input.ownerUid,
    deviceId: input.deviceId,
    requestId: input.requestId,
    nonce: input.nonce,
    stopEpoch: input.stopEpoch,
    iat: now,
    exp: expiresAt,
    jti: base64Url(randomBytes(24)),
  };
  const encodedHeader = base64Url(JSON.stringify(header));
  const encodedClaims = base64Url(JSON.stringify(claims));
  const signingInput = `${encodedHeader}.${encodedClaims}`;
  const signature = sign('sha256', Buffer.from(signingInput, 'ascii'), {
    key,
    dsaEncoding: 'ieee-p1363',
  });
  if (signature.length !== 64) {
    throw new Error('Emergency-stop recovery signing produced an invalid ES256 signature.');
  }
  return {
    assertion: `${signingInput}.${base64Url(signature)}`,
    expiresAt,
    keyId: config.keyId,
  };
}
