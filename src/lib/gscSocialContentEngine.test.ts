import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildGscSocialContentPlan,
  validateGscSocialContentRequest,
  type GscSocialContentRequest
} from './gscSocialContentEngine.ts';

const now = Date.parse('2026-12-01T12:00:00.000Z');

function request(overrides: Partial<GscSocialContentRequest> = {}): GscSocialContentRequest {
  return {
    brandName: 'Jerry Global',
    offerName: 'Workflow Assistant',
    audience: 'small business teams',
    customerProblem: 'manual task coordination',
    valueProposition: 'a clearer way to organize repeatable work',
    callToAction: 'Join the early access list',
    platforms: ['instagram', 'tiktok', 'youtube_shorts', 'linkedin', 'facebook', 'x', 'pinterest'],
    facts: [{
      claim: 'The prototype supports task lists and owner review.',
      sourceUrl: 'https://example.com/product-notes',
      observedAt: '2026-12-01T11:00:00.000Z'
    }],
    ...overrides
  };
}

test('creates platform-specific drafts for all supported social channels', () => {
  const plan = buildGscSocialContentPlan(request(), now);
  assert.equal(plan.drafts.length, 7);
  assert.deepEqual(plan.drafts.map(draft => draft.platform), [
    'instagram', 'tiktok', 'youtube_shorts', 'linkedin', 'facebook', 'x', 'pinterest'
  ]);
  assert.ok(plan.drafts.every(draft => draft.status === 'draft' && draft.publishingAuthorized === false));
  assert.ok(plan.drafts.every(draft => draft.sourceReferences.includes('https://example.com/product-notes')));
  assert.equal(plan.published, false);
  assert.equal(plan.publishingAuthorized, false);
  assert.equal(plan.approvalRequiredBeforePublishing, true);
});

test('X draft stays within the 280-character post limit', () => {
  const plan = buildGscSocialContentPlan(request({
    platforms: ['x'],
    customerProblem: 'a very long workflow problem '.repeat(12),
    valueProposition: 'a detailed value proposition '.repeat(12),
    callToAction: 'Read more'
  }), now);
  assert.ok(plan.drafts[0].body.length <= 280);
});

test('sourced facts remain attached and no performance guarantee is invented', () => {
  const plan = buildGscSocialContentPlan(request(), now);
  const draftText = plan.drafts.map(draft => draft.body).join('\n');
  assert.ok(draftText.includes('The prototype supports task lists and owner review.'));
  assert.match(plan.disclaimer, /No reach, sales or ranking outcome is guaranteed/);
});

test('rejects unsupported or duplicate platforms and missing evidence', () => {
  assert.throws(() => validateGscSocialContentRequest(request({ platforms: ['instagram', 'instagram'] }), now), /supported social platforms/);
  assert.throws(() => validateGscSocialContentRequest(request({ platforms: ['snapchat' as never] }), now), /supported social platforms/);
  assert.throws(() => validateGscSocialContentRequest(request({ facts: [] }), now), /sourced facts/);
});

test('rejects insecure source links and future-dated facts', () => {
  assert.throws(() => validateGscSocialContentRequest(request({
    facts: [{ claim: 'Claim', sourceUrl: 'http://example.com', observedAt: '2026-12-01T11:00:00.000Z' }]
  }), now), /HTTPS/);
  assert.throws(() => validateGscSocialContentRequest(request({
    facts: [{ claim: 'Claim', sourceUrl: 'https://example.com', observedAt: '2027-01-01T00:00:00.000Z' }]
  }), now), /future/);
});
