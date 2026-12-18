import { randomUUID } from 'node:crypto';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, seoPublishingConnections, seoPublishingTokenVaultRecords, seoPublishingVaultRotations, seoPublishingVaultRotationEvents } from '../db/schema.ts';
import {
  createSeoPublishingVaultReference,
  decryptSeoPublishingTokenSet,
  encryptSeoPublishingTokenSet,
  validateSeoPublishingVaultReferenceShape,
  type EncryptedSeoPublishingToken,
  type SeoPublishingTokenContext,
  type SeoPublishingTokenVault,
} from '../lib/seoPublishingTokenVault.ts';
import { parseSeoPublishingVaultKeyring, reencryptSeoPublishingTokenEnvelope, type SeoPublishingVaultKeyring } from '../lib/seoPublishingTokenVaultKeyring.ts';
import { assessSeoPublishingVaultRotationReconciliation } from '../lib/seoPublishingVaultRotationAudit.ts';

function validateEnvelope(value: unknown): EncryptedSeoPublishingToken {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Stored publishing token envelope is malformed.');
  }
  const envelope = value as Record<string, unknown>;
  if (envelope.version !== 1 || envelope.algorithm !== 'AES-256-GCM' ||
      !Number.isSafeInteger(envelope.keyVersion) || typeof envelope.iv !== 'string' ||
      typeof envelope.authTag !== 'string' || typeof envelope.ciphertext !== 'string') {
    throw new Error('Stored publishing token envelope is malformed.');
  }
  return envelope as unknown as EncryptedSeoPublishingToken;
}

/**
 * PostgreSQL-backed encrypted vault. Supply the 32-byte key from the runtime
 * secret manager; never store the key beside the encrypted envelope.
 */
export class PostgresSeoPublishingTokenVault implements SeoPublishingTokenVault {
  private readonly keyring: SeoPublishingVaultKeyring;

  constructor(keyring: SeoPublishingVaultKeyring) {
    if (!keyring || !Number.isSafeInteger(keyring.activeVersion) ||
        !keyring.keys?.has(keyring.activeVersion) || keyring.keys.size < 1 || keyring.keys.size > 8) {
      throw new Error('A valid versioned publishing vault keyring is required.');
    }
    this.keyring = keyring;
  }

  static fromEnvironment(): PostgresSeoPublishingTokenVault {
    return new PostgresSeoPublishingTokenVault(parseSeoPublishingVaultKeyring(
      process.env.JERRY_SEO_PUBLISHING_VAULT_KEYS,
      process.env.JERRY_SEO_PUBLISHING_VAULT_ACTIVE_VERSION,
    ));
  }

  async put(context: SeoPublishingTokenContext, tokenSet: Record<string, unknown>): Promise<string> {
    validatePublishingVaultContext(context);
    const user = await db.query.users.findFirst({ where: eq(users.uid, context.ownerUid) });
    if (!user) throw new Error('Publishing token owner does not exist.');
    const reference = createSeoPublishingVaultReference();
    const envelope = encryptSeoPublishingTokenSet(tokenSet, context, this.keyring.keys.get(this.keyring.activeVersion)!, this.keyring.activeVersion);
    await db.transaction(async tx => {
      // Serialize token writes against rotation start/checkpoints for this owner.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
      const [activeRotation] = await tx.select({ rotationId: seoPublishingVaultRotations.rotationId })
        .from(seoPublishingVaultRotations).where(and(
          eq(seoPublishingVaultRotations.userId, user.id),
          eq(seoPublishingVaultRotations.status, 'running'),
        )).limit(1);
      if (activeRotation) {
        throw new Error('Publishing token writes are paused while the owner vault is rotating keys.');
      }
      await tx.insert(seoPublishingTokenVaultRecords).values({
        reference, userId: user.id, ownerUid: context.ownerUid,
        platform: context.platform, connectionId: context.connectionId,
        envelope, createdAt: new Date(), updatedAt: new Date(),
      });
    });
    return reference;
  }

