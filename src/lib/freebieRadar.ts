/** Jerry's legitimate online freebies and rewards discovery engine.
 * Discovery and evaluation only; no account creation, submissions, purchases or claims are executed here.
 * The freebie radar is strictly zero-cost: paid tasks, gambling and wallet/transaction actions are excluded.
 */
export type RewardKind='gift_card'|'product_sample'|'cash_reward'|'voucher'|'contest_prize'|'task_reward'|'other';
export type FreebieTaskKind='survey'|'research'|'creative'|'testing'|'referral'|'contest_entry'|'purchase_required'|'paid_membership'|'deposit'|'paid_farming'|'gambling'|'wallet_connect'|'wallet_signature'|'token_approval'|'onchain_transaction'|'identity_verification'|'other';
export interface FreebieTask { id:string; title:string; kind:FreebieTaskKind; minutes:number; cost:number; currency:string; }
export interface FreebieOpportunity { id:string; title:string; provider:string; officialUrl:string; rewardKind:RewardKind; rewardDescription:string; eligibleCountries:string[]; excludedCountries?:string[]; tasks:FreebieTask[]; deadline?:string; officialSourceVerified:boolean; termsAvailable:boolean; suspiciousSignals:string[]; estimatedParticipants?:number; }
export interface FreebieAssessment { opportunityId:string; eligibleInRegion:boolean; freeOnlyEligible:boolean; legitimacy:'low'|'caution'|'high'; estimatedTimeMinutes:number; disclosedCost:number; competition:'low'|'medium'|'high'|'unknown'; warnings:string[]; }
export interface FreebieApproval { ownerApproved:true; opportunityId:string; allowedTaskIds:string[]; maxCost:0; currency:string; expiresAt:string; }
const BLOCKED_TASKS:FreebieTaskKind[]=['purchase_required','paid_membership','deposit','paid_farming','gambling','wallet_connect','wallet_signature','token_approval','onchain_transaction','identity_verification','referral'];
const validCurrency=(value:string)=>/^[A-Z]{3}$/.test(value);
export function assessFreebie(o:FreebieOpportunity,country:string):FreebieAssessment {
 if(!o.id.trim()||!o.title.trim()||!o.provider.trim()||!/^https:\/\//i.test(o.officialUrl)||!country.trim()||
    !Array.isArray(o.eligibleCountries)||!Array.isArray(o.tasks)||o.tasks.length>100||
    !Array.isArray(o.suspiciousSignals)||o.suspiciousSignals.length>100) {
   throw new Error('A named opportunity, official HTTPS source, target country and bounded evidence are required.');
 }
 if(o.tasks.some(t=>!t.id.trim()||!t.title.trim()||!Number.isFinite(t.minutes)||t.minutes<0||
    !Number.isFinite(t.cost)||t.cost<0||!validCurrency(t.currency))) {
   throw new Error('Task time and cost must be valid non-negative values with ISO currency codes.');
 }
 if(o.estimatedParticipants!==undefined&&(!Number.isSafeInteger(o.estimatedParticipants)||o.estimatedParticipants<0)) {
   throw new Error('Estimated participant count must be a non-negative integer.');
 }
 if(o.deadline!==undefined&&!Number.isFinite(Date.parse(o.deadline))) throw new Error('Opportunity deadline must be a valid date.');
 const eligible=o.eligibleCountries.some(c=>c.toLowerCase()===country.toLowerCase())&&
   !o.excludedCountries?.some(c=>c.toLowerCase()===country.toLowerCase());
 const warnings:string[]=[];
 if(!eligible)warnings.push('Country eligibility is not established; do not bypass regional restrictions.');
 if(!o.officialSourceVerified)warnings.push('Official source has not been independently verified.');
 if(!o.termsAvailable)warnings.push('Full terms and reward conditions are unavailable.');
 if(o.suspiciousSignals.length)warnings.push(...o.suspiciousSignals.map(s=>'Suspicious signal: '+s));
 const disclosedCost=o.tasks.reduce((sum,t)=>sum+t.cost,0);
 const blocked=o.tasks.filter(t=>BLOCKED_TASKS.includes(t.kind));
 const freeOnlyEligible=disclosedCost===0&&blocked.length===0;
 if(disclosedCost>0)warnings.push('Excluded from Jerry freebie recommendations: one or more tasks have a non-zero cost.');
 if(blocked.length)warnings.push('Excluded task types include purchases, memberships, deposits, paid farming, gambling, identity disclosure, referrals or wallet/transaction actions.');
 const riskSignals=o.suspiciousSignals.length+(o.officialSourceVerified?0:1)+(o.termsAvailable?0:1);
 const legitimacy:FreebieAssessment['legitimacy']=riskSignals===0?'high':riskSignals>=2?'caution':'low';
 const n=o.estimatedParticipants;
 return {opportunityId:o.id,eligibleInRegion:eligible,freeOnlyEligible,legitimacy,
   estimatedTimeMinutes:o.tasks.reduce((s,t)=>s+t.minutes,0),disclosedCost,
   competition:n===undefined?'unknown':n<1000?'low':n<10000?'medium':'high',warnings};
}
export function createFreebieApproval(input:{ownerApproved:boolean;opportunityId:string;allowedTaskIds:string[];maxCost:number;currency:string;expiresAt:string},now=new Date()):FreebieApproval {
 if(input.ownerApproved!==true)throw new Error('Explicit owner approval is required before participating in a reward program.');
 if(!input.opportunityId.trim()||!input.allowedTaskIds.length||input.allowedTaskIds.some(x=>!x.trim())||
    !Number.isFinite(input.maxCost)||input.maxCost!==0||!validCurrency(input.currency)) {
   throw new Error('Freebie approval must be limited to named zero-cost tasks and a valid currency; paid participation is excluded.');
 }
 const expiry=Date.parse(input.expiresAt);
 if(!Number.isFinite(expiry)||expiry<=now.getTime())throw new Error('Participation approval must have a future expiry.');
 return {ownerApproved:true,opportunityId:input.opportunityId,allowedTaskIds:[...new Set(input.allowedTaskIds)],maxCost:0,currency:input.currency,expiresAt:input.expiresAt};
}
export function authorizeFreebieTask(o:FreebieOpportunity,taskId:string,a:FreebieApproval,now=new Date()):FreebieTask {
 if(a.ownerApproved!==true||a.opportunityId!==o.id||!a.allowedTaskIds.includes(taskId))throw new Error('Task is outside the owner-approved program scope.');
 const expiry=Date.parse(a.expiresAt);
 if(!Number.isFinite(expiry)||expiry<=now.getTime())throw new Error('Participation approval has expired or is invalid.');
 const task=o.tasks.find(t=>t.id===taskId);
 if(!task)throw new Error('Unknown reward task.');
 if(task.cost!==0||!validCurrency(task.currency)||task.currency!==a.currency||BLOCKED_TASKS.includes(task.kind)) {
   throw new Error('This task is not eligible for zero-cost participation; paid, identity, referral, gambling and wallet actions are blocked.');
 }
 return task;
}
export function rankFreebies(items:FreebieOpportunity[],country:string):FreebieAssessment[] {
 return items.map(o=>assessFreebie(o,country)).filter(a=>a.freeOnlyEligible).sort((a,b)=>
   Number(b.eligibleInRegion)-Number(a.eligibleInRegion)||
   ({high:0,low:1,caution:2}[a.legitimacy]-({high:0,low:1,caution:2}[b.legitimacy]))||
   ({low:0,medium:1,high:2,unknown:3}[a.competition]-({low:0,medium:1,high:2,unknown:3}[b.competition]))||
   a.estimatedTimeMinutes-b.estimatedTimeMinutes);
}
