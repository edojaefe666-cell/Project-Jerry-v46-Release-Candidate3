import { ApiError, apiFetch, apiJson } from './apiClient.ts';
import { returnNullOnNotFound } from './ownerMemoryRecoveryResult.ts';
import { digestDeviceHttpBody, type DeviceHttpRequestChallenge } from './deviceHttpRequestProof.ts';
import { getOrCreateJerryDeviceId } from './deviceIdentity.ts';
import {
  signNativeDeviceMemoryRequestChallenge,
  unwrapNativeDeviceMemoryKeyEnvelope,
  createNativeInitialDeviceMemoryKey,
  wrapNativeMemoryKeyForApprovedDevice,
  isNativeDeviceMemoryKeyInstalled,
} from './nativeDeviceSigning.ts';
import type { DevicePublicKey } from './memoryKeyEnvelope.ts';
import type { EncryptedMemoryRecord } from './encryptedMemoryRecord.ts';
import type { DeviceKeyEnvelope } from './memoryKeyEnvelope.ts';
import type { OwnerMemoryRecoveryEnvelope } from './nativeDeviceSigning.ts';

/** Checks key presence without exporting key material from Android Keystore. */
export async function isAndroidMemoryKeyInstalled(
  ownerUid: string,
  keyVersion: number,
): Promise<boolean> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 160 ||
      !Number.isSafeInteger(keyVersion) || keyVersion < 1) {
    throw new Error('Memory-key owner or version is invalid.');
  }
  return isNativeDeviceMemoryKeyInstalled(ownerUid, getOrCreateJerryDeviceId(), keyVersion);
}

export const CURRENT_MEMORY_KEY_VERSION = 1; // Only app-supported memory-key version until a tested rotation contract exists.

export interface StoredEncryptedMemoryRecord extends EncryptedMemoryRecord {
  createdAt: string;
  updatedAt: string;
}

async function signedEncryptedMemoryRequest<T>(
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
): Promise<T> {
  const bodyText = body === undefined ? '' : JSON.stringify(body);
  const bodyBytes = new TextEncoder().encode(bodyText);
  const bodySha256 = await digestDeviceHttpBody(bodyBytes);
  const challengeResponse = await apiJson<{ challenge: DeviceHttpRequestChallenge }>(
    '/api/memory/encrypted/challenge',
    {
      method: 'POST',
      body: JSON.stringify({
        deviceId: getOrCreateJerryDeviceId(),
        method,
        path,
        bodySha256,
      }),
    },
  );
  if (!challengeResponse.challenge) throw new Error('Jerry backend did not issue a device request challenge.');
  const proof = await signNativeDeviceMemoryRequestChallenge(challengeResponse.challenge);
  const headers = new Headers({
    'X-Jerry-Challenge-Id': proof.challengeId,
    'X-Jerry-Device-Signature': proof.signature,
  });
  const response = await apiFetch(path, {
    method,
    ...(body === undefined ? {} : { body: bodyText }),
    headers,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof payload?.error === 'string'
      ? payload.error
      : `Encrypted memory request failed (${response.status}).`;
    throw new Error(message);
  }
  return payload as T;
}

/** Fetches opaque ciphertext envelopes; decryption and search stay on-device. */
/** Revokes another active owner device through a one-use native-signed command. */
export async function revokeTrustedJerryDevice(registrationId: string): Promise<void> {
  if (typeof registrationId !== 'string' || !/^[A-Za-z0-9_-]{16,128}$/.test(registrationId)) {
    throw new Error('Jerry device registration ID is invalid.');
  }
  const result = await signedEncryptedMemoryRequest<{
    revoked: boolean;
    recordsPreserved: boolean;
    auditEvent: string;
  }>('POST', `/api/devices/${registrationId}/revoke`, {});
  if (result.revoked !== true || result.recordsPreserved !== true ||
      result.auditEvent !== 'device.registration.revoked') {
    throw new Error('Jerry did not confirm an audited device revocation.');
  }
}

export async function listEncryptedMemoryRecords(): Promise<StoredEncryptedMemoryRecord[]> {
  const result = await signedEncryptedMemoryRequest<{ records: StoredEncryptedMemoryRecord[] }>(
    'GET', '/api/memory/encrypted',
  );
  return result.records;
}

/** Creates a ciphertext envelope. Android displays an owner confirmation before signing. */
export async function createEncryptedMemoryRecord(
  record: EncryptedMemoryRecord,
): Promise<StoredEncryptedMemoryRecord> {
  const result = await signedEncryptedMemoryRequest<{ record: StoredEncryptedMemoryRecord }>(
    'POST', '/api/memory/encrypted', record,
  );
  return result.record;
}

/** Reads one opaque ciphertext envelope from the owner-scoped store. */
export async function getEncryptedMemoryRecord(recordId: string): Promise<StoredEncryptedMemoryRecord> {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(recordId)) throw new Error('Encrypted memory record ID is invalid.');
  const result = await signedEncryptedMemoryRequest<{ record: StoredEncryptedMemoryRecord }>(
    'GET', `/api/memory/encrypted/${recordId}`,
  );
  return result.record;
}

