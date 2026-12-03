import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign as cryptoSign,
  type KeyObject,
} from 'node:crypto';

export interface JerryRecoverySigningEnvironment {
  JERRY_RECOVERY_SIGNING_KEY_ID?: string;
  JERRY_RECOVERY_SIGNING_PRIVATE_KEY_PEM?: string;
  JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM?: string;
}

export interface JerryLocalRecoveryAssertionClaims {
  iss: 'urn:jerry:android-local-recovery';
  aud: 'com.projectjerry.android';
  sub: string;
  deviceId: string;
  challengeId: string;
  nonce: string;
  action: 'UNLOCK_LOCAL_EMERGENCY_STOP';
  executionEpoch: number;
  iat: number;
  exp: number;
}

export interface JerrySignedRecoveryAssertion {
  keyId: string;
  algorithm: 'ES256';
  payload: string;
  signature: string;
}

export interface JerryRecoverySigningKey {
  keyId: string;
  privateKey: KeyObject;
  publicKeyFingerprint: string;
}

const encodeBase64Url = (value: Buffer): string => value.toString('base64url');
const decodePemEnvironmentValue = (value: string): string =>
  value.replace(/\\n/g, '\n').trim();

function parseP256PrivateKey(pem: string): KeyObject {
  const key = createPrivateKey(pem);
  if (key.type !== 'private' || key.asymmetricKeyType !== 'ec' ||
      key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Jerry recovery signing private key must be an EC P-256 key.');
  }
  return key;
}

function parseP256PublicKey(pem: string): KeyObject {
  const key = createPublicKey(pem);
  if (key.type !== 'public' || key.asymmetricKeyType !== 'ec' ||
      key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Jerry recovery signing public key must be an EC P-256 key.');
  }
  return key;
}

/**
 * Loads a strictly paired ES256 key from server-only environment configuration.
 * No fallback key is generated: missing, malformed, or mismatched configuration
 * throws so the caller can fail closed. Production provisioning belongs in the
 * hosting provider's secret manager or a managed KMS/HSM.
 */
export function loadJerryRecoverySigningKey(
  environment: JerryRecoverySigningEnvironment = process.env,
): JerryRecoverySigningKey {
  const keyId = environment.JERRY_RECOVERY_SIGNING_KEY_ID?.trim() ?? '';
  const privatePem = environment.JERRY_RECOVERY_SIGNING_PRIVATE_KEY_PEM?.trim() ?? '';
  const publicPem = environment.JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM?.trim() ?? '';
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(keyId) || !privatePem || !publicPem) {
    throw new Error('Jerry local recovery signing key is not configured.');
  }

  const privateKey = parseP256PrivateKey(decodePemEnvironmentValue(privatePem));
  const configuredPublicKey = parseP256PublicKey(decodePemEnvironmentValue(publicPem));
  const derivedPublicDer = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  const configuredPublicDer = configuredPublicKey.export({ type: 'spki', format: 'der' });
  if (!Buffer.from(derivedPublicDer).equals(Buffer.from(configuredPublicDer))) {
    throw new Error('Jerry recovery signing public key does not match its private key.');
  }

  return {
    keyId,
    privateKey,
    publicKeyFingerprint: createHash('sha256').update(derivedPublicDer).digest('hex'),
  };
}

function validateClaims(claims: JerryLocalRecoveryAssertionClaims): void {
  const now = Math.floor(Date.now() / 1000);
  if (!claims || claims.iss !== 'urn:jerry:android-local-recovery' ||
      claims.aud !== 'com.projectjerry.android' ||
      typeof claims.sub !== 'string' || !claims.sub.trim() || claims.sub.length > 160 ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(claims.deviceId) ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(claims.challengeId) ||
      !/^[A-Za-z0-9_-]{32,256}$/.test(claims.nonce) ||
      claims.action !== 'UNLOCK_LOCAL_EMERGENCY_STOP' ||
      !Number.isSafeInteger(claims.executionEpoch) || claims.executionEpoch <= 0 ||
      !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
      claims.iat > now + 5 || claims.exp <= now || claims.exp <= claims.iat ||
      claims.exp - claims.iat > 60) {
    throw new Error('Jerry local recovery assertion claims are invalid or expired.');
  }
}

/** Signs deterministic versioned claims using ES256/P-256 in IEEE-P1363 format. */
export function signJerryLocalRecoveryAssertion(
  claims: JerryLocalRecoveryAssertionClaims,
  signingKey: JerryRecoverySigningKey,
): JerrySignedRecoveryAssertion {
  validateClaims(claims);
  if (!signingKey || !/^[A-Za-z0-9._-]{1,64}$/.test(signingKey.keyId) ||
      signingKey.privateKey.type !== 'private' ||
      signingKey.privateKey.asymmetricKeyType !== 'ec' ||
      signingKey.privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Jerry recovery signing key is invalid.');
  }
  const canonicalPayload = Buffer.from(JSON.stringify({
    version: 1,
    keyId: signingKey.keyId,
    iss: claims.iss,
    aud: claims.aud,
    sub: claims.sub,
    deviceId: claims.deviceId,
    challengeId: claims.challengeId,
    nonce: claims.nonce,
    action: claims.action,
    executionEpoch: claims.executionEpoch,
    iat: claims.iat,
    exp: claims.exp,
  }), 'utf8');
  const signature = cryptoSign('sha256', canonicalPayload, {
    key: signingKey.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  if (signature.byteLength !== 64) throw new Error('Jerry recovery signature encoding is invalid.');
  return {
    keyId: signingKey.keyId,
    algorithm: 'ES256',
    payload: encodeBase64Url(canonicalPayload),
    signature: encodeBase64Url(signature),
  };
}
