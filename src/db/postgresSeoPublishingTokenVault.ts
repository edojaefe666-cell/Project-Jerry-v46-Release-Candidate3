import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users, seoPublishingConnections, seoPublishingTokenVaultRecords } from '../db/schema.ts';
import {
  createSeoPublishingVaultReference,
  decryptSeoPublishingTokenSet,
  encryptSeoPublishingTokenSet,
  parseSeoPublishingVaultKey,
  validateSeoPublishingVaultReferenceShape,
  type EncryptedSeoPublishingToken,
  type SeoPublishingTokenContext,
  type SeoPublishingTokenVault,
} from './seoPublishingTokenVault.ts';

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
  private readonly key: Buffer;
  private readonly keyVersion: number;

  constructor(key: Uint8Array, keyVersion = 1) {
    if (!(key instanceof Uint8Array) || key.byteLength !== 32 ||
        !Number.isSafeInteger(keyVersion) || keyVersion < 1) {
      throw new Error('A valid 32-byte vault key and positive key version are required.');
    }
    this.key = Buffer.from(key);
    this.keyVersion = keyVersion;
  }

  static fromEnvironment(): PostgresSeoPublishingTokenVault {
    return new PostgresSeoPublishingTokenVault(
      parseSeoPublishingVaultKey(process.env.JERRY_SEO_PUBLISHING_VAULT_KEY),
      1,
    );
  }

  async put(context: SeoPublishingTokenContext, tokenSet: Record<string, unknown>): Promise<string> {
    validatePublishingVaultContext(context);
    const user = await db.query.users.findFirst({ where: eq(users.uid, context.ownerUid) });
    if (!user) throw new Error('Publishing token owner does not exist.');
    const reference = createSeoPublishingVaultReference();
    const envelope = encryptSeoPublishingTokenSet(tokenSet, context, this.key, this.keyVersion);
    await db.insert(seoPublishingTokenVaultRecords).values({
      reference, userId: user.id, ownerUid: context.ownerUid,
      platform: context.platform, connectionId: context.connectionId,
      envelope, createdAt: new Date(), updatedAt: new Date(),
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
    return decryptSeoPublishingTokenSet(validateEnvelope(record.envelope), context, this.key);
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
