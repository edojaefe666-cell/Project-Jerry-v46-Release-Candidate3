import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresGscProspectRepository } from './gscProspectRepository.ts';

class FakePool {
  readonly queries: Array<{sql:string;values:unknown[]}> = [];
  listRows: unknown[] = [];
  refreshRow = {stage:'researched',suppressed:false,sourceReference:'https://example.com/old'};
  async query<Row = Record<string, unknown>>(sql:string,values:unknown[]=[]):Promise<{rows:Row[]}> {
    this.queries.push({sql,values});
    return {rows:this.listRows as Row[]};
  }
  async connect() {
    return {
      query: async <Row = Record<string, unknown>>(sql:string,values:unknown[]=[]):Promise<{rows:Row[]}> => {
        this.queries.push({sql,values});
        if (sql.startsWith('INSERT INTO jerry_gsc_prospects')) {
          return {rows:[{id:'prospect-1',stage:'researched',contactPermissionStatus:values[11],suppressed:values[14]} as Row]};
        }
        if (sql.startsWith('UPDATE jerry_gsc_prospects SET source_type=')) {
          return {rows:[{id:'prospect-1',stage:'researched',sourceType:values[2],sourceReference:values[3],sourceObservedAt:values[4],evidenceSummary:values[5],confidenceScore:values[6]} as Row]};
        }
        if (sql.startsWith('UPDATE jerry_gsc_prospects')) {
          return {rows:[{id:'prospect-1',stage:values[2] ?? 'researched',contactPermissionStatus:'opted_out',suppressed:true} as Row]};
        }
        if (sql.startsWith('SELECT prospect_id AS id')) {
          return {rows:this.listRows as Row[]};
        }
        if (sql.startsWith('INSERT INTO jerry_gsc_prospect_qualification_assessments')) {
          return {rows:[{assessedAt:'2026-12-21T12:00:00.000Z'} as Row]};
        }
        if (sql.startsWith('SELECT stage,suppressed,source_reference')) {
          return {rows:[this.refreshRow as Row]};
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

test('qualification assessment reads only the authenticated owner researched funnel and never selects contact data', async () => {
  const pool = new FakePool();
  pool.listRows = [{
    id:'prospect-fresh',sourceType:'public_web',sourceReference:'https://example.com',
    sourceObservedAt:'2026-12-20T12:00:00.000Z',evidenceSummary:'Current public evidence.',
    confidenceScore:84,countryCode:'US',customerSegment:'Small firms',
    buyerProblem:'Manual intake creates avoidable delays.',stage:'researched',
    contactPermissionStatus:'unknown',suppressed:false,nextAction:null,
    createdAt:'2026-12-20T12:00:00.000Z',updatedAt:'2026-12-20T12:00:00.000Z',
  }];
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  const results = await repo.listQualificationAssessments(Date.parse('2026-12-21T12:00:00.000Z'));
  assert.equal(results.length,1);
  assert.equal(results[0].prospectId,'prospect-fresh');
  assert.equal(results[0].decision,'qualify_candidate');
  assert.equal(results[0].contactActionAllowed,false);
  const query = pool.queries[0];
  assert.equal(query.values[0],'owner-a');
  assert.equal(query.values[1],'researched');
  assert.match(query.sql,/WHERE owner_uid=\$1/);
  assert.doesNotMatch(query.sql,/contact_email|email_hmac/i);
});

test('qualification assessment preserves suppression and does not mutate prospect stage', async () => {
  const pool = new FakePool();
  pool.listRows = [{
    id:'prospect-suppressed',sourceType:'public_web',sourceReference:'https://example.com',
    sourceObservedAt:'2026-12-20T12:00:00.000Z',evidenceSummary:'Current public evidence.',
    confidenceScore:95,countryCode:'US',customerSegment:'Small firms',
    buyerProblem:'Manual intake creates avoidable delays.',stage:'researched',
    contactPermissionStatus:'opted_out',suppressed:true,nextAction:null,
    createdAt:'2026-12-20T12:00:00.000Z',updatedAt:'2026-12-20T12:00:00.000Z',
  }];
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  const results = await repo.listQualificationAssessments(Date.parse('2026-12-21T12:00:00.000Z'));
  assert.equal(results[0].decision,'suppressed');
  assert.equal(results[0].contactActionAllowed,false);
  assert.equal(pool.queries.length,1);
  assert.doesNotMatch(pool.queries[0].sql,/UPDATE\s+jerry_gsc_prospects|DELETE\s+FROM\s+jerry_gsc_prospects/i);
  assert.doesNotMatch(pool.queries[0].sql,/INSERT INTO jerry_gsc_prospect_qualification_assessments/i);
});


test('qualification assessment history is persisted with owner binding and evidence fingerprint', async () => {
  const pool = new FakePool();
  pool.listRows = [{
    id:'prospect-history',sourceType:'public_web',sourceReference:'https://example.com/pricing',
    sourceObservedAt:'2026-12-20T12:00:00.000Z',evidenceSummary:'Current pricing evidence from public source.',
    confidenceScore:88,countryCode:'US',customerSegment:'Small firms',
    buyerProblem:'Manual intake creates avoidable delays.',stage:'researched',
    contactPermissionStatus:'unknown',suppressed:false,nextAction:null,
    createdAt:'2026-12-20T12:00:00.000Z',updatedAt:'2026-12-20T12:00:00.000Z',
  }];
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  const results = await repo.assessAndRecordQualification(Date.parse('2026-12-21T12:00:00.000Z'));
  assert.equal(results.length,1);
  assert.equal(results[0].decision,'qualify_candidate');
  assert.equal(results[0].contactActionAllowed,false);
  assert.match(results[0].evidenceFingerprint,/^[a-f0-9]{64}$/);
  const insert = pool.queries.find(q=>q.sql.startsWith('INSERT INTO jerry_gsc_prospect_qualification_assessments'));
  assert.ok(insert);
  assert.equal(insert.values[1],'owner-a');
  assert.equal(insert.values[2],'prospect-history');
  assert.equal(insert.values[3],results[0].evidenceFingerprint);
  assert.ok(pool.queries.some(q=>q.sql==='BEGIN'));
  assert.ok(pool.queries.some(q=>q.sql==='COMMIT'));
  assert.equal(pool.queries.some(q=>/UPDATE jerry_gsc_prospects|INSERT INTO jerry_gsc_prospect_events/.test(q.sql)),false);
});

test('qualification assessment history rolls back on persistence failure', async () => {
  const pool = new FakePool();
  pool.listRows = [{
    id:'prospect-history',sourceType:'public_web',sourceReference:'https://example.com/pricing',
    sourceObservedAt:'2026-12-20T12:00:00.000Z',evidenceSummary:'Current pricing evidence from public source.',
    confidenceScore:88,countryCode:'US',customerSegment:'Small firms',
    buyerProblem:'Manual intake creates avoidable delays.',stage:'researched',
    contactPermissionStatus:'unknown',suppressed:false,nextAction:null,
    createdAt:'2026-12-20T12:00:00.000Z',updatedAt:'2026-12-20T12:00:00.000Z',
  }];
  const original = pool.connect.bind(pool);
  pool.connect = async () => {
    const client = await original();
    const query = client.query;
    client.query = async (sql:string,values:unknown[]=[]):Promise<{rows:any[]}> => {
      if (sql.startsWith('INSERT INTO jerry_gsc_prospect_qualification_assessments')) throw new Error('write failed');
      return query(sql,values);
    };
    return client;
  };
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  await assert.rejects(repo.assessAndRecordQualification(Date.parse('2026-12-21T12:00:00.000Z')),/write failed/);
  assert.ok(pool.queries.some(q=>q.sql==='ROLLBACK'));
  assert.equal(pool.queries.some(q=>q.sql==='COMMIT'),false);
});


test('qualification evidence fingerprint stays stable when unchanged evidence is reassessed', async () => {
  const pool = new FakePool();
  pool.listRows = [{
    id:'prospect-stable',sourceType:'public_web',sourceReference:'https://example.com/pricing',
    sourceObservedAt:'2026-12-20T12:00:00.000Z',evidenceSummary:'Current pricing evidence from public source.',
    confidenceScore:88,countryCode:'US',customerSegment:'Small firms',
    buyerProblem:'Manual intake creates avoidable delays.',stage:'researched',
    contactPermissionStatus:'unknown',suppressed:false,nextAction:null,
    createdAt:'2026-12-20T12:00:00.000Z',updatedAt:'2026-12-20T12:00:00.000Z',
  }];
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  const first = await repo.assessAndRecordQualification(Date.parse('2026-12-21T12:00:00.000Z'));
  const second = await repo.assessAndRecordQualification(Date.parse('2026-12-21T12:01:00.000Z'));
  assert.equal(first[0].evidenceFingerprint,second[0].evidenceFingerprint);
});


test('research evidence refresh is owner-scoped, audited and leaves prospect stage unchanged', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  const updated = await repo.refreshResearchEvidence('prospect-1',{
    sourceType:'public_web',sourceReference:'https://example.com/new-pricing',
    sourceObservedAt:'2026-12-21T11:00:00.000Z',
    evidenceSummary:'Updated pricing page now documents the monthly service tiers.',confidenceScore:91,
  });
  assert.equal(updated.stage,'researched');
  const select = pool.queries.find(q=>q.sql.startsWith('SELECT stage,suppressed,source_reference'));
  assert.ok(select);
  assert.equal(select.values[0],'owner-a');
  assert.equal(select.values[1],'prospect-1');
  const update = pool.queries.find(q=>q.sql.startsWith('UPDATE jerry_gsc_prospects SET source_type='));
  assert.ok(update);
  assert.equal(update.values[0],'owner-a');
  assert.equal(update.values[1],'prospect-1');
  const event = pool.queries.find(q=>q.sql.includes("VALUES ($1,$2,$3,'updated'"));
  assert.ok(event);
  assert.equal(event.values[1],'owner-a');
  assert.equal(event.values[3],'https://example.com/new-pricing');
  assert.ok(pool.queries.some(q=>q.sql==='COMMIT'));
  assert.equal(pool.queries.some(q=>/contact_email|email_hmac|send.*message/i.test(q.sql)),false);
});

test('research evidence refresh rejects malformed evidence before opening a transaction', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  await assert.rejects(repo.refreshResearchEvidence('prospect-1',{
    sourceType:'public_web',sourceReference:'http://unsafe.example',
    sourceObservedAt:'2026-12-21T11:00:00.000Z',
    evidenceSummary:'Updated pricing page documents the monthly service tiers.',confidenceScore:91,
  }),/HTTPS URL/i);
  await assert.rejects(repo.refreshResearchEvidence('prospect-1',{
    sourceType:'public_web',sourceReference:'https://example.com/new-pricing',
    sourceObservedAt:'yesterday',evidenceSummary:'Updated pricing page documents the monthly service tiers.',confidenceScore:91,
  }),/Source observed at is invalid/i);
  assert.equal(pool.queries.length,0);
});


test('research evidence refresh refuses suppressed and advanced prospects', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  const evidence = {sourceType:'public_web' as const,sourceReference:'https://example.com/new',
    sourceObservedAt:'2026-12-21T11:00:00.000Z',evidenceSummary:'Updated public source documents current service pricing.',confidenceScore:90};
  pool.refreshRow = {stage:'researched',suppressed:true,sourceReference:'https://example.com/old'};
  await assert.rejects(repo.refreshResearchEvidence('prospect-1',evidence),/Suppressed prospects cannot be refreshed/i);
  pool.refreshRow = {stage:'engaged',suppressed:false,sourceReference:'https://example.com/old'};
  await assert.rejects(repo.refreshResearchEvidence('prospect-1',evidence),/Only researched prospects/i);
  assert.equal(pool.queries.filter(q=>q.sql.startsWith('UPDATE jerry_gsc_prospects SET source_type=')).length,0);
});

test('a refreshed prospect can be reassessed from its updated evidence without stage advancement', async () => {
  const pool = new FakePool();
  const repo = new PostgresGscProspectRepository(pool as never,'owner-a','a-customer-email-hmac-secret-that-is-at-least-32-bytes');
  const refreshed = {sourceType:'public_web' as const,sourceReference:'https://example.com/current-pricing',
    sourceObservedAt:'2026-12-21T11:00:00.000Z',evidenceSummary:'Current public pricing evidence confirms recurring service fees.',confidenceScore:93};
  await repo.refreshResearchEvidence('prospect-1',refreshed);
  pool.listRows = [{id:'prospect-1',...refreshed,countryCode:'US',customerSegment:'Small firms',
    buyerProblem:'Manual intake delays customer onboarding.',stage:'researched',contactPermissionStatus:'unknown',
    suppressed:false,nextAction:null,createdAt:'2026-12-20T12:00:00.000Z',updatedAt:'2026-12-21T11:00:00.000Z'}];
  const assessed = await repo.assessAndRecordQualification(Date.parse('2026-12-21T12:00:00.000Z'));
  assert.equal(assessed[0].evidenceStatus,'fresh');
  assert.equal(assessed[0].decision,'qualify_candidate');
  assert.equal(assessed[0].contactActionAllowed,false);
  assert.equal(pool.queries.some(q=>q.sql.includes("SET stage=")),false);
  assert.equal(pool.queries.some(q=>q.sql.includes('INSERT INTO jerry_gsc_prospect_events') && /contact|message/i.test(String(q.values[4]))),false);
});
