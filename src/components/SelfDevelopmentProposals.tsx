import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';

interface ProposalApproval {
  id: string;
  summary: string;
  amountUsd?: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  decidedAt?: string;
  scope?: Record<string, unknown>;
}

const initial = {
  title: '', capabilityGap: '', proposedChange: '', vendor: '', recipient: '',
  purpose: '', amountUsd: '', recurringCostUsd: '0', durationMonths: '1',
  expectedBenefit: '', risks: '', alternatives: '', successCriteria: '', rollbackPlan: '',
};

const lines = (value: string) => value.split('\n').map((item) => item.trim()).filter(Boolean);
const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

export function SelfDevelopmentProposals({ idToken, active }: { idToken: string | null; active: boolean }) {
  const [form, setForm] = useState(initial);
  const [items, setItems] = useState<ProposalApproval[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!idToken) { setItems([]); return; }
    setLoading(true);
    try {
      const response = await apiFetch('/api/wealth/self-development/proposals', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!response.ok) throw new Error('Could not load owner-scoped upgrade proposals.');
      const data = await response.json() as { proposals?: ProposalApproval[] };
      setItems(Array.isArray(data.proposals) ? data.proposals : []);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Proposal history is unavailable.');
    } finally { setLoading(false); }
  }, [idToken]);

  useEffect(() => { if (active) void load(); }, [active, load]);

  const update = (key: keyof typeof initial, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    setError(''); setMessage('');
    if (!idToken) { setError('Sign in before submitting an upgrade proposal.'); return; }
    const amount = Number(form.amountUsd);
    const recurring = Number(form.recurringCostUsd);
    const duration = Number(form.durationMonths);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(recurring) || recurring < 0 ||
        !Number.isInteger(duration) || duration < 1 || duration > 36) {
      setError('Enter a positive one-time cost, a non-negative recurring cost, and a duration from 1 to 36 months.');
      return;
    }
    const evidence = [
      ['risks', lines(form.risks)], ['alternatives', lines(form.alternatives)],
      ['successCriteria', lines(form.successCriteria)],
    ] as const;
    if (evidence.some(([, values]) => values.length === 0)) {
      setError('Add at least one risk, alternative, and measurable success criterion. Use one item per line.');
      return;
    }
    setSubmitting(true);
    try {
      const proposal = {
        id: `jerry-upgrade-${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
        title: form.title, capabilityGap: form.capabilityGap, proposedChange: form.proposedChange,
        vendor: form.vendor, recipient: form.recipient, purpose: form.purpose,
        amountUsd: amount, recurringCostUsd: recurring, durationMonths: duration,
        expectedBenefit: form.expectedBenefit, risks: lines(form.risks),
        alternatives: lines(form.alternatives), successCriteria: lines(form.successCriteria),
        rollbackPlan: form.rollbackPlan, fundingSource: 'verified_business_surplus' as const,
      };
      const response = await apiFetch('/api/wealth/self-development/proposals', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(proposal),
      });
      const data = await response.json() as { error?: string; message?: string; approval?: ProposalApproval };
      if (!response.ok) throw new Error(data.error || 'The proposal could not be submitted.');
      setForm(initial);
      setMessage('Proposal submitted for your review. It is pending approval; no payment or purchase was made.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Proposal submission failed.');
    } finally { setSubmitting(false); }
  };

  const fields: Array<[keyof typeof initial, string, string]> = [
    ['title','Upgrade title','e.g. Add reliable speech transcription'],
    ['capabilityGap','Capability gap','What limitation does Jerry currently have?'],
    ['proposedChange','Proposed change','What exactly should be added or improved?'],
    ['vendor','Vendor or provider','Name the supplier, or state “Not selected”'],
    ['recipient','Exact recipient','Legal supplier/payee name or account identifier'],
    ['purpose','Purpose of payment','What will the money pay for?'],
    ['amountUsd','One-time cost (USD)','0.00'],
    ['recurringCostUsd','Recurring cost per month (USD)','0.00'],
    ['durationMonths','Duration (months)','1'],
    ['expectedBenefit','Expected benefit','What measurable improvement is expected?'],
    ['risks','Risks (one per line)','Security risk\nPrivacy risk\nReliability risk'],
    ['alternatives','Alternatives (one per line)','Free alternative\nLower-cost alternative'],
    ['successCriteria','Success criteria (one per line)','Measurable test 1\nMeasurable test 2'],
    ['rollbackPlan','Rollback plan','How can this upgrade be stopped or reversed?'],
  ];

  const total = Number(form.amountUsd || 0) + Number(form.recurringCostUsd || 0) * Number(form.durationMonths || 0);

  return <section className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
    <div>
      <h3 className="text-lg font-semibold text-slate-900">Jerry self-development proposals</h3>
      <p className="mt-1 text-sm text-slate-600">Jerry can prepare an upgrade case. You decide whether to approve it. Submitting a proposal never authorizes spending.</p>
    </div>
    {!idToken && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Sign in to submit or view your private proposals.</p>}
    {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.map(([key,label,placeholder]) => <label key={key} className={['risks','alternatives','successCriteria','capabilityGap','proposedChange','expectedBenefit','rollbackPlan'].includes(key) ? 'sm:col-span-2' : ''}>
        <span className="mb-1 block text-xs font-medium text-slate-700">{label}</span>
        {['risks','alternatives','successCriteria','capabilityGap','proposedChange','expectedBenefit','rollbackPlan'].includes(key)
          ? <textarea value={form[key]} onChange={(event) => update(key,event.target.value)} placeholder={placeholder} rows={key === 'risks' || key === 'alternatives' || key === 'successCriteria' ? 3 : 2} maxLength={1000} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />
          : <input value={form[key]} onChange={(event) => update(key,event.target.value)} placeholder={placeholder} type={['amountUsd','recurringCostUsd','durationMonths'].includes(key) ? 'number' : 'text'} min={key === 'durationMonths' ? 1 : 0} step={key === 'durationMonths' ? 1 : '0.01'} maxLength={254} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900" />}
      </label>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
      <p className="text-sm text-slate-700">Estimated total commitment: <strong>{money(Number.isFinite(total) ? total : 0)}</strong></p>
      <button type="button" disabled={!idToken || submitting} onClick={() => void submit()} className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{submitting ? 'Submitting…' : 'Submit for my approval'}</button>
    </div>
    <div className="border-t border-slate-100 pt-4">
      <div className="flex items-center justify-between gap-3">
        <h4 className="font-semibold text-slate-900">Your proposal history</h4>
        <button type="button" onClick={() => void load()} disabled={loading || !idToken} className="text-sm text-slate-600 underline disabled:opacity-50">{loading ? 'Refreshing…' : 'Refresh'}</button>
      </div>
      {items.length === 0 && !loading && <p className="mt-3 text-sm text-slate-500">No self-development proposals recorded yet.</p>}
      <ul className="mt-3 space-y-2">
        {items.map((item) => <li key={item.id} className="rounded-lg border border-slate-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-900">{item.summary}</span>
            <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">{item.status}</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">{item.amountUsd == null ? 'Amount unavailable' : money(item.amountUsd)} · {new Date(item.createdAt).toLocaleString()}</p>
          {item.status === 'pending' && <p className="mt-2 text-xs text-amber-800">Awaiting your decision in the Approval Center. No funds are authorized.</p>}
        </li>)}
      </ul>
    </div>
  </section>;
}
