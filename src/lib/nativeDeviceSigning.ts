import type {
  DeviceApprovalChallenge,
  DeviceApprovalProof,
  DeviceSigningPublicKey,
} from './deviceApprovalSigningProof.ts';

type NativeBridgeReply = {
  requestId?: string;
  ok?: boolean;
  error?: string;
  publicKey?: DeviceSigningPublicKey;
  proof?: DeviceApprovalProof | { challengeId: string; signature: string };
  proofHeader?: string;
  body?: string;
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
  timeoutMs: number = 15_000,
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

/** Creates the device identity on first explicit enrollment request, then returns its public JWK. */
export async function getNativeDeviceSigningPublicKey(): Promise<DeviceSigningPublicKey> {
  const reply = await requestNative<NativeBridgeReply>('getDeviceSigningPublicKey');
  if (!reply.publicKey) throw new Error('Android Keystore did not return a public signing key.');
  return reply.publicKey;
}

export type OwnerFirstDeviceRecoveryChallenge = {
  challengeId: string;
  credentialId: string;
  ownerUid: string;
  userId: number;
  requestId: string;
  deviceId: string;
  signingKeyThumbprint: string;
  exchangeKeyThumbprint: string;
  nonce: string;
  purpose: 'owner-first-device-bootstrap-v1';
  expiresAt: string;
};

export type OwnerFirstDeviceRecoveryProof = {
  challengeId: string;
  signature: string;
};

/**
 * Requests explicit native owner confirmation and signs only the first-device
 * recovery challenge. This operation is deliberately available while STOP is
 * engaged and grants no execution capability.
 */
export async function signNativeOwnerFirstDeviceRecoveryChallenge(
  challenge: OwnerFirstDeviceRecoveryChallenge,
): Promise<OwnerFirstDeviceRecoveryProof> {
  const reply = await requestNative<NativeBridgeReply>(
    'signOwnerFirstDeviceRecoveryChallenge', { challenge }, 120_000,
  );
  const proof = reply.proof as OwnerFirstDeviceRecoveryProof | undefined;
  if (!proof || proof.challengeId !== challenge.challengeId ||
      typeof proof.signature !== 'string' ||
      !/^[A-Za-z0-9_-]{86}$/.test(proof.signature)) {
    throw new Error('Android Keystore did not return a valid owner recovery proof.');
  }
  return proof;
}

/** Signs a server-issued, owner/device/target-bound challenge inside Android Keystore. */
export async function signNativeDeviceApprovalChallenge(
  challenge: DeviceApprovalChallenge,
): Promise<DeviceApprovalProof> {
  const reply = await requestNative<NativeBridgeReply>('signDeviceApprovalChallenge', { challenge });
  if (!reply.proof) throw new Error('Android Keystore did not return an approval proof.');
  return reply.proof;
}

/** Deletes the local private signing key; call only as part of an explicit owner recovery/revocation flow. */
export async function deleteNativeDeviceSigningKey(): Promise<void> {
  await requestNative<NativeBridgeReply>('deleteDeviceSigningKey');
}


/**
 * Requests a native Keystore signature for the single read-only session-check
 * endpoint. The Android host fixes the HTTP method, path, and empty-body hash.
 */
export async function signNativeDeviceSessionCheck(
  ownerUid: string,
  deviceId: string,
): Promise<string> {
  if (!ownerUid.trim() || !/^[A-Za-z0-9_-]{16,128}$/.test(deviceId)) {
    throw new Error('Owner or registered device identity is invalid.');
  }
  const reply = await requestNative<NativeBridgeReply>('signDeviceSessionCheck', {
    ownerUid,
    deviceId,
  });
  if (typeof reply.proofHeader !== 'string' ||
      !/^[A-Za-z0-9_-]{2,5500}$/.test(reply.proofHeader)) {
    throw new Error('Android Keystore did not return a valid device proof header.');
  }
  return reply.proofHeader;
}


/**
 * Native-only fixed body probe: returns the exact JSON string that Android
 * hashed and signed, plus its device-proof header.
 */
export async function signNativeDeviceRequestBodyCheck(
  ownerUid: string,
  deviceId: string,
): Promise<{ body: string; proofHeader: string }> {
  if (!ownerUid.trim() || !/^[A-Za-z0-9_-]{16,128}$/.test(deviceId)) {
    throw new Error('Owner or registered device identity is invalid.');
  }
  const reply = await requestNative<NativeBridgeReply>('signDeviceRequestBodyCheck', {
    ownerUid, deviceId,
  });
  if (reply.body !== '{"probe":"device-proof-body-v1"}' ||
      typeof reply.proofHeader !== 'string' ||
      !/^[A-Za-z0-9_-]{2,5500}$/.test(reply.proofHeader)) {
    throw new Error('Android Keystore did not return the expected signed request body.');
  }
  return { body: reply.body, proofHeader: reply.proofHeader };
}


/** Requests native owner confirmation and a Keystore proof for one target registration. */
export async function signNativeDeviceRevocation(
  ownerUid: string,
  deviceId: string,
  registrationId: string,
): Promise<string> {
  if (!ownerUid.trim() || !/^[A-Za-z0-9_-]{16,128}$/.test(deviceId) ||
      !/^[0-9a-f-]{36}$/i.test(registrationId)) {
    throw new Error('Owner or device registration identity is invalid.');
  }
  const reply = await requestNative<NativeBridgeReply>('signDeviceRevocation', {
    ownerUid, deviceId, registrationId,
  });
  if (typeof reply.proofHeader !== 'string' ||
      !/^[A-Za-z0-9_-]{2,5500}$/.test(reply.proofHeader)) {
    throw new Error('Android Keystore did not return a valid revocation proof header.');
  }
  return reply.proofHeader;
}


/**
 * Requests native owner confirmation and signs exactly one approval decision
 * route/body. The native host fixes the HTTP method and path and creates the
 * body; callers cannot ask it to sign an arbitrary URL or payload.
 */
export async function signNativeApprovalDecisionRequest(
  ownerUid: string,
  deviceId: string,
  approvalId: string,
  decision: 'approved' | 'rejected',
): Promise<{ body: string; proofHeader: string }> {
  if (!ownerUid.trim() || ownerUid.length > 160 ||
      !/^[A-Za-z0-9_-]{16,128}$/.test(deviceId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(approvalId) ||
      (decision !== 'approved' && decision !== 'rejected')) {
    throw new Error('Owner, device or approval decision identity is invalid.');
  }
  const reply = await requestNative<NativeBridgeReply>('signApprovalDecisionRequest', {
    ownerUid, deviceId, approvalId, decision,
  }, 120_000);
  const expectedBody = JSON.stringify({ decision });
  if (reply.body !== expectedBody || typeof reply.proofHeader !== 'string' ||
      !/^[A-Za-z0-9_-]{2,5500}$/.test(reply.proofHeader)) {
    throw new Error('Android Keystore did not return the expected signed approval request.');
  }
  return { body: reply.body, proofHeader: reply.proofHeader };
}
