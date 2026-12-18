import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSeoContentCalendar } from './seoContentCalendar.ts';
import { validateSeoContentCalendar } from './seoContentCalendarRequest.ts';
const brief = (primaryKeyword:string) => ({primaryKeyword,suggestedTitle:'Guide to '+primaryKeyword,intent:'informational' as const,supportingKeywords:[],suggestedMetaDescription:'',outline:[],audience:'',market:'',validationChecklist:[],limitations:[]});
test('calendar dates and cadence are deterministic and bounded',()=>{
 const input={briefs:[brief('website design Lagos'),brief('ecommerce website Nigeria')],startDate:'2026-12-07',weeks:2 as const,postsPerWeek:2,platforms:['website','linkedin'] as Array<'website'|'linkedin'>};
 const result=generateSeoContentCalendar(input);
 assert.equal(result.items.length,4);
 assert.deepEqual(result.items.map(x=>x.date),['2026-12-07','2026-12-10','2026-12-14','2026-12-17']);
 assert.ok(result.items.every(x=>x.status==='draft'));
 assert.equal(result.policy.published,false);
 assert.equal(result.policy.scheduledExternally,false);
});
test('repeated primary keywords raise cannibalization warnings',()=>{
 const result=generateSeoContentCalendar({briefs:[brief('same topic')],startDate:'2026-12-07',weeks:2,postsPerWeek:2,platforms:['website']});
 assert.ok(result.items.some(x=>x.overlapWarning));
});
test('request validator rejects unknown keys and excessive cadence',()=>{
 const base={briefs:[{primaryKeyword:'website design',intent:'mixed',suggestedTitle:'Website design guide'}],startDate:'2026-12-07',weeks:2,postsPerWeek:2,platforms:['website']};
 assert.equal(validateSeoContentCalendar(base).ok,true);
 assert.equal(validateSeoContentCalendar({...base,postsPerWeek:8}).ok,false);
 assert.equal(validateSeoContentCalendar({...base,unexpected:true}).ok,false);
 assert.equal(validateSeoContentCalendar({...base,platforms:['unknown']}).ok,false);
});

test('higher cadence spreads proposals across the whole week',()=>{
 const result=generateSeoContentCalendar({briefs:[brief('topic one'),brief('topic two'),brief('topic three'),brief('topic four')],startDate:'2026-12-07',weeks:2,postsPerWeek:4,platforms:['website']});
 assert.deepEqual(result.items.slice(0,4).map(item=>item.date),['2026-12-07','2026-12-08','2026-12-10','2026-12-12']);
});
test('calendar generator fails closed on invalid direct-call input',()=>{
 assert.throws(()=>generateSeoContentCalendar({briefs:[],startDate:'2026-12-07',weeks:2,postsPerWeek:2,platforms:['website']}),/1–30 keyword briefs/);
 assert.throws(()=>generateSeoContentCalendar({briefs:[brief('topic')],startDate:'2026-02-30',weeks:2,postsPerWeek:2,platforms:['website']}),/start date is invalid/);
});
