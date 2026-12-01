import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresGscCompetitorObservationRepository } from './gscCompetitorObservationRepository.ts';
import type { GscCompetitorOfferObservation } from '../lib/gscCompetitorIntelligence.ts';

const sample: GscCompetitorOfferObservation = {
  id: 'obs-1', competitorName: 'Example Co', offerName: 'Starter',
  countryCode: 'NG', currency: 'USD', priceMinor: 1200, salesModel: 'direct_digital',
  sourceUrl: 'https://example.com/pricing', observedAt: '2026-12-01T11:00:00.000Z',
  availability: 'available', eligibleCountryCodes: ['NG']
};

function fakePool(failInsert = false) {
  const calls: { sql: string; values?: unknown[] }[] = [];
  let released = false;
  const query = async <Row>(sql: string, values?: unknown[]) => {
    calls.push({ sql, values });
    if (failInsert && sql.includes('INSERT INTO jerry_gsc_competitor_observations')) {
      throw new Error('unique_violation');
    }
    return { rows: [] as Row[] };
  };
  return {
    calls,
    get released() { return released; },
    query,
    async connect() {
      return {
        query,
        release() { released = true; }
      };
    }
  };
}

test('requires an authenticated owner UID when constructing the repository', () => {
  const pool = fakePool();
  assert.throws(() => new PostgresGscCompetitorObservationRepository(pool, ' '), /owner UID/);
});

test('all read queries are scoped to the constructor owner UID', async () => {
  const pool = fakePool();
  const repository = new PostgresGscCompetitorObservationRepository(pool, 'owner-a');
  await repository.findByIds(['obs-1']);
  await repository.findLatestByOfferKeys(['offer-key']);
  await repository.list({ countryCode: 'NG', competitorName: 'Example Co' });
  assert.equal(pool.calls.length, 3);
  for (const call of pool.calls) assert.equal(call.values?.[0], 'owner-a');
  assert.ok(pool.calls[0].sql.includes('owner_uid=$1'));
  assert.ok(pool.calls[1].sql.includes('owner_uid=$1'));
  assert.ok(pool.calls[2].sql.includes('owner_uid=$1'));
});

test('append uses a transaction and releases its connection after commit', async () => {
  const pool = fakePool();
  const repository = new PostgresGscCompetitorObservationRepository(pool, 'owner-a');
  await repository.append([sample]);
  assert.equal(pool.calls[0].sql, 'BEGIN');
  assert.match(pool.calls[1].sql, /INSERT INTO jerry_gsc_competitor_observations/);
  assert.equal(pool.calls[2].sql, 'COMMIT');
  assert.equal(pool.calls.length, 3);
  assert.equal(pool.released, true);
  assert.equal(pool.calls[1].values?.[0], 'owner-a');
  assert.equal(pool.calls[1].values?.[1], 'obs-1');
});

test('append rolls back and releases the connection when a unique insert fails', async () => {
  const pool = fakePool(true);
  const repository = new PostgresGscCompetitorObservationRepository(pool, 'owner-a');
  await assert.rejects(() => repository.append([sample]), /unique_violation/);
  assert.ok(pool.calls.some(call => call.sql === 'ROLLBACK'));
  assert.equal(pool.released, true);
});


test('empty lookups return without issuing database queries', async () => {
  const pool = fakePool();
  const repository = new PostgresGscCompetitorObservationRepository(pool, 'owner-a');
  assert.deepEqual(await repository.findByIds([]), []);
  assert.deepEqual(await repository.findLatestByOfferKeys([]), []);
  assert.equal(pool.calls.length, 0);
});

test('latest-offer lookup is deterministic and owner-scoped', async () => {
  const pool = fakePool();
  const repository = new PostgresGscCompetitorObservationRepository(pool, 'owner-b');
  await repository.findLatestByOfferKeys(['offer-a', 'offer-a']);
  assert.match(pool.calls[0].sql, /DISTINCT ON \(offer_key\)/);
  assert.match(pool.calls[0].sql, /ORDER BY offer_key, observed_at DESC, observation_id DESC/);
  assert.deepEqual(pool.calls[0].values, ['owner-b', ['offer-a']]);
});

test('list rejects invalid limits before querying', async () => {
  const pool = fakePool();
  const repository = new PostgresGscCompetitorObservationRepository(pool, 'owner-a');
  await assert.rejects(() => repository.list({ limit: 0 }), /between 1 and 1000/);
  await assert.rejects(() => repository.list({ limit: 1001 }), /between 1 and 1000/);
  assert.equal(pool.calls.length, 0);
});
