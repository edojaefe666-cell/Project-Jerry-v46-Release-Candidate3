import type { DeviceKeyEnvelope, DevicePublicKey } from './memoryKeyEnvelope.ts';
import type { MemoryRecordContext, EncryptedMemoryRecord } from './encryptedMemoryRecord.ts';
import type {
  DeviceApprovalChallenge,
  DeviceApprovalProof,
  DeviceSigningPublicKey,
} from './deviceApprovalSigningProof.ts';

export interface NativeDeviceHttpChallenge {
  challengeId: string;
  nonce: string;
  ownerUid: string;
  deviceId: string;
  method: 'GET' | 'POST' | 'PUT';
  path: string;
  bodySha256: string;
  expiresAt: string;
}
export interface NativeDeviceHttpProof {
  challengeId: string;
  signature: string;
}
export interface OwnerMemoryRecoveryEnvelope {
  version: 1;
  algorithm: 'HKDF-SHA256-AES-256-GCM';
  context: { ownerUid: string; keyVersion: number };
  salt: string;
  iv: string;
  ciphertext: string;
}

type NativeBridgeReply = {
  requestId?: string;
  ok?: boolean;
  error?: string;
  publicKey?: DeviceSigningPublicKey;
  proof?: DeviceApprovalProof;
  installed?: boolean;
  iv?: string;
  ciphertext?: string;
  plaintextJson?: string;
  created?: boolean;
  envelope?: DeviceKeyEnvelope;
  recoveryKey?: string;
  recoveryEnvelope?: OwnerMemoryRecoveryEnvelope;
  permission?: string;
  granted?: boolean;
  required?: boolean;
  registered?: boolean;
  accepted?: boolean;
  rejected?: boolean;
  disconnected?: boolean;
};

type NativeBridge = {
  postMessage(message: string): void;
  onmessage: ((event: MessageEvent<string>) => void) | null;
};

declare global {
  interface Window {
    JerryNativeAuth?: NativeBridge;
  }
}

const pending = new Map<string, {
  resolve: (reply: NativeBridgeReply) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}>();

let listenerInstalled = false;

function bridge(): NativeBridge {
  if (typeof window === 'undefined' || !window.JerryNativeAuth) {
    throw new Error('Jerry Android Keystore bridge is unavailable on this device.');
  }
  const native = window.JerryNativeAuth;
  if (!listenerInstalled) {
    native.onmessage = (event) => {
      let reply: NativeBridgeReply;
      try {
        reply = JSON.parse(String(event.data)) as NativeBridgeReply;
      } catch {
        return;
      }
      const id = reply.requestId;
      if (!id) return;
      const waiter = pending.get(id);
      if (!waiter) return;
      clearTimeout(waiter.timeout);
      pending.delete(id);
      if (reply.ok !== true) waiter.reject(new Error(reply.error || 'Native device signing failed.'));
      else waiter.resolve(reply);
    };
    listenerInstalled = true;
  }
  return native;
}

function requestNative<T>(
  type: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 15_000,
): Promise<T> {
  const native = bridge();
  const requestId = crypto.randomUUID().replace(/-/g, '_');
  return new Promise<T>((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(requestId);
      reject(new Error('Android Keystore request timed out.'));
    }, timeoutMs);
    pending.set(requestId, {
      resolve: (reply) => resolve(reply as T),
      reject,
      timeout,
    });
    try {
      native.postMessage(JSON.stringify({ type, requestId, ...payload }));
    } catch (error) {
      clearTimeout(timeout);
      pending.delete(requestId);
      reject(error instanceof Error ? error : new Error('Unable to contact Android Keystore.'));
    }
  });
}

/** Requests notification permission only after an explicit owner action in Jerry's trusted UI. */
export async function requestNativeIncomingCallNotifications(): Promise<{ granted: boolean; required: boolean }> {
  const reply = await requestNative<NativeBridgeReply>('requestIncomingCallNotifications');
  if (typeof reply.granted !== 'boolean' || typeof reply.required !== 'boolean') {
    throw new Error('Android did not return a valid notification permission status.');
  }
  return { granted: reply.granted, required: reply.required };
}

