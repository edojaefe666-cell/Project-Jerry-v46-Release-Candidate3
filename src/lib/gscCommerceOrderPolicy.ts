export type GscOrderStatus =
  | 'proposal_draft' | 'proposal_approved' | 'awaiting_payment' | 'paid'
  | 'in_fulfillment' | 'delivered' | 'accepted' | 'cancelled' | 'refunded';

export interface GscOrderTransitionEvidence {
  ownerUid: string;
  actorUid: string;
  ownerApprovalRef?: string;
  paymentReference?: string;
  paymentVerified?: boolean;
  deliveryReference?: string;
  customerAcceptanceReference?: string;
  refundReference?: string;
  refundVerified?: boolean;
}

/** Validates a state transition; callers must persist it transactionally with an append-only event. */
export function validateGscOrderTransition(
  current: GscOrderStatus,
  next: GscOrderStatus,
  evidence: GscOrderTransitionEvidence
): void {
  if (!evidence || !evidence.ownerUid?.trim() || evidence.actorUid !== evidence.ownerUid) {
    throw new Error('Only the authenticated configured owner may change an order.');
  }
  const allowed: Record<GscOrderStatus, readonly GscOrderStatus[]> = {
    proposal_draft: ['proposal_approved', 'cancelled'],
    proposal_approved: ['awaiting_payment', 'cancelled'],
    awaiting_payment: ['paid', 'cancelled'],
    paid: ['in_fulfillment', 'refunded'],
    in_fulfillment: ['delivered', 'refunded'],
    delivered: ['accepted', 'refunded'],
    accepted: ['refunded'],
    cancelled: [],
    refunded: []
  };
  if (!allowed[current]?.includes(next)) throw new Error('Order status transition is not permitted.');
  if (next === 'proposal_approved' && !evidence.ownerApprovalRef?.trim()) {
    throw new Error('A recorded owner approval reference is required for proposal approval.');
  }
  if (next === 'awaiting_payment' && !evidence.ownerApprovalRef?.trim()) {
    throw new Error('Approved proposal evidence is required before requesting payment.');
  }
  if (next === 'paid' && (evidence.paymentVerified !== true || !evidence.paymentReference?.trim())) {
    throw new Error('Only independently verified payment settlement may mark an order paid.');
  }
  if (next === 'delivered' && !evidence.deliveryReference?.trim()) {
    throw new Error('A durable deliverable reference is required before marking an order delivered.');
  }
  if (next === 'accepted' && !evidence.customerAcceptanceReference?.trim()) {
    throw new Error('Customer acceptance evidence is required before closing an order.');
  }
  if (next === 'refunded' && (evidence.refundVerified !== true || !evidence.refundReference?.trim())) {
    throw new Error('Only independently verified refunds may mark an order refunded.');
  }
}
