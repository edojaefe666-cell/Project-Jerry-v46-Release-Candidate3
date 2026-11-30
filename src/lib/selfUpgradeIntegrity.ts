import { createHash, timingSafeEqual } from 'node:crypto';

export interface SelfUpgradeIntegrity {
  sourceSha256: string;
  testSha256: string;
  verificationDigest: string;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createSelfUpgradeIntegrity(source: string, testCode: string): SelfUpgradeIntegrity {
  if (typeof source !== 'string' || !source.length || Buffer.byteLength(source, 'utf8') > 256_000 ||
      typeof testCode !== 'string' || !testCode.length || Buffer.byteLength(testCode, 'utf8') > 256_000) {
    throw new Error('Self-upgrade source and tests must be non-empty and at most 256 KB each.');
  }
  const sourceSha256 = sha256(source);
  const testSha256 = sha256(testCode);
  const verificationDigest = sha256(`jerry-self-upgrade-v1\n${sourceSha256}\n${testSha256}`);
  return { sourceSha256, testSha256, verificationDigest };
}

export function selfUpgradeIntegrityMatches(
  source: string,
  testCode: string,
  expected: Partial<SelfUpgradeIntegrity> | null | undefined,
): boolean {
  if (!expected || typeof expected.sourceSha256 !== 'string' ||
      typeof expected.testSha256 !== 'string' || typeof expected.verificationDigest !== 'string') return false;
  let actual: SelfUpgradeIntegrity;
  try { actual = createSelfUpgradeIntegrity(source, testCode); } catch { return false; }
  const equal = (a: string, b: string) => {
    if (!/^[a-f0-9]{64}$/.test(a) || !/^[a-f0-9]{64}$/.test(b)) return false;
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  };
  return equal(actual.sourceSha256, expected.sourceSha256) &&
    equal(actual.testSha256, expected.testSha256) &&
    equal(actual.verificationDigest, expected.verificationDigest);
}

export function isSelfUpgradeApprovalReady(input: {
  code: string;
  testCode: string;
  securityAuditPassed: boolean;
  testStatus: 'pending' | 'passed' | 'failed';
  verifiedAt?: string;
  sourceSha256?: string;
  testSha256?: string;
  verificationDigest?: string;
}): boolean {
  return input.securityAuditPassed === true &&
    input.testStatus === 'passed' &&
    typeof input.verifiedAt === 'string' &&
    Number.isFinite(Date.parse(input.verifiedAt)) &&
    selfUpgradeIntegrityMatches(input.code, input.testCode, input);
}
