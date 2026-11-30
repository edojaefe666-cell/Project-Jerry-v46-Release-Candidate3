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

/** Canonicalize only bounded, plain JSON data returned by trusted suites. */
function canonicalize(value: unknown): string {
  const ancestors = new Set<object>();
  let visited = 0;
  const visit = (item: unknown, depth: number): string => {
    visited += 1;
    if (visited > 10_000 || depth > 20) throw new Error('Trusted suite output exceeds canonicalization limits.');
    if (item === null) return 'null';
    if (typeof item === 'string') {
      if (item.length > 65_536) throw new Error('Trusted suite output contains an oversized string.');
      return JSON.stringify(item);
    }
    if (typeof item === 'boolean') return item ? 'true' : 'false';
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) throw new Error('Trusted suite output contains a non-finite number.');
      return JSON.stringify(item);
    }
    if (typeof item !== 'object') throw new Error('Trusted suite output is not JSON-safe.');
    if (ancestors.has(item)) throw new Error('Trusted suite output contains a circular reference.');
    ancestors.add(item);
    try {
      if (Array.isArray(item)) {
        if (item.length > 10_000) throw new Error('Trusted suite output array is too large.');
        return '[' + item.map((entry) => visit(entry, depth + 1)).join(',') + ']';
      }
      const prototype = Object.getPrototypeOf(item);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new Error('Trusted suite output must contain plain objects only.');
      }
      const descriptors = Object.getOwnPropertyDescriptors(item);
      const keys = Object.keys(descriptors).sort((left, right) => left.localeCompare(right));
      const fields: string[] = [];
      for (const key of keys) {
        const descriptor = descriptors[key];
        if (!descriptor.enumerable) continue;
        if (!('value' in descriptor)) throw new Error('Trusted suite output accessors are not allowed.');
        if (descriptor.value === undefined) continue;
        fields.push(JSON.stringify(key) + ':' + visit(descriptor.value, depth + 1));
      }
      return '{' + fields.join(',') + '}';
    } finally {
      ancestors.delete(item);
    }
  };
  return visit(value, 0);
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
    if (!result || typeof result !== 'object' || Array.isArray(result)) {
      throw new Error('Trusted capability suite did not return an explicit passing assertion report.');
    }
    // Canonicalize before reading result fields so accessors/proxies cannot
    // execute during the pass/fail decision or digest construction.
    const canonicalOutput = canonicalize(result);
    const report = Object.getOwnPropertyDescriptors(result);
    if (!('passed' in report) || !('value' in report.passed) || report.passed.value !== true ||
        !('assertions' in report) || !('value' in report.assertions) ||
        !Number.isSafeInteger(report.assertions.value) || report.assertions.value < 1) {
      throw new Error('Trusted capability suite did not return an explicit passing assertion report.');
    }
    outputDigest = sha256(canonicalOutput);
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