  async get(reference: string, context: SeoPublishingTokenContext): Promise<Record<string, unknown> | null> {
    validatePublishingVaultContext(context);
    validateSeoPublishingVaultReferenceShape(reference);
    const user = await db.query.users.findFirst({ where: eq(users.uid, context.ownerUid) });
    if (!user) return null;
    const [record] = await db.select().from(seoPublishingTokenVaultRecords).where(and(
      eq(seoPublishingTokenVaultRecords.reference, reference),
      eq(seoPublishingTokenVaultRecords.userId, user.id),
      eq(seoPublishingTokenVaultRecords.ownerUid, context.ownerUid),
      eq(seoPublishingTokenVaultRecords.platform, context.platform),
      eq(seoPublishingTokenVaultRecords.connectionId, context.connectionId),
    )).limit(1);
    if (!record) return null;
    const [connection] = await db.select({ id: seoPublishingConnections.id })
      .from(seoPublishingConnections).where(and(
        eq(seoPublishingConnections.id, context.connectionId),
        eq(seoPublishingConnections.userId, user.id),
        eq(seoPublishingConnections.platform, context.platform),
        eq(seoPublishingConnections.status, 'connected'),
        eq(seoPublishingConnections.tokenVaultRef, reference),
      )).limit(1);
    if (!connection) return null;
    const envelope = validateEnvelope(record.envelope);
    const key = this.keyring.keys.get(envelope.keyVersion);
    if (!key) throw new Error(`Publishing vault key version ${envelope.keyVersion} is unavailable; retrieval is blocked.`);
    return decryptSeoPublishingTokenSet(envelope, context, key);
  }


  /**
   * Re-encrypt one record under the active key while holding a row lock.
   * The old envelope remains intact if authentication, verification or the
   * database transaction fails. This operation never returns token plaintext.
   */
  async rotate(reference: string, context: SeoPublishingTokenContext): Promise<boolean> {
    validatePublishingVaultContext(context);
    validateSeoPublishingVaultReferenceShape(reference);
    const user = await db.query.users.findFirst({ where: eq(users.uid, context.ownerUid) });
    if (!user) return false;
    return db.transaction(async tx => {
      // Serialize the one-record maintenance path against batch rotation and
      // rotation start; never let two key migrations mutate the same owner.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
      const [activeRotation] = await tx.select({ rotationId: seoPublishingVaultRotations.rotationId })
        .from(seoPublishingVaultRotations).where(and(
          eq(seoPublishingVaultRotations.userId, user.id),
          eq(seoPublishingVaultRotations.status, 'running'),
        )).limit(1);
      if (activeRotation) {
        throw new Error('Single-record rotation is paused while the owner vault is rotating keys.');
      }
      const [record] = await tx.select().from(seoPublishingTokenVaultRecords).where(and(
        eq(seoPublishingTokenVaultRecords.reference, reference),
        eq(seoPublishingTokenVaultRecords.userId, user.id),
        eq(seoPublishingTokenVaultRecords.ownerUid, context.ownerUid),
        eq(seoPublishingTokenVaultRecords.platform, context.platform),
        eq(seoPublishingTokenVaultRecords.connectionId, context.connectionId),
      )).limit(1).for('update');
      if (!record) return false;
      const current = validateEnvelope(record.envelope);
      if (current.keyVersion === this.keyring.activeVersion) return false;
      const rotated = reencryptSeoPublishingTokenEnvelope(current, context, this.keyring);
      await tx.update(seoPublishingTokenVaultRecords).set({
        envelope: rotated,
        updatedAt: new Date(),
      }).where(and(
        eq(seoPublishingTokenVaultRecords.reference, reference),
        eq(seoPublishingTokenVaultRecords.userId, user.id),
        eq(seoPublishingTokenVaultRecords.ownerUid, context.ownerUid),
        eq(seoPublishingTokenVaultRecords.platform, context.platform),
        eq(seoPublishingTokenVaultRecords.connectionId, context.connectionId),
      ));
      return true;
    });
  }


