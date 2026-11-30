/** Jerry's research-first crypto airdrop discovery and participation engine.
 * It ranks opportunities and prepares tasks. It never connects wallets, signs,
 * approves tokens, submits transactions, spends gas, or transfers assets.
 */
export type AirdropTaskKind='research'|'social'|'community'|'content'|'testnet'|'quest'|'wallet_connect'|'wallet_signature'|'token_approval'|'onchain_transaction'|'deposit';
export type AirdropStatus='upcoming'|'active'|'ended'|'unknown';
export type AirdropRisk='low'|'caution'|'high'|'blocked';
export interface AirdropTask { id:string; title:string; kind:AirdropTaskKind; required:boolean; estimatedMinutes:number; estimatedCost:number; currency:string; officialUrl?:string; }
export interface AirdropProgram {
 id:string; name:string; chain:string; tokenSymbol?:string; status:AirdropStatus;
 startsAt?:string; endsAt?:string; officialSources:string[]; officialDomainVerified:boolean;
 contractAddress?:string; contractVerified:boolean; eligibleCountries?:string[]; excludedCountries?:string[];
 rewardDescription:string; tasks:AirdropTask[]; suspiciousSignals:string[];
 sourceConfidence:number; estimatedParticipants?:number; rewardValueEstimate?:number; rewardCurrency?:string;
}
export interface AirdropAssessment {
 programId:string; legitimacyScore:number; risk:AirdropRisk; eligibleInRegion:boolean|null;
 competitionLevel:'low'|'medium'|'high'|'unknown'; estimatedRewardValue:number|null;
 estimatedTaskMinutes:number; estimatedTaskCost:number; warnings:string[]; reasons:string[];
}
export interface AirdropParticipationApproval {
 ownerApproved:boolean; programId:string; allowedTaskIds:string[]; maxOffchainCost:number;
 currency:string; expiresAt:string; walletActionsApproved:false;
}
const finite=(n:number)=>Number.isFinite(n);
const urlIsHttps=(s:string)=>{try{return new URL(s).protocol==='https:';}catch{return false;}};
export function assessAirdrop(program:AirdropProgram,country:string):AirdropAssessment {
 if(!program.id.trim()||!program.name.trim()||!program.chain.trim()||!country.trim()) throw new Error('Program identity, chain and participant country are required.');
 if(!finite(program.sourceConfidence)||program.sourceConfidence<0||program.sourceConfidence>100) throw new Error('Source confidence must be between 0 and 100.');
 if(program.tasks.some(t=>!t.id.trim()||!t.title.trim()||!finite(t.estimatedMinutes)||t.estimatedMinutes<0||!finite(t.estimatedCost)||t.estimatedCost<0||!t.currency.trim())) throw new Error('Airdrop task estimates must be valid and non-negative.');
 const warnings:string[]=[],reasons:string[]=[];
 let score=program.sourceConfidence;
 if(!program.officialSources.length||program.officialSources.some(s=>!urlIsHttps(s))){score-=25;warnings.push('Official HTTPS source links are missing or invalid.');}
 if(!program.officialDomainVerified){score-=20;warnings.push('Official domain ownership has not been independently verified.');}
 if(program.suspiciousSignals.length){score-=Math.min(60,program.suspiciousSignals.length*20);warnings.push(...program.suspiciousSignals.map(s=>'Suspicious signal: '+s));}
 if(program.contractAddress&&!program.contractVerified){score-=15;warnings.push('Token contract address is not verified.');}
 if(program.status==='unknown'){score-=10;warnings.push('Campaign status is unknown; verify dates and availability.');}
 if(program.status==='ended') warnings.push('Campaign has ended; do not spend time or funds on expired tasks.');
 const eligible=program.excludedCountries?.some(c=>c.toLowerCase()===country.toLowerCase())?false:
   program.eligibleCountries?.length?program.eligibleCountries.some(c=>c.toLowerCase()===country.toLowerCase()):null;
 if(eligible===false) warnings.push('The program lists this country as excluded; do not attempt to bypass regional restrictions.');
 if(eligible===null) warnings.push('Regional eligibility is unconfirmed; check the official terms before participation.');
 const sensitive=program.tasks.filter(t=>['wallet_connect','wallet_signature','token_approval','onchain_transaction','deposit'].includes(t.kind));
 if(sensitive.length) warnings.push('Wallet or financial actions are present. They require separate explicit approval and are not authorized by this assessment.');
 const risk:AirdropRisk=score<35?'blocked':score<60?'high':score<80?'caution':'low';
 const participants=program.estimatedParticipants;
 const competitionLevel=participants===undefined?'unknown':participants<10000?'low':participants<100000?'medium':'high';
 const estimatedTaskMinutes=program.tasks.filter(t=>t.required).reduce((s,t)=>s+t.estimatedMinutes,0);
 const estimatedTaskCost=program.tasks.filter(t=>t.required).reduce((s,t)=>s+t.estimatedCost,0);
 if(program.officialDomainVerified) reasons.push('Official domain verification is recorded.');
 if(program.contractVerified) reasons.push('Token contract verification is recorded.');
 if(program.sourceConfidence>=80) reasons.push('Source confidence is high.');
 if(competitionLevel==='high') warnings.push('Estimated participant count indicates high competition; rewards may be diluted or allocation may be limited.');
 if(program.status==='active'&&risk!=='blocked'&&eligible!==false) reasons.push('Program can be considered for a permission-scoped participation plan.');
 return {programId:program.id,legitimacyScore:Math.max(0,Math.min(100,Math.round(score))),risk,eligibleInRegion:eligible,competitionLevel,estimatedRewardValue:program.rewardValueEstimate!==undefined&&finite(program.rewardValueEstimate)?program.rewardValueEstimate:null,estimatedTaskMinutes,estimatedTaskCost,warnings,reasons};
}
export function createParticipationApproval(input:AirdropParticipationApproval,now=new Date()):AirdropParticipationApproval {
 if(input.ownerApproved!==true) throw new Error('Explicit owner permission is required for participation in each airdrop program.');
 if(!input.programId.trim()||!input.allowedTaskIds.length||input.allowedTaskIds.some(id=>!id.trim())) throw new Error('Specify the exact program and allowed task IDs.');
 if(!finite(input.maxOffchainCost)||input.maxOffchainCost<0||!input.currency.trim()) throw new Error('A non-negative cost cap and currency are required.');
 const expiry=Date.parse(input.expiresAt);
 if(!Number.isFinite(expiry)||expiry<=now.getTime()) throw new Error('Participation approval must have a future expiry.');
 if(input.walletActionsApproved!==false) throw new Error('Wallet actions cannot be authorized through a general airdrop participation approval.');
 return {...input,allowedTaskIds:[...new Set(input.allowedTaskIds)],walletActionsApproved:false};
}
export function authorizeAirdropTask(program:AirdropProgram,taskId:string,approval:AirdropParticipationApproval,now=new Date()):AirdropTask {
 if(approval.ownerApproved!==true||approval.programId!==program.id) throw new Error('Owner approval must match this exact airdrop program.');
 const expiry=Date.parse(approval.expiresAt);
 if(!Number.isFinite(expiry)||expiry<=now.getTime()) throw new Error('Airdrop participation approval has expired or has an invalid expiry.');
 if(!Array.isArray(approval.allowedTaskIds)||!approval.allowedTaskIds.length||
    !finite(approval.maxOffchainCost)||approval.maxOffchainCost<0||!approval.currency.trim()) {
  throw new Error('Airdrop participation approval has invalid task scope or cost limits.');
 }
 if(!approval.allowedTaskIds.includes(taskId)) throw new Error('This task is outside the owner-approved participation scope.');
 const task=program.tasks.find(t=>t.id===taskId);
 if(!task) throw new Error('Airdrop task was not found in the approved program.');
 const blockedKinds:AirdropTaskKind[]=['wallet_connect','wallet_signature','token_approval','onchain_transaction','deposit'];
 if(blockedKinds.includes(task.kind)) throw new Error('Wallet connection, signatures, token approvals, transactions and deposits are blocked here; require a separate secure owner-controlled workflow.');
 const approvedTasks=approval.allowedTaskIds.map(id=>program.tasks.find(candidate=>candidate.id===id));
 if(approvedTasks.some(candidate=>!candidate)) throw new Error('The approved task scope contains a task not present in this program.');
 const executableTasks=approvedTasks.filter((candidate):candidate is AirdropTask=>Boolean(candidate&&!blockedKinds.includes(candidate.kind)));
 if(executableTasks.some(candidate=>candidate.currency!==approval.currency)) throw new Error('All approved off-chain task costs must use the approval currency.');
 const totalEstimatedCost=executableTasks.reduce((sum,candidate)=>sum+candidate.estimatedCost,0);
 if(totalEstimatedCost>approval.maxOffchainCost) throw new Error('Total approved task cost exceeds the approved off-chain cost cap.');
 if(program.status!=='active') throw new Error('Only currently active programs may be participated in.');
 return task;
}
export function rankAirdrops(programs:AirdropProgram[],country:string):AirdropAssessment[] {
 return programs.map(p=>assessAirdrop(p,country)).sort((a,b)=>{
  const eligible=(b.eligibleInRegion===true?2:b.eligibleInRegion===null?1:0)-(a.eligibleInRegion===true?2:a.eligibleInRegion===null?1:0);
  return eligible||b.legitimacyScore-a.legitimacyScore||(a.estimatedTaskCost-b.estimatedTaskCost);
 });
}
