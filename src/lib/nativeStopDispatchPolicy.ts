export function nativeStopDispatchKey(ownerUid: string, requestId: string): string {
  return `${ownerUid}:${requestId}`;
}

export function shouldDispatchPendingNativeStop(
  currentDispatchKey: string | null,
  ownerUid: string,
  requestId: string,
): boolean {
  return currentDispatchKey !== nativeStopDispatchKey(ownerUid, requestId);
}


/**
 * Coalesces native STOP replays that arrive before the native retry interval.
 * A later delivery is allowed so failed token/network attempts can recover.
 */
export function shouldDispatchNativeStopDelivery(
  lastAttemptAt: number | null,
  now: number,
  minimumIntervalMs = 5_000,
): boolean {
  if (lastAttemptAt === null) return true;
  if (!Number.isFinite(lastAttemptAt) || !Number.isFinite(now)) return false;
  if (!Number.isFinite(minimumIntervalMs) || minimumIntervalMs < 0) return false;
  return now >= lastAttemptAt && now - lastAttemptAt >= minimumIntervalMs;
}
