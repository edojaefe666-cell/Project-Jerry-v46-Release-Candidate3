export interface OwnerSubmittedSponsorshipDraft {
  proposalText: string;
  sourceCheckedAt: string;
  fitScore: null;
  evidence: Record<string, unknown>;
}

/**
 * Client-generated fit scores and source attestations are not independent proof.
 * Persist the draft, but deliberately downgrade those assertions to unverified
 * owner-supplied metadata until a trusted server-side verifier exists.
 */
export function prepareOwnerSubmittedSponsorshipDraft(input: {
  proposalText: unknown;
  sourceCheckedAt: unknown;
  fitScore?: unknown;
  evidence?: unknown;
}, now = new Date()): OwnerSubmittedSponsorshipDraft {
  if (typeof input.proposalText !== 'string' || !input.proposalText.trim() || input.proposalText.length > 50_000) {
    throw new Error('Proposal text must contain 1–50,000 characters.');
  }
  if (typeof input.sourceCheckedAt !== 'string' || !Number.isFinite(Date.parse(input.sourceCheckedAt))) {
    throw new Error('A valid owner-attested source-check timestamp is required.');
  }
  if (!Number.isFinite(now.getTime())) throw new Error('Server timestamp is invalid.');
  const evidence = input.evidence;
  if (evidence !== undefined && (!evidence || Array.isArray(evidence) || typeof evidence !== 'object')) {
    throw new Error('Evidence metadata must be an object.');
  }
  const serialized = JSON.stringify(evidence ?? {});
  if (serialized.length > 20_000) throw new Error('Evidence metadata exceeds the 20,000-character limit.');
  return {
    proposalText: input.proposalText,
    // This is the server's record time, not proof that the source was checked.
    sourceCheckedAt: now.toISOString(),
    // Never accept a browser-computed score as a trusted database fit score.
    fitScore: null,
    evidence: {
      trustClassification: 'owner_supplied_unverified_assertions',
      independentSourceVerification: false,
      ownerAttestedSourceCheckedAt: input.sourceCheckedAt,
      ownerSubmittedFitScore: Number.isInteger(input.fitScore) && Number(input.fitScore) >= 0 && Number(input.fitScore) <= 100
        ? Number(input.fitScore) : null,
      ownerSubmittedEvidence: evidence ?? {},
    },
  };
}
