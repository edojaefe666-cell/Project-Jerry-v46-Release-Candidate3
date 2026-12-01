import test from 'node:test';
import assert from 'node:assert/strict';
import {
  InMemoryGscCompetitorObservationRepository,
  ingestGscCompetitorObservations
} from './gscCompetitorLedger.ts';
import type { GscCompetitorOfferObservation } from './gscCompetitorIntelligence.ts';

const now = Date.parse('2026-12-01T12:00:00.000Z');
const observation = (overrides: Partial<GscCompetitorOfferObservation> = {}): GscCompetitorOfferObservation => ({
  id: 'snapshot-1', competitorName: 'Example Co', offerName: 'Starter',
  countryCode: 'NG', currency: 'USD', priceMinor: 1000, salesModel: 'direct_digital',
  sourceUrl: 'https://example.com/pricing', observedAt: '2026-12-01T11:00:00.000Z',
  availability: 'available', eligibleCountryCodes: ['NG'], ...overrides
});

test('ingests validated observations and keeps an append-only history', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  const result = await ingestGscCompetitorObservations(repository, [observation()], now);
  assert.equal(result.accepted, 1);
  assert.equal(result.executionAuthorized, false);
  assert.equal((await repository.list()).length, 1);
  assert.equal(result.assessments[0].disposition, 'usable_with_caveat');
});

test('rejects duplicate IDs within a batch and against stored history', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  await ingestGscCompetitorObservations(repository, [observation()], now);
  const result = await ingestGscCompetitorObservations(repository, [
    observation({ id: 'snapshot-1', priceMinor: 1100 }),
    observation({ id: 'snapshot-2' }),
    observation({ id: 'snapshot-2', priceMinor: 1200 })
  ], now);
  assert.equal(result.accepted, 1);
  assert.equal(result.rejected.length, 2);
  assert.ok(result.rejected.every(item => item.reason === 'duplicate_observation_id'));
  assert.equal((await repository.list()).length, 2);
});

test('detects price and terms changes against the latest stored observation', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  await ingestGscCompetitorObservations(repository, [observation()], now);
  const result = await ingestGscCompetitorObservations(repository, [
    observation({ id: 'snapshot-2', priceMinor: 1300, observedAt: '2026-12-01T11:30:00.000Z' })
  ], now);
  assert.deepEqual(result.changes.map(item => item.kind), ['price_increased']);
  assert.equal(result.changes[0].before, 1000);
  assert.equal(result.changes[0].after, 1300);
});

test('invalid observations are rejected without corrupting stored records', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  const result = await ingestGscCompetitorObservations(repository, [
    observation({ id: 'bad', sourceUrl: 'http://example.com' })
  ], now);
  assert.equal(result.accepted, 0);
  assert.equal(result.rejected.length, 1);
  assert.equal((await repository.list()).length, 0);
});

test('repository enforces unique IDs and bounded listing', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  await repository.append([observation()]);
  await assert.rejects(() => repository.append([observation()]));
  await assert.rejects(() => repository.list({ limit: 0 }));
});
