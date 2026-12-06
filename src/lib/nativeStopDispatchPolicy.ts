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
