import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export interface TaskExecutionEvidence {
  ownerUid: string;
  taskId: string;
  executionId: string;
  adapterId: string;
  adapterVersion: string;
  operationId: string;
  artifactSha256: string;
  outputSha256: string;
  startedAt: string;
  completedAt: string;
  signature: string;
}

const SHA256 = /^[a-f0-9]{64}$/;
const TOKEN = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const OWNER_UID = /^[A-Za-z0-9:_-]{1,128}$/;

function canonicalEvidence(evidence: Omit<TaskExecutionEvidence, 'signature'>): string {
  return [
    evidence.ownerUid, evidence.taskId, evidence.executionId,
    evidence.adapterId, evidence.adapterVersion, evidence.operationId,
    evidence.artifactSha256, evidence.outputSha256,
    evidence.startedAt, evidence.completedAt,
  ].join('\n');
}

export function hashTaskArtifact(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** Adapter-side helper. The signing secret must remain server-side and must never be sent to clients. */
export function signTaskExecutionEvidence(
  evidence: Omit<TaskExecutionEvidence, 'signature'>,
  secret: string,
): TaskExecutionEvidence {
  if (!secret || secret.length < 32) throw new Error('Task evidence signing secret is not configured securely.');
  if (!OWNER_UID.test(evidence.ownerUid) || !TOKEN.test(evidence.taskId) || !TOKEN.test(evidence.executionId)) {
    throw new Error('Task evidence owner, task, and execution binding is invalid.');
  }
  return { ...evidence, signature: createHmac('sha256', secret).update(canonicalEvidence(evidence)).digest('hex') };
}

export function verifyTaskExecutionEvidence(
  evidence: TaskExecutionEvidence,
  expectedExecutionId: string,
  expectedOwnerUid: string,
  expectedTaskId: string,
  deliverableOutput: string,
  secret: string | undefined,
  allowedAdapterIds: readonly string[] = [],
): boolean {
  if (!secret || secret.length < 32 || allowedAdapterIds.length === 0) return false;
  if (!evidence || evidence.executionId !== expectedExecutionId ||
      evidence.ownerUid !== expectedOwnerUid || evidence.taskId !== expectedTaskId ||
      !OWNER_UID.test(evidence.ownerUid) || !TOKEN.test(evidence.taskId) ||
      !allowedAdapterIds.includes(evidence.adapterId)) return false;
  if (!TOKEN.test(evidence.adapterId) || !TOKEN.test(evidence.adapterVersion) || !TOKEN.test(evidence.operationId)) return false;
  if (!SHA256.test(evidence.artifactSha256) || !SHA256.test(evidence.outputSha256) || !SHA256.test(evidence.signature)) return false;
  if (evidence.outputSha256 !== hashTaskArtifact(deliverableOutput)) return false;
  const started = Date.parse(evidence.startedAt), completed = Date.parse(evidence.completedAt);
  if (!Number.isFinite(started) || !Number.isFinite(completed) || completed < started) return false;
  const expected = createHmac('sha256', secret).update(canonicalEvidence({
    ownerUid: evidence.ownerUid, taskId: evidence.taskId,
    executionId: evidence.executionId, adapterId: evidence.adapterId,
    adapterVersion: evidence.adapterVersion, operationId: evidence.operationId,
    artifactSha256: evidence.artifactSha256, outputSha256: evidence.outputSha256,
    startedAt: evidence.startedAt, completedAt: evidence.completedAt,
  })).digest();
  const supplied = Buffer.from(evidence.signature, 'hex');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

/** Independently checks durable artifact bytes against the digest in the signed receipt. */
export function verifyTaskArtifactPayload(payload: string, expectedSha256: string, maxBytes = 64_000): boolean {
  return typeof payload === 'string' && payload.length > 0 && Buffer.byteLength(payload, 'utf8') <= maxBytes &&
    SHA256.test(expectedSha256) && hashTaskArtifact(payload) === expectedSha256;
}
