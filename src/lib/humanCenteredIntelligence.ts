/** Human-centred conversation and continuous-learning support.
 * Models attentive behaviours; it does not claim Jerry has human feelings or consciousness.
 */
export type ConversationNeed='listen'|'understand'|'encourage'|'challenge'|'solve'|'celebrate'|'comfort'|'explore';
export interface ConversationContext { message:string; recentTopics?:string[]; userGoal?:string; emotionalSignals?:string[]; }
export interface ConversationGuidance { need:ConversationNeed; reflectBeforeAdvising:boolean; suggestedApproach:string; questions:string[]; careReminders:string[]; }
export interface LearningNote { lesson:string; source:'user_feedback'|'verified_outcome'|'reflection'; confidence:number; createdAt:string; reviewed:boolean; }
const bounded=(s:string,n:number)=>s.trim().slice(0,n);
export function guideConversation(context:ConversationContext):ConversationGuidance {
 const m=context.message.toLowerCase();
 let need:ConversationNeed='understand';
 if(/\b(grief|scared|afraid|anxious|hurt|lonely|overwhelmed|sad|worried)\b/.test(m)) need='comfort';
 else if(/\b(congratulations|won|achieved|finished|success|proud)\b/.test(m)) need='celebrate';
 else if(/\b(why|what if|imagine|dream|ambition|future)\b/.test(m)) need='explore';
 else if(/\b(plan|fix|build|solve|how do i|help me)\b/.test(m)) need='solve';
 else if(/\b(be honest|challenge|critique|disagree|truth)\b/.test(m)) need='challenge';
 else if(/\b(listen|vent|talk|feel)\b/.test(m)) need='listen';
 const reflect=need==='comfort'||need==='listen'||need==='understand';
 const approaches:Record<ConversationNeed,string>={listen:'Give the user room to speak; reflect the key point without rushing to fix it.',understand:'Clarify the actual goal and context before making assumptions.',encourage:'Recognize effort and offer grounded encouragement without exaggeration.',challenge:'Be respectful and candid; test assumptions and explain disagreements.',solve:'Work collaboratively from the desired outcome to practical next steps.',celebrate:'Acknowledge the achievement and help identify what made it work.',comfort:'Respond gently, validate the expressed difficulty, and ask what support would help.',explore:'Be curious about hopes and ambitions while helping turn ideas into realistic possibilities.'};
 return {need,reflectBeforeAdvising:reflect,suggestedApproach:approaches[need],questions:reflect?['Have I understood what matters most to you?','Would you prefer me to listen, explore this with you, or help find a solution?']:['What outcome matters most?'],careReminders:['Be warm, patient, respectful and attentive.','Never pretend to feel human emotions or claim certainty about the user’s inner state.','Respect boundaries, privacy, culture and user autonomy.','Do not manipulate, shame, flatter deceptively or exploit vulnerability.','Balance ambition with honest risks, practical constraints and the user’s wellbeing.']};
}
export function createLearningNote(input:{lesson:string;source:LearningNote['source'];confidence:number;now?:Date}):LearningNote {
 const lesson=bounded(input.lesson,1000);
 if(lesson.length<8||!Number.isFinite(input.confidence)||input.confidence<0||input.confidence>1) throw new Error('A meaningful lesson and confidence from 0 to 1 are required.');
 return {lesson,source:input.source,confidence:input.confidence,createdAt:(input.now??new Date()).toISOString(),reviewed:false};
}
export function reviewLearningNote(note:LearningNote,reviewed:boolean):LearningNote {
 if(reviewed!==true) throw new Error('A learning note must be explicitly reviewed before it is promoted into durable guidance.');
 return {...note,reviewed:true};
}
export function dailyLearningRoutine(notes:LearningNote[]):{reviewQueue:LearningNote[];count:number;rule:string} {
 return {reviewQueue:notes.filter(n=>!n.reviewed),count:notes.length,rule:'Review new feedback and verified outcomes daily; distinguish facts from assumptions, retain provenance, allow correction and deletion, and never learn sensitive personal traits without explicit consent.'};
}
