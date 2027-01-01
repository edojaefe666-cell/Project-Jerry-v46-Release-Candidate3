import { createHash } from 'node:crypto';

const REQUIRED_CATEGORIES = ['eligibility', 'geography', 'deadline', 'funding', 'fees'] as const;
type Category = typeof REQUIRED_CATEGORIES[number];

export interface SponsorshipProposalEvidenceGateResult {
  ready: boolean;
  blockers: string[];
  snapshot?: {
    sourceEventId: string;
    sourceContentSha256: string;
    sourceUrl: string;
    fetchedAt: string;
    ownerUid: string;
    reviewedCandidateCount: number;
    categories: Category[];
    decisionEventIds: string[];
    capturedAt: string;
    automatedVerification: 'not_verified';
  };
}

function parseDetails(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { throw new Error('Stored sponsorship review event JSON is malformed.'); }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

/** Proposal-save gate: requires complete, current, source-bound owner review for every required claim category. */
export function evaluateSponsorshipProposalEvidenceGate(
  history: Array<Record<string, unknown>>,
  ownerUid: string,
  now = new Date(),
): SponsorshipProposalEvidenceGateResult {
  const blockers: string[] = [];
  if (!ownerUid.trim()) return { ready: false, blockers: ['Authenticated owner identity is required.'] };
  if (!Number.isFinite(now.getTime())) return { ready: false, blockers: ['Server clock is invalid.'] };
  const sourceEvents = history.filter(event => String(event.event_type ?? event.eventType ?? '') === 'source_checked');
  const latest = sourceEvents[sourceEvents.length - 1];
  if (!latest) return { ready: false, blockers: ['Capture the official programme source before saving a proposal.'] };
  const sourceEventId = String(latest.event_id ?? latest.eventId ?? '');
  const sourceDetails = parseDetails(latest.details_json ?? latest.details);
  const verification = sourceDetails.verification as Record<string, unknown> | undefined;
  const bundle = verification?.claimEvidence as Record<string, unknown> | undefined;
  if (!bundle || !/^[a-f0-9]{64}$/i.test(String(bundle.sourceContentSha256 ?? ''))) {
    return { ready: false, blockers: ['Latest official-source capture has no valid claim-evidence digest.'] };
  }
  const sourceContentSha256 = String(bundle.sourceContentSha256);
  const fetchedAt = String(bundle.fetchedAt ?? '');
  const fetchedMs = Date.parse(fetchedAt);
  if (!Number.isFinite(fetchedMs) || fetchedMs > now.getTime()) blockers.push('Latest source capture timestamp is invalid or in the future.');
  else if (now.getTime() - fetchedMs > 30 * 24 * 60 * 60 * 1000) blockers.push('Latest source capture is older than 30 days; refresh official programme evidence.');
  const sourceUrl = String(bundle.sourceUrl ?? '');
  if (!/^https:\/\//i.test(sourceUrl)) blockers.push('Latest claim evidence is not bound to an HTTPS source URL.');
  const candidates = Array.isArray(bundle.candidates) ? bundle.candidates as Array<Record<string, unknown>> : [];
  const missingCategories = REQUIRED_CATEGORIES.filter(category => !candidates.some(candidate => candidate.category === category));
  for (const category of missingCategories) blockers.push(`No extractable ${category} passage exists in the latest source capture; review the official terms manually and capture sufficient source evidence before proposal drafting.`);
  if (!candidates.length) blockers.push('The latest source capture contains no claim candidates.');
  const reviewEvents = history.filter(event => String(event.event_type ?? event.eventType ?? '') === 'eligibility_reviewed');
  const decisionEventIds: string[] = [];
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const excerpt = String(candidate.excerpt ?? '');
    const excerptSha256 = createHash('sha256').update(excerpt, 'utf8').digest('hex');
    const matching = reviewEvents.filter(event => {
      const details = parseDetails(event.details_json ?? event.details);
      const review = details.claimReview as Record<string, unknown> | undefined;
      return review?.sourceEventId === sourceEventId &&
        review?.sourceContentSha256 === sourceContentSha256 &&
        review?.candidateIndex === index;
    });
    const validMatching = matching.filter(event => {
      const details = parseDetails(event.details_json ?? event.details);
      const review = details.claimReview as Record<string, unknown> | undefined;
      return String(event.actor_uid ?? '') === ownerUid &&
        event.evidence_reference === excerptSha256 &&
        review?.excerptSha256 === excerptSha256 &&
        review?.category === candidate.category &&
        review?.decision === 'confirmed_by_owner' &&
        review?.automatedVerification === 'not_verified';
    });
    // More than one decision is ambiguous even if one of them says confirmed.
    const valid = matching.length === 1 && validMatching.length === 1 ? validMatching[0] : undefined;
    if (!valid) {
      const decisions = matching.map(event => {
        const details = parseDetails(event.details_json ?? event.details);
        return String((details.claimReview as Record<string, unknown> | undefined)?.decision ?? 'invalid');
      });
      blockers.push(`Claim candidate ${index + 1} (${String(candidate.category ?? 'unknown')}) lacks a valid confirmed owner review for the latest source capture${decisions.length ? `: ${decisions.join(', ')}` : ''}.`);
    } else {
      decisionEventIds.push(String(valid.event_id ?? valid.eventId ?? ''));
    }
  }
  if (blockers.length) return { ready: false, blockers: [...new Set(blockers)] };
  return {
    ready: true,
    blockers: [],
    snapshot: {
      sourceEventId,
      sourceContentSha256,
      sourceUrl,
      fetchedAt,
      ownerUid,
      reviewedCandidateCount: candidates.length,
      categories: [...REQUIRED_CATEGORIES],
      decisionEventIds,
      capturedAt: now.toISOString(),
      automatedVerification: 'not_verified',
    },
  };
}
