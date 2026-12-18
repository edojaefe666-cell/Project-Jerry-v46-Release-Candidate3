import {
  decryptSeoPublishingTokenSet,
  encryptSeoPublishingTokenSet,
  type EncryptedSeoPublishingToken,
  type SeoPublishingTokenContext,
} from './seoPublishingTokenVault.ts';

export interface SeoPublishingVaultKeyring {
  activeVersion: number;
  keys: ReadonlyMap<number, Buffer>;
}

const MAX_KEY_VERSIONS = 8;

/**
 * Parses a JSON object of version -> canonical base64url 32-byte key.
 * Keep this value in a secret manager; never persist it in PostgreSQL.
 */
export function parseSeoPublishingVaultKeyring(
  serializedKeys: string | undefined,
  activeVersionValue: string | undefined,
): SeoPublishingVaultKeyring {
  if (!serializedKeys || serializedKeys.length > 4096 ||
      !activeVersionValue || !/^[1-9][0-9]{0,5}$/.test(activeVersionValue)) {
    throw new Error('Publishing vault keyring configuration is missing or invalid.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(serializedKeys);
  } catch {
    throw new Error('Publishing vault keyring must be valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Publishing vault keyring must be a version-to-key object.');
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  if (entries.length < 1 || entries.length > MAX_KEY_VERSIONS) {
    throw new Error('Publishing vault keyring must contain between 1 and 8 key versions.');
  }
  const keys = new Map<number, Buffer>();
  for (const [versionText, encoded] of entries) {
    if (!/^[1-9][0-9]{0,5}$/.test(versionText) || typeof encoded !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(encoded)) {
      throw new Error('Publishing vault keyring contains an invalid version or key.');
    }
    const version = Number(versionText);
    const key = Buffer.from(encoded, 'base64url');
    if (!Number.isSafeInteger(version) || key.length !== 32 ||
        key.toString('base64url') !== encoded || keys.has(version)) {
      throw new Error('Publishing vault keyring contains a non-canonical key.');
    }
    keys.set(version, key);
  }
  const activeVersion = Number(activeVersionValue);
  if (!keys.has(activeVersion)) {
    throw new Error('Active publishing vault key version is not present in the keyring.');
  }
  return { activeVersion, keys };
}

export function reencryptSeoPublishingTokenEnvelope(
  envelope: EncryptedSeoPublishingToken,
  context: SeoPublishingTokenContext,
  keyring: SeoPublishingVaultKeyring,
  targetVersion = keyring.activeVersion,
): EncryptedSeoPublishingToken {
  const sourceKey = keyring.keys.get(envelope?.keyVersion);
  const targetKey = keyring.keys.get(targetVersion);
  if (!sourceKey || !targetKey || !Number.isSafeInteger(targetVersion) || targetVersion < 1) {
    throw new Error('Source or target publishing vault key version is unavailable.');
  }
  const tokenSet = decryptSeoPublishingTokenSet(envelope, context, sourceKey);
  const rotated = encryptSeoPublishingTokenSet(tokenSet, context, targetKey, targetVersion);
  const verified = decryptSeoPublishingTokenSet(rotated, context, targetKey);
  if (JSON.stringify(verified) !== JSON.stringify(tokenSet)) {
    throw new Error('Publishing vault key rotation verification failed.');
  }
  return rotated;
}
