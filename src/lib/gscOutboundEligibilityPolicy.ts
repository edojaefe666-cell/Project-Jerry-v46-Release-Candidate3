export type GscOutboundPermission = 'unknown' | 'opted_in' | 'opted_out' | 'public_business_contact';

export interface GscOutboundEligibilityInput {
  prospectId: string;
  offerId: string;
  offerStatus: 'draft' | 'pending_owner_approval' | 'approved' | 'paused';
  ownerApprovalRef?: string | null;
  ownerCommercialAuthorizationRef?: string | null;
  permission: GscOutboundPermission;
  permissionEvidenceRef?: string | null;
  permissionRecordedAt?: string | null;
  suppressed: boolean;
  contactEmailPresent: boolean;
  sourceObservedAt: string;
  now?: number;
  maxEvidenceAgeMs?: number;
  priorContactForOffer?: boolean;
}

export interface GscOutboundEligibility {
  eligible: boolean;
  reason: string;
  requiresUnsubscribeMechanism: true;
  spendAuthorized: false;
  checkoutAuthorized: false;
}

/**
 * Fail-closed preflight for one-to-one commercial contact. Owner authorization
 * does not override a recipient's opt-out, local law, source quality or offer
 * approval. This policy does not send a message or create a contact attempt.
 */
export function assessGscOutboundEligibility(input: GscOutboundEligibilityInput): GscOutboundEligibility {
  const blocked = (reason: string): GscOutboundEligibility => ({
    eligible: false, reason, requiresUnsubscribeMechanism: true,
    spendAuthorized: false, checkoutAuthorized: false,
  });
  if (!input || !input.prospectId?.trim() || !input.offerId?.trim()) return blocked('Prospect and offer references are required.');
  if (input.offerStatus !== 'approved' || !input.ownerApprovalRef?.trim()) return blocked('The specific offer lacks recorded owner approval.');
  if (!input.ownerCommercialAuthorizationRef?.trim()) return blocked('Owner commercial-contact authorization evidence is missing.');
  if (input.suppressed || input.permission === 'opted_out') return blocked('The recipient is suppressed or opted out.');
  if (!input.contactEmailPresent) return blocked('No verified business contact address is available.');
  if (input.permission === 'unknown') return blocked('Contact permission is unknown.');
  const now = input.now ?? Date.now();
  if (!Number.isFinite(now)) return blocked('Current time is invalid.');
  if (input.permission === 'opted_in') {
    const permissionRecordedAt = input.permissionRecordedAt ? Date.parse(input.permissionRecordedAt) : Number.NaN;
    if (!input.permissionEvidenceRef?.trim() || !Number.isFinite(permissionRecordedAt)) {
      return blocked('Recorded opt-in evidence and timestamp are required.');
    }
    if (permissionRecordedAt > now) {
      return blocked('Opt-in evidence is future-dated and cannot authorize contact.');
    }
  }
  if (input.permission === 'public_business_contact' && !input.permissionEvidenceRef?.trim()) {
    return blocked('Evidence that the address is a public business contact is required.');
  }
  const maxAge = input.maxEvidenceAgeMs ?? 30 * 24 * 60 * 60 * 1000;
  const observed = Date.parse(input.sourceObservedAt);
  if (!Number.isFinite(now) || !Number.isFinite(maxAge) || maxAge < 0 ||
      !Number.isFinite(observed) || observed > now || now - observed > maxAge) {
    return blocked('Prospect evidence is invalid, future-dated or stale.');
  }
  if (input.priorContactForOffer) return blocked('A contact attempt already exists for this prospect and offer; deduplicate before retrying.');
  return {
    eligible: true,
    reason: 'Preflight passed. Send only a relevant, truthful one-to-one message with a working opt-out path and jurisdiction-specific compliance checks.',
    requiresUnsubscribeMechanism: true,
    spendAuthorized: false,
    checkoutAuthorized: false,
  };
}
