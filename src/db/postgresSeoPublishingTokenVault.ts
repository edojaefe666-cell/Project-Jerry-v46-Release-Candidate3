import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, seoPublishingConnections, seoPublishingTokenVaultRecords, seoPublishingVaultRotations } from '../db/schema.ts';
import {
  createSeoPublishingVaultReference,
  decryptSeoPublishingTokenSet,
  encryptSeoPublishingTokenSet,
  validateSeoPublishingVaultReferenceShape,
  type EncryptedSeoPublishingToken,
  type SeoPublishingTokenContext,
  type SeoPublishingTokenVault,
} from './seoPublishingTokenVault.ts';
import { parseSeoPublishingVaultKeyring, reencryptSeoPublishingTokenEnvelope, type SeoPublishingVaultKeyring } from '../lib/seoPublishingTokenVaultKeyring.ts';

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

  async delete(reference: string, context: SeoPublishingTokenContext): Promise<void> {
    validatePublishingVaultContext(context);
    validateSeoPublishingVaultReferenceShape(reference);
    const user = await db.query.users.findFirst({ where: eq(users.uid, context.ownerUid) });
    if (!user) return;
    await db.transaction(async tx => {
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
