import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { createPool } from './index.ts';
import { PostgresGscCompetitorObservationRepository } from './gscCompetitorObservationRepository.ts';
import { PostgresGscSeoCrawlApprovalStore } from './gscSeoCrawlApprovalRepository.ts';
import type { GscCompetitorOfferObservation } from '../lib/gscCompetitorIntelligence.ts';

const migrationPath = new URL('../../drizzle/0050_gsc_competitor_observations.sql', import.meta.url);
const approvalMigrationPath = new URL('../../drizzle/0051_gsc_seo_crawl_approvals.sql', import.meta.url);
function observation(id: string, observedAt = '2026-12-01T11:00:00.000Z'): GscCompetitorOfferObservation {
  return {
    id,
    competitorName: 'Example competitor',
    offerName: 'Example workflow software',
    countryCode: 'US',
    currency: 'USD',
    priceMinor: 1200,
    salesModel: 'direct_digital',
    sourceUrl: 'https://example.com/pricing',
    observedAt,
    availability: 'available',
    eligibleCountryCodes: ['US']
  };
}

test('PostgreSQL migration, tenant isolation, ordering and atomic rollback', async () => {
  const pool = createPool();
  try {
    const providerMigration = await pool.query<{ exists: boolean }>(
      "SELECT to_regclass('public.jerry_provider_daily_operations') IS NOT NULL AS exists"
    );
    assert.equal(providerMigration.rows[0]?.exists, true, 'Stage 2 provider-operation migration should be applied before GSC migration 0050');
    await pool.query('DROP TABLE IF EXISTS jerry_gsc_seo_crawl_approvals CASCADE');
    await pool.query('DROP TABLE IF EXISTS jerry_gsc_competitor_observations CASCADE');
    const migration = await fs.readFile(migrationPath, 'utf8');
    await pool.query(migration);
    const approvalMigration = await fs.readFile(approvalMigrationPath, 'utf8');
    await pool.query(approvalMigration);

    const ownerA = new PostgresGscCompetitorObservationRepository(pool, 'firebase-owner-a');
    const ownerB = new PostgresGscCompetitorObservationRepository(pool, 'firebase-owner-b');
    const approvalOwnerA = new PostgresGscSeoCrawlApprovalStore(pool, 'firebase-owner-a');
    const approvalOwnerB = new PostgresGscSeoCrawlApprovalStore(pool, 'firebase-owner-b');

    await ownerA.append([
      observation('snapshot-a'),
      observation('snapshot-z')
    ]);


    await approvalOwnerA.create({
      approvalId: 'approval-owner-a-001',
      canonicalUrl: 'https://example.com/catalog',
      approvedAt: Date.parse('2026-12-01T11:00:00.000Z'),
      expiresAt: Date.parse('2026-12-01T12:00:00.000Z'),
      maxRequests: 2
    });
    const claim = {
      approvalId: 'approval-owner-a-001',
      ownerUid: 'firebase-owner-a',
      canonicalUrl: 'https://example.com/catalog',
      now: Date.parse('2026-12-01T11:30:00.000Z')
    };
    assert.equal(await approvalOwnerB.consumeApprovedRequest({ ...claim, ownerUid: 'firebase-owner-b' }), false);
    assert.equal(await approvalOwnerA.consumeApprovedRequest(claim), true);
    assert.equal(await approvalOwnerA.consumeApprovedRequest(claim), true);
    assert.equal(await approvalOwnerA.consumeApprovedRequest(claim), false, 'request quota must be atomic and bounded');
    assert.equal(await approvalOwnerA.revoke('approval-owner-a-001', Date.parse('2026-12-01T11:45:00.000Z')), true,
      'the owner can revoke an active approval even after its quota is exhausted');
    assert.equal(await approvalOwnerA.consumeApprovedRequest(claim), false, 'revoked approvals must remain unusable');

    const byIds = await ownerA.findByIds(['snapshot-a', 'snapshot-z']);
    assert.equal(byIds.length, 2);
    assert.deepEqual(await ownerB.findByIds(['snapshot-a', 'snapshot-z']), []);

    const offerKey = [
      'example competitor',
      'example workflow software',
      'us',
      'usd'
    ].join('|');
    const latest = await ownerA.findLatestByOfferKeys([offerKey]);
    assert.equal(latest.length, 1);
    assert.equal(latest[0].id, 'snapshot-z');

    const history = await ownerA.list({ countryCode: 'US', limit: 10 });
    assert.deepEqual(history.map(item => item.id), ['snapshot-z', 'snapshot-a']);

    await assert.rejects(
      ownerA.append([observation('must-rollback'), observation('snapshot-a')])
    );
    assert.deepEqual(await ownerA.findByIds(['must-rollback']), []);
    assert.equal((await ownerA.list({ competitorName: 'Example competitor', limit: 10 })).length, 2);
  } finally {
    await pool.query('DROP TABLE IF EXISTS jerry_gsc_seo_crawl_approvals CASCADE');
    await pool.query('DROP TABLE IF EXISTS jerry_gsc_competitor_observations CASCADE');
    await pool.end();
  }
});
