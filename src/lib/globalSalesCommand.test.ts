import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GLOBAL_SALES_COMMAND_CONFIG, validateGscOpportunity, scoreGscOpportunity,
  mayExecuteGscCampaign, GSC_OWNER_APPROVAL_REQUIRED
} from './globalSalesCommand.ts';

const now = Date.parse('2026-12-01T12:00:00.000Z');
const opportunity = {
  id: 'gsc-001', title: 'Example software offer',
  customerProblem: 'Small teams need a simple workflow tool', market: 'Worldwide',
  offerType: 'software' as const, salesModel: 'affiliate' as const,
  evidence: [{source:'https://example.org/research', observedAt:'2026-12-01T11:00:00.000Z', confidence:0.8}],
  approvalStatus: 'pending_owner_approval' as const, nextAction: 'Validate supplier terms'
};

test('captures both brands, both offer types and all four sales models', () => {
  assert.deepEqual(GLOBAL_SALES_COMMAND_CONFIG.brands, ['personal','company']);
  assert.deepEqual(GLOBAL_SALES_COMMAND_CONFIG.offerTypes, ['digital_product','software','productized_service']);
  assert.deepEqual(GLOBAL_SALES_COMMAND_CONFIG.salesModels, ['direct_digital','affiliate','reseller','dropshipping']);
  assert.equal(GLOBAL_SALES_COMMAND_CONFIG.market, 'worldwide');
  assert.equal(GLOBAL_SALES_COMMAND_CONFIG.mobileFirst, true);
});

test('accepts a productized service as a first-class sellable offer type', () => {\n  const service = { ...opportunity, offerType: 'productized_service' as const };\n  assert.doesNotThrow(() => validateGscOpportunity(service));\n});\n\ntest('validates evidence-backed opportunities and ranks deterministically', () => {
  validateGscOpportunity(opportunity);
  assert.equal(scoreGscOpportunity(opportunity, now), 60);
  assert.throws(() => validateGscOpportunity({...opportunity, evidence:[]}), /evidence/);
  assert.throws(() => validateGscOpportunity({...opportunity, estimatedValueMinor:-1}), /Estimated value/);
});

test('rejects invalid evidence confidence and malformed currencies', () => {
  assert.throws(() => validateGscOpportunity({...opportunity, evidence:[{...opportunity.evidence[0], confidence:2}]}), /Evidence/);
  assert.throws(() => validateGscOpportunity({...opportunity, currency:'US'}), /Currency/);
});

test('campaign execution requires exact approved scope, channel, budget and expiry', () => {
  const scope = {approved:true, campaignId:'cmp-1', allowedChannels:['email'], maxSpendMinor:5000, currency:'USD', expiresAt:'2026-12-02T00:00:00.000Z'};
  const input = {campaignId:'cmp-1', channel:'email', spendMinor:0, currency:'USD', now};
  assert.equal(mayExecuteGscCampaign(scope, input), true);
  assert.equal(mayExecuteGscCampaign({...scope, approved:false}, input), false);
  assert.equal(mayExecuteGscCampaign(scope, {...input, channel:'social'}), false);
  assert.equal(mayExecuteGscCampaign(scope, {...input, spendMinor:5001}), false);
  assert.equal(mayExecuteGscCampaign(scope, {...input, currency:'NGN'}), false);
  assert.equal(mayExecuteGscCampaign({...scope, expiresAt:'2026-12-01T11:59:59.000Z'}, input), false);
});

test('lists financial actions that always require explicit owner approval', () => {
  assert.ok(GSC_OWNER_APPROVAL_REQUIRED.includes('spend'));
  assert.ok(GSC_OWNER_APPROVAL_REQUIRED.includes('contract'));
  assert.ok(GSC_OWNER_APPROVAL_REQUIRED.includes('paid_infrastructure'));
});
