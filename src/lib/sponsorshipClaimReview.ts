import { createHash } from 'node:crypto';

export type SponsorshipClaimDecision = 'confirmed_by_owner' | 'rejected_by_owner' | 'needs_more_evidence';
export interface SponsorshipClaimReviewInput {
  sourceEventId: string;
  sourceContentSha256: string;
  candidateIndex: number;
  decision: SponsorshipClaimDecision;
  note?: string;
}
export interface SponsorshipClaimReviewEvidence {
  sourceEventId: string;
  sourceContentSha256: string;
  candidateIndex: number;
  category: string;
  excerptSha256: string;
  decision: SponsorshipClaimDecision;
  note: string | null;
  ownerReviewedAt: string;
  automatedVerification: 'not_verified';
}

/** Validates an owner decision against a previously persisted trusted source_checked event. */
export function prepareSponsorshipClaimReview(input: SponsorshipClaimReviewInput, history: Array<Record<string, unknown>>, now = new Date()): SponsorshipClaimReviewEvidence {
  if (!/^[0-9a-f-]{36}$/i.test(input.sourceEventId)) throw new Error('A valid source capture event ID is required.');
  if (!/^[a-f0-9]{64}$/i.test(input.sourceContentSha256)) throw new Error('A valid captured source SHA-256 is required.');
  if (!Number.isInteger(input.candidateIndex) || input.candidateIndex < 0) throw new Error('A non-negative claim candidate index is required.');
  if (!['confirmed_by_owner','rejected_by_owner','needs_more_evidence'].includes(input.decision)) throw new Error('Unsupported owner claim decision.');
  const note = input.note?.trim() ?? '';
  if (note.length > 2000) throw new Error('Owner review note must be no longer than 2,000 characters.');
  const sourceEvents = history.filter(event =>
    String(event.event_type ?? event.eventType ?? '') === 'source_checked'
  );
  const latestSourceEvent = sourceEvents[sourceEvents.length - 1];
  const sourceEvent = sourceEvents.find(event =>
    String(event.event_id ?? event.eventId ?? '') === input.sourceEventId
  );
  if (sourceEvent && latestSourceEvent && sourceEvent !== latestSourceEvent) {
    throw new Error('The referenced source capture is stale; refresh the official source before reviewing claims.');
  }
  if (!sourceEvent) throw new Error('The referenced trusted source capture was not found in this opportunity history.');
  const alreadyReviewed = history.some(event => {
    if (String(event.event_type ?? event.eventType ?? '') !== 'eligibility_reviewed') return false;
    let reviewDetails = event.details_json ?? event.details;
    if (typeof reviewDetails === 'string') {
      try { reviewDetails = JSON.parse(reviewDetails); } catch { return false; }
    }
    const claimReview = (reviewDetails as Record<string, unknown> | null)?.claimReview as Record<string, unknown> | undefined;
    return claimReview?.sourceEventId === input.sourceEventId &&
      claimReview?.candidateIndex === input.candidateIndex;
  });
  if (alreadyReviewed) throw new Error('An owner decision already exists for this candidate in the referenced source capture.');
  let details = sourceEvent.details_json ?? sourceEvent.details;
  if (typeof details === 'string') {
    try { details = JSON.parse(details); } catch { throw new Error('Stored source capture evidence is malformed.'); }
  }
  const verification = (details as Record<string, unknown> | null)?.verification as Record<string, unknown> | undefined;
  const bundle = verification?.claimEvidence as Record<string, unknown> | undefined;
  if (!bundle || String(bundle.sourceContentSha256 ?? '') !== input.sourceContentSha256) {
    throw new Error('The source digest does not match the persisted capture evidence.');
  }
  const candidates = bundle.candidates;
  if (!Array.isArray(candidates) || input.candidateIndex >= candidates.length) throw new Error('Claim candidate was not found in the referenced source capture.');
  const candidate = candidates[input.candidateIndex] as Record<string, unknown>;
  if (candidate.verificationStatus !== 'not_verified' || candidate.reviewStatus !== 'human_verification_required') {
    throw new Error('Only unverified candidates awaiting human review can receive an owner decision.');
  }
  const excerpt = String(candidate.excerpt ?? '');
  if (!excerpt || excerpt.length > 500) throw new Error('Stored claim excerpt is invalid.');
  return {
    sourceEventId: input.sourceEventId,
    sourceContentSha256: input.sourceContentSha256,
    candidateIndex: input.candidateIndex,
    category: String(candidate.category ?? 'unknown'),
    excerptSha256: createHash('sha256').update(excerpt, 'utf8').digest('hex'),
    decision: input.decision,
    note: note || null,
    ownerReviewedAt: now.toISOString(),
    automatedVerification: 'not_verified',
  };
}
