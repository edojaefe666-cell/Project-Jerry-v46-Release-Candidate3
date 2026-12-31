import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresGscProspectRepository } from './gscProspectRepository.ts';

class FakePool {
  readonly queries: Array<{sql:string;values:unknown[]}> = [];
  async query<Row = Record<string, unknown>>(sql:string,values:unknown[]=[]):Promise<{rows:Row[]}> {
    this.queries.push({sql,values});
    return {rows:[]};
  }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql:string,values:unknown[]=[]):Promise<{rows:Row[]}> => {
        this.queries.push({sql,values});
        if (sql.startsWith('INSERT INTO jerry_gsc_prospects')) {
          return {rows:[{id:'prospect-1',stage:'researched',contactPermissionStatus:values[11],suppressed:values[14]} as Row]};
        }
        if (sql.startsWith('UPDATE jerry_gsc_prospects')) {
          return {rows:[{id:'prospect-1',stage:values[2] ?? 'researched',contactPermissionStatus:'opted_out',suppressed:true} as Row]};
        }
        if (sql.startsWith('SELECT stage,suppressed')) {
          return {rows:[{stage:'researched',suppressed:false} as Row]};
        }
        return {rows:[] as Row[]};
      },
      release: () => undefined,
    };
  }
}

const base = {
  sourceType:'public_web' as const,
  sourceReference:'https://example.com/pricing',
  sourceObservedAt:'2026-12-20T12:00:00.000Z',
  evidenceSummary:'Public pricing page documents recurring workflow support fees.',
  confidenceScore:82,
  countryCode:'US',
  customerSegment:'Small professional services firms',
  buyerProblem:'Manual intake and follow-up consume billable staff time.',
};

test('GSC prospect capture is owner-scoped, evidence-backed and does not persist raw email', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  const result = await repo.create({...base,contactEmail:'buyer@example.com'});
  assert.equal(result.id,'prospect-1');
  const insert = pool.queries.find(q=>q.sql.startsWith('INSERT INTO jerry_gsc_prospects'));
  assert.ok(insert);
  assert.equal(insert.values[0],'owner-a');
  assert.equal(insert.values[11],'unknown');
  assert.equal(insert.values.includes('buyer@example.com'),false);
  assert.match(String(insert.values[10]),/^[a-f0-9]{64}$/);
  assert.equal(pool.queries.filter(q=>q.sql.includes('INSERT INTO jerry_gsc_prospect_events')).length,1);
});

test('GSC prospect opt-in requires a timestamped evidence reference', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  await assert.rejects(repo.create({...base,contactPermissionStatus:'opted_in'}),/permission evidence reference is invalid/i);
  assert.equal(pool.queries.length,0);
  const result = await repo.create({...base,contactPermissionStatus:'opted_in',
    contactPermissionEvidenceRef:'consent-record-2026-12-20',
    contactPermissionRecordedAt:'2026-12-20T12:30:00.000Z'});
  assert.equal(result.contactPermissionStatus,'opted_in');
  assert.equal(pool.queries.filter(q=>q.sql.includes('INSERT INTO jerry_gsc_prospect_events')).length,2);
});

test('GSC prospect stage transitions are sequential and suppression is durable', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  await assert.rejects(repo.advanceStage('prospect-1','opportunity'),/transition is not allowed/i);
  const updated = await repo.advanceStage('prospect-1','qualified','qualification-evidence-1');
  assert.equal(updated.stage,'qualified');
  const suppressed = await repo.suppress('prospect-1','unsubscribe-evidence-1');
  assert.equal(suppressed.suppressed,true);
  assert.ok(pool.queries.some(q=>q.sql.includes("contact_permission_status='opted_out'")));
  assert.ok(pool.queries.some(q=>q.sql.includes("VALUES ($1,$2,$3,'suppressed'")));
});

test('GSC prospect repository rejects weak HMAC keys and malformed research evidence', async () => {
  const pool = new FakePool();
  assert.throws(()=>new PostgresGscProspectRepository(pool as never,'owner-a','short'),/at least 32 bytes/);
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  await assert.rejects(repo.create({...base,confidenceScore:101}),/confidence score/i);
  await assert.rejects(repo.create({...base,sourceReference:'http://insecure.example'}),/Source reference must be an HTTPS URL/i);
  assert.equal(pool.queries.length,0);
});
