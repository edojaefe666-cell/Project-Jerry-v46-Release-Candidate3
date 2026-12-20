export interface OwnerIdentityQueryResult {
  rows: Array<Record<string, unknown>>;
}

export interface OwnerIdentityQueryable {
  query(
    text: string,
    values?: unknown[],
  ): Promise<OwnerIdentityQueryResult>;
}

export type ResolvedOwnerIdentity = {
  ownerUid: string;
  userId: number;
};

/**
 * Resolve an authenticated Firebase UID to the existing canonical Stage 2
 * owner key. Callers must pass a UID obtained from verified server auth,
 * never from request-body or query parameters.
 */
export async function resolveOwnerIdentity(
  queryable: OwnerIdentityQueryable,
  authenticatedOwnerUid: string,
): Promise<ResolvedOwnerIdentity> {
  if (typeof authenticatedOwnerUid !== 'string') {
    throw new Error('An authenticated owner UID is required.');
  }
  const ownerUid = authenticatedOwnerUid.trim();
  if (!ownerUid || ownerUid.length > 256 || /[\u0000-\u001f\u007f]/.test(ownerUid)) {
    throw new Error('An authenticated owner UID is required.');
  }

  const result = await queryable.query(
    'SELECT id FROM users WHERE uid = $1 LIMIT 2',
    [ownerUid],
  );
  if (result.rows.length !== 1) {
    throw new Error('Authenticated owner identity does not resolve to exactly one Stage 2 owner record.');
  }

  const rawId = result.rows[0].id;
  const userId = typeof rawId === 'number' ? rawId : Number(rawId);
  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error('Stage 2 owner identity record contains an invalid internal owner ID.');
  }
  return { ownerUid, userId };
}