  /**
   * Starts an owner-scoped resumable rotation for one source key version.
   * No plaintext or token material is written to the checkpoint table.
   */
  async startRotation(ownerUid: string, fromKeyVersion: number): Promise<string> {
    if (typeof ownerUid !== 'string' || !ownerUid.trim() || ownerUid.length > 256 ||
        !Number.isSafeInteger(fromKeyVersion) || fromKeyVersion < 1 ||
        fromKeyVersion === this.keyring.activeVersion ||
        !this.keyring.keys.has(fromKeyVersion)) {
      throw new Error('Vault rotation owner or source key version is invalid or unavailable.');
    }
    const user = await db.query.users.findFirst({ where: eq(users.uid, ownerUid) });
    if (!user) throw new Error('Publishing token owner does not exist.');
    const rotationId = createSeoPublishingVaultReference().slice(6);
    await db.transaction(async tx => {
      // Share the owner-row lock used by put() so no token can appear between
      // the baseline count and the durable rotation checkpoint.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
      const [active] = await tx.select({ rotationId: seoPublishingVaultRotations.rotationId })
        .from(seoPublishingVaultRotations).where(and(
          eq(seoPublishingVaultRotations.userId, user.id),
          eq(seoPublishingVaultRotations.status, 'running'),
        )).limit(1);
      if (active) throw new Error('An owner vault key rotation is already running.');
      const [baseline] = await tx.select({
        count: sql<number>`count(*)::int`,
      }).from(seoPublishingTokenVaultRecords).where(and(
        eq(seoPublishingTokenVaultRecords.userId, user.id),
        eq(seoPublishingTokenVaultRecords.ownerUid, ownerUid),
      ));
      await tx.insert(seoPublishingVaultRotations).values({
        rotationId, userId: user.id, ownerUid,
        fromKeyVersion, toKeyVersion: this.keyring.activeVersion,
        status: 'running', cursorReference: null,
        expectedRecordCount: Number(baseline?.count ?? 0),
        processedCount: 0, verifiedCount: 0,
        createdAt: new Date(), updatedAt: new Date(),
      });
      await tx.insert(seoPublishingVaultRotationEvents).values({
        id: randomUUID(), rotationId, userId: user.id, ownerUid,
        eventType: 'rotation_started',
        details: {
          fromKeyVersion,
          toKeyVersion: this.keyring.activeVersion,
          expectedRecordCount: Number(baseline?.count ?? 0),
        },
        createdAt: new Date(),
      });
    });
    return rotationId;
  }

