import { Router } from 'express';
import { resolveTxt } from 'node:dns/promises';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { createSharedOwnerRateLimiter } from '../db/rateLimitStore.ts';
import {
  createStoredDomainVerificationChallenge,
  getPendingDomainChallengeForProperty,
  verifyAndConsumeStoredDomainChallenge,
  getVerifiedDomainForProperty,
} from '../db/digitalDominanceDomainVerificationStore.ts';

export const digitalDominanceDomainVerificationRouter = Router();
digitalDominanceDomainVerificationRouter.use(requireAuth, (req: AuthRequest, res, next) => {
  const configuredOwnerUid = process.env.JERRY_OWNER_UID?.trim();
  if (!configuredOwnerUid) {
    res.status(503).json({ error: 'Jerry owner identity is not configured; domain management is disabled.' });
    return;
  }
  if (req.user?.uid !== configuredOwnerUid) {
    res.status(403).json({ error: 'Only the configured Jerry owner may manage verified domains.' });
    return;
  }
  next();
});

function ownerUid(req: AuthRequest): string {
  const uid = req.user?.uid?.trim();
  if (!uid) throw new Error('Authenticated Jerry owner identity is required.');
  return uid;
}

digitalDominanceDomainVerificationRouter.post('/challenges', createSharedOwnerRateLimiter('digital-domain-proof', 20, 60 * 60 * 1000), async (req: AuthRequest, res) => {
  try {
    const result = await createStoredDomainVerificationChallenge({
      authenticatedOwnerUid: ownerUid(req),
      propertyId: String(req.body?.propertyId ?? ''),
      domain: String(req.body?.domain ?? ''),
    });
    res.status(201).json({
      challengeId: result.challenge.challengeId,
      propertyId: result.challenge.propertyId,
      domain: result.challenge.domain,
      recordType: result.instructions.recordType,
      recordName: result.instructions.recordName,
      recordValue: result.instructions.recordValue,
      expiresAt: result.instructions.expiresAt,
    });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not create domain verification challenge.' });
  }
});

digitalDominanceDomainVerificationRouter.post('/challenges/:challengeId/verify', createSharedOwnerRateLimiter('digital-domain-proof', 20, 60 * 60 * 1000), async (req: AuthRequest, res) => {
  try {
    const uid = ownerUid(req);
    const propertyId = String(req.body?.propertyId ?? '');
    const challengeId = req.params.challengeId;
    const challenge = await getPendingDomainChallengeForProperty({
      authenticatedOwnerUid: uid, propertyId, challengeId,
    });
    if (!challenge) {
      res.status(404).json({ verified: false, error: 'Pending domain challenge was not found for this owner and property.' });
      return;
    }
    let records: string[][];
    try {
      records = await resolveTxt(challenge.recordName);
    } catch {
      res.status(409).json({ verified: false, error: 'DNS TXT proof is not visible yet. Confirm the record and retry.' });
      return;
    }
    const observedTxtRecords = records.map(parts => parts.join(''));
    const result = await verifyAndConsumeStoredDomainChallenge({
      authenticatedOwnerUid: uid, propertyId, challengeId, observedTxtRecords,
    });
    if (!result.verified) {
      res.status(409).json({ verified: false, error: 'DNS proof did not match, expired, or was already consumed.' });
      return;
    }
    res.status(200).json({ verified: true, propertyId, domain: result.domain });
  } catch (error) {
    res.status(400).json({ verified: false, error: error instanceof Error ? error.message : 'Domain verification failed.' });
  }
});

digitalDominanceDomainVerificationRouter.get('/properties/:propertyId', async (req: AuthRequest, res) => {
  try {
    const result = await getVerifiedDomainForProperty({
      authenticatedOwnerUid: ownerUid(req), propertyId: req.params.propertyId,
    });
    if (!result) {
      res.status(404).json({ verified: false });
      return;
    }
    res.status(200).json({ verified: true, ...result });
  } catch (error) {
    res.status(400).json({ error: error instanceof Error ? error.message : 'Could not read verified domain.' });
  }
});
