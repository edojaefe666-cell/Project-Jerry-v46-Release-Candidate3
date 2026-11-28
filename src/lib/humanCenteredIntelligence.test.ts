import test from 'node:test';
import assert from 'node:assert/strict';
import {guideConversation,createLearningNote,reviewLearningNote,dailyLearningRoutine} from './humanCenteredIntelligence.ts';
test('responds gently to expressed fear and checks what support is wanted',()=>{const g=guideConversation({message:'I am afraid and overwhelmed'});assert.equal(g.need,'comfort');assert.equal(g.reflectBeforeAdvising,true);assert.ok(g.questions.length>0);});
test('supports ambition with grounded collaborative problem solving',()=>{const g=guideConversation({message:'Help me build an ambitious business plan'});assert.equal(g.need,'solve');assert.ok(g.careReminders.some(x=>x.includes('honest risks')));});
test('does not promote unreviewed learning into durable guidance',()=>{const n=createLearningNote({lesson:'User prefers concise progress updates',source:'user_feedback',confidence:0.9});assert.equal(n.reviewed,false);assert.throws(()=>reviewLearningNote(n,false),/explicitly reviewed/);assert.equal(reviewLearningNote(n,true).reviewed,true);});
test('daily routine surfaces unreviewed lessons and provenance rules',()=>{const n=createLearningNote({lesson:'A verified task failed due to timeout',source:'verified_outcome',confidence:1});assert.equal(dailyLearningRoutine([n]).reviewQueue.length,1);});