  /**
   * Processes a bounded page atomically. Re-running after interruption resumes
   * strictly after the durable cursor; a batch either commits fully or not at all.
   */
  async processRotationBatch(
    ownerUid: string,
    rotationId: string,
    batchSize = 25,
    recovery?: { requiredIdleMs: number; targetKeyVersion: number },
  ): Promise<{
    status: 'running' | 'completed' | 'failed';
    processed: number;
    verified: number;
    cursorReference: string | null;
  }> {
    if (!ownerUid?.trim() || !/^[a-f0-9-]{36}$/.test(rotationId) ||
        !Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 100) {
      throw new Error('Vault rotation request is invalid.');
    }
    const user = await db.query.users.findFirst({ where: eq(users.uid, ownerUid) });
    if (!user) throw new Error('Publishing token owner does not exist.');
    return db.transaction(async tx => {
      // Use the same owner-first lock order as put()/startRotation(). This
      // fences token mutations while a rotation batch is processing.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
      const [rotation] = await tx.select().from(seoPublishingVaultRotations).where(and(
        eq(seoPublishingVaultRotations.rotationId, rotationId),
        eq(seoPublishingVaultRotations.userId, user.id),
        eq(seoPublishingVaultRotations.ownerUid, ownerUid),
      )).limit(1).for('update');
      if (!rotation) throw new Error('Vault rotation was not found for this owner.');
      if (rotation.status !== 'running') {
        if (recovery) throw new Error('Vault rotation is no longer running; recovery authorization was not applied.');
        return { status: rotation.status as 'completed' | 'failed', processed: 0, verified: 0, cursorReference: rotation.cursorReference };
      }
      if (recovery) {
        if (!Number.isSafeInteger(recovery.requiredIdleMs) || recovery.requiredIdleMs < 120_000 ||
            !Number.isSafeInteger(recovery.targetKeyVersion) || recovery.targetKeyVersion < 1 ||
            rotation.toKeyVersion !== recovery.targetKeyVersion ||
            Date.now() < rotation.updatedAt.getTime() ||
            Date.now() - rotation.updatedAt.getTime() < recovery.requiredIdleMs ||
            !this.keyring.keys.has(rotation.toKeyVersion)) {
          throw new Error('Vault rotation recovery is no longer eligible; re-check owner authorization and original target key availability.');
        }
        const authorizedAt = new Date();
        await tx.insert(seoPublishingVaultRotationEvents).values([
          {
            id: randomUUID(), rotationId, userId: user.id, ownerUid,
            eventType: 'retry_authorized',
            details: {
              targetKeyVersion: rotation.toKeyVersion,
              requiredIdleMs: recovery.requiredIdleMs,
              boundedBatchSize: batchSize,
            },
            createdAt: authorizedAt,
          },
          {
            id: randomUUID(), rotationId, userId: user.id, ownerUid,
            eventType: 'rotation_resumed',
            details: {
              targetKeyVersion: rotation.toKeyVersion,
              boundedBatchSize: batchSize,
            },
            createdAt: authorizedAt,
          },
        ]);
      }
      const records = await tx.select().from(seoPublishingTokenVaultRecords).where(and(
        eq(seoPublishingTokenVaultRecords.userId, user.id),
        eq(seoPublishingTokenVaultRecords.ownerUid, ownerUid),
        gt(seoPublishingTokenVaultRecords.reference, rotation.cursorReference ?? ''),
        sql`(${seoPublishingTokenVaultRecords.envelope}->>'keyVersion') = ${String(rotation.fromKeyVersion)}`,
      )).orderBy(asc(seoPublishingTokenVaultRecords.reference)).limit(batchSize + 1).for('update');
      const page = records.slice(0, batchSize);
      let verified = 0;
      for (const record of page) {
        const context: SeoPublishingTokenContext = {
          ownerUid, platform: record.platform as SeoPublishingTokenContext['platform'],
          connectionId: record.connectionId,
        };
        if (!['wordpress', 'shopify', 'webflow'].includes(context.platform)) {
          throw new Error('Vault rotation encountered an unsupported provider record.');
        }
        const current = validateEnvelope(record.envelope);
        const rotated = reencryptSeoPublishingTokenEnvelope(current, context, this.keyring, rotation.toKeyVersion);
        await tx.update(seoPublishingTokenVaultRecords).set({
          envelope: rotated, updatedAt: new Date(),
        }).where(and(
          eq(seoPublishingTokenVaultRecords.reference, record.reference),
          eq(seoPublishingTokenVaultRecords.userId, user.id),
          eq(seoPublishingTokenVaultRecords.ownerUid, ownerUid),
          sql`(${seoPublishingTokenVaultRecords.envelope}->>'keyVersion') = ${String(rotation.fromKeyVersion)}`,
        ));
        verified++;
      }
      const cursorReference = page.length ? page[page.length - 1].reference : rotation.cursorReference;
      const hasMore = records.length > batchSize;
      const processedCount = rotation.processedCount + page.length;
      const verifiedCount = rotation.verifiedCount + verified;
      let nextStatus: 'running' | 'completed' = 'running';
      if (!hasMore) {
        // Reconcile the entire owner vault independently of the cursor. A
        // missing, deleted, newly introduced or wrongly-versioned record
        // prevents completion and rolls this batch back atomically.
        const [totals] = await tx.select({
          total: sql<number>`count(*)::int`,
          targetVersion: sql<number>`count(*) FILTER (WHERE ${seoPublishingTokenVaultRecords.envelope}->>'keyVersion' = ${String(rotation.toKeyVersion)})::int`,
        }).from(seoPublishingTokenVaultRecords).where(and(
          eq(seoPublishingTokenVaultRecords.userId, user.id),
          eq(seoPublishingTokenVaultRecords.ownerUid, ownerUid),
        ));
        const reconciliation = assessSeoPublishingVaultRotationReconciliation({
          expectedRecordCount: rotation.expectedRecordCount,
          processedCount,
          verifiedCount,
          totalRecordCount: Number(totals?.total ?? 0),
          targetVersionRecordCount: Number(totals?.targetVersion ?? 0),
        });
        if (!reconciliation.complete) {
          throw new Error(`Vault rotation reconciliation failed: ${reconciliation.reasonCode}`);
        }
        nextStatus = 'completed';
      }
      const updatedAt = new Date();
      await tx.update(seoPublishingVaultRotations).set({
        cursorReference, processedCount, verifiedCount,
        status: nextStatus, updatedAt,
        completedAt: nextStatus === 'completed' ? updatedAt : null,
        lastErrorCode: null,
      }).where(and(
        eq(seoPublishingVaultRotations.rotationId, rotationId),
        eq(seoPublishingVaultRotations.userId, user.id),
        eq(seoPublishingVaultRotations.ownerUid, ownerUid),
      ));
      await tx.insert(seoPublishingVaultRotationEvents).values({
        id: randomUUID(), rotationId, userId: user.id, ownerUid,
        eventType: nextStatus === 'completed' ? 'rotation_completed' : 'batch_completed',
        details: {
          processedThisBatch: page.length,
          verifiedThisBatch: verified,
          processedCount,
          verifiedCount,
          targetKeyVersion: rotation.toKeyVersion,
          reconciliationComplete: nextStatus === 'completed',
        },
        createdAt: updatedAt,
      });
      return { status: nextStatus, processed: page.length, verified, cursorReference };
    });
  }

