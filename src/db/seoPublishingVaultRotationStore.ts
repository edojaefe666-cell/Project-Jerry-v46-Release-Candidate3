import { and, asc, eq, gt } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from './index.ts';
import { getOrCreateUser } from './users.ts';
import { users, seoPublishingTokenVaultRecords, seoPublishingVaultRotations } from './schema.ts';
import {
  reencryptSeoPublishingTokenEnvelope,
  type SeoPublishingVaultKeyring,
} from '../lib/seoPublishingTokenVaultKeyring.ts';
import type { EncryptedSeoPublishingToken, SeoPublishingTokenContext } from '../lib/seoPublishingTokenVault.ts';

export interface SeoPublishingVaultRotationResult {
  rotationId: string;
  status: 'running' | 'completed';
  processedCount: number;
  verifiedCount: number;
  batchSize: number;
  resumed: boolean;
}

/**
 * Processes one bounded batch. Each batch and its cursor checkpoint commit in
 * the same transaction: a crash rolls back both, so the same records are safe
 * to retry. Plaintext tokens exist only in memory during authenticated
 * decrypt/re-encrypt verification and are never logged or persisted.
 */
export async function rotateSeoPublishingVaultForUser(
  uid: string,
  email: string,
  keyring: SeoPublishingVaultKeyring,
  options: { rotationId?: string; batchSize?: number } = {},
): Promise<SeoPublishingVaultRotationResult> {
  if (!uid || uid.length > 256) throw new Error('Publishing vault owner is invalid.');
  const batchSize = options.batchSize ?? 25;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100) {
    throw new Error('Publishing vault rotation batch size must be between 1 and 100.');
  }
  const rotationId = options.rotationId ?? randomUUID();
  if (!/^[a-f0-9-]{36}$/i.test(rotationId)) throw new Error('Publishing vault rotation identifier is invalid.');
  const user = await getOrCreateUser(uid, email);
  const targetVersion = keyring.activeVersion;
  const existing = await db.query.seoPublishingVaultRotations.findFirst({
    where: and(eq(seoPublishingVaultRotations.rotationId, rotationId),
      eq(seoPublishingVaultRotations.userId, user.id),
      eq(seoPublishingVaultRotations.ownerUid, uid)),
  });
  if (existing && (existing.toKeyVersion !== targetVersion || existing.status === 'completed')) {
    return {
      rotationId, status: existing.status === 'completed' ? 'completed' : 'running',
      processedCount: existing.processedCount, verifiedCount: existing.verifiedCount,
      batchSize: 0, resumed: true,
    };
  }
  if (!existing) {
    const versions = [...keyring.keys.keys()].filter(v => v !== targetVersion).sort((a, b) => a - b);
    const fromVersion = versions[0];
    if (!fromVersion) throw new Error('A previous encryption key is required to start rotation.');
    await db.transaction(async tx => {
      // Share the owner-row lock with vault.put so no token can appear mid-snapshot.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
      const [active] = await tx.select({ rotationId: seoPublishingVaultRotations.rotationId })
        .from(seoPublishingVaultRotations).where(and(
          eq(seoPublishingVaultRotations.userId, user.id),
          eq(seoPublishingVaultRotations.status, 'running'),
        )).limit(1);
      if (active && active.rotationId !== rotationId) {
        throw new Error('Another publishing vault rotation is already active for this owner.');
      }
      await tx.insert(seoPublishingVaultRotations).values({
        rotationId, userId: user.id, ownerUid: uid, fromKeyVersion: fromVersion,
        toKeyVersion: targetVersion, status: 'running', processedCount: 0, verifiedCount: 0,
      });
    });
  }
  return db.transaction(async tx => {
    const [job] = await tx.select().from(seoPublishingVaultRotations).where(and(
      eq(seoPublishingVaultRotations.rotationId, rotationId),
      eq(seoPublishingVaultRotations.userId, user.id),
      eq(seoPublishingVaultRotations.ownerUid, uid),
      eq(seoPublishingVaultRotations.toKeyVersion, targetVersion),
      eq(seoPublishingVaultRotations.status, 'running'),
    )).limit(1).for('update');
    if (!job) throw new Error('Publishing vault rotation is unavailable or already completed.');
    const conditions = [
      eq(seoPublishingTokenVaultRecords.userId, user.id),
      eq(seoPublishingTokenVaultRecords.ownerUid, uid),
    ];
    const rows = await tx.select().from(seoPublishingTokenVaultRecords)
      .where(job.cursorReference
        ? and(...conditions, gt(seoPublishingTokenVaultRecords.reference, job.cursorReference))
        : and(...conditions))
      .orderBy(asc(seoPublishingTokenVaultRecords.reference))
      .limit(batchSize);
    let verifiedInBatch = 0;
    for (const record of rows) {
      const envelope = record.envelope as EncryptedSeoPublishingToken;
      if (envelope?.keyVersion !== targetVersion) {
        const context: SeoPublishingTokenContext = {
          ownerUid: uid,
          platform: record.platform as SeoPublishingTokenContext['platform'],
          connectionId: record.connectionId,
        };
        const rotated = reencryptSeoPublishingTokenEnvelope(envelope, context, keyring, targetVersion);
        await tx.update(seoPublishingTokenVaultRecords)
          .set({ envelope: rotated, updatedAt: new Date() })
          .where(and(
            eq(seoPublishingTokenVaultRecords.reference, record.reference),
            eq(seoPublishingTokenVaultRecords.userId, user.id),
            eq(seoPublishingTokenVaultRecords.ownerUid, uid),
          ));
        verifiedInBatch += 1;
      }
    }
    const lastReference = rows.length ? rows[rows.length - 1].reference : job.cursorReference;
    const nextRowsRemain = rows.length === batchSize;
    const processedCount = job.processedCount + rows.length;
    const verifiedCount = job.verifiedCount + verifiedInBatch;
    await tx.update(seoPublishingVaultRotations).set({
      cursorReference: lastReference ?? null,
      processedCount,
      verifiedCount,
      status: nextRowsRemain ? 'running' : 'completed',
      completedAt: nextRowsRemain ? null : new Date(),
      updatedAt: new Date(),
      lastErrorCode: null,
    }).where(and(
      eq(seoPublishingVaultRotations.rotationId, rotationId),
      eq(seoPublishingVaultRotations.userId, user.id),
      eq(seoPublishingVaultRotations.ownerUid, uid),
    ));
    return {
      rotationId, status: nextRowsRemain ? 'running' : 'completed',
      processedCount, verifiedCount, batchSize: rows.length, resumed: Boolean(existing),
    };
  });
}
