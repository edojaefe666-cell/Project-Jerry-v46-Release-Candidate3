import { randomBytes, randomUUID, webcrypto } from 'node:crypto';
import { createHash } from 'node:crypto';
import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';
import {
  assertValidDeviceRegistrationInput,
  type DeviceRegistrationInput,
} from './deviceRegistrationStore.ts';
import {
  verifyOwnerFirstDeviceRecoveryCredential,
  type RecoveryCredentialVerifier,
} from '../lib/ownerFirstDeviceRecoveryCredential.ts';

const PURPOSE = 'owner-first-device-bootstrap-v1';
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

type PublicEcKey = {
  kty: 'EC'; crv: 'P-256'; x: string; y: string;
  ext?: boolean; key_ops?: string[];
};

type ChallengeRow = {
  id: string;
  credential_id: string;
  user_id: number;
  request_id: string;
  device_id: string;
  device_name: string;
  platform: string;
  exchange_public_key: PublicEcKey;
  signing_public_key: PublicEcKey;
  signing_key_thumbprint: string;
  nonce: string;
  purpose: string;
  expires_at: Date;
  consumed_at: Date | null;
};

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function canonicalChallenge(row: Pick<ChallengeRow,
  'id' | 'credential_id' | 'user_id' | 'request_id' | 'device_id' |
  'signing_key_thumbprint' | 'exchange_public_key' | 'nonce' | 'purpose' | 'expires_at'>, ownerUid: string): Uint8Array {
  return Buffer.from([
    'jerry-owner-first-device-recovery-v1',
    ownerUid,
    String(row.user_id),
    row.credential_id,
    row.id,
    row.request_id,
    row.device_id,
    row.signing_key_thumbprint,
    exchangeKeyThumbprint(row.exchange_public_key),
    row.nonce,
    row.purpose,
    new Date(row.expires_at).toISOString(),
  ].join('\n'), 'utf8');
}

async function thumbprint(key: PublicEcKey): Promise<string> {
  const canonical = JSON.stringify({ crv: 'P-256', kty: 'EC', x: key.x, y: key.y });
  return createHash('sha256').update(canonical).digest('base64url');
}

/** Stable SHA-256 thumbprint for the immutable exchange public key in a challenge. */
function exchangeKeyThumbprint(key: PublicEcKey): string {
  const canonical = JSON.stringify({ crv: 'P-256', kty: 'EC', x: key.x, y: key.y });
  return createHash('sha256').update(canonical).digest('base64url');
}

async function verifyChallengeSignature(row: ChallengeRow, ownerUid: string, signature: string): Promise<boolean> {
  try {
    if (!/^[A-Za-z0-9_-]{86}$/.test(signature)) return false;
    const signatureBytes = Buffer.from(signature, 'base64url');
    if (signatureBytes.length !== 64 || signatureBytes.toString('base64url') !== signature) return false;
    const key = await webcrypto.subtle.importKey(
      'jwk', row.signing_public_key as JsonWebKey,
      { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'],
    );
    return await webcrypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      signatureBytes,
      canonicalChallenge(row, ownerUid),
    );
  } catch {
    return false;
  }
}

async function assertBootstrapInvariant(client: import('pg').PoolClient, userId: number): Promise<void> {
  const stop = await client.query(
    'SELECT stopped, epoch FROM jerry_execution_control WHERE id = 1 FOR SHARE',
  );
  if (stop.rowCount !== 1 || stop.rows[0].stopped !== true) {
    throw new Error('Owner first-device recovery is unavailable.');
  }
  const existing = await client.query(
    'SELECT id FROM device_registrations WHERE user_id = $1 LIMIT 1',
    [userId],
  );
  if (existing.rowCount !== 0) throw new Error('Owner first-device recovery is unavailable.');
}

/**
 * Issues a short-lived challenge after verifying the offline recovery code.
 * Does not consume the credential and does not create/activate a device.
 */