/** Registers this native device with Twilio using a short-lived, backend-issued incoming-only token. */
export async function registerNativeIncomingVoice(accessToken: string): Promise<void> {
  if (typeof accessToken !== 'string' || accessToken.length < 100 || accessToken.length > 8192 ||
      !/^[A-Za-z0-9_.-]+$/.test(accessToken)) {
    throw new Error('The incoming voice token is invalid.');
  }
  const reply = await requestNative<NativeBridgeReply>('registerIncomingVoice', { accessToken }, 30_000);
  if (reply.registered !== true) {
    throw new Error('Android did not confirm incoming-call registration.');
  }
}

/** Accepts a specific pending invite after the authenticated backend permit has been consumed. */
export async function acceptNativeIncomingVoice(callSid: string): Promise<void> {
  if (!/^CA[0-9a-fA-F]{32}$/.test(callSid)) throw new Error('Incoming call ID is invalid.');
  const reply = await requestNative<NativeBridgeReply>('acceptIncomingVoice', { callSid }, 45_000);
  if (reply.accepted !== true) throw new Error('Android did not confirm call acceptance.');
}

/** Rejects a pending incoming invite only after the owner taps Reject. */
export async function rejectNativeIncomingVoice(callSid: string): Promise<void> {
  if (!/^CA[0-9a-fA-F]{32}$/.test(callSid)) throw new Error('Incoming call ID is invalid.');
  const reply = await requestNative<NativeBridgeReply>('rejectIncomingVoice', { callSid });
  if (reply.rejected !== true) throw new Error('Android did not confirm call rejection.');
}

/** Ends the current VoIP call after an explicit owner hang-up action. */
export async function disconnectNativeIncomingVoice(): Promise<void> {
  const reply = await requestNative<NativeBridgeReply>('disconnectIncomingVoice');
  if (reply.disconnected !== true) throw new Error('Android did not confirm call disconnection.');
}

/** Creates the device identity on first explicit enrollment request, then returns its public JWK. */
export async function getNativeDeviceSigningPublicKey(): Promise<DeviceSigningPublicKey> {
  const reply = await requestNative<NativeBridgeReply>('getDeviceSigningPublicKey');
  if (!reply.publicKey) throw new Error('Android Keystore did not return a public signing key.');
  return reply.publicKey;
}

/** Signs a server-issued, owner/device/target-bound challenge inside Android Keystore. */
export async function signNativeDeviceApprovalChallenge(
  challenge: DeviceApprovalChallenge,
): Promise<DeviceApprovalProof> {
  const reply = await requestNative<NativeBridgeReply>('signDeviceApprovalChallenge', { challenge });
  if (!reply.proof) throw new Error('Android Keystore did not return an approval proof.');
  return reply.proof;
}

/** Signs a one-time first-owner-device challenge only after a dedicated native trust confirmation dialog. */
export async function signNativeFirstDeviceBootstrapChallenge(
  challenge: DeviceApprovalChallenge,
): Promise<DeviceApprovalProof> {
  const reply = await requestNative<NativeBridgeReply>('signFirstDeviceBootstrapChallenge', { challenge });
  if (!reply.proof || typeof reply.proof !== 'object' ||
      (reply.proof as DeviceApprovalProof).challengeId !== challenge.challengeId ||
      typeof (reply.proof as DeviceApprovalProof).signature !== 'string') {
    throw new Error('Android did not return a valid first-device trust proof.');
  }
  return reply.proof as DeviceApprovalProof;
}

/** Deletes the local private signing key; call only as part of an explicit owner recovery/revocation flow. */
export async function deleteNativeDeviceSigningKey(): Promise<void> {
  await requestNative<NativeBridgeReply>('deleteDeviceSigningKey');
}
/** Signs one server-issued encrypted-memory request challenge in Android Keystore. */
export async function signNativeDeviceMemoryRequestChallenge(
  challenge: NativeDeviceHttpChallenge,
): Promise<NativeDeviceHttpProof> {
  const reply = await requestNative<NativeBridgeReply>('signDeviceMemoryRequestChallenge', { challenge });
  if (!reply.proof || typeof reply.proof !== 'object' ||
      typeof (reply.proof as NativeDeviceHttpProof).challengeId !== 'string' ||
      typeof (reply.proof as NativeDeviceHttpProof).signature !== 'string') {
    throw new Error('Android Keystore did not return a memory request proof.');
  }
  return reply.proof as NativeDeviceHttpProof;
}

