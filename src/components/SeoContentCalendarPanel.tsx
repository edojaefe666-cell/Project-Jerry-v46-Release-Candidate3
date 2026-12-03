import { useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import type { SeoContentBrief } from '../lib/seoKeywordResearch.ts';

type CalendarItem = { id:string; date:string; platform:string; primaryKeyword:string; title:string; status:string; overlapWarning:string|null };
type CalendarResponse = { calendar?: { items:CalendarItem[]; warnings:string[]; policy:{scheduledExternally:boolean;published:boolean;approvalRequired:boolean} }; error?:string };
export function SeoContentCalendarPanel({ briefs }: { briefs:SeoContentBrief[] }) {
  const [startDate,setStartDate]=useState('2026-12-04');
  const [weeks,setWeeks]=useState<2|4>(2);
  const [cadence,setCadence]=useState(3);
  const [platforms,setPlatforms]=useState<string[]>(['website','linkedin']);
  const [items,setItems]=useState<CalendarItem[]>([]);
  const [warnings,setWarnings]=useState<string[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const toggle=(platform:string)=>setPlatforms(old=>old.includes(platform)?old.filter(x=>x!==platform):[...old,platform]);
  const generate=async()=>{
    setLoading(true);setError(null);
    try{
      const response=await apiFetch('/api/brain/seo/content-calendar',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({briefs:briefs.map(b=>({primaryKeyword:b.primaryKeyword,intent:b.intent,suggestedTitle:b.suggestedTitle})),startDate,weeks,postsPerWeek:cadence,platforms})});
      const payload=await response.json() as CalendarResponse;
      if(!response.ok||!payload.calendar)throw new Error(payload.error||'Calendar generation failed.');
      if(payload.calendar.policy.published!==false||payload.calendar.policy.scheduledExternally!==false||payload.calendar.policy.approvalRequired!==true)throw new Error('Unexpected calendar policy response.');
      setItems(payload.calendar.items);setWarnings(payload.calendar.warnings);
    }catch(e){setError(e instanceof Error?e.message:'Calendar generation failed.');}
    finally{setLoading(false);}
  };
  return <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
    <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Editorial planning</p><h2 className="mt-1 text-lg font-semibold text-slate-950">SEO content calendar</h2><p className="mt-1 text-xs text-slate-500">Generate a draft plan from the current keyword briefs. No external scheduling or publishing.</p></div>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="text-xs text-slate-700">Start date<input type="date" value={startDate} onChange={e=>setStartDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm"/></label>
      <label className="text-xs text-slate-700">Duration<select value={weeks} onChange={e=>setWeeks(Number(e.target.value) as 2|4)} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm"><option value={2}>2 weeks</option><option value={4}>4 weeks</option></select></label>
      <label className="text-xs text-slate-700">Posts per week<select value={cadence} onChange={e=>setCadence(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm">{[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
    </div>
    <div className="flex flex-wrap gap-3 text-xs">{['website','linkedin','x','facebook','instagram'].map(p=><label key={p} className="flex items-center gap-1.5 capitalize"><input type="checkbox" checked={platforms.includes(p)} onChange={()=>toggle(p)}/>{p}</label>)}</div>
    <button type="button" disabled={loading||briefs.length===0||platforms.length===0} onClick={()=>void generate()} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{loading?'Generating…':'Generate content calendar'}</button>
    {error&&<p role="alert" className="text-xs text-rose-700">{error}</p>}
    {items.length>0&&<><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="py-2">Proposed date</th><th>Channel</th><th>Topic</th><th>Status</th></tr></thead><tbody>{items.map(item=><tr key={item.id} className="border-b border-slate-100"><td className="py-2">{item.date}</td><td className="capitalize">{item.platform}</td><td><span className="font-medium">{item.title}</span>{item.overlapWarning&&<p className="text-amber-700">{item.overlapWarning}</p>}</td><td>Draft</td></tr>)}</tbody></table></div><ul className="list-disc space-y-1 pl-5 text-[11px] text-amber-800">{warnings.map(w=><li key={w}>{w}</li>)}</ul></>}
  </section>;
}
