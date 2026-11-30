import { createHash, randomUUID } from 'node:crypto';
import type { ISODateTime, UUID } from './orchestration/model.ts';
import {
  signCapabilityVerificationEvidence,
  type CapabilityVerificationEvidence,
} from './agentCapabilityVerification.ts';

export interface TrustedCapabilitySuite {
  capabilityId: string;
  verifierId: string;
  verifierVersion: string;
  suiteDigest: string;
  /** This callback must be imported from trusted server-side code, never supplied by a client. */
  run: (signal?: AbortSignal) => Promise<unknown>;
}

export interface TrustedCapabilityRun {
  evidence: CapabilityVerificationEvidence;
  attestationSignature: string;
}

/** Stable JSON representation so the same test output has the same digest. */
function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalize(item)}`).join(',')}}`;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Runs a pre-registered server-side suite and signs only the observed result.
 * The caller cannot provide a claimed outcome or test-output digest.
 */
export async function runTrustedCapabilitySuite(input: {
  suite: TrustedCapabilitySuite;
  tenantId: UUID;
  agentId: UUID;
  now?: ISODateTime;
  validityMs?: number;
  /** Maximum wall-clock duration for the trusted suite. Defaults to 30 seconds. */
  timeoutMs?: number;
  verifierSecret: string;
}): Promise<TrustedCapabilityRun> {
  const { suite, tenantId, agentId, verifierSecret } = input;
  if (!tenantId || !agentId || !/^[a-z0-9_.-]{3,128}$/i.test(suite.capabilityId) ||
      !/^[a-z0-9_.:@/-]{3,160}$/i.test(suite.verifierId) ||
      !/^[a-z0-9_.-]{1,64}$/i.test(suite.verifierVersion) ||
      !/^[a-f0-9]{64}$/i.test(suite.suiteDigest) ||
      verifierSecret.length < 32) {
    throw new Error('Trusted capability suite configuration is invalid.');
  }
  const verifiedAt = input.now ?? new Date().toISOString() as ISODateTime;
  const validityMs = input.validityMs ?? 24 * 60 * 60 * 1000;
  const timeoutMs = input.timeoutMs ?? 30_000;
  if (!Number.isSafeInteger(validityMs) || validityMs < 60_000 || validityMs > 30 * 24 * 60 * 60 * 1000 ||
      !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 120_000 ||
      !Number.isFinite(Date.parse(verifiedAt))) {
    throw new Error('Capability verification validity window is invalid.');
  }

  let outcome: CapabilityVerificationEvidence['outcome'] = 'passed';
  let outputDigest: string;
  const controller = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      suite.run(controller.signal),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => {
          controller.abort(new Error('Trusted capability suite timed out.'));
          reject(new Error('Trusted capability suite timed out.'));
        }, timeoutMs);
      }),
    ]);
    // A resolved callback is not automatically a passing test. Require an
    // explicit positive assertion report so false/empty/malformed results
    // cannot be attested as successful capability evidence.
    if (!result || typeof result !== 'object' || Array.isArray(result) ||
        (result as { passed?: unknown }).passed !== true ||
        !Number.isSafeInteger((result as { assertions?: unknown }).assertions) ||
        (result as { assertions: number }).assertions < 1) {
      throw new Error('Trusted capability suite did not return an explicit passing assertion report.');
    }
    outputDigest = sha256(canonicalize(result));
  } catch (error) {
    outcome = 'failed';
    const safeFailure = error instanceof Error ? { name: error.name, message: error.message } : { message: 'Unknown test failure' };
    outputDigest = sha256(canonicalize(safeFailure));
  } finally {
    if (timeout) clearTimeout(timeout);
  }

  const evidence: CapabilityVerificationEvidence = {
    tenantId, agentId, capabilityId: suite.capabilityId,
    verifierId: suite.verifierId, verifierVersion: suite.verifierVersion,
    testRunId: randomUUID(), testSuiteDigest: suite.suiteDigest.toLowerCase(),
    testOutputDigest: outputDigest, outcome, verifiedAt,
    expiresAt: new Date(Date.parse(verifiedAt) + validityMs).toISOString() as ISODateTime,
  };
  return {
    evidence,
    attestationSignature: signCapabilityVerificationEvidence(evidence, verifierSecret),
  };
}
