import { and, desc, eq, gt, isNotNull, isNull } from 'drizzle-orm';
import { createHash, randomUUID } from 'node:crypto';
import { db } from './index.ts';
import {
  normalizeSeoPublishingScopes,
  validateSeoPublishingSiteIdentifier,
  validateSeoPublishingVaultReference,
} from '../lib/seoPublishingConnectionPolicy.ts';
import { getOrCreateUser } from './users.ts';
import {
  seoPublishingConnections,
  seoPublishingConnectionEvents,
  seoPublishingOAuthStates,
  seoPublishingTokenVaultRecords,
} from './schema.ts';
import {
  createSeoPublishingOAuthState,
  type SeoPublishingOAuthPlatform,
} from '../lib/seoPublishingOAuth.ts';

export interface StoredSeoPublishingConnection {
  id: string;
  platform: SeoPublishingOAuthPlatform;
  siteIdentifier: string;
  grantedScopes: string[];
  status: 'connected' | 'revoked';
  tokenExpiresAt: string | null;
  lastVerifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  revokedAt: string | null;
}

export async function issueSeoPublishingOAuthStateForUser(
  uid: string, email: string, platform: SeoPublishingOAuthPlatform, redirectUri: string,
): Promise<{ state: string; expiresAt: string }> {
  const user = await getOrCreateUser(uid, email);
  const issued = createSeoPublishingOAuthState(uid, platform, redirectUri);
  const stateHash = issued.record.stateHash;
  const expiresAt = new Date(issued.record.expiresAt);
  await db.transaction(async tx => {
    await tx.insert(seoPublishingOAuthStates).values({
      stateHash, userId: user.id, ownerUid: uid, platform,
      redirectUri, createdAt: new Date(issued.record.createdAt), expiresAt,
    });
    await tx.insert(seoPublishingConnectionEvents).values({
      id: randomUUID(), userId: user.id, platform, eventType: 'oauth_state_issued',
      details: { expiresAt: expiresAt.toISOString(), stateStoredAsHash: true },
    });
  });
  return { state: issued.state, expiresAt: expiresAt.toISOString() };
}

/**
 * Atomically consumes a state exactly once. This function is a validation
 * boundary only; it does not exchange a code or contact a provider.
 */
export async function consumeSeoPublishingOAuthStateForUser(
  uid: string, email: string, state: string, platform: SeoPublishingOAuthPlatform, redirectUri: string,
): Promise<boolean> {
  const user = await getOrCreateUser(uid, email);
  if (typeof state !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(state)) return false;
  const stateHash = createHash('sha256').update(state, 'utf8').digest('hex');
  const now = new Date();
  return db.transaction(async tx => {
    const rows = await tx.update(seoPublishingOAuthStates)
      .set({ consumedAt: now })
      .where(and(
        eq(seoPublishingOAuthStates.stateHash, stateHash),
        eq(seoPublishingOAuthStates.userId, user.id),
        eq(seoPublishingOAuthStates.ownerUid, uid),
        eq(seoPublishingOAuthStates.platform, platform),
        eq(seoPublishingOAuthStates.redirectUri, redirectUri),
        isNull(seoPublishingOAuthStates.consumedAt),
        gt(seoPublishingOAuthStates.expiresAt, now),
      ))
      .returning({ stateHash: seoPublishingOAuthStates.stateHash });
    if (rows.length !== 1) return false;
    await tx.insert(seoPublishingConnectionEvents).values({
      id: randomUUID(), userId: user.id, platform, eventType: 'oauth_state_consumed',
      details: { stateConsumedOnce: true },
    });
    return true;
  });
}