  async delete(reference: string, context: SeoPublishingTokenContext): Promise<void> {
    validatePublishingVaultContext(context);
    validateSeoPublishingVaultReferenceShape(reference);
    const user = await db.query.users.findFirst({ where: eq(users.uid, context.ownerUid) });
    if (!user) return;
    await db.transaction(async tx => {
      // Deletion changes the rotation baseline. Serialize it with rotation
      // checkpoints and reject it while any owner rotation is running.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, user.id)).for('update');
      const [activeRotation] = await tx.select({ rotationId: seoPublishingVaultRotations.rotationId })
        .from(seoPublishingVaultRotations).where(and(
          eq(seoPublishingVaultRotations.userId, user.id),
          eq(seoPublishingVaultRotations.status, 'running'),
        )).limit(1);
      if (activeRotation) {
        throw new Error('Publishing token deletion is paused while the owner vault is rotating keys.');
      }
      const [activeConnection] = await tx.select({ id: seoPublishingConnections.id })
        .from(seoPublishingConnections).where(and(
          eq(seoPublishingConnections.userId, user.id),
          eq(seoPublishingConnections.platform, context.platform),
          eq(seoPublishingConnections.id, context.connectionId),
          eq(seoPublishingConnections.status, 'connected'),
          eq(seoPublishingConnections.tokenVaultRef, reference),
        )).limit(1);
      if (activeConnection) {
        throw new Error('Revoke the publishing connection before deleting its active token-vault record.');
      }
      await tx.delete(seoPublishingTokenVaultRecords).where(and(
        eq(seoPublishingTokenVaultRecords.reference, reference),
        eq(seoPublishingTokenVaultRecords.userId, user.id),
        eq(seoPublishingTokenVaultRecords.ownerUid, context.ownerUid),
        eq(seoPublishingTokenVaultRecords.platform, context.platform),
        eq(seoPublishingTokenVaultRecords.connectionId, context.connectionId),
      ));
    });
  }
}

function validatePublishingVaultContext(context: SeoPublishingTokenContext): void {
  if (!context || typeof context.ownerUid !== 'string' || !context.ownerUid.trim() ||
      context.ownerUid.length > 256 ||
      !['wordpress', 'shopify', 'webflow'].includes(context.platform) ||
      typeof context.connectionId !== 'string' ||
      !/^[-a-zA-Z0-9_]{8,128}$/.test(context.connectionId)) {
    throw new Error('Publishing token-vault context is invalid.');
  }
}
