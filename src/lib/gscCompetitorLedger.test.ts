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

test('older snapshots are retained without rolling back the latest comparison baseline', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  await ingestGscCompetitorObservations(repository, [
    observation({ id: 'latest', priceMinor: 1500, observedAt: '2026-12-01T11:50:00.000Z' })
  ], now);
  const result = await ingestGscCompetitorObservations(repository, [
    observation({ id: 'late-arriving-old', priceMinor: 900, observedAt: '2026-12-01T11:10:00.000Z' })
  ], now);
  assert.equal(result.accepted, 1);
  assert.deepEqual(result.changes, []);
  assert.equal((await repository.findLatestByOfferKeys([
    'example co|starter|ng|usd'
  ]))[0].id, 'latest');
  assert.equal((await repository.list()).length, 2);
});

test('same-time snapshots use the same descending ID tie-break as PostgreSQL', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  await ingestGscCompetitorObservations(repository, [
    observation({ id: 'z-latest', priceMinor: 1500, observedAt: '2026-12-01T11:30:00.000Z' })
  ], now);
  const result = await ingestGscCompetitorObservations(repository, [
    observation({ id: 'a-older-tie', priceMinor: 900, observedAt: '2026-12-01T11:30:00.000Z' })
  ], now);
  assert.deepEqual(result.changes, []);
  assert.equal((await repository.findLatestByOfferKeys([
    'example co|starter|ng|usd'
  ]))[0].id, 'z-latest');
});

test('in-memory latest lookup applies descending ID tie-break independent of insertion order', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  await repository.append([
    observation({ id: 'a-first-in-sort', priceMinor: 900, observedAt: '2026-12-01T11:30:00.000Z' }),
    observation({ id: 'z-last-in-sort', priceMinor: 1500, observedAt: '2026-12-01T11:30:00.000Z' })
  ]);
  const latest = await repository.findLatestByOfferKeys(['example co|starter|ng|usd']);
  assert.equal(latest[0].id, 'z-last-in-sort');
});

test('in-memory history listing orders equal timestamps by descending observation ID', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  await repository.append([
    observation({ id: 'a-record', observedAt: '2026-12-01T11:30:00.000Z' }),
    observation({ id: 'z-record', observedAt: '2026-12-01T11:30:00.000Z' })
  ]);
  const listed = await repository.list();
  assert.deepEqual(listed.map(item => item.id), ['z-record', 'a-record']);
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

test('duplicate and latest-offer lookups remain correct beyond the 1000-row display limit', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  const history = Array.from({ length: 1005 }, (_, index) => observation({
    id: `history-${index}`,
    priceMinor: index === 1004 ? 2400 : 1000 + index,
    observedAt: new Date(Date.parse('2026-11-01T00:00:00.000Z') + index * 1000).toISOString()
  }));
  await repository.append(history);

  const duplicate = await ingestGscCompetitorObservations(repository, [
    observation({ id: 'history-0', priceMinor: 9999 })
  ], now);
  assert.equal(duplicate.accepted, 0);
  assert.equal(duplicate.rejected[0].reason, 'duplicate_observation_id');

  const next = await ingestGscCompetitorObservations(repository, [
    observation({
      id: 'after-long-history',
      priceMinor: 2600,
      observedAt: '2026-12-01T11:30:00.000Z'
    })
  ], now);
  assert.equal(next.accepted, 1);
  assert.equal(next.changes[0].before, 2400);
  assert.equal(next.changes[0].after, 2600);
});

test('processes out-of-order batch snapshots chronologically for change alerts', async () => {
  const repository = new InMemoryGscCompetitorObservationRepository();
  await ingestGscCompetitorObservations(repository, [observation()], now);
  const result = await ingestGscCompetitorObservations(repository, [
    observation({ id: 'later', priceMinor: 1400, observedAt: '2026-12-01T11:40:00.000Z' }),
    observation({ id: 'earlier', priceMinor: 1200, observedAt: '2026-12-01T11:20:00.000Z' })
  ], now);
  assert.deepEqual(result.changes.map(change => [change.before, change.after]), [
    [1000, 1200],
    [1200, 1400]
  ]);
  assert.equal(result.accepted, 2);
});
