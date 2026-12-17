import test from 'node:test';
import assert from 'node:assert/strict';
import { BettingHistoryStore, type BettingHistoryQueryable } from './bettingHistoryStore.ts';

class FakeDb implements BettingHistoryQueryable {
  calls: { sql: string; values: unknown[] }[] = [];
  rows: Record<string, unknown>[] = [];
  rowCount = 1;
  async query<T = Record<string, unknown>>(sql: string, values: unknown[] = []) {
    this.calls.push({ sql, values });
    return { rows: this.rows as T[], rowCount: this.rowCount };
  }
}

const prediction = {
  id: 'pred-1', ownerUid: 'owner-1', eventName: 'Home vs Away',
  market: '1X2', selection: 'Home', decimalOdds: 1.8,
  modelProbabilityPct: 72, confidenceBasis: 'model-estimate' as const,
  sourceUrls: ['https://model.example.test/report'],
};

test('records predictions with owner scope and parameterized SQL', async () => {
  const db = new FakeDb();
  await new BettingHistoryStore(db).recordPrediction(prediction);
  assert.match(db.calls[0].sql, /ON CONFLICT\(owner_uid,id\) DO NOTHING/);
  assert.equal(db.calls[0].values[1], 'owner-1');
  assert.equal(db.calls[0].values[7], 'model-estimate');
});

test('rejects invalid probability and non-HTTP source URLs', async () => {
  const store = new BettingHistoryStore(new FakeDb());
  await assert.rejects(() => store.recordPrediction({ ...prediction, modelProbabilityPct: 101 }), /between 0 and 100/);
  await assert.rejects(() => store.recordPrediction({ ...prediction, sourceUrls: ['javascript:alert(1)'] }), /HTTP\(S\)/);
});

test('settles only a prediction belonging to the same owner', async () => {
  const db = new FakeDb();
  const store = new BettingHistoryStore(db);
  await store.settlePrediction({
    id: 'settle-1', ownerUid: 'owner-1', predictionId: 'pred-1',
    result: 'win', settledAt: '2026-12-05T12:00:00Z',
    evidenceUrls: ['https://official.example.test/result'], verifiedBy: 'owner-1',
  });
  assert.match(db.calls[0].sql, /WHERE p\.owner_uid=\$2 AND p\.id=\$3/);
  assert.equal(db.calls[0].values[1], 'owner-1');
});

test('does not allow settlement without evidence', async () => {
  const store = new BettingHistoryStore(new FakeDb());
  await assert.rejects(() => store.settlePrediction({
    id: 'settle-1', ownerUid: 'owner-1', predictionId: 'pred-1',
    result: 'win', settledAt: '2026-12-05T12:00:00Z',
    evidenceUrls: [], verifiedBy: 'owner-1',
  }), /evidence URL/);
});

test('refuses to overwrite an existing settlement', async () => {
  const db = new FakeDb();
  db.rowCount = 0;
  db.rows = [{ id: 'pred-1' }];
  const store = new BettingHistoryStore(db);
  await assert.rejects(() => store.settlePrediction({
    id: 'settle-2', ownerUid: 'owner-1', predictionId: 'pred-1',
    result: 'loss', settledAt: '2026-12-05T12:00:00Z',
    evidenceUrls: ['https://official.example.test/result'], verifiedBy: 'owner-1',
  }), /already has a settlement/);
});

test('history query always scopes to owner and caps page size', async () => {
  const db = new FakeDb();
  await new BettingHistoryStore(db).listHistory('owner-1', 25);
  assert.match(db.calls[0].sql, /WHERE p\.owner_uid=\$1/);
  assert.deepEqual(db.calls[0].values, ['owner-1', 25]);
  await assert.rejects(() => new BettingHistoryStore(db).listHistory('owner-1', 501), /between 1 and 500/);
});
