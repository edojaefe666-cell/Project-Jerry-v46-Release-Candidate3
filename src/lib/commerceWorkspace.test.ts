import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canContactProspect,
  canQueueProspectForOwnerReview,
  loadCommerceWorkspace,
  type CommerceWorkspaceApi,
  type WorkspaceProspect,
} from './commerceWorkspace.js';

const prospect = (overrides: Partial<WorkspaceProspect> = {}): WorkspaceProspect => ({
  id: 'prospect-1',
  sourceType: 'public_web',
  sourceReference: 'https://example.com/problem',
  sourceObservedAt: '2026-12-21T00:00:00.000Z',
  evidenceSummary: 'Documented manual workflow',
  confidenceScore: 70,
  countryCode: 'NG',
  customerSegment: 'small_business',
  buyerProblem: 'manual order processing',
  stage: 'qualified',
  contactPermissionStatus: 'unknown',
  suppressed: false,
  nextAction: 'verify business need',
  createdAt: '2026-12-21T00:00:00.000Z',
  updatedAt: '2026-12-21T00:00:00.000Z',
  ...overrides,
});

const api: CommerceWorkspaceApi = {
  listOffers: async () => ({ offers: [{ id: 'offer-1', brand: 'company', offerType: 'productized_service', salesModel: 'direct_digital', title: 'Workflow audit', status: 'approved', amountMinorUnits: '10000', currency: 'USD', eligibleCountries: ['NG'], termsVersion: 'v1' }] }),
  listProspects: async () => ({ prospects: [prospect()], outboundMessagingEnabled: false }),
  listCustomers: async () => ({ customers: [{ id: 'customer-1', displayName: 'Example Ltd', countryCode: 'NG', createdAt: '2026-12-21T00:00:00.000Z' }] }),
  listOrders: async () => ({ orders: [] }),
};

test('loads one shared commercial snapshot and keeps financial actions disabled', async () => {
  const snapshot = await loadCommerceWorkspace(api, () => new Date('2026-12-21T12:00:00.000Z'));
  assert.equal(snapshot.state, 'ready');
  assert.equal(snapshot.offers.length, 1);
  assert.equal(snapshot.prospects.length, 1);
  assert.equal(snapshot.customers.length, 1);
  assert.deepEqual(snapshot.failedSections, []);
  assert.equal(snapshot.safeguards.outboundMessagingEnabled, false);
  assert.equal(snapshot.safeguards.checkoutEnabled, false);
  assert.equal(snapshot.safeguards.paymentActionsAuthorized, false);
  assert.equal(snapshot.safeguards.withdrawalsAuthorized, false);
  assert.equal(snapshot.loadedAt, '2026-12-21T12:00:00.000Z');
});

test('reports partial failures instead of pretending failed sections are empty business data', async () => {
  const partialApi: CommerceWorkspaceApi = {
    ...api,
    listCustomers: async () => { throw new Error('network unavailable'); },
  };
  const snapshot = await loadCommerceWorkspace(partialApi);
  assert.equal(snapshot.state, 'partial');
  assert.deepEqual(snapshot.failedSections, ['customers']);
  assert.equal(snapshot.customers.length, 0);
});

test('reports complete unavailability when every section fails', async () => {
  const broken: CommerceWorkspaceApi = {
    listOffers: async () => { throw new Error('offline'); },
    listProspects: async () => { throw new Error('offline'); },
    listCustomers: async () => { throw new Error('offline'); },
    listOrders: async () => { throw new Error('offline'); },
  };
  const snapshot = await loadCommerceWorkspace(broken);
  assert.equal(snapshot.state, 'unavailable');
  assert.equal(snapshot.failedSections.length, 4);
});

test('unknown permission can be reviewed but never contacted', () => {
  const candidate = prospect();
  assert.equal(canQueueProspectForOwnerReview(candidate), true);
  assert.equal(canContactProspect(candidate), false);
});

test('explicit opt-in or public business contact is required and suppression always wins', () => {
  assert.equal(canContactProspect(prospect({ contactPermissionStatus: 'opted_in' })), true);
  assert.equal(canContactProspect(prospect({ contactPermissionStatus: 'public_business_contact' })), true);
  assert.equal(canContactProspect(prospect({ contactPermissionStatus: 'opted_out' })), false);
  assert.equal(canContactProspect(prospect({ contactPermissionStatus: 'opted_in', suppressed: true })), false);
  assert.equal(canQueueProspectForOwnerReview(prospect({ suppressed: true })), false);
  assert.equal(canQueueProspectForOwnerReview(prospect({ stage: 'disqualified' })), false);
});


test('fails closed if the prospect service does not explicitly disable outbound messaging', async () => {
  const unsafeApi: CommerceWorkspaceApi = {
    ...api,
    listProspects: async () => ({
      prospects: [prospect({ contactPermissionStatus: 'opted_in' })],
      outboundMessagingEnabled: true as false,
    }),
  };
  const snapshot = await loadCommerceWorkspace(unsafeApi);
  assert.equal(snapshot.state, 'partial');
  assert.deepEqual(snapshot.failedSections, ['prospects']);
  assert.deepEqual(snapshot.prospects, []);
  assert.equal(snapshot.safeguards.outboundMessagingEnabled, false);
});

test('rejects malformed section payloads instead of reporting an empty successful section', async () => {
  const malformedApi: CommerceWorkspaceApi = {
    ...api,
    listOrders: async () => ({ orders: null as unknown as [] }),
  };
  const snapshot = await loadCommerceWorkspace(malformedApi);
  assert.equal(snapshot.state, 'partial');
  assert.deepEqual(snapshot.failedSections, ['orders']);
  assert.deepEqual(snapshot.orders, []);
});
