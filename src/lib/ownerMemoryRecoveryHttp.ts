export type OwnerMemoryRecoveryEnvelopeBodyResult =
  | { ok: true; envelope: unknown }
  | { ok: false; error: string };

/** Accept exactly one ciphertext-envelope field; never accept offline secrets or plaintext keys. */
export function parseOwnerMemoryRecoveryEnvelopeBody(body: unknown): OwnerMemoryRecoveryEnvelopeBodyResult {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Only the encrypted recovery envelope may be submitted; recovery secrets are never accepted.' };
  }
  const record = body as Record<string, unknown>;
  if (Object.keys(record).length !== 1 || !Object.prototype.hasOwnProperty.call(record, 'envelope')) {
    return { ok: false, error: 'Only the encrypted recovery envelope may be submitted; recovery secrets are never accepted.' };
  }
  return { ok: true, envelope: record.envelope };
}

/** Require a canonical positive decimal path segment, avoiding JS Number coercion aliases. */
export function parseOwnerMemoryRecoveryKeyVersion(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9][0-9]{0,8}$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}
