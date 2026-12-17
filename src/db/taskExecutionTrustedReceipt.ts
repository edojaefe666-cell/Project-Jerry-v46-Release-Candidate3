import {
  createHash,
  createPublicKey,
  verify as verifySignature,
  type KeyObject,
} from 'node:crypto';

export type TrustedReceiptOutcome = 'accepted' | 'rejected' | 'settled' | 'not_found';

export interface SignedProviderReceipt {
  schemaVersion: 1;
  providerName: string;
  keyId: string;
  receiptId: string;
  executionId: string;
  idempotencyKey: string;
  action: string;
  outcome: TrustedReceiptOutcome;
  externalReference: string | null;
  issuedAt: string;
  expiresAt: string;
}

export interface TrustedProviderReceiptKey {
  providerName: string;
  keyId: string;
  publicKeyPem: string;
  actions: readonly string[];
  notBefore: string;
  notAfter: string;
  revokedAt?: string;
}

export interface TrustedReceiptExpectation {
  providerName: string;
  executionId: string;
  idempotencyKey: string;
  action: string;
  now?: Date;
  maxClockSkewMs?: number;
}

export type TrustedReceiptVerification =
  | { verified: true; providerName: string; keyId: string; receiptId: string; outcome: TrustedReceiptOutcome; externalReference: string | null; issuedAt: string; expiresAt: string }
  | { verified: false; reason: 'unknown_key'|'revoked_key'|'key_not_yet_valid'|'key_expired'|'provider_mismatch'|'action_not_allowed'|'receipt_binding_mismatch'|'invalid_time_window'|'expired_receipt'|'future_receipt'|'invalid_signature'|'invalid_receipt' };

const ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,199}$/;
const HEX_SIGNATURE = /^[a-f0-9]{128}$/i;
const OUTCOMES = new Set<TrustedReceiptOutcome>(['accepted','rejected','settled','not_found']);

function canonicalReceipt(receipt: SignedProviderReceipt): string {
  // Explicit field order avoids JSON property-order ambiguity in signatures.
  return JSON.stringify({
    schemaVersion: receipt.schemaVersion,
    providerName: receipt.providerName,
    keyId: receipt.keyId,
    receiptId: receipt.receiptId,
    executionId: receipt.executionId,
    idempotencyKey: receipt.idempotencyKey,
    action: receipt.action,
    outcome: receipt.outcome,
    externalReference: receipt.externalReference,
    issuedAt: receipt.issuedAt,
    expiresAt: receipt.expiresAt,
  });
}

function validIso(value: string): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return NaN;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === new Date(value).toISOString()
    ? timestamp : NaN;
}

export class TrustedProviderReceiptKeyRegistry {
  private readonly keys = new Map<string, { metadata: TrustedProviderReceiptKey; key: KeyObject; revokedAt?: string }>();
  private readonly fingerprints = new Set<string>();

  register(input: TrustedProviderReceiptKey): void {
    if (!input || !ID.test(input.providerName) || !ID.test(input.keyId) ||
        typeof input.publicKeyPem !== 'string' || input.publicKeyPem.length > 16_384 ||
        !Array.isArray(input.actions) || input.actions.length === 0 ||
        input.actions.some(action => typeof action !== 'string' || !ID.test(action)) ||
        new Set(input.actions).size !== input.actions.length) {
      throw new Error('Trusted receipt key metadata is invalid.');
    }
    const notBefore = validIso(input.notBefore);
    const notAfter = validIso(input.notAfter);
    const revokedAt = input.revokedAt === undefined ? undefined : validIso(input.revokedAt);
    if (!Number.isFinite(notBefore) || !Number.isFinite(notAfter) || notAfter <= notBefore ||
        (input.revokedAt !== undefined && !Number.isFinite(revokedAt))) {
      throw new Error('Trusted receipt key validity timestamps are invalid.');
    }
    const key = createPublicKey(input.publicKeyPem);
    if (key.asymmetricKeyType !== 'ed25519') {
      throw new Error('Trusted provider receipt keys must use Ed25519.');
    }
    const canonicalPem=key.export({type:'spki',format:'pem'}).toString();
    const fingerprint=createHash('sha256').update(canonicalPem,'utf8').digest('hex');
    const id = input.providerName + ':' + input.keyId;
    if (this.keys.has(id)) throw new Error('Trusted provider receipt key already exists.');
    if (this.fingerprints.has(fingerprint)) {
      throw new Error('Trusted public key material already exists under another trust identity; rotate with a newly generated key.');
    }
    this.keys.set(id, {
      metadata: Object.freeze({ ...input, publicKeyPem:canonicalPem, actions: Object.freeze([...input.actions]) }),
      key,
      revokedAt: input.revokedAt,
    });
    this.fingerprints.add(fingerprint);
  }