export async function issueOwnerFirstDeviceRecoveryChallenge(
  uid: string,
  email: string,
  recoveryCode: string,
  requestId: string,
  device: DeviceRegistrationInput,
): Promise<{ challengeId: string; nonce: string; expiresAt: string; purpose: string; signingKeyThumbprint: string; challenge: { challengeId: string; credentialId: string; ownerUid: string; userId: number; requestId: string; deviceId: string; signingKeyThumbprint: string; exchangeKeyThumbprint: string; nonce: string; purpose: 'owner-first-device-bootstrap-v1'; expiresAt: string } }> {
  if (!uid || !isUuid(requestId)) throw new Error('Owner recovery request is invalid.');
  assertValidDeviceRegistrationInput(device);
  const signingKey = device.signingPublicKey as PublicEcKey;
  const keyThumbprint = await thumbprint(signingKey);
  const user = await getOrCreateUser(uid, email);
  const pool = createPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`owner-first-device-recovery:${user.id}`]);
    await assertBootstrapInvariant(client, user.id);
    const credentials = await client.query(
      `SELECT id, algorithm, salt_base64url, verifier_base64url, expires_at
       FROM jerry_owner_recovery_credentials
       WHERE user_id = $1 AND consumed_at IS NULL AND revoked_at IS NULL
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [user.id],
    );
    const credential = credentials.rows[0];
    const verifier: RecoveryCredentialVerifier | null = credential && credential.algorithm === 'sha256-v1'
      ? { algorithm: 'sha256', version: 1, salt: credential.salt_base64url, verifier: credential.verifier_base64url }
      : null;
    if (!credential || new Date(credential.expires_at).getTime() <= Date.now() ||
        !verifier || !verifyOwnerFirstDeviceRecoveryCredential(recoveryCode, verifier)) {
      throw new Error('Owner first-device recovery is unavailable.');
    }
    const challengeId = randomUUID();
    const nonce = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + CHALLENGE_TTL_MS);
    await client.query(
      `INSERT INTO jerry_owner_recovery_challenges
       (id, credential_id, user_id, request_id, device_id, device_name, platform,
        exchange_public_key, signing_public_key, signing_key_thumbprint, nonce, purpose, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12,$13)`,
      [challengeId, credential.id, user.id, requestId, device.deviceId, device.deviceName.trim(),
       device.platform, JSON.stringify(device.exchangePublicKey), JSON.stringify(device.signingPublicKey),
       keyThumbprint, nonce, PURPOSE, expiresAt],
    );
    await client.query(
      `INSERT INTO jerry_owner_recovery_audit
       (user_id,event_type,credential_id,challenge_id,request_id,signing_key_thumbprint,outcome)
       VALUES ($1,'challenge_issued',$2,$3,$4,$5,'success')`,
      [user.id, credential.id, challengeId, requestId, keyThumbprint],
    );
    await client.query('COMMIT');
    const expiresAtIso = expiresAt.toISOString();
    return {
      challengeId, nonce, expiresAt: expiresAtIso, purpose: PURPOSE, signingKeyThumbprint: keyThumbprint,
      challenge: {
        challengeId, credentialId: credential.id, ownerUid: uid, userId: user.id,
        requestId, deviceId: device.deviceId, signingKeyThumbprint: keyThumbprint,
        exchangeKeyThumbprint: exchangeKeyThumbprint(device.exchangePublicKey),
        nonce, purpose: PURPOSE, expiresAt: expiresAtIso,
      },
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Verifies the device's P-256 proof and atomically consumes the challenge and
 * credential while activating exactly one first device. STOP is never written.
 */
export async function completeOwnerFirstDeviceRecovery(
  uid: string,
  email: string,
  challengeId: string,
  signature: string,
): Promise<{ registrationId: string; deviceId: string } | null> {
  if (!uid || !isUuid(challengeId)) return null;
  const user = await getOrCreateUser(uid, email);
  const pool = createPool();
  const lookup = await pool.query(
    `SELECT c.*, r.uid AS owner_uid, cr.expires_at AS credential_expires_at,
            cr.consumed_at AS credential_consumed_at, cr.revoked_at AS credential_revoked_at
     FROM jerry_owner_recovery_challenges c
     JOIN jerry_owner_recovery_credentials cr ON cr.id = c.credential_id
     JOIN users r ON r.id = c.user_id
     WHERE c.id = $1 AND c.user_id = $2 LIMIT 1`,
    [challengeId, user.id],
  );
  const candidate = lookup.rows[0] as (ChallengeRow & {
    owner_uid: string; credential_expires_at: Date;
    credential_consumed_at: Date | null; credential_revoked_at: Date | null;
  }) | undefined;
  if (!candidate || candidate.owner_uid !== uid || candidate.purpose !== PURPOSE ||
      candidate.consumed_at || new Date(candidate.expires_at).getTime() <= Date.now() ||
      candidate.credential_consumed_at || candidate.credential_revoked_at ||
      new Date(candidate.credential_expires_at).getTime() <= Date.now() ||
      !(await verifyChallengeSignature(candidate, uid, signature))) return null;

  const poolClient = await pool.connect();
  try {
    await poolClient.query('BEGIN');
    await poolClient.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`owner-first-device-recovery:${user.id}`]);
    await assertBootstrapInvariant(poolClient, user.id);
    const locked = await poolClient.query(
      `SELECT c.*, cr.expires_at AS credential_expires_at,
              cr.consumed_at AS credential_consumed_at, cr.revoked_at AS credential_revoked_at
       FROM jerry_owner_recovery_challenges c
       JOIN jerry_owner_recovery_credentials cr ON cr.id = c.credential_id
       WHERE c.id = $1 AND c.user_id = $2
       FOR UPDATE OF c, cr`,
      [challengeId, user.id],
    );
    const row = locked.rows[0] as typeof candidate | undefined;
    if (!row || row.purpose !== PURPOSE || row.consumed_at ||
        new Date(row.expires_at).getTime() <= Date.now() ||
        row.credential_consumed_at || row.credential_revoked_at ||
        new Date(row.credential_expires_at).getTime() <= Date.now() ||
        row.device_id !== candidate.device_id ||
        row.device_name !== candidate.device_name ||
        row.platform !== candidate.platform ||
        row.credential_id !== candidate.credential_id ||
        row.request_id !== candidate.request_id ||
        row.nonce !== candidate.nonce ||
        row.signing_key_thumbprint !== candidate.signing_key_thumbprint ||
        JSON.stringify(row.signing_public_key) !== JSON.stringify(candidate.signing_public_key) ||
        JSON.stringify(row.exchange_public_key) !== JSON.stringify(candidate.exchange_public_key) ||
        new Date(row.expires_at).toISOString() !== new Date(candidate.expires_at).toISOString()) {
      await poolClient.query('ROLLBACK');
      return null;
    }
    const registrationId = randomUUID();
    const consumedCredential = await poolClient.query(
      `UPDATE jerry_owner_recovery_credentials SET consumed_at = now()
       WHERE id = $1 AND user_id = $2 AND consumed_at IS NULL AND revoked_at IS NULL
         AND expires_at > now() RETURNING id`,
      [row.credential_id, user.id],
    );
    const consumedChallenge = await poolClient.query(
      `UPDATE jerry_owner_recovery_challenges SET consumed_at = now()
       WHERE id = $1 AND user_id = $2 AND consumed_at IS NULL AND expires_at > now()
       RETURNING id`,
      [challengeId, user.id],
    );
    if (consumedCredential.rowCount !== 1 || consumedChallenge.rowCount !== 1) {
      throw new Error('Owner first-device recovery is unavailable.');
    }
    await poolClient.query(
      `INSERT INTO device_registrations
       (id,user_id,device_id,device_name,platform,exchange_public_key,signing_public_key,status,approved_at)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,'active',now())`,
      [registrationId, user.id, row.device_id, row.device_name, row.platform,
       JSON.stringify(row.exchange_public_key), JSON.stringify(row.signing_public_key)],
    );
    await poolClient.query(
      `INSERT INTO jerry_owner_recovery_audit
       (user_id,event_type,credential_id,challenge_id,request_id,device_registration_id,
        signing_key_thumbprint,outcome)
       VALUES ($1,'bootstrap_succeeded',$2,$3,$4,$5,$6,'success')`,
      [user.id, row.credential_id, challengeId, row.request_id, registrationId, row.signing_key_thumbprint],
    );
    await poolClient.query('COMMIT');
    return { registrationId, deviceId: row.device_id };
  } catch (error) {
    await poolClient.query('ROLLBACK');
    throw error;
  } finally {
    poolClient.release();
  }
}
