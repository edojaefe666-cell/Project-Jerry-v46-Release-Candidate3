export type DispatchAttemptStatus = 'prepared' | 'dispatched' | 'succeeded' | 'failed' | 'ambiguous' | 'cancelled';
export type DispatchAttemptEvent =
  | { type: 'dispatch_started'; occurredAt: string }
  | { type: 'dispatch_succeeded'; occurredAt: string; evidenceReference: string }
  | { type: 'dispatch_failed'; occurredAt: string; evidenceReference: string }
  | { type: 'dispatch_ambiguous'; occurredAt: string; reason: string }
  | { type: 'dispatch_cancelled'; occurredAt: string; reason: string }
  | { type: 'ambiguous_reconciled'; occurredAt: string; outcome: 'succeeded' | 'failed'; evidenceReference: string };
export interface DispatchAttemptState { status: DispatchAttemptStatus; events: readonly DispatchAttemptEvent[] }
export type DispatchAttemptDecision =
  | { accepted: true; state: DispatchAttemptState }
  | { accepted: false; code: 'invalid_timestamp' | 'invalid_evidence' | 'invalid_reason' | 'illegal_transition' | 'duplicate_terminal_event' };

/** Pure lifecycle guard. Persistence, owner binding, idempotency and STOP-epoch checks belong to the transactional repository. It never authorizes adapter invocation. */
export function transitionDispatchAttempt(current: DispatchAttemptState, event: DispatchAttemptEvent): DispatchAttemptDecision {
  if (!Number.isFinite(Date.parse(event.occurredAt))) return { accepted: false, code: 'invalid_timestamp' };
  if ('evidenceReference' in event && !event.evidenceReference.trim()) return { accepted: false, code: 'invalid_evidence' };
  if ('reason' in event && !event.reason.trim()) return { accepted: false, code: 'invalid_reason' };
  let nextStatus: DispatchAttemptStatus;
  switch (event.type) {
    case 'dispatch_started':
      if (current.status !== 'prepared') return { accepted: false, code: 'illegal_transition' };
      nextStatus = 'dispatched'; break;
    case 'dispatch_succeeded':
      if (current.status !== 'dispatched') return { accepted: false, code: 'illegal_transition' };
      nextStatus = 'succeeded'; break;
    case 'dispatch_failed':
      if (current.status !== 'dispatched') return { accepted: false, code: 'illegal_transition' };
      nextStatus = 'failed'; break;
    case 'dispatch_ambiguous':
      if (current.status !== 'dispatched') return { accepted: false, code: 'illegal_transition' };
      nextStatus = 'ambiguous'; break;
    case 'dispatch_cancelled':
      if (current.status !== 'prepared') return { accepted: false, code: 'illegal_transition' };
      nextStatus = 'cancelled'; break;
    case 'ambiguous_reconciled':
      if (current.status !== 'ambiguous') return { accepted: false, code: 'illegal_transition' };
      nextStatus = event.outcome; break;
  }
  if (['succeeded', 'failed', 'cancelled'].includes(current.status)) return { accepted: false, code: 'duplicate_terminal_event' };
  return { accepted: true, state: { status: nextStatus, events: [...current.events, event] } };
}