/** Public P-256 ECDH identity used only to receive owner-authorized memory-key envelopes. */
export async function getNativeDeviceMemoryExchangePublicKey(): Promise<DeviceSigningPublicKey> {
  const reply = await requestNative<NativeBridgeReply>('getDeviceMemoryExchangePublicKey');
  if (!reply.publicKey || reply.publicKey.kty !== 'EC' || reply.publicKey.crv !== 'P-256' ||
      !/^[A-Za-z0-9_-]{43}$/.test(reply.publicKey.x) ||
      !/^[A-Za-z0-9_-]{43}$/.test(reply.publicKey.y) ||
      'd' in (reply.publicKey as unknown as Record<string, unknown>)) {
    throw new Error('Android Keystore did not return a valid public memory-exchange key.');
  }
  return reply.publicKey;
}

/** Deletes the local ECDH identity; existing device envelopes will no longer be decryptable. */
export async function deleteNativeDeviceMemoryExchangeKey(): Promise<void> {
  await requestNative<NativeBridgeReply>('deleteDeviceMemoryExchangeKey');
}

/**
 * Installs a server-delivered owner/device/key-version-bound envelope.
 * Android performs ECDH, HKDF and AES-GCM natively; raw data-key bytes never
 * cross the WebView bridge. The caller must obtain the envelope through the
 * authenticated owner/device key-envelope API first.
 */
export async function unwrapNativeDeviceMemoryKeyEnvelope(
  envelope: DeviceKeyEnvelope,
  expectedContext: { ownerUid: string; deviceId: string; keyVersion: number },
): Promise<void> {
  const reply = await requestNative<NativeBridgeReply>('unwrapDeviceMemoryKeyEnvelope', {
    envelope,
    ownerUid: expectedContext.ownerUid,
    deviceId: expectedContext.deviceId,
    keyVersion: expectedContext.keyVersion,
  });
  if (reply.installed !== true) {
    throw new Error('Android did not confirm protected memory-key installation.');
  }
}

/** Encrypts one serialized memory payload using the locally installed native data key. */
export async function encryptNativeMemoryRecordPayload(
  plaintextJson: string,
  context: MemoryRecordContext,
  deviceId: string,
): Promise<EncryptedMemoryRecord> {
  if (typeof plaintextJson !== 'string' || !plaintextJson.trim() ||
      new TextEncoder().encode(plaintextJson).byteLength > 24_000) {
    throw new Error('Memory record plaintext is invalid or too large.');
  }
  const reply = await requestNative<NativeBridgeReply>('encryptMemoryRecordPayload', {
    ownerUid: context.ownerUid,
    deviceId,
    keyVersion: context.keyVersion,
    recordId: context.recordId,
    revision: context.revision,
    plaintextJson,
  });
  if (!reply.iv || !reply.ciphertext) {
    throw new Error('Android did not return an encrypted memory record.');
  }
  return {
    schemaVersion: 1,
    recordId: context.recordId,
    keyVersion: context.keyVersion,
    revision: context.revision,
    iv: reply.iv,
    ciphertext: reply.ciphertext,
  };
}

/** Decrypts one authenticated memory record; the raw AES key never leaves native code. */
export async function decryptNativeMemoryRecordPayload(
  record: EncryptedMemoryRecord,
  context: MemoryRecordContext,
  deviceId: string,
): Promise<unknown> {
  const reply = await requestNative<NativeBridgeReply>('decryptMemoryRecordPayload', {
    ownerUid: context.ownerUid,
    deviceId,
    keyVersion: context.keyVersion,
    recordId: context.recordId,
    revision: context.revision,
    iv: record.iv,
    ciphertext: record.ciphertext,
  });
  if (typeof reply.plaintextJson !== 'string') {
    throw new Error('Android did not return decrypted memory content.');
  }
  return JSON.parse(reply.plaintextJson) as unknown;
}

/** Checks whether this exact owner/device/key-version context has a valid local key. */
export async function hasNativeInstalledDeviceMemoryKey(
  ownerUid: string,
  deviceId: string,
  keyVersion: number,
): Promise<boolean> {
  const reply = await requestNative<NativeBridgeReply>('hasInstalledDeviceMemoryKey', {
    ownerUid,
    deviceId,
    keyVersion,
  });
  if (typeof reply.installed !== 'boolean') {
    throw new Error('Android did not confirm local memory-key availability.');
  }
  return reply.installed;
}