export async function recordSeoPublishingConnectionForUser(
  uid: string, email: string, input: {
    id: string; platform: SeoPublishingOAuthPlatform; siteIdentifier: string;
    grantedScopes: string[]; tokenVaultReference: string; consumedOAuthStateHash: string;
    tokenExpiresAt?: Date | null; lastVerifiedAt?: Date | null;
  },
): Promise<StoredSeoPublishingConnection> {
  if (!/^[-a-zA-Z0-9_]{8,128}$/.test(input.id)) throw new Error('Invalid connection identifier.');
  const siteIdentifier = validateSeoPublishingSiteIdentifier(input.siteIdentifier);
  const scopes = normalizeSeoPublishingScopes(input.grantedScopes);
  const vaultRef = validateSeoPublishingVaultReference(input.tokenVaultReference);
  const user = await getOrCreateUser(uid, email);
  if (!/^[a-f0-9]{64}$/.test(input.consumedOAuthStateHash)) {
    throw new Error('A consumed, owner-bound OAuth state is required to record a publishing connection.');
  }
  const now = new Date();
  return db.transaction(async tx => {
    const [state] = await tx.update(seoPublishingOAuthStates)
      .set({ connectionRecordedAt: now })
      .where(and(
        eq(seoPublishingOAuthStates.stateHash, input.consumedOAuthStateHash),
        eq(seoPublishingOAuthStates.userId, user.id),
        eq(seoPublishingOAuthStates.ownerUid, uid),
        eq(seoPublishingOAuthStates.platform, input.platform),
        isNotNull(seoPublishingOAuthStates.consumedAt),
        isNull(seoPublishingOAuthStates.connectionRecordedAt),
        gt(seoPublishingOAuthStates.expiresAt, now),
      ))
      .returning({ stateHash: seoPublishingOAuthStates.stateHash });
    if (!state) throw new Error('OAuth state is missing, unconsumed, expired, mismatched, or already used to record a connection.');
    const [vaultRecord] = await tx.select({ reference: seoPublishingTokenVaultRecords.reference })
      .from(seoPublishingTokenVaultRecords)
      .where(and(
        eq(seoPublishingTokenVaultRecords.reference, vaultRef),
        eq(seoPublishingTokenVaultRecords.userId, user.id),
        eq(seoPublishingTokenVaultRecords.ownerUid, uid),
        eq(seoPublishingTokenVaultRecords.platform, input.platform),
        eq(seoPublishingTokenVaultRecords.connectionId, input.id),
      )).limit(1);
    if (!vaultRecord) throw new Error('A matching encrypted owner-scoped token-vault record is required before activating a publishing connection.');
    const [row] = await tx.insert(seoPublishingConnections).values({
      id: input.id, userId: user.id, platform: input.platform, siteIdentifier,
      grantedScopes: scopes, status: 'connected', tokenVaultRef: vaultRef,
      tokenExpiresAt: input.tokenExpiresAt ?? null, lastVerifiedAt: input.lastVerifiedAt ?? null,
      createdAt: now, updatedAt: now,
    }).onConflictDoUpdate({
      target: [seoPublishingConnections.userId, seoPublishingConnections.platform, seoPublishingConnections.siteIdentifier],
      set: {
        grantedScopes: scopes, status: 'connected', tokenVaultRef: vaultRef,
        tokenExpiresAt: input.tokenExpiresAt ?? null, lastVerifiedAt: input.lastVerifiedAt ?? null,
        updatedAt: now, revokedAt: null,
      },
    }).returning();
    if (!row) throw new Error('Publishing connection record was not persisted.');
    await tx.insert(seoPublishingConnectionEvents).values({
      id: randomUUID(), userId: user.id, connectionId: row.id, platform: input.platform,
      eventType: 'connection_recorded',
      details: { siteIdentifier, grantedScopes: scopes, tokenVaultReferenceStored: true, rawTokenStored: false },
    });
    return mapConnection(row);
  });
}

export async function listSeoPublishingConnectionsForUser(
  uid: string, email: string,
): Promise<StoredSeoPublishingConnection[]> {
  const user = await getOrCreateUser(uid, email);
  const rows = await db.select().from(seoPublishingConnections)
    .where(eq(seoPublishingConnections.userId, user.id))
    .orderBy(desc(seoPublishingConnections.updatedAt));
  return rows.map(mapConnection);
}

export async function revokeSeoPublishingConnectionForUser(
  uid: string, email: string, connectionId: string,
): Promise<boolean> {
  const user = await getOrCreateUser(uid, email);
  const now = new Date();
  return db.transaction(async tx => {
    const [row] = await tx.update(seoPublishingConnections)
      .set({ status: 'revoked', tokenVaultRef: null, revokedAt: now, updatedAt: now })
      .where(and(
        eq(seoPublishingConnections.id, connectionId),
        eq(seoPublishingConnections.userId, user.id),
        eq(seoPublishingConnections.status, 'connected'),
      ))
      .returning({ id: seoPublishingConnections.id, platform: seoPublishingConnections.platform, tokenVaultRef: seoPublishingConnections.tokenVaultRef });
    if (!row) return false;
    if (row.tokenVaultRef) {
      await tx.delete(seoPublishingTokenVaultRecords).where(and(
        eq(seoPublishingTokenVaultRecords.reference, row.tokenVaultRef),
        eq(seoPublishingTokenVaultRecords.userId, user.id),
        eq(seoPublishingTokenVaultRecords.connectionId, row.id),
        eq(seoPublishingTokenVaultRecords.platform, row.platform),
      ));
    }
    await tx.insert(seoPublishingConnectionEvents).values({
      id: randomUUID(), userId: user.id, connectionId: row.id,
      platform: row.platform, eventType: 'connection_revoked',
      details: { localAccessDisabled: true, providerTokenRevocationAttempted: false },
    });
    return true;
  });
}

function mapConnection(row: typeof seoPublishingConnections.$inferSelect): StoredSeoPublishingConnection {
  return {
    id: row.id, platform: row.platform as SeoPublishingOAuthPlatform,
    siteIdentifier: row.siteIdentifier, grantedScopes: row.grantedScopes as string[],
    status: row.status as 'connected' | 'revoked',
    tokenExpiresAt: row.tokenExpiresAt?.toISOString() ?? null,
    lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}
