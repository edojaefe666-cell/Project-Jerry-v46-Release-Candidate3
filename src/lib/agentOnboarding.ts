import { randomUUID } from 'node:crypto';
import type { ActorRef, Agent, ISODateTime, UUID } from './orchestration/model.ts';

export interface RegisterAgentInput {
  agentKey: string;
  name: string;
  engineId: UUID;
  capabilityTags: string[];
  maxConcurrentTasks?: number;
}

/**
 * Creates a tenant-bound, owner-attributed agent in a non-executing state.
 * Capability tags are unverified declarations; registration grants no authority.
 */
export function createOwnerRegisteredAgent(
  input: RegisterAgentInput,
  tenantId: UUID,
  ownerActor: ActorRef,
  now: ISODateTime = new Date().toISOString() as ISODateTime,
): Agent {
  if (!tenantId || ownerActor.kind !== 'owner' || !ownerActor.id) {
    throw new Error('A trusted owner actor and tenant are required.');
  }
  if (typeof input.agentKey !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,127}$/i.test(input.agentKey) ||
      typeof input.name !== 'string' || !input.name.trim() || input.name.length > 200 ||
      typeof input.engineId !== 'string' || !input.engineId.trim() ||
      !Array.isArray(input.capabilityTags) || input.capabilityTags.length > 100 ||
      input.capabilityTags.some(tag => typeof tag !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,127}$/i.test(tag)) ||
      new Set(input.capabilityTags).size !== input.capabilityTags.length) {
    throw new Error('Agent onboarding input is invalid.');
  }
  const maxConcurrentTasks = input.maxConcurrentTasks ?? 1;
  if (!Number.isInteger(maxConcurrentTasks) || maxConcurrentTasks < 1 || maxConcurrentTasks > 100) {
    throw new Error('Agent concurrency must be an integer between 1 and 100.');
  }
  const id = randomUUID() as UUID;
  return {
    id, entityType: 'agent', schemaVersion: 1,
    createdAt: now, createdBy: ownerActor, updatedAt: now, updatedBy: ownerActor,
    version: 1, tenantId, businessId: null, correlationId: randomUUID() as UUID,
    causationId: null, archivedAt: null, metadata: {},
    engineId: input.engineId, agentKey: input.agentKey, name: input.name.trim(),
    status: 'paused', capabilityTags: [...input.capabilityTags],
    executionMode: 'advisory', maxConcurrentTasks,
  };
}