/** Creates the first local memory data key after native owner confirmation. */
export async function createNativeInitialDeviceMemoryKey(
  ownerUid: string,
  deviceId: string,
  keyVersion: number,
): Promise<void> {
  const reply = await requestNative<NativeBridgeReply>('createInitialDeviceMemoryKey', {
    ownerUid,
    deviceId,
    keyVersion,
  });
  if (reply.created !== true && reply.created !== false) {
    throw new Error('Android did not confirm the initial memory-key setup.');
  }
}

/**
 * Creates an ECDH envelope for an approved recipient. Android asks the owner
 * to confirm the recipient and never returns the raw memory key.
 */
export async function wrapNativeMemoryKeyForApprovedDevice(
  ownerUid: string,
  senderDeviceId: string,
  recipientDeviceId: string,
  keyVersion: number,
  recipientPublicKey: DevicePublicKey,
): Promise<DeviceKeyEnvelope> {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(recipientDeviceId) ||
      recipientPublicKey?.kty !== 'EC' || recipientPublicKey.crv !== 'P-256' ||
      !/^[A-Za-z0-9_-]{43}$/.test(recipientPublicKey.x) ||
      !/^[A-Za-z0-9_-]{43}$/.test(recipientPublicKey.y) ||
      'd' in (recipientPublicKey as unknown as Record<string, unknown>)) {
    throw new Error('Approved recipient device key is invalid.');
  }
  const reply = await requestNative<NativeBridgeReply>('wrapMemoryKeyForApprovedDevice', {
    ownerUid,
    senderDeviceId,
    recipientDeviceId,
    keyVersion,
    recipientPublicKey,
  });
  if (!reply.envelope || reply.envelope.version !== 1 ||
      reply.envelope.context.ownerUid !== ownerUid ||
      reply.envelope.context.deviceId !== recipientDeviceId ||
      reply.envelope.context.keyVersion !== keyVersion) {
    throw new Error('Android did not return a correctly scoped memory-key envelope.');
  }
  return reply.envelope;
}

/**
 * Creates a random owner-held recovery secret and an encrypted memory-key
 * envelope. The recovery secret is returned for one-time owner display only;
 * callers must never upload, log, or persist it in Jerry/cloud storage.
 */
export async function createNativeOwnerMemoryRecoveryEnvelope(
  ownerUid: string,
  deviceId: string,
  keyVersion: number,
): Promise<{ recoveryKey: string; envelope: OwnerMemoryRecoveryEnvelope }> {
  const reply = await requestNative<NativeBridgeReply>('createOwnerMemoryRecoveryEnvelope', {
    ownerUid,
    deviceId,
    keyVersion,
  });
  const envelope = reply.recoveryEnvelope;
  if (typeof reply.recoveryKey !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(reply.recoveryKey) ||
      !envelope || envelope.version !== 1 ||
      envelope.algorithm !== 'HKDF-SHA256-AES-256-GCM' ||
      envelope.context.ownerUid !== ownerUid || envelope.context.keyVersion !== keyVersion ||
      !/^[A-Za-z0-9_-]{43}$/.test(envelope.salt) ||
      !/^[A-Za-z0-9_-]{16}$/.test(envelope.iv) ||
      !/^[A-Za-z0-9_-]{64}$/.test(envelope.ciphertext)) {
    throw new Error('Android did not return a valid owner-held memory recovery envelope.');
  }
  return { recoveryKey: reply.recoveryKey, envelope };
}

/** Restores the memory key locally from an owner-held recovery secret and encrypted envelope. */
export async function restoreNativeOwnerMemoryRecoveryEnvelope(
  envelope: OwnerMemoryRecoveryEnvelope,
  recoveryKey: string,
  ownerUid: string,
  deviceId: string,
  keyVersion: number,
): Promise<void> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(recoveryKey) ||
      envelope?.version !== 1 || envelope.algorithm !== 'HKDF-SHA256-AES-256-GCM' ||
      envelope.context?.ownerUid !== ownerUid || envelope.context?.keyVersion !== keyVersion) {
    throw new Error('Owner memory recovery information is invalid or belongs to another owner/version.');
  }
  const reply = await requestNative<NativeBridgeReply>('restoreOwnerMemoryRecoveryEnvelope', {
    recoveryEnvelope: envelope,
    recoveryKey,
    ownerUid,
    deviceId,
    keyVersion,
  });
  if (reply.installed !== true) {
    throw new Error('Android did not confirm protected owner memory-key recovery.');
  }
}
