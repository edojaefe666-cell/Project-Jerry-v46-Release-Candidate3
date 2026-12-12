import {
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const RECOVERY_CODE_BYTES = 32;
const SALT_BYTES = 32;
const VERIFIER_BYTES = 32;
const DOMAIN = Buffer.from('jerry:first-device-recovery:v1\0', 'utf8');

export type RecoveryCredentialVerifier = {
  algorithm: 'sha256';
  version: 1;
  salt: string;
  verifier: string;
};

function decodeCanonicalRecoveryCode(value: unknown): Buffer {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    throw new Error('Recovery credential is invalid.');
  }
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.length !== RECOVERY_CODE_BYTES || decoded.toString('base64url') !== value) {
    throw new Error('Recovery credential is invalid.');
  }
  return decoded;
}

function decodeCanonicalSalt(value: unknown): Buffer {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(value)) {
    throw new Error('Recovery credential verifier is invalid.');
  }
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.length !== SALT_BYTES || decoded.toString('base64url') !== value) {
    throw new Error('Recovery credential verifier is invalid.');
  }
  return decoded;
}

function deriveVerifier(code: Buffer, salt: Buffer): Buffer {
  return createHash('sha256')
    .update(DOMAIN)
    .update(salt)
    .update(code)
    .digest();
}

/**
 * Creates a one-time credential for an explicitly authorized offline
 * provisioning operation. This helper does not persist or transmit anything.
 */
export function generateOwnerFirstDeviceRecoveryCredential(): {
  recoveryCode: string;
  verifier: RecoveryCredentialVerifier;
} {
  const code = randomBytes(RECOVERY_CODE_BYTES);
  const salt = randomBytes(SALT_BYTES);
  return {
    recoveryCode: code.toString('base64url'),
    verifier: {
      algorithm: 'sha256',
      version: 1,
      salt: salt.toString('base64url'),
      verifier: deriveVerifier(code, salt).toString('base64url'),
    },
  };
}

/** Computes the stored verifier for a supplied canonical recovery code. */
export function createOwnerFirstDeviceRecoveryVerifier(
  recoveryCode: string,
  saltBase64Url: string,
): RecoveryCredentialVerifier {
  const code = decodeCanonicalRecoveryCode(recoveryCode);
  const salt = decodeCanonicalSalt(saltBase64Url);
  return {
    algorithm: 'sha256',
    version: 1,
    salt: salt.toString('base64url'),
    verifier: deriveVerifier(code, salt).toString('base64url'),
  };
}

/** Constant-time verifier comparison after strict algorithm/encoding checks. */
export function verifyOwnerFirstDeviceRecoveryCredential(
  recoveryCode: string,
  stored: RecoveryCredentialVerifier,
): boolean {
  try {
    if (!stored || stored.algorithm !== 'sha256' || stored.version !== 1) return false;
    const expected = Buffer.from(stored.verifier, 'base64url');
    if (expected.length !== VERIFIER_BYTES ||
        expected.toString('base64url') !== stored.verifier) return false;
    const candidate = createOwnerFirstDeviceRecoveryVerifier(recoveryCode, stored.salt);
    const actual = Buffer.from(candidate.verifier, 'base64url');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}
