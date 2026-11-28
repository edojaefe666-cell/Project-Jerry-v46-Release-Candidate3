/** Jerry's legitimate online freebies and rewards discovery engine.
 * Discovery and evaluation only; no account creation, submissions, purchases or claims are executed here.
 */
export type RewardKind='gift_card'|'product_sample'|'cash_reward'|'voucher'|'contest_prize'|'task_reward'|'other';
export type FreebieTaskKind='survey'|'research'|'creative'|'testing'|'referral'|'contest_entry'|'purchase_required'|'identity_verification'|'other';
export interface FreebieOpportunity { id:string; title:string; provider:string; officialUrl:string; rewardKind:RewardKind; rewardDescription:string; eligibleCountries:string[]; excludedCountries?:string[]; tasks:Array<{id:string;title:string;kind:FreebieTaskKind;minutes:number;cost:number;currency:string}>; deadline?:string; officialSourceVerified:boolean; termsAvailable:boolean; suspiciousSignals:string[]; estimatedParticipants?:number; }
export interface FreebieAssessment { opportunityId:string; eligibleInRegion:boolean; legitimacy:'low'|'caution'|'high'; estimatedTimeMinutes:number; disclosedCost:number; competition:'low'|'medium'|'high'|'unknown'; warnings:string[]; }
export interface FreebieApproval { ownerApproved:true; opportunityId:string; allowedTaskIds:string[]; maxCost:number; currency:string; expiresAt:string; }
export function assessFreebie(o:FreebieOpportunity,country:string):FreebieAssessment {
 if(!o.id.trim()||!o.title.trim()||!o.provider.trim()||!/^https:\/\//i.test(o.officialUrl)||!country.trim()) throw new Error('A named opportunity, official HTTPS source and target country are required.');
 if(o.tasks.some(t=>!Number.isFinite(t.minutes)||t.minutes<0||!Number.isFinite(t.cost)||t.cost<0||!t.currency.trim())) throw new Error('Task time and cost must be valid non-negative values.');
 const eligible=o.eligibleCountries.some(c=>c.toLowerCase()===country.toLowerCase())&&!o.excludedCountries?.some(c=>c.toLowerCase()===country.toLowerCase());
 const warnings:string[]=[];
 if(!eligible)warnings.push('Country eligibility is not established; do not bypass regional restrictions.');
 if(!o.officialSourceVerified)warnings.push('Official source has not been independently verified.');
 if(!o.termsAvailable)warnings.push('Full terms and reward conditions are unavailable.');
 if(o.suspiciousSignals.length)warnings.push(...o.suspiciousSignals.map(s=>'Suspicious signal: '+s));
 if(o.tasks.some(t=>t.kind==='purchase_required'||t.cost>0))warnings.push('This opportunity requires spending; free participation is not available for every task.');
 if(o.tasks.some(t=>t.kind==='identity_verification'))warnings.push('Identity verification may expose personal data; review necessity, privacy terms and provider legitimacy before approval.');
 const riskSignals=o.suspiciousSignals.length+(o.officialSourceVerified?0:1)+(o.termsAvailable?0:1);
 const legitimacy:FreebieAssessment['legitimacy']=riskSignals===0?'high':riskSignals>=2?'caution':'low';
 const n=o.estimatedParticipants;
 return {opportunityId:o.id,eligibleInRegion:eligible,legitimacy,estimatedTimeMinutes:o.tasks.reduce((s,t)=>s+t.minutes,0),disclosedCost:o.tasks.reduce((s,t)=>s+t.cost,0),competition:n===undefined?'unknown':n<1000?'low':n<10000?'medium':'high',warnings};
}
export function createFreebieApproval(input:{ownerApproved:boolean;opportunityId:string;allowedTaskIds:string[];maxCost:number;currency:string;expiresAt:string},now=new Date()):FreebieApproval {
 if(input.ownerApproved!==true)throw new Error('Explicit owner approval is required before participating in a reward program.');
 if(!input.opportunityId.trim()||!input.allowedTaskIds.length||input.allowedTaskIds.some(x=>!x.trim())||!Number.isFinite(input.maxCost)||input.maxCost<0||!input.currency.trim())throw new Error('Approval must specify the program, exact tasks, cost cap and currency.');
 const expiry=Date.parse(input.expiresAt);if(!Number.isFinite(expiry)||expiry<=now.getTime())throw new Error('Participation approval must have a future expiry.');
 return {ownerApproved:true,opportunityId:input.opportunityId,allowedTaskIds:[...new Set(input.allowedTaskIds)],maxCost:input.maxCost,currency:input.currency,expiresAt:input.expiresAt};
}
export function authorizeFreebieTask(o:FreebieOpportunity,taskId:string,a:FreebieApproval,now=new Date()):FreebieOpportunity['tasks'][number] {
 if(a.opportunityId!==o.id||!a.allowedTaskIds.includes(taskId))throw new Error('Task is outside the owner-approved program scope.');
 if(Date.parse(a.expiresAt)<=now.getTime())throw new Error('Participation approval has expired.');
 const task=o.tasks.find(t=>t.id===taskId);if(!task)throw new Error('Unknown reward task.');
 if(task.kind==='purchase_required'||task.cost>a.maxCost||task.currency!==a.currency)throw new Error('Task exceeds the approved spending cap or requires a separate financial decision.');
 if(['identity_verification','referral'].includes(task.kind))throw new Error('Identity disclosure and referral actions require separate review and cannot be auto-authorized by this approval.');
 return task;
}
export function rankFreebies(items:FreebieOpportunity[],country:string):FreebieAssessment[] {
 return items.map(o=>assessFreebie(o,country)).sort((a,b)=>Number(b.eligibleInRegion)-Number(a.eligibleInRegion)||({high:0,low:1,caution:2}[a.legitimacy]-({high:0,low:1,caution:2}[b.legitimacy]))||a.disclosedCost-b.disclosedCost||a.estimatedTimeMinutes-b.estimatedTimeMinutes);
}
