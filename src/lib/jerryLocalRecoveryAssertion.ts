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
  JERRY_RECOVERY_ASSERTION_ISSUER?: string;
}

export interface JerryLocalRecoveryAssertionClaims {
  iss: string;
  aud: 'com.projectjerry.android/emergency-stop-local-recovery';
  purpose: 'jerry-local-emergency-stop-recovery-v1';
  ownerUid: string;
  deviceId: string;
  requestId: string;
  nonce: string;
  stopEpoch: number;
  jti: string;
  iat: number;
  exp: number;
}

export interface JerryRecoverySigningKey {
  keyId: string;
  privateKey: KeyObject;
  publicKeyFingerprint: string;
}

export interface JerrySignedRecoveryAssertion {
  keyId: string;
  algorithm: 'ES256';
  compactJws: string;
}

const encode = (value: Buffer): string => value.toString('base64url');
const decodePem = (value: string): string => value.replace(/\\n/g, '\n').trim();

function parsePrivate(pem: string): KeyObject {
  const key = createPrivateKey(pem);
  if (key.type !== 'private' || key.asymmetricKeyType !== 'ec' ||
      key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Jerry recovery signing private key must be EC P-256.');
  }
  return key;
}

function parsePublic(pem: string): KeyObject {
  const key = createPublicKey(pem);
  if (key.type !== 'public' || key.asymmetricKeyType !== 'ec' ||
      key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Jerry recovery signing public key must be EC P-256.');
  }
  return key;
}

/** Loads a paired server-only P-256 key. Missing or mismatched configuration fails closed. */
export function loadJerryRecoverySigningKey(
  environment: JerryRecoverySigningEnvironment = process.env,
): JerryRecoverySigningKey {
  const keyId = environment.JERRY_RECOVERY_SIGNING_KEY_ID?.trim() ?? '';
  const privatePem = environment.JERRY_RECOVERY_SIGNING_PRIVATE_KEY_PEM?.trim() ?? '';
  const publicPem = environment.JERRY_RECOVERY_SIGNING_PUBLIC_KEY_PEM?.trim() ?? '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(keyId) || !privatePem || !publicPem) {
    throw new Error('Jerry local recovery signing key is not configured.');
  }
  const privateKey = parsePrivate(decodePem(privatePem));
  const configuredPublic = parsePublic(decodePem(publicPem));
  const derived = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  const supplied = configuredPublic.export({ type: 'spki', format: 'der' });
  if (!Buffer.from(derived).equals(Buffer.from(supplied))) {
    throw new Error('Jerry recovery signing public key does not match its private key.');
  }
  return {
    keyId,
    privateKey,
    publicKeyFingerprint: createHash('sha256').update(derived).digest('hex'),
  };
}

function validateClaims(claims: JerryLocalRecoveryAssertionClaims, issuer: string): void {
  const now = Math.floor(Date.now() / 1000);
  if (!claims || !issuer || claims.iss !== issuer ||
      claims.aud !== 'com.projectjerry.android/emergency-stop-local-recovery' ||
      claims.purpose !== 'jerry-local-emergency-stop-recovery-v1' ||
      typeof claims.ownerUid !== 'string' || !claims.ownerUid.trim() || claims.ownerUid.length > 160 ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(claims.deviceId) ||
      !/^[a-f0-9]{32}$/.test(claims.requestId) ||
      !/^[A-Za-z0-9_-]{43}$/.test(claims.nonce) ||
      !Number.isSafeInteger(claims.stopEpoch) || claims.stopEpoch <= 0 ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(claims.jti) ||
      !Number.isSafeInteger(claims.iat) || !Number.isSafeInteger(claims.exp) ||
      claims.iat <= 0 || claims.iat > now + 5 || claims.exp <= now ||
      claims.exp <= claims.iat || claims.exp - claims.iat > 60) {
    throw new Error('Jerry local recovery assertion claims are invalid or expired.');
  }
}

/** Creates compact JWS ES256 matching Android EmergencyStopRecoveryAssertionVerifier. */
export function signJerryLocalRecoveryAssertion(
  claims: JerryLocalRecoveryAssertionClaims,
  signingKey: JerryRecoverySigningKey,
  issuer: string,
): JerrySignedRecoveryAssertion {
  validateClaims(claims, issuer);
  if (!signingKey || !/^[A-Za-z0-9_-]{1,64}$/.test(signingKey.keyId) ||
      signingKey.privateKey.type !== 'private' ||
      signingKey.privateKey.asymmetricKeyType !== 'ec' ||
      signingKey.privateKey.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Jerry recovery signing key is invalid.');
  }
  const header = encode(Buffer.from(JSON.stringify({
    alg: 'ES256',
    typ: 'JWT',
    kid: signingKey.keyId,
  }), 'utf8'));
  const payload = encode(Buffer.from(JSON.stringify({
    iss: claims.iss,
    aud: claims.aud,
    purpose: claims.purpose,
    ownerUid: claims.ownerUid,
    deviceId: claims.deviceId,
    requestId: claims.requestId,
    nonce: claims.nonce,
    stopEpoch: claims.stopEpoch,
    jti: claims.jti,
    iat: claims.iat,
    exp: claims.exp,
  }), 'utf8'));
  const signingInput = Buffer.from(header + '.' + payload, 'ascii');
  const signature = cryptoSign('sha256', signingInput, {
    key: signingKey.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  if (signature.byteLength !== 64) throw new Error('Jerry recovery signature encoding is invalid.');
  return {
    keyId: signingKey.keyId,
    algorithm: 'ES256',
    compactJws: header + '.' + payload + '.' + encode(signature),
  };
}