  /** Revoke one trust root immediately; revocation is irreversible within this registry instance. */
  revoke(providerName: string, keyId: string, revokedAt: string): void {
    const entry = this.keys.get(providerName + ':' + keyId);
    const timestamp = validIso(revokedAt);
    if (!entry || !Number.isFinite(timestamp) ||
        new Date(timestamp).toISOString() !== revokedAt ||
        timestamp > Date.now() + 30_000) {
      throw new Error('Trusted receipt key or revocation timestamp is invalid or future-dated.');
    }
    if (entry.revokedAt) {
      throw new Error('Trusted receipt key is already revoked; revocation is irreversible.');
    }
    entry.revokedAt = new Date(timestamp).toISOString();
  }

  /** Add a new key ID for rotation. Revoked old keys are not accepted for new verification attempts. */
  rotate(input: TrustedProviderReceiptKey): void {
    this.register(input);
  }

  verify(receipt: SignedProviderReceipt, signatureHex: string, expected: TrustedReceiptExpectation): TrustedReceiptVerification {
    if (!receipt || receipt.schemaVersion !== 1 ||
        !ID.test(receipt.providerName) || !ID.test(receipt.keyId) ||
        !ID.test(receipt.receiptId) || !ID.test(receipt.executionId) ||
        !ID.test(receipt.idempotencyKey) || !ID.test(receipt.action) ||
        !OUTCOMES.has(receipt.outcome) ||
        !(receipt.externalReference === null || (typeof receipt.externalReference === 'string' && receipt.externalReference.length <= 1024)) ||
        !expected || !ID.test(expected.providerName) || !ID.test(expected.executionId) ||
        !ID.test(expected.idempotencyKey) || !ID.test(expected.action) ||
        !HEX_SIGNATURE.test(signatureHex)) return { verified: false, reason: 'invalid_receipt' };

    const entry = this.keys.get(receipt.providerName + ':' + receipt.keyId);
    if (!entry) return { verified: false, reason: 'unknown_key' };
    const now = (expected.now ?? new Date()).getTime();
    const skew = expected.maxClockSkewMs ?? 300_000;
    if (!Number.isFinite(now) || !Number.isInteger(skew) || skew < 0 || skew > 300_000) {
      return { verified: false, reason: 'invalid_time_window' };
    }
    const keyStart = validIso(entry.metadata.notBefore);
    const keyEnd = validIso(entry.metadata.notAfter);
    const revokedAt = entry.revokedAt === undefined ? Infinity : validIso(entry.revokedAt);
    if (Number.isFinite(revokedAt) && (now >= revokedAt || validIso(receipt.issuedAt) >= revokedAt)) return { verified: false, reason: 'revoked_key' };
    if (now < keyStart) return { verified: false, reason: 'key_not_yet_valid' };
    if (now > keyEnd) return { verified: false, reason: 'key_expired' };
    if (receipt.providerName !== expected.providerName) return { verified: false, reason: 'provider_mismatch' };
    if (!entry.metadata.actions.includes(receipt.action)) return { verified: false, reason: 'action_not_allowed' };
    if (receipt.executionId !== expected.executionId ||
        receipt.idempotencyKey !== expected.idempotencyKey ||
        receipt.action !== expected.action) return { verified: false, reason: 'receipt_binding_mismatch' };

    const issuedAt = validIso(receipt.issuedAt);
    const expiresAt = validIso(receipt.expiresAt);
    if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) ||
        expiresAt <= issuedAt || expiresAt - issuedAt > 15 * 60_000) {
      return { verified: false, reason: 'invalid_time_window' };
    }
    if (issuedAt < keyStart) return { verified: false, reason: 'key_not_yet_valid' };
    if (issuedAt > keyEnd) return { verified: false, reason: 'key_expired' };
    if (issuedAt > now + skew) return { verified: false, reason: 'future_receipt' };
    if (expiresAt <= now) return { verified: false, reason: 'expired_receipt' };

    let valid = false;
    try {
      valid = verifySignature(null, Buffer.from(canonicalReceipt(receipt), 'utf8'), entry.key, Buffer.from(signatureHex, 'hex'));
    } catch {
      valid = false;
    }
    if (!valid) return { verified: false, reason: 'invalid_signature' };
    return {
      verified: true,
      providerName: receipt.providerName,
      keyId: receipt.keyId,
      receiptId: receipt.receiptId,
      outcome: receipt.outcome,
      externalReference: receipt.externalReference,
      issuedAt: receipt.issuedAt,
      expiresAt: receipt.expiresAt,
    };
  }
}

/** Canonical signed bytes for trusted provider adapters; never accepts a private key here. */
export function serializeTrustedProviderReceipt(receipt: SignedProviderReceipt): string {
  return canonicalReceipt(receipt);
}

/** Empty by default. Trust roots must be provisioned deliberately by reviewed composition code. */
export function createTrustedProviderReceiptKeyRegistry(): TrustedProviderReceiptKeyRegistry {
  return new TrustedProviderReceiptKeyRegistry();
}
