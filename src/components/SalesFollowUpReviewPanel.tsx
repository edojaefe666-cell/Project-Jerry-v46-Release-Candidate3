import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';

interface SalesFollowUpReviewDraft {
  id: string;
  prospectId: string;
  subject: string;
  body: string;
  permissionStatus: 'unknown' | 'opted_in' | 'opted_out' | 'public_business_contact';
  reviewStatus: 'pending' | 'approved' | 'rejected';
  evidenceFingerprint: string;
  buyerProblem?: string;
  evidenceSummary?: string;
  createdAt: string;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export function SalesFollowUpReviewPanel() {
  const [drafts, setDrafts] = useState<SalesFollowUpReviewDraft[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeId, setActiveId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/gsc/commerce/follow-up-drafts?limit=100');
      if (!response.ok) throw new Error(`Review queue unavailable (HTTP ${response.status}).`);
      const payload = await response.json() as { drafts?: SalesFollowUpReviewDraft[] };
      setDrafts(Array.isArray(payload.drafts) ? payload.drafts : []);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load sales follow-up drafts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const decide = async (draft: SalesFollowUpReviewDraft, decision: 'approved' | 'rejected') => {
    setActiveId(draft.id);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch(`/api/gsc/commerce/follow-up-drafts/${encodeURIComponent(draft.id)}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, reviewNote: note.trim() || undefined }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error || `Review decision failed (HTTP ${response.status}).`);
      setNotice(decision === 'approved'
        ? 'Draft approved for review purposes only. No message was sent.'
        : 'Draft rejected. No message was sent.');
      setNote('');
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to record owner review.');
    } finally {
      setActiveId('');
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Sales follow-up review queue</h2>
          <p className="mt-1 text-xs text-slate-600">
            Review evidence-based drafts generated from saved GSC prospects. Approval records an owner decision only; it does not authorize sending.
          </p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading}
          className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-50">
          {loading ? 'Refreshing…' : 'Refresh queue'}
        </button>
      </div>
      {error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
      {notice && <p role="status" className="rounded-md bg-slate-50 p-3 text-xs text-slate-700">{notice}</p>}
      <label className="block text-xs font-medium text-slate-700">
        Optional review note
        <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={1000} rows={2}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          placeholder="Record why this draft was approved or rejected." />
      </label>
      {!loading && drafts.length === 0 && !error && (
        <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600">
          No pending sales follow-up drafts. Create a draft from an eligible saved prospect to begin review.
        </p>
      )}
      <div className="space-y-3">
        {drafts.map(draft => (
          <article key={draft.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-900">{draft.subject}</p>
                <p className="mt-1 text-[11px] text-slate-500">Prospect: {draft.prospectId} · Permission: {draft.permissionStatus.replaceAll('_', ' ')}</p>
              </div>
              <span className="rounded-full bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-800">Pending owner review</span>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Evidence used to create this draft</p>
              <div>
                <p className="text-xs font-medium text-slate-700">Buyer problem</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{draft.buyerProblem || 'Evidence snapshot unavailable for this older draft.'}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-700">Source evidence summary</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{draft.evidenceSummary || 'Evidence snapshot unavailable for this older draft.'}</p>
              </div>
              <p className="break-all text-[10px] text-slate-500">Evidence fingerprint: {draft.evidenceFingerprint}</p>
            </div>
            <pre className="whitespace-pre-wrap break-words rounded-md bg-white border border-slate-200 p-3 font-sans text-sm leading-6 text-slate-700">{draft.body}</pre>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={Boolean(activeId)} onClick={() => void decide(draft, 'approved')}
                className="rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {activeId === draft.id ? 'Saving…' : 'Approve draft'}
              </button>
              <button type="button" disabled={Boolean(activeId)} onClick={() => void decide(draft, 'rejected')}
                className="rounded-md border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50">
                Reject draft
              </button>
            </div>
          </article>
        ))}
      </div>
      <p className="text-[11px] text-slate-500">Safety boundary: no email, WhatsApp or other contact is initiated from this screen. An approved draft remains a draft.</p>
    </section>
  );
}
