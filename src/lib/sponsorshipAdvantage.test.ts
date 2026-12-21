import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSponsorshipResearchBrief } from './sponsorshipAdvantage';

test('prioritizes the approved US, Nigeria, worldwide sponsorship rollout', () => {
  const brief = buildSponsorshipResearchBrief(['AI workflow automation']);
  assert.deepEqual(brief.marketOrder, ['united_states', 'nigeria', 'worldwide']);
  assert.match(brief.searchQuery, /United States opportunities first, Nigeria second, then worldwide/);
});

test('turns Jerry capabilities into sponsor-specific, measurable value exchanges', () => {
  const brief = buildSponsorshipResearchBrief(['AI assistant', 'SME productivity']);
  assert.ok(brief.defensiblePositioning.some((item) => /execution-oriented AI assistant/.test(item)));
  assert.ok(brief.defensiblePositioning.some((item) => /prospect research and qualification/.test(item)));
  assert.ok(brief.sponsorValueExchanges.some((item) => /time-bounded pilot/.test(item)));
  assert.ok(brief.sponsorValueExchanges.some((item) => /milestone report/.test(item)));
  assert.ok(brief.sponsorshipModelPatterns.some((item) => /Open-source and developer ecosystem/.test(item)));
  assert.ok(brief.sponsorshipModelPatterns.some((item) => /Corporate accelerators and innovation pilots/.test(item)));
  assert.ok(brief.sponsorFitCriteria.some((item) => /early-stage or pre-revenue/.test(item)));
});

test('keeps unverified product, platform and financial claims out of sponsor positioning', () => {
  const brief = buildSponsorshipResearchBrief([]);
  assert.ok(brief.defensiblePositioning.some((item) => /do not claim all four are production-ready/.test(item)));
  assert.ok(brief.disqualifiers.some((item) => /Flutterwave live payments/.test(item)));
  assert.ok(brief.disqualifiers.some((item) => /pledges as cash/.test(item)));
  assert.ok(brief.disqualifiers.some((item) => /without owner authorization/.test(item)));
  assert.ok(brief.evidenceRequired.some((item) => /reconciled ledger/.test(item)));
});

test('requires official eligibility, dates, benefits and no-fee evidence', () => {
  const brief = buildSponsorshipResearchBrief(['developer tools']);
  assert.match(brief.searchQuery, /official application URL/);
  assert.ok(brief.sponsorFitCriteria.some((item) => /No mandatory upfront payment/.test(item)));
  assert.ok(brief.evidenceRequired.some((item) => /Official programme URL/.test(item)));
  assert.match(brief.modelInstructions, /do not invent URLs, amounts, deadlines or eligibility/);
});

test('normalizes empty and excessive interest lists safely', () => {
  const empty = buildSponsorshipResearchBrief([]);
  assert.match(empty.searchQuery, /AI workflow automation and business productivity/);
  const many = buildSponsorshipResearchBrief(Array.from({ length: 30 }, (_, index) => `topic-${index}`));
  assert.equal(many.searchQuery.includes('topic-19'), true);
  assert.equal(many.searchQuery.includes('topic-20'), false);
});
