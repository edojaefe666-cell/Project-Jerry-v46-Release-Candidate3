import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import type { SeoContentBrief } from '../lib/seoKeywordResearch.ts';
import type { SeoContentDraft } from '../lib/seoContentProduction.ts';

type CalendarItem = { id:string; date:string; platform:'website'|'linkedin'|'x'|'facebook'|'instagram'; primaryKeyword:string; intent:SeoContentBrief['intent']; title:string; status:string; overlapWarning:string|null };
type CalendarResponse = { calendar?: { items:CalendarItem[]; warnings:string[]; policy:{scheduledExternally:boolean;published:boolean;approvalRequired:boolean} }; error?:string };
type SavedDraft = { id:string; createdAt:string; draft:SeoContentDraft };
type DraftResponse = { draft?:SeoContentDraft; savedDraft?:SavedDraft; draftOnly?:boolean; approved?:boolean; published?:boolean; scheduledExternally?:boolean; ownerReviewRequired?:boolean; error?:string };
type DraftHistoryResponse = { drafts?:SavedDraft[]; ownerScoped?:boolean; readOnly?:boolean; error?:string };
type EditorialAction = 'review_requested'|'approved_for_publishing'|'publication_authorized';
type EditorialResponse = {draft?:SeoContentDraft;event?:{id:string;action:string;createdAt:string};approved?:boolean;publicationAuthorized?:boolean;published?:boolean;scheduledExternally?:boolean;externalDispatchPerformed?:boolean;error?:string};
type EditorialEvent = {id:string;action:string;actorUid:string;createdAt:string};
type PublishingPlatform='wordpress'|'shopify'|'webflow';
type PublishingPreflight={platform:PublishingPlatform;draftId:string;blockers:string[];checks:Record<string,boolean>;allowedToDispatch:false;previewOnly:true};
type RevisionResponse = { ownerScoped?:boolean; readOnly?:boolean; revision?:{revisionNumber:number;draft:SeoContentDraft}; revisions?:Array<{revisionNumber:number;createdAt:string}>; draftOnly?:boolean; approved?:boolean; published?:boolean; scheduledExternally?:boolean; ownerReviewRequired?:boolean; error?:string };
export function SeoContentCalendarPanel({ briefs }: { briefs:SeoContentBrief[] }) {
  const [startDate,setStartDate]=useState(()=>new Date(Date.now()-new Date().getTimezoneOffset()*60_000).toISOString().slice(0,10));
  const [weeks,setWeeks]=useState<2|4>(2);
  const [cadence,setCadence]=useState(3);
  const [platforms,setPlatforms]=useState<string[]>(['website','linkedin']);
  const [items,setItems]=useState<CalendarItem[]>([]);
  const [warnings,setWarnings]=useState<string[]>([]);
  const [drafts,setDrafts]=useState<Record<string,SeoContentDraft>>({});
  const [savedDrafts,setSavedDrafts]=useState<SavedDraft[]>([]);
  const [selectedSavedDraftId,setSelectedSavedDraftId]=useState<string|null>(null);
  const [editingMarkdown,setEditingMarkdown]=useState('');
  const [revisionHistory,setRevisionHistory]=useState<Array<{revisionNumber:number;createdAt:string}>>([]);
  const [revisionSaving,setRevisionSaving]=useState(false);
  const [editorialEvents,setEditorialEvents]=useState<EditorialEvent[]>([]);
  const [editorialSaving,setEditorialSaving]=useState(false);
  const [publishingPlatform,setPublishingPlatform]=useState<PublishingPlatform>('wordpress');
  const [publishingPreflight,setPublishingPreflight]=useState<PublishingPreflight|null>(null);
  const [preflightLoading,setPreflightLoading]=useState(false);
  const [historyLoading,setHistoryLoading]=useState(true);
  const [draftLoading,setDraftLoading]=useState<string|null>(null);
  const [contentContext,setContentContext]=useState('');
  const [internalPagesJson,setInternalPagesJson]=useState('[]');
  const [sourceEvidenceJson,setSourceEvidenceJson]=useState('[]');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    apiFetch('/api/brain/seo/content/drafts?limit=10').then(async response=>{
      const payload=await response.json() as DraftHistoryResponse;
      if(!response.ok||!Array.isArray(payload.drafts)||payload.ownerScoped!==true||payload.readOnly!==true) throw new Error(payload.error||'Saved draft history could not be loaded.');
      if(active)setSavedDrafts(payload.drafts);
    }).catch(e=>{if(active)setError(e instanceof Error?e.message:'Saved draft history could not be loaded.');}).finally(()=>{if(active)setHistoryLoading(false);});
    return ()=>{active=false;};
  },[]);
  const loadRevisions=async(draftId:string)=>{
    try{const response=await apiFetch(`/api/brain/seo/content/drafts/${encodeURIComponent(draftId)}/revisions?limit=20`);const payload=await response.json() as RevisionResponse;if(!response.ok||payload.ownerScoped!==true||payload.readOnly!==true)throw new Error(payload.error||'Revision history unavailable.');setRevisionHistory(payload.revisions??[]);}catch(e){setError(e instanceof Error?e.message:'Revision history unavailable.');}
  };
  const runPublishingPreflight=async(entry:SavedDraft)=>{
    setPreflightLoading(true);setError(null);setPublishingPreflight(null);
    try{
      const response=await apiFetch(`/api/brain/seo/content/drafts/${encodeURIComponent(entry.id)}/publishing-preflight?platform=${publishingPlatform}`);
      const payload=await response.json() as {preflight?:PublishingPreflight;externalProviderContacted?:boolean;externalWritePerformed?:boolean;error?:string};
      if(!response.ok||!payload.preflight||payload.preflight.allowedToDispatch!==false||payload.preflight.previewOnly!==true||payload.externalProviderContacted!==false||payload.externalWritePerformed!==false)throw new Error(payload.error||'Publishing preflight did not return a safe preview.');
      setPublishingPreflight(payload.preflight);
    }catch(e){setError(e instanceof Error?e.message:'Publishing preflight failed.');}
    finally{setPreflightLoading(false);}
  };
  const loadEditorialEvents=async(draftId:string)=>{
    try{const response=await apiFetch(`/api/brain/seo/content/drafts/${encodeURIComponent(draftId)}/editorial-events?limit=50`);const payload=await response.json() as {events?:EditorialEvent[];ownerScoped?:boolean;readOnly?:boolean;error?:string};if(!response.ok||payload.ownerScoped!==true||payload.readOnly!==true)throw new Error(payload.error||'Editorial history unavailable.');setEditorialEvents(payload.events??[]);}catch(e){setError(e instanceof Error?e.message:'Editorial history unavailable.');}
  };
  const attestEvidence=async(entry:SavedDraft,index:number)=>{
    setEditorialSaving(true);setError(null);
    try{
      const response=await apiFetch(`/api/brain/seo/content/drafts/${encodeURIComponent(entry.id)}/evidence/${index}/attest`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmation:'I_REVIEWED_THIS_SOURCE_AND_IT_SUPPORTS_THE_CLAIM'})});
      const payload=await response.json() as {draft?:SeoContentDraft;evidenceAttested?:boolean;attestedByOwner?:boolean;sourceIndependentlyFetched?:boolean;published?:boolean;error?:string};
      if(!response.ok||!payload.draft||payload.evidenceAttested!==true||payload.attestedByOwner!==true||payload.sourceIndependentlyFetched!==false||payload.published!==false)throw new Error(payload.error||'Evidence attestation was not confirmed.');
      setSavedDrafts(old=>old.map(item=>item.id===entry.id?{...item,draft:payload.draft!}:item));
      setDrafts(old=>({...old,[entry.draft.topicId]:payload.draft!}));
      await loadEditorialEvents(entry.id);
    }catch(e){setError(e instanceof Error?e.message:'Evidence attestation failed.');}
    finally{setEditorialSaving(false);}
  };
  const applyEditorialAction=async(entry:SavedDraft,action:EditorialAction)=>{
    const confirmation=action==='review_requested'?'REQUEST_SEO_OWNER_REVIEW':action==='approved_for_publishing'?'APPROVE_SEO_CONTENT':'AUTHORIZE_SEO_PUBLICATION';
    setEditorialSaving(true);setError(null);
    try{
      const response=await apiFetch(`/api/brain/seo/content/drafts/${encodeURIComponent(entry.id)}/editorial`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,confirmation})});
      const payload=await response.json() as EditorialResponse;
      if(!response.ok||!payload.draft||payload.published!==false||payload.scheduledExternally!==false||payload.externalDispatchPerformed!==false)throw new Error(payload.error||'Editorial action was not confirmed.');
      setSavedDrafts(old=>old.map(item=>item.id===entry.id?{...item,draft:payload.draft!}:item));
      await loadEditorialEvents(entry.id);
    }catch(e){setError(e instanceof Error?e.message:'Editorial action failed.');}
    finally{setEditorialSaving(false);}
  };
  const saveRevision=async(entry:SavedDraft)=>{
    setRevisionSaving(true);setError(null);
    try{
      const response=await apiFetch(`/api/brain/seo/content/drafts/${encodeURIComponent(entry.id)}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({article:{...entry.draft.article,markdown:editingMarkdown}})});
      const payload=await response.json() as RevisionResponse;
      if(!response.ok||!payload.revision||payload.draftOnly!==true||payload.approved!==false||payload.published!==false||payload.scheduledExternally!==false||payload.ownerReviewRequired!==true)throw new Error(payload.error||'Revision save failed.');
      setSavedDrafts(old=>old.map(item=>item.id===entry.id?{...item,draft:payload.revision!.draft}:item));
      await loadRevisions(entry.id);
    }catch(e){setError(e instanceof Error?e.message:'Revision save failed.');}
    finally{setRevisionSaving(false);}
  };
  const toggle=(platform:string)=>setPlatforms(old=>old.includes(platform)?old.filter(x=>x!==platform):[...old,platform]);
  const generate=async()=>{
    setLoading(true);setError(null);setItems([]);setDrafts({});
    try{
      const response=await apiFetch('/api/brain/seo/content-calendar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({briefs:briefs.map(b=>({primaryKeyword:b.primaryKeyword,intent:b.intent,suggestedTitle:b.suggestedTitle})),startDate,weeks,postsPerWeek:cadence,platforms})});
      const payload=await response.json() as CalendarResponse;
      if(!response.ok||!payload.calendar)throw new Error(payload.error||'Calendar generation failed.');
      if(payload.calendar.policy.published!==false||payload.calendar.policy.scheduledExternally!==false||payload.calendar.policy.approvalRequired!==true)throw new Error('Unexpected calendar policy response.');
      setItems(payload.calendar.items);setWarnings(payload.calendar.warnings);
    }catch(e){setError(e instanceof Error?e.message:'Calendar generation failed.');}
    finally{setLoading(false);}
  };
  const produceDraft=async(item:CalendarItem)=>{
    const brief=briefs.find(b=>b.primaryKeyword===item.primaryKeyword);
    if(!brief)return;
    setDraftLoading(item.id);setError(null);
    let internalPages: unknown;
    let sources: unknown;
    try { internalPages=JSON.parse(internalPagesJson); } catch { setError('Existing pages must be valid JSON. Use an array of {"url","label","topic"} records.');setDraftLoading(null);return; }
    try { sources=JSON.parse(sourceEvidenceJson); } catch { setError('Source evidence must be valid JSON with claim, sourceTitle, sourceUrl and publishedAt fields.');setDraftLoading(null);return; }
    try{
      const response=await apiFetch('/api/brain/seo/content/draft',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        topic:{id:item.id,title:item.title,primaryKeyword:item.primaryKeyword,intent:item.intent,platform:item.platform},
        brief:{supportingKeywords:brief.supportingKeywords,outline:brief.outline,audience:brief.audience||'Intended audience',market:brief.market||'Selected market',suggestedMetaDescription:brief.suggestedMetaDescription||'A practical resource with verified information.'},
        context:contentContext,platforms:item.platform==='website'?[]:[item.platform],internalPages,sources,
      })});
      const payload=await response.json() as DraftResponse;
      if(!response.ok||!payload.draft||!payload.savedDraft?.id)throw new Error(payload.error||'Draft production failed or was not saved.');
      if(payload.draftOnly!==true||payload.approved!==false||payload.published!==false||payload.scheduledExternally!==false||payload.ownerReviewRequired!==true)throw new Error('Unexpected draft safety response.');
      setDrafts(old=>({...old,[item.id]:payload.draft!}));
      setSavedDrafts(old=>[payload.savedDraft!,...old.filter(x=>x.id!==payload.savedDraft!.id)].slice(0,10));
    }catch(e){setError(e instanceof Error?e.message:'Draft production failed.');}
    finally{setDraftLoading(null);}
  };
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
    <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Editorial planning</p><h2 className="mt-1 text-lg font-semibold text-slate-950">SEO content calendar and production</h2><p className="mt-1 text-xs text-slate-500">Generate a draft plan, then create article structures and social variants. Owner review is required; nothing is scheduled or published.</p></div>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="text-xs text-slate-700">Start date<input type="date" value={startDate} onChange={e=>setStartDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm"/></label>
      <label className="text-xs text-slate-700">Duration<select value={weeks} onChange={e=>setWeeks(Number(e.target.value) as 2|4)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm"><option value={2}>2 weeks</option><option value={4}>4 weeks</option></select></label>
      <label className="text-xs text-slate-700">Posts per week<select value={cadence} onChange={e=>setCadence(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm">{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap gap-3 text-xs">{['website','linkedin','x','facebook','instagram'].map(p=><label key={p} className="flex items-center gap-1.5 capitalize"><input type="checkbox" checked={platforms.includes(p)} onChange={()=>toggle(p)}/>{p}</label>)}</div>
    <button type="button" disabled={loading||briefs.length===0||platforms.length===0} onClick={()=>void generate()} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{loading?'Generating…':'Generate content calendar'}</button>
    <div className="grid gap-3 md:grid-cols-2">
      <label className="text-xs text-slate-700">Owner-supplied business context (facts must still be verified)
        <textarea value={contentContext} onChange={e=>setContentContext(e.target.value)} maxLength={4000} rows={3} placeholder="Describe your product, audience, differentiators, and confirmed details…" className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"/>
      </label>
      <label className="text-xs text-slate-700">Existing website pages for internal-link suggestions (JSON)
        <textarea value={internalPagesJson} onChange={e=>setInternalPagesJson(e.target.value)} rows={3} spellCheck={false} className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-mono text-[11px]"/>
        <span className="mt-1 block text-[10px] text-slate-500">Enter a JSON array of objects with url, label and topic fields. Only supplied pages are considered.</span>
      </label>
      <label className="text-xs text-slate-700 md:col-span-2">Claim evidence ledger (JSON)
        <textarea value={sourceEvidenceJson} onChange={e=>setSourceEvidenceJson(e.target.value)} rows={4} spellCheck={false} className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-mono text-[11px]"/>
        <span className="mt-1 block text-[10px] text-slate-500">Array of claim, sourceTitle, sourceUrl and publishedAt (YYYY-MM-DD). References are not independently verified; Jerry does not open these URLs.</span>
      </label>
    </div>
    {error&&<p role="alert" className="text-xs text-rose-700">{error}</p>}
    {items.length>0&&<><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="py-2">Proposed date</th><th>Channel</th><th>Topic</th><th>Status</th><th>Draft</th></tr></thead><tbody>{items.map(item=><tr key={item.id} className="border-b border-slate-100 align-top"><td className="py-2">{item.date}</td><td className="capitalize">{item.platform}</td><td><span className="font-medium">{item.title}</span>{item.overlapWarning&&<p className="text-amber-700">{item.overlapWarning}</p>}</td><td>Draft</td><td><button type="button" disabled={draftLoading!==null} onClick={()=>void produceDraft(item)} className="rounded-md border border-slate-300 px-2 py-1 font-medium disabled:opacity-50">{draftLoading===item.id?'Working…':drafts[item.id]?'Regenerate':'Produce draft'}</button></td></tr>)}</tbody></table></div>
      {items.filter(item=>drafts[item.id]).map(item=>{const draft=drafts[item.id];return <article key={item.id} className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{draft.article.title}</h3><span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">DRAFT · OWNER REVIEW</span></div><p className="text-xs text-slate-600">Slug: /{draft.article.slug} · Meta title: {draft.article.metaTitle}</p><p className="text-xs text-slate-600">{draft.article.metaDescription}</p><div className="rounded-lg border border-amber-200 bg-amber-50 p-3"><div className="flex items-center justify-between gap-2"><span className="text-[10px] font-semibold uppercase text-amber-900">Editorial readiness · {draft.qualityAssessment.wordCount} words</span><span className="text-[10px] font-semibold text-amber-900">{draft.qualityAssessment.readiness==='reviewable'?'Ready for owner review':'Needs work'}</span></div>{draft.qualityAssessment.findings.length>0&&<ul className="mt-2 list-disc space-y-1 pl-4 text-[11px] text-amber-900">{draft.qualityAssessment.findings.map(finding=><li key={finding}>{finding}</li>)}</ul>}</div>{draft.evidenceLedger.length>0&&<div className="rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-[10px] font-semibold uppercase">Claim evidence ledger · unverified</p>{draft.evidenceLedger.map((entry,index)=><p key={index} className="mt-1 break-words text-xs">{entry.claim} — {entry.sourceTitle} ({entry.publishedAt}) · {entry.verification} · {entry.sourceUrl}</p>)}</div>}{draft.internalLinks.length>0&&<div className="rounded-lg bg-white p-3"><p className="text-[10px] font-semibold uppercase">Internal-link suggestions · verify before use</p>{draft.internalLinks.map(link=><p key={link.url} className="mt-1 break-all text-xs">{link.label} — {link.url}</p>)}</div>}<details><summary className="cursor-pointer text-xs font-semibold text-blue-700">Preview article structure and social copy</summary><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-[11px]">{draft.article.markdown}</pre>{draft.socialVariants.map(variant=><div key={variant.platform} className="mt-2 rounded-lg bg-white p-3"><p className="text-[10px] font-semibold uppercase">{variant.platform}</p><p className="mt-1 text-xs">{variant.copy}</p></div>)}</details><ul className="list-disc space-y-1 pl-5 text-[11px] text-slate-600">{draft.qualityChecks.map(check=><li key={check}>{check}</li>)}</ul></article>})}
      <ul className="list-disc space-y-1 pl-5 text-[11px] text-amber-800">{warnings.map(w=><li key={w}>{w}</li>)}</ul></>}
    <section className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-900">Saved draft archive</h3><span className="text-[10px] text-slate-500">Owner-scoped · newest first</span></div>
      {historyLoading?<p className="mt-2 text-xs text-slate-500">Loading saved drafts…</p>:savedDrafts.length===0?<p className="mt-2 text-xs text-slate-500">No saved content drafts yet.</p>:<ul className="mt-2 space-y-2">{savedDrafts.map(entry=><li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"><span className="text-xs font-medium text-slate-800">{entry.draft.article.title}</span><div className="flex items-center gap-2"><span className="text-[10px] text-slate-500">{new Date(entry.createdAt).toLocaleString()} · Draft</span><button type="button" onClick={()=>{const next=selectedSavedDraftId===entry.id?null:entry.id;setSelectedSavedDraftId(next);if(next){setEditingMarkdown(entry.draft.article.markdown);void loadRevisions(entry.id);void loadEditorialEvents(entry.id);} }} className="rounded-md border border-slate-300 px-2 py-1 text-[10px] font-semibold">{selectedSavedDraftId===entry.id?'Hide':'View'}</button></div></li>)}</ul>}
      {savedDrafts.filter(entry=>entry.id===selectedSavedDraftId).map(entry=><article key={entry.id} className="mt-3 space-y-2 rounded-lg bg-slate-50 p-3"><h4 className="text-sm font-semibold">{entry.draft.article.title}</h4><p className="text-xs text-slate-600">/{entry.draft.article.slug} · {entry.draft.primaryKeyword}</p><p className="text-xs text-slate-600">{entry.draft.article.metaDescription}</p><div className="rounded-lg border border-amber-200 bg-amber-50 p-3"><p className="text-xs font-semibold">Claim-by-claim source review</p>{entry.draft.evidenceLedger.map((evidence,index)=><div key={index} className="mt-2 border-t border-amber-200 pt-2"><p className="text-xs">{evidence.claim}</p><p className="break-all text-[10px] text-slate-600">{evidence.sourceTitle} · {evidence.publishedAt} · {evidence.sourceUrl}</p><p className="text-[10px] font-semibold">{evidence.verification==='owner_attested'?'OWNER ATTESTED':'NOT YET REVIEWED'}</p>{evidence.verification!=='owner_attested'&&<button type="button" disabled={editorialSaving} onClick={()=>void attestEvidence(entry,index)} className="mt-1 rounded-md border border-amber-400 px-2 py-1 text-[10px] font-semibold disabled:opacity-40">I reviewed this source and it supports this claim</button>}</div>)}</div><label className="block text-xs font-semibold">Editable article markdown<textarea value={editingMarkdown} onChange={e=>setEditingMarkdown(e.target.value)} maxLength={50000} rows={14} className="mt-1 w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-[11px] font-normal"/></label><div className="flex flex-wrap items-center gap-2"><button type="button" disabled={revisionSaving||editingMarkdown===entry.draft.article.markdown} onClick={()=>void saveRevision(entry)} className="rounded-md bg-blue-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{revisionSaving?'Saving revision…':'Save new revision'}</button><span className="text-[10px] text-slate-500">{revisionHistory.length} saved revision(s)</span></div><ol className="list-decimal space-y-1 pl-5 text-[10px] text-slate-500">{revisionHistory.map(rev=><li key={rev.revisionNumber}>Revision {rev.revisionNumber} · {new Date(rev.createdAt).toLocaleString()}</li>)}</ol>{entry.draft.socialVariants.map(variant=><div key={variant.platform} className="rounded-lg bg-white p-3"><p className="text-[10px] font-semibold uppercase">{variant.platform}</p><p className="mt-1 text-xs">{variant.copy}</p></div>)}<div className="rounded-lg border border-slate-200 bg-white p-3"><p className="text-xs font-semibold">Editorial status: {entry.draft.status.replaceAll('_',' ')}</p><div className="mt-2 flex flex-wrap gap-2">{entry.draft.status==='draft'&&<button type="button" disabled={editorialSaving||entry.draft.qualityAssessment.readiness!=='reviewable'} onClick={()=>void applyEditorialAction(entry,'review_requested')} className="rounded-md border border-slate-300 px-2 py-1 text-[10px] font-semibold disabled:opacity-40">Request owner review</button>}{entry.draft.status==='awaiting_owner_review'&&<button type="button" disabled={editorialSaving} onClick={()=>void applyEditorialAction(entry,'approved_for_publishing')} className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold disabled:opacity-40">Approve content</button>}{entry.draft.status==='approved_for_publishing'&&<button type="button" disabled={editorialSaving} onClick={()=>void applyEditorialAction(entry,'publication_authorized')} className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-semibold disabled:opacity-40">Authorize publication (no dispatch)</button>}</div><p className="mt-2 text-[10px] text-slate-500">Every approval requires recent owner reauthentication. Publication authorization records permission only; no content is sent, scheduled or published.</p><ol className="mt-2 list-decimal pl-4 text-[10px] text-slate-500">{editorialEvents.map(event=><li key={event.id}>{event.action.replaceAll('_',' ')} · {new Date(event.createdAt).toLocaleString()}</li>)}</ol></div><div className="rounded-lg border border-slate-200 bg-white p-3"><p className="text-xs font-semibold">Website publishing preflight · preview only</p><div className="mt-2 flex flex-wrap items-center gap-2"><select aria-label="Website platform" value={publishingPlatform} onChange={e=>setPublishingPlatform(e.target.value as PublishingPlatform)} className="rounded-md border border-slate-300 px-2 py-1 text-xs"><option value="wordpress">WordPress</option><option value="shopify">Shopify</option><option value="webflow">Webflow CMS</option></select><button type="button" disabled={preflightLoading} onClick={()=>void runPublishingPreflight(entry)} className="rounded-md border border-slate-300 px-2 py-1 text-xs font-semibold disabled:opacity-40">{preflightLoading?'Checking…':'Run publishing preflight'}</button></div>{publishingPreflight?.draftId===entry.id&&<div className="mt-2"><p className="text-[10px] font-semibold text-amber-800">Dispatch blocked · no provider connection · no external writes</p><ul className="mt-1 list-disc pl-4 text-[10px] text-slate-600">{publishingPreflight.blockers.map((blocker,index)=><li key={index}>{blocker}</li>)}</ul></div>}</div><p className="text-[10px] font-semibold text-amber-800">Publishing remains a separate operation and has not occurred.</p></article>)}
    </section>
  </section>;
}
