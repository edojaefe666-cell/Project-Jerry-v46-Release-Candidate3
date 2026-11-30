import { createHash, timingSafeEqual } from 'node:crypto';

/** Validate canonical RFC 4122 UUID text before it reaches tenant-scoped repositories. */
export function isTrustedVerificationUuid(value: unknown): value is string {
  return typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

/**
 * Compare bearer credentials without a length-dependent timingSafeEqual exception.
 * Both values are hashed to a fixed-size digest before the constant-time comparison.
 */
export function hasTrustedVerifierBearerToken(
  authorizationHeader: string | undefined,
  expectedToken: string,
): boolean {
  const suppliedToken = authorizationHeader?.startsWith('Bearer ')
    ? authorizationHeader.slice(7)
    : '';
  if (!suppliedToken || expectedToken.length < 32) return false;
  const expectedDigest = createHash('sha256').update(expectedToken, 'utf8').digest();
  const suppliedDigest = createHash('sha256').update(suppliedToken, 'utf8').digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}
