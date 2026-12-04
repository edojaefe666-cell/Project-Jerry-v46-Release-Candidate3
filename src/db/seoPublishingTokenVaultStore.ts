import { and, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { seoPublishingConnections, seoPublishingTokenVaultRecords, users } from './schema.ts';
import {
  createSeoPublishingVaultReference,
  decryptSeoPublishingTokenSet,
  encryptSeoPublishingTokenSet,
  parseSeoPublishingVaultKey,
  validateSeoPublishingVaultReferenceShape,
  type EncryptedSeoPublishingToken,
  type SeoPublishingTokenContext,
  type SeoPublishingTokenVault,
} from '../lib/seoPublishingTokenVault.ts';

export class PostgresSeoPublishingTokenVault implements SeoPublishingTokenVault {
  private readonly key: Buffer;
  private readonly keyVersion: number;

  constructor(key: Uint8Array, keyVersion = 1) {
    if (!(key instanceof Uint8Array) || key.byteLength !== 32 ||
        !Number.isSafeInteger(keyVersion) || keyVersion < 1) {
      throw new Error('Publishing token vault requires a 32-byte key and positive key version.');
    }
    this.key = Buffer.from(key);
    this.keyVersion = keyVersion;
  }

  static fromEnvironment(keyVersion = 1): PostgresSeoPublishingTokenVault {
    return new PostgresSeoPublishingTokenVault(
      parseSeoPublishingVaultKey(process.env.JERRY_SEO_PUBLISHING_VAULT_KEY),
      keyVersion,
    );
  }

  async put(context: SeoPublishingTokenContext, tokenSet: Record<string, unknown>): Promise<string> {
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.uid, context.ownerUid)).limit(1);
    if (!user) throw new Error('Publishing token vault owner account does not exist.');
    const reference = createSeoPublishingVaultReference();
    const envelope = encryptSeoPublishingTokenSet(tokenSet, context, this.key, this.keyVersion);
    await db.insert(seoPublishingTokenVaultRecords).values({
      reference,
      userId: user.id,
      ownerUid: context.ownerUid,
      platform: context.platform,
      connectionId: context.connectionId,
      envelope,
    });
    return reference;
  }

  async get(reference: string, context: SeoPublishingTokenContext): Promise<Record<string, unknown> | null> {
    validateSeoPublishingVaultReferenceShape(reference);
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.uid, context.ownerUid)).limit(1);
    if (!user) throw new Error('Publishing token vault owner account does not exist.');
    const rows = await db.select({
      envelope: seoPublishingTokenVaultRecords.envelope,
    }).from(seoPublishingTokenVaultRecords)
      .innerJoin(seoPublishingConnections, and(
        eq(seoPublishingConnections.userId, seoPublishingTokenVaultRecords.userId),
        eq(seoPublishingConnections.id, seoPublishingTokenVaultRecords.connectionId),
        eq(seoPublishingConnections.platform, seoPublishingTokenVaultRecords.platform),
      ))
      .where(and(
        eq(seoPublishingTokenVaultRecords.reference, reference),
        eq(seoPublishingTokenVaultRecords.userId, user.id),
        eq(seoPublishingTokenVaultRecords.ownerUid, context.ownerUid),
        eq(seoPublishingTokenVaultRecords.platform, context.platform),
        eq(seoPublishingTokenVaultRecords.connectionId, context.connectionId),
        eq(seoPublishingConnections.status, 'connected'),
        eq(seoPublishingConnections.tokenVaultRef, reference),
      )).limit(1);
    if (!rows[0]) return null;
    return decryptSeoPublishingTokenSet(
      rows[0].envelope as EncryptedSeoPublishingToken,
      context,
      this.key,
    );
  }

  async delete(reference: string, context: SeoPublishingTokenContext): Promise<void> {
    validateSeoPublishingVaultReferenceShape(reference);
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.uid, context.ownerUid)).limit(1);
    if (!user) throw new Error('Publishing token vault owner account does not exist.');
    await db.delete(seoPublishingTokenVaultRecords).where(and(
      eq(seoPublishingTokenVaultRecords.reference, reference),
      eq(seoPublishingTokenVaultRecords.userId, user.id),
      eq(seoPublishingTokenVaultRecords.ownerUid, context.ownerUid),
      eq(seoPublishingTokenVaultRecords.platform, context.platform),
      eq(seoPublishingTokenVaultRecords.connectionId, context.connectionId),
    ));
  }
}
