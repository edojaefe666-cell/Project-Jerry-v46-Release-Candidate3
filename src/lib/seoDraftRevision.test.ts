import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSeoDraftRevision } from './seoDraftRevision.ts';
import { produceSeoContentDraft, type ProductionInput } from './seoContentProduction.ts';
const input:ProductionInput={topic:{id:'rev-1',title:'Website design guide',primaryKeyword:'website design',intent:'commercial',platform:'website'},brief:{supportingKeywords:[],outline:['Planning'],audience:'SMBs',market:'Nigeria',suggestedMetaDescription:'A useful guide about website design for small businesses.'},context:'',platforms:[],internalPages:[]};
const draft=produceSeoContentDraft(input);
test('allows bounded article edits while preserving non-editable draft policy and evidence',()=>{
 const result=validateSeoDraftRevision(draft,{article:{...draft.article,title:'Revised website design guide',markdown:'# Revised website design guide\n\nOwner edited content.'}});
 assert.equal(result.ok,true);
 if(result.ok){assert.equal(result.draft.article.title,'Revised website design guide');assert.equal(result.draft.policy.approved,false);assert.equal(result.draft.policy.published,false);}
});
test('rejects attempts to edit approval flags, evidence or oversized article content',()=>{
 assert.equal(validateSeoDraftRevision(draft,{approved:true,article:draft.article}).ok,false);
 assert.equal(validateSeoDraftRevision(draft,{article:{...draft.article,markdown:'x'.repeat(50001)}}).ok,false);
});

test('any article edit resets approval and publication authorization to draft',()=>{
 const approved={...draft,status:'publication_authorized' as const};
 const result=validateSeoDraftRevision(approved,{article:{...draft.article,markdown:'# Revised content\n\nNew owner edit.'}});
 assert.equal(result.ok,true);
 if(result.ok)assert.equal(result.draft.status,'draft');
});
