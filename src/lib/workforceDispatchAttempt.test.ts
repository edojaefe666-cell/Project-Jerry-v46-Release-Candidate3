import assert from 'node:assert/strict';
import test from 'node:test';
import { transitionDispatchAttempt, type DispatchAttemptState } from './workforceDispatchAttempt.ts';
const initial = (): DispatchAttemptState => ({ status: 'prepared', events: [] });
const started = { type: 'dispatch_started' as const, occurredAt: '2026-12-20T00:00:00.000Z' };
test('prepared attempt dispatches and records an evidence-backed success', () => {
 const a=transitionDispatchAttempt(initial(),started); assert.equal(a.accepted,true); if(!a.accepted)return;
 const b=transitionDispatchAttempt(a.state,{type:'dispatch_succeeded',occurredAt:'2026-12-20T00:00:01.000Z',evidenceReference:'receipt:123'});
 assert.equal(b.accepted,true); if(b.accepted)assert.equal(b.state.status,'succeeded');
});
test('ambiguous result blocks retry until evidence-backed reconciliation', () => {
 const a=transitionDispatchAttempt(initial(),started); assert.equal(a.accepted,true); if(!a.accepted)return;
 const b=transitionDispatchAttempt(a.state,{type:'dispatch_ambiguous',occurredAt:'2026-12-20T00:00:02.000Z',reason:'response lost'}); assert.equal(b.accepted,true); if(!b.accepted)return;
 assert.equal(b.state.status,'ambiguous'); assert.deepEqual(transitionDispatchAttempt(b.state,started),{accepted:false,code:'illegal_transition'});
 const c=transitionDispatchAttempt(b.state,{type:'ambiguous_reconciled',occurredAt:'2026-12-20T00:00:03.000Z',outcome:'failed',evidenceReference:'provider-query:123'});
 assert.equal(c.accepted,true); if(c.accepted)assert.equal(c.state.status,'failed');
});
test('rejects completion before dispatch and cancellation after dispatch', () => {
 assert.equal(transitionDispatchAttempt(initial(),{type:'dispatch_succeeded',occurredAt:'2026-12-20T00:00:01.000Z',evidenceReference:'r'}).accepted,false);
 const a=transitionDispatchAttempt(initial(),started); assert.equal(a.accepted,true); if(a.accepted)assert.equal(transitionDispatchAttempt(a.state,{type:'dispatch_cancelled',occurredAt:'2026-12-20T00:00:02.000Z',reason:'cancel'}).accepted,false);
});
test('rejects invalid timestamps, missing evidence and missing reasons', () => {
 assert.deepEqual(transitionDispatchAttempt(initial(),{type:'dispatch_started',occurredAt:'bad'}),{accepted:false,code:'invalid_timestamp'});
 assert.deepEqual(transitionDispatchAttempt({status:'dispatched',events:[]},{type:'dispatch_succeeded',occurredAt:'2026-12-20T00:00:01.000Z',evidenceReference:' '}),{accepted:false,code:'invalid_evidence'});
 assert.deepEqual(transitionDispatchAttempt(initial(),{type:'dispatch_cancelled',occurredAt:'2026-12-20T00:00:01.000Z',reason:' '}),{accepted:false,code:'invalid_reason'});
});
test('terminal attempts reject duplicate outcomes', () => {
 const a=transitionDispatchAttempt(initial(),started); assert.equal(a.accepted,true); if(!a.accepted)return;
 const b=transitionDispatchAttempt(a.state,{type:'dispatch_failed',occurredAt:'2026-12-20T00:00:01.000Z',evidenceReference:'failure:123'}); assert.equal(b.accepted,true); if(!b.accepted)return;
 assert.deepEqual(transitionDispatchAttempt(b.state,{type:'dispatch_failed',occurredAt:'2026-12-20T00:00:02.000Z',evidenceReference:'second'}),{accepted:false,code:'duplicate_terminal_event'});
});
