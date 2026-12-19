export interface OwnerLifecycleRequest {
  generation: number;
  ownerUid: string | null;
}

/**
 * Prevents asynchronous owner-scoped work from publishing results after an
 * account switch or component lifecycle change.
 */
export function isOwnerLifecycleCurrent(
  request: OwnerLifecycleRequest,
  currentGeneration: number,
  currentOwnerUid: string | null,
  authenticatedOwnerUid: string | null,
): boolean {
  return request.generation === currentGeneration &&
    request.ownerUid === currentOwnerUid &&
    request.ownerUid === authenticatedOwnerUid;
}