/** Compare-and-swap update. Android displays an owner confirmation before signing. */
export async function updateEncryptedMemoryRecord(
  record: EncryptedMemoryRecord,
  expectedRevision: number,
): Promise<StoredEncryptedMemoryRecord> {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
    throw new Error('Expected encrypted memory revision is invalid.');
  }
  const result = await signedEncryptedMemoryRequest<{ record: StoredEncryptedMemoryRecord }>(
    'PUT',
    `/api/memory/encrypted/${record.recordId}`,
    { record, expectedRevision },
  );
  return result.record;
}

/**
 * Retrieves the envelope addressed to this already-approved device and installs
 * the unwrapped data key inside Android's native protected storage.
 */
export async function fetchAndInstallDeviceMemoryKeyEnvelope(
  ownerUid: string,
  keyVersion: number,
): Promise<void> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 160 ||
      !Number.isSafeInteger(keyVersion) || keyVersion < 1) {
    throw new Error('Memory key owner or version is invalid.');
  }
  const deviceId = getOrCreateJerryDeviceId();
  const result = await signedEncryptedMemoryRequest<{
    envelope: {
      version: 1;
      algorithm: DeviceKeyEnvelope['algorithm'];
      context: DeviceKeyEnvelope['context'];
      ephemeralPublicKey: DeviceKeyEnvelope['ephemeralPublicKey'];
      salt: string;
      iv: string;
      ciphertext: string;
    };
  }>('GET', `/api/memory/key-envelopes/${keyVersion}`);
  const envelope = result.envelope;
  if (!envelope || envelope.version !== 1 ||
      envelope.algorithm !== 'ECDH-P256-HKDF-SHA256-AES-256-GCM' ||
      envelope.context.ownerUid !== ownerUid ||
      envelope.context.deviceId !== deviceId ||
      envelope.context.keyVersion !== keyVersion) {
    throw new Error('Jerry returned a memory-key envelope for a different owner, device, or version.');
  }
  await unwrapNativeDeviceMemoryKeyEnvelope(envelope, {
    ownerUid,
    deviceId,
    keyVersion,
  });
}

/** Initializes a local memory key after an explicit native owner confirmation. */
export async function initializeAndroidMemoryKey(
  ownerUid: string,
  keyVersion = CURRENT_MEMORY_KEY_VERSION,
): Promise<void> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 160 ||
      !Number.isSafeInteger(keyVersion) || keyVersion < 1) {
    throw new Error('Memory-key owner or version is invalid.');
  }
  await createNativeInitialDeviceMemoryKey(ownerUid, getOrCreateJerryDeviceId(), keyVersion);
}

/**
 * Creates and uploads an envelope for a target device. Android confirms the
 * recipient before wrapping; the authenticated server independently verifies
 * that both sender and recipient registrations are active and owner-approved.
 */
export async function shareAndroidMemoryKeyWithApprovedDevice(
  ownerUid: string,
  recipientDeviceId: string,
  recipientPublicKey: DevicePublicKey,
  keyVersion = CURRENT_MEMORY_KEY_VERSION,
): Promise<void> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 160 ||
      !Number.isSafeInteger(keyVersion) || keyVersion < 1 ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(recipientDeviceId)) {
    throw new Error('Memory-key recipient or context is invalid.');
  }
  const senderDeviceId = getOrCreateJerryDeviceId();
  const envelope = await wrapNativeMemoryKeyForApprovedDevice(
    ownerUid, senderDeviceId, recipientDeviceId, keyVersion, recipientPublicKey,
  );
  await signedEncryptedMemoryRequest<{ stored: boolean }>(
    'POST',
    '/api/memory/key-envelopes',
    { recipientDeviceId, envelope },
  );
}


