import test from 'node:test';
import assert from 'node:assert/strict';
import { PostgresGscSalesFollowUpDraftRepository } from './gscSalesFollowUpDraftRepository.ts';

type Row = Record<string, unknown>;

class FakePool {
  calls: Array<{sql:string;values:unknown[]}> = [];
  prospect: Row = {
    prospectId: 'prospect-1',
    buyerProblem: 'Manual client intake delays customer onboarding.',
    evidenceSummary: 'The source page describes a manual enquiry and booking process.',
    contactPermissionStatus: 'unknown',
    suppressed: false,
  };
  drafts = new Map<string, Row>();
  async query<T = Row>(sql:string, values:unknown[] = []):Promise<{rows:T[]}> {
    this.calls.push({sql,values});
    if (sql.includes('FROM jerry_gsc_sales_follow_up_drafts') && sql.includes("review_status='pending'")) {
      return {rows:[...this.drafts.values()].filter(row=>row.reviewStatus==='pending') as T[]};
    }
    return {rows:[]};
  }
  async connect() {
    const pool=this;
    return {
      release() {},
      async query<T = Row>(sql:string, values:unknown[] = []):Promise<{rows:T[]}> {
        pool.calls.push({sql,values});
        if (sql.includes('FROM jerry_gsc_prospects')) return {rows:[pool.prospect] as T[]};
        if (sql.includes('FROM jerry_gsc_sales_follow_up_drafts') && sql.includes('FOR UPDATE')) {
          const row=[...pool.drafts.values()].find(item=>item.id===values[1]);
          return {rows:(row?[row]:[]) as T[]};
        }
        if (sql.includes('INSERT INTO jerry_gsc_sales_follow_up_drafts')) {
          const key=String(values[3]);
          if (pool.drafts.has(key)) return {rows:[]};
          const row:Row = {
            id:String(values[1]),prospectId:String(values[2]),subject:String(values[7]),body:String(values[8]),
            permissionStatus:String(values[9]),reviewStatus:'pending',evidenceFingerprint:String(values[4]),
            buyerProblem:String(pool.prospect.buyerProblem),evidenceSummary:String(pool.prospect.evidenceSummary),
            createdAt:'2026-12-29T00:00:00.000Z',reviewedAt:null,reviewNote:null,
          };
          pool.drafts.set(key,row);
          return {rows:[row] as T[]};
        }
        if (sql.includes('FROM jerry_gsc_sales_follow_up_drafts') && sql.includes('idempotency_key')) {
          const row=pool.drafts.get(String(values[1]));
          return {rows:(row?[row]:[]) as T[]};
        }
        if (sql.includes('UPDATE jerry_gsc_sales_follow_up_drafts')) {
          const row=[...pool.drafts.values()].find(item=>item.id===values[1]);
          if (!row || row.reviewStatus!=='pending') return {rows:[]};
          row.reviewStatus=String(values[2]);
          row.reviewNote=values[3] ?? null;
          row.reviewedAt='2026-12-29T00:01:00.000Z';
          return {rows:[row] as T[]};
        }
        return {rows:[]};
      },
    };
  }
}

test('persists a pending owner-scoped draft and returns an idempotent replay', async () => {
  const pool=new FakePool();
  const repo=new PostgresGscSalesFollowUpDraftRepository(pool as never,'owner-1');
  const input={prospectId:'prospect-1',businessName:'Northstar Bookkeeping',idempotencyKey:'draft-key-0001'};
  const first=await repo.createPending(input);
  assert.equal(first.reviewStatus,'pending');
  assert.equal(first.permissionStatus,'unknown');
  assert.ok(first.evidenceFingerprint.length===64);
  const replay=await repo.createPending(input);
  assert.equal(replay.id,first.id);
  assert.equal(pool.calls.filter(call=>call.sql.includes("VALUES ($1,$2,$3,'created'")).length,1);
  assert.ok(pool.calls.some(call=>call.sql.includes('WHERE owner_uid=$1 AND prospect_id=$2')));
});

test('suppressed prospects are rejected before a draft is persisted', async () => {
  const pool=new FakePool();
  pool.prospect.suppressed=true;
  const repo=new PostgresGscSalesFollowUpDraftRepository(pool as never,'owner-1');
  await assert.rejects(()=>repo.createPending({
    prospectId:'prospect-1',businessName:'Northstar Bookkeeping',idempotencyKey:'draft-key-0002',
  }),/Suppressed or opted-out/);
  assert.equal(pool.drafts.size,0);
});

test('owner can approve or reject a pending draft once without sending or changing prospect stage', async () => {
  const pool=new FakePool();
  const repo=new PostgresGscSalesFollowUpDraftRepository(pool as never,'owner-1');
  const draft=await repo.createPending({
    prospectId:'prospect-1',businessName:'Northstar Bookkeeping',idempotencyKey:'draft-key-0003',
  });
  const approved=await repo.decideReview({draftId:draft.id,decision:'approved',reviewNote:'Reviewed for accuracy.'});
  assert.equal(approved.reviewStatus,'approved');
  assert.equal(approved.reviewNote,'Reviewed for accuracy.');
  assert.ok(pool.calls.some(call=>call.sql.includes("SET review_status=$3,reviewed_at=now(),reviewed_by_uid=$1")));
  assert.ok(pool.calls.some(call=>call.sql.includes("VALUES ($1,$2,$3,$4,$2,$5::jsonb)")));
  await assert.rejects(()=>repo.decideReview({draftId:draft.id,decision:'rejected'}),/already reviewed/);
  assert.ok(!pool.calls.some(call=>call.sql.includes('UPDATE jerry_gsc_prospects')));
});

test('pending review queue is owner-filtered and bounded', async () => {
  const pool=new FakePool();
  const repo=new PostgresGscSalesFollowUpDraftRepository(pool as never,'owner-1');
  await repo.createPending({
    prospectId:'prospect-1',businessName:'Northstar Bookkeeping',idempotencyKey:'draft-key-0004',
  });
  const drafts=await repo.listPending(25);
  assert.equal(drafts[0]?.buyerProblem,'Manual client intake delays customer onboarding.');
  assert.equal(drafts[0]?.evidenceSummary,'The source page describes a manual enquiry and booking process.');
  const call=pool.calls.find(item=>item.sql.includes("review_status='pending'"));
  assert.ok(call);
  assert.deepEqual(call?.values,['owner-1',25]);
  await assert.rejects(()=>repo.listPending(201),/between 1 and 200/);
});
