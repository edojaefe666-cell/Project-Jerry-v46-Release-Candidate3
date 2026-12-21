import assert from 'node:assert/strict';
import test from 'node:test';
import { getGscDailyNetProfitReport } from './gscDailyNetProfitReportStore.ts';

class EvidencePool {
  sql = '';
  values: unknown[] = [];
  async query<Row>(sql: string, values: unknown[] = []): Promise<{ rows: Row[] }> {
    this.sql = sql;
    this.values = values;
    return { rows: [
      { entryId: '1:1', kind: 'settled_customer_receipt', amountMinorUnits: '50000', currency: 'USD',
        occurredAt: '2026-12-20T10:00:00.000Z', settlementReference: 'settlement:tx:1',
        reconciliationReference: 'a'.repeat(64), journalEntryReference: 'journal-1', revenueRecognized: true },
      { entryId: '2:2', kind: 'provider_fee', amountMinorUnits: '2000', currency: 'USD',
        occurredAt: '2026-12-20T10:00:00.000Z', settlementReference: 'settlement:tx:2',
        reconciliationReference: 'b'.repeat(64), journalEntryReference: 'journal-1', revenueRecognized: false },
      { entryId: '3:3', kind: 'direct_delivery_cost', amountMinorUnits: '3000', currency: 'USD',
        occurredAt: '2026-12-20T11:00:00.000Z', settlementReference: 'journal-entry:2:line:3',
        reconciliationReference: 'c'.repeat(64), journalEntryReference: 'journal-2', revenueRecognized: false },
      { entryId: '4:4', kind: 'acquisition_cost', amountMinorUnits: '1000', currency: 'USD',
        occurredAt: '2026-12-20T12:00:00.000Z', settlementReference: 'journal-entry:3:line:4',
        reconciliationReference: 'd'.repeat(64), journalEntryReference: 'journal-3', revenueRecognized: false },
      { entryId: '5:5', kind: 'operating_cost', amountMinorUnits: '500', currency: 'USD',
        occurredAt: '2026-12-20T13:00:00.000Z', settlementReference: 'journal-entry:4:line:5',
        reconciliationReference: 'e'.repeat(64), journalEntryReference: 'journal-4', revenueRecognized: false },
      { entryId: '6:6', kind: 'tax_reserve', amountMinorUnits: '1500', currency: 'USD',
        occurredAt: '2026-12-20T14:00:00.000Z', settlementReference: 'journal-entry:5:line:6',
        reconciliationReference: 'f'.repeat(64), journalEntryReference: 'journal-5', revenueRecognized: false },
    ] as Row[] };
  }
}

test('commercial aggregator scans the complete owner journal and keeps all external-source coverage fail-closed', async () => {
  const pool = new EvidencePool();
  const result = await getGscDailyNetProfitReport({
    ownerUid: 'owner-1', date: '2026-12-20', currency: 'USD', targetMinorUnits: '10000',
  }, pool);
  assert.equal(result.status, 'NOT_PROVEN');
  assert.equal(result.netProfitMinorUnits, null);
  assert.equal(result.includedEntryCount, 6);
  assert.equal(result.evidenceIds.length, 6);
  assert.ok(result.blockers.includes('cost_or_receipt_coverage_incomplete:settledReceipts'));
  assert.ok(result.blockers.includes('cost_or_receipt_coverage_incomplete:operatingCosts'));
  assert.match(pool.sql, /JOIN journal_entries e ON e\.user_id=u\.id AND e\.status='posted'/);
  assert.match(pool.sql, /LEFT JOIN payment_settlement_allocations/);
  assert.match(pool.sql, /jerry_gsc_customer_acceptance_tokens/);
  assert.match(pool.sql, /accepted_event\.event_type='accepted'/);
  assert.match(pool.sql, /acceptance_token\.consumed_at IS NOT NULL/);
  assert.match(pool.sql, /delivered_event\.event_type='delivered'/);
  assert.match(pool.sql, /s\.independently_verified_at IS NOT NULL/);
  assert.match(pool.sql, /expense:delivery:%/);
  assert.deepEqual(pool.values, ['owner-1', 'USD', '2026-12-20T00:00:00.000Z', '2026-12-21T00:00:00.000Z']);
});

test('commercial aggregator rejects an unaccepted or unsettled receipt even when a journal row exists', async () => {
  const pool = new EvidencePool();
  pool.query = async <Row>(sql: string, values: unknown[] = []) => {
    pool.sql = sql; pool.values = values;
    return { rows: [{
      entryId: '1:1', kind: 'settled_customer_receipt', amountMinorUnits: '50000', currency: 'USD',
      occurredAt: '2026-12-20T10:00:00.000Z', settlementReference: 'journal-entry:1:line:1',
      reconciliationReference: 'unverified', journalEntryReference: 'journal-1', revenueRecognized: false,
    }] as Row[] };
  };
  const result = await getGscDailyNetProfitReport({
    ownerUid: 'owner-1', date: '2026-12-20', currency: 'USD',
  }, pool);
  assert.equal(result.status, 'NOT_PROVEN');
  assert.equal(result.netProfitMinorUnits, null);
  assert.ok(result.blockers.includes('receipt_not_recognized_as_earned_revenue'));
});

test('commercial aggregator validates owner, currency and UTC date before querying', async () => {
  const pool = new EvidencePool();
  await assert.rejects(() => getGscDailyNetProfitReport({ ownerUid: '', date: '2026-12-20', currency: 'USD' }, pool));
  await assert.rejects(() => getGscDailyNetProfitReport({ ownerUid: 'owner-1', date: '2026-02-30', currency: 'USD' }, pool));
  await assert.rejects(() => getGscDailyNetProfitReport({ ownerUid: 'owner-1', date: '2026-12-20', currency: 'EUR' as never }, pool));
  assert.equal(pool.sql, '');
});