export interface StoredOwnerMemoryRecoveryEnvelope extends OwnerMemoryRecoveryEnvelope {
  id: string;
  createdAt: string;
}

function validateOwnerRecoveryEnvelope(
  envelope: OwnerMemoryRecoveryEnvelope,
  ownerUid: string,
  keyVersion: number,
): void {
  if (!envelope || typeof envelope !== 'object' ||
      Object.keys(envelope).sort().join(',') !== 'algorithm,ciphertext,context,iv,salt,version' ||
      envelope.version !== 1 || envelope.algorithm !== 'HKDF-SHA256-AES-256-GCM' ||
      !envelope.context || Object.keys(envelope.context).sort().join(',') !== 'keyVersion,ownerUid' ||
      envelope.context.ownerUid !== ownerUid || envelope.context.keyVersion !== keyVersion ||
      !/^[A-Za-z0-9_-]{43}$/.test(envelope.salt) ||
      !/^[A-Za-z0-9_-]{16}$/.test(envelope.iv) ||
      !/^[A-Za-z0-9_-]{64}$/.test(envelope.ciphertext)) {
    throw new Error('Owner memory recovery envelope is invalid.');
  }
}

/** Stores ciphertext only; the recovery secret is deliberately not an argument. */
export async function storeOwnerMemoryRecoveryEnvelope(
  envelope: OwnerMemoryRecoveryEnvelope,
  ownerUid: string,
  keyVersion: number,
): Promise<StoredOwnerMemoryRecoveryEnvelope> {
  validateOwnerRecoveryEnvelope(envelope, ownerUid, keyVersion);
  const result = await apiJson<{ envelope: StoredOwnerMemoryRecoveryEnvelope }>(
    '/api/memory/recovery-envelope',
    { method: 'POST', body: JSON.stringify({ envelope }), cache: 'no-store' },
  );
  const stored = result.envelope;
  if (!stored || typeof stored.id !== 'string' || !stored.id ||
      typeof stored.createdAt !== 'string' || !Number.isFinite(Date.parse(stored.createdAt))) {
    throw new Error('Jerry did not return a valid stored recovery envelope.');
  }
  validateOwnerRecoveryEnvelope({
    version: stored.version, algorithm: stored.algorithm, context: stored.context,
    salt: stored.salt, iv: stored.iv, ciphertext: stored.ciphertext,
  }, ownerUid, keyVersion);
  return stored;
}

/** Returns null only for a genuine HTTP 404; outages and auth failures propagate. */
export async function getOwnerMemoryRecoveryEnvelope(
  ownerUid: string,
  keyVersion: number,
): Promise<StoredOwnerMemoryRecoveryEnvelope | null> {
  if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 160 ||
      !Number.isSafeInteger(keyVersion) || keyVersion < 1 || keyVersion > 999_999_999) {
    throw new Error('Owner memory recovery context is invalid.');
  }
  const result = await returnNullOnNotFound(
    () => apiJson<{ envelope: StoredOwnerMemoryRecoveryEnvelope }>(
      `/api/memory/recovery-envelope/${keyVersion}`,
      { method: 'GET', cache: 'no-store' },
    ),
    (error) => error instanceof ApiError && error.status === 404,
  );
  if (result === null) return null;
  const stored = result.envelope;
  if (!stored || typeof stored.id !== 'string' || !stored.id ||
      typeof stored.createdAt !== 'string' || !Number.isFinite(Date.parse(stored.createdAt))) {
    throw new Error('Jerry returned an invalid stored recovery envelope.');
  }
  validateOwnerRecoveryEnvelope({
    version: stored.version, algorithm: stored.algorithm, context: stored.context,
    salt: stored.salt, iv: stored.iv, ciphertext: stored.ciphertext,
  }, ownerUid, keyVersion);
  return stored;
}
