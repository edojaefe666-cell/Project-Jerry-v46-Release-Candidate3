import test from 'node:test';
import assert from 'node:assert/strict';
import { createIncomeOpportunityCommerceDraft } from './incomeOpportunityCommerceDraftStore.ts';
import type { GscPostgresPool } from './gscCompetitorObservationRepository.ts';

const ownerUid = 'owner-1';
const opportunityId = 'opportunity-1';
const captureId = 'capture-1';
const sourceSha256 = 'a'.repeat(64);
const capturedAt = '2026-12-27T11:00:00.000Z';
const reviewedAt = '2026-12-27T11:30:00.000Z';
const qualification = {
  schemaVersion: 1,
  candidate: {
    title: 'Website maintenance listing',
    channel: 'productized_service',
    sourceUrl: 'https://example.com/services',
    sourceTitle: 'Official services page',
    sourceTrust: 'unknown',
    discoveredAt: capturedAt,
    eligibleCountries: ['NG'],
    evidence: ['Retained source excerpt; claims remain unverified.'],
    payoutTermsKnown: false,
    applicationOrContactRequired: true,
  },
  sourceCapture: { captureId, contentSha256: sourceSha256, capturedAt, finalUrl: 'https://example.com/services' },
  applicantCountryEvidence: { countryCode: 'NG', source: 'owner_declared', ownerUid, declaredAt: capturedAt },
  verification: { sourceTrust: 'unknown', claims: 'not_verified', status: 'pending_owner_review' },
};
const sourceRow = {
  candidate_json: qualification, candidate_index: 0, source_sha256: sourceSha256,
  capture_id: captureId, content_sha256: sourceSha256, captured_at: capturedAt,
  final_url: 'https://example.com/services',
};
const reviewRow = {
  review_event_id: 'review-1', decision: 'confirmed_by_owner',
  reviewer_uid: ownerUid, reviewed_at: reviewedAt,
};
const offerRow = {
  id: 'offer-1', brand: 'personal', offerType: 'productized_service',
  salesModel: 'direct_digital', title: 'Website care package', status: 'draft',
  amountMinorUnits: '50000', currency: 'NGN', eligibleCountries: ['NG'],
  termsVersion: 'v1', termsText: 'Deliver the agreed maintenance service within the stated service period.',
  sourceOpportunityId: opportunityId, sourceCaptureId: captureId,
  sourceSha256, sourceCandidateIndex: 0, draftCreationApprovalRef: 'approval-1',
};

class FakePool {
  sourceRows: unknown[] = [sourceRow];
  reviewRows: unknown[] = [reviewRow];
  priorRows: unknown[] = [];
  insertedRows: unknown[] = [offerRow];
  statements: string[] = [];
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql: string, _values: unknown[] = []): Promise<{ rows: Row[] }> => {
        this.statements.push(sql);
        if (sql.includes('FROM jerry_income_opportunities o')) return { rows: this.sourceRows as Row[] };
        if (sql.includes('FROM jerry_income_opportunity_review_events')) return { rows: this.reviewRows as Row[] };
        if (sql.includes('FROM jerry_gsc_commerce_offers')) return { rows: this.priorRows as Row[] };
        if (sql.includes('INSERT INTO jerry_gsc_commerce_offers')) return { rows: this.insertedRows as Row[] };
        return { rows: [] };
      },
      release: () => undefined,
    };
  }
}

function request(pool: FakePool) {
  return createIncomeOpportunityCommerceDraft({
    pool: pool as unknown as GscPostgresPool,
    authenticatedOwnerUid: ownerUid,
    opportunityId,
    captureId,
    sourceSha256,
    candidateIndex: 0,
    action: 'create_commerce_offer_draft',
    confirmDraftCreation: true,
    offerTitle: 'Website care package',
    amountMinorUnits: '50000',
    currency: 'NGN',
    eligibleCountries: ['NG'],
    termsVersion: 'v1',
    termsText: 'Deliver the agreed maintenance service within the stated service period.',
    brand: 'personal',
    salesModel: 'direct_digital',
    now: () => new Date('2026-12-27T12:00:00.000Z'),
  });
}

test('persists one owner-reviewed source-bound draft in the existing GSC offer catalog', async () => {
  const pool = new FakePool();
  const result = await request(pool);
  assert.equal(result.created, true);
  assert.equal(result.offer.status, 'draft');
  assert.equal(result.offer.sourceOpportunityId, opportunityId);
  assert.equal(result.sourceTrust, 'unknown');
  assert.equal(result.sourceClaimsVerified, false);
  assert.ok(pool.statements.some(sql => sql.includes('INSERT INTO jerry_gsc_commerce_offers')));
  assert.ok(pool.statements.some(sql => sql.includes('INSERT INTO jerry_gsc_commerce_offer_events')));
  assert.ok(pool.statements.includes('COMMIT'));
});

test('rejects missing owner review without inserting a commerce offer', async () => {
  const pool = new FakePool();
  pool.reviewRows = [];
  await assert.rejects(request(pool), /OWNER_SOURCE_REVIEW_REQUIRED/);
  assert.equal(pool.statements.some(sql => sql.includes('INSERT INTO jerry_gsc_commerce_offers')), false);
  assert.ok(pool.statements.includes('ROLLBACK'));
});

test('rejects stale or detached source captures', async () => {
  const pool = new FakePool();
  pool.sourceRows = [];
  await assert.rejects(request(pool), /CURRENT_OWNER_SOURCE_CANDIDATE_NOT_FOUND/);
  assert.equal(pool.statements.some(sql => sql.includes('INSERT INTO jerry_gsc_commerce_offers')), false);
});

test('rejects a review made by a different UID', async () => {
  const pool = new FakePool();
  pool.reviewRows = [{ ...reviewRow, reviewer_uid: 'other-owner' }];
  await assert.rejects(request(pool), /OWNER_SOURCE_REVIEW_REQUIRED/);
  assert.equal(pool.statements.some(sql => sql.includes('INSERT INTO jerry_gsc_commerce_offers')), false);
});

test('does not create a duplicate offer when the same source candidate is retried', async () => {
  const pool = new FakePool();
  pool.priorRows = [offerRow];
  const result = await request(pool);
  assert.equal(result.created, false);
  assert.equal(result.offer.id, offerRow.id);
  assert.equal(pool.statements.some(sql => sql.includes('INSERT INTO jerry_gsc_commerce_offers')), false);
});

test('requires an explicit action-specific owner confirmation', async () => {
  const pool = new FakePool();
  await assert.rejects(createIncomeOpportunityCommerceDraft({
    pool: pool as unknown as GscPostgresPool,
    authenticatedOwnerUid: ownerUid, opportunityId, captureId, sourceSha256,
    candidateIndex: 0, action: 'create_commerce_offer_draft',
    confirmDraftCreation: false as never,
    offerTitle: 'Website care package', amountMinorUnits: '50000', currency: 'NGN',
    eligibleCountries: ['NG'], termsVersion: 'v1',
    termsText: 'Deliver the agreed maintenance service within the stated service period.',
    brand: 'personal', salesModel: 'direct_digital',
  }), /EXPLICIT_DRAFT_CREATION_APPROVAL_REQUIRED/);
});
