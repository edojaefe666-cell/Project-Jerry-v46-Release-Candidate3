import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOpportunityTaskPlan } from './opportunityTaskAdapter.ts';
import type { OpportunityAlert } from './types';

const alert = (opportunityType: NonNullable<OpportunityAlert['opportunityType']>): OpportunityAlert => ({
  id: 'opportunity-123', interestTopic: 'AI services', title: 'Test opportunity', kind: 'Business',
  summary: 'Source-supported summary', profitabilityAnalysis: 'Unknown until validated',
  riskAnalysis: 'Eligibility not yet checked', estimatedCapitalUsd: 0, opportunityType,
  countryAvailability: ['US','NG'], upfrontCostUsd: null, eligibilityEvidence: 'not_verified',
  eligibilityStatus: 'not_verified', executionReadiness: 'research_only', verifiedSources: [],
  sourceReferences: [{title:'Official-looking page, not verified',uri:'https://example.com/opportunity',publishedDate:null}],
  nextAction: 'Verify the source', status: 'new', createdAt: '2026-12-20T00:00:00.000Z',
});

test('creates deterministic owner-scoped tasks for each income opportunity type', () => {
  const expected = new Map([
    ['paid_work','prepare_offer'], ['productized_service','prepare_offer'],
    ['sponsorship','prepare_sponsorship_proposal'], ['grant','prepare_grant_application'],
    ['affiliate','prepare_offer'], ['free_airdrop','review_airdrop_requirements'], ['other','research_opportunity'],
  ]);
  for (const [kind, action] of expected) {
    const plan = buildOpportunityTaskPlan({ownerUid:'owner-1',alert:alert(kind as NonNullable<OpportunityAlert['opportunityType']>)});
    assert.equal(plan.length,3);
    assert.equal(plan[0].action,'verify_official_source');
    assert.equal(plan[0].status,'ready');
    assert.equal(plan[1].action,'assess_eligibility');
    assert.equal(plan[1].status,'blocked');
    assert.equal(plan[2].action,action);
    assert.equal(plan[2].status,'blocked');
    assert.equal(plan.every(task=>task.requiresOwnerApproval===false && task.externalSideEffect===false),true);
  }
});

test('same owner and opportunity produce stable idempotency keys', () => {
  const first = buildOpportunityTaskPlan({ownerUid:'owner-1',alert:alert('sponsorship')});
  const second = buildOpportunityTaskPlan({ownerUid:'owner-1',alert:alert('sponsorship')});
  assert.deepEqual(first.map(x=>x.idempotencyKey),second.map(x=>x.idempotencyKey));
  assert.notEqual(first[0].idempotencyKey,buildOpportunityTaskPlan({ownerUid:'owner-2',alert:alert('sponsorship')})[0].idempotencyKey);
});

test('retrieved references never become verified official sources or country eligibility', () => {
  const plan = buildOpportunityTaskPlan({ownerUid:'owner-1',alert:alert('free_airdrop')});
  assert.equal(plan[0].status,'ready');
  assert.equal(plan[0].sourceUrls[0],'https://example.com/opportunity');
  assert.equal(plan[1].status,'blocked');
  assert.match(plan[1].blockedReason ?? '',/authoritative eligibility evidence/);
  assert.deepEqual(plan[0].countryAvailability,['US','NG']);
});

test('rejects missing owner and opportunity identity', () => {
  assert.throws(()=>buildOpportunityTaskPlan({ownerUid:' ',alert:alert('grant')}),/authenticated owner/);
  assert.throws(()=>buildOpportunityTaskPlan({ownerUid:'owner-1',alert:{...alert('grant'),id:''}}),/opportunity identifier/);
});
