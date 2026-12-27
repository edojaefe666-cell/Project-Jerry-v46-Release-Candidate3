import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  createIncomeOpportunityCommerceOfferDraft,
  listIncomeCommerceOpportunities,
  listIncomeCommerceReviewCandidates,
  recordIncomeCommerceOwnerReview,
  type IncomeOpportunityCommerceReviewItem,
  type IncomeOpportunitySummary,
} from '../lib/gscCommerceOffersClient';

type Decision = 'confirmed_by_owner' | 'rejected_by_owner' | 'needs_more_evidence';

export function IncomeOpportunityCommerceBridgePanel() {
  const [opportunities, setOpportunities] = useState<IncomeOpportunitySummary[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [items, setItems] = useState<IncomeOpportunityCommerceReviewItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reviewNote, setReviewNote] = useState('');
  const [offerTitle, setOfferTitle] = useState('');
  const [amountMinorUnits, setAmountMinorUnits] = useState('');
  const [currency, setCurrency] = useState<'NGN' | 'USD'>('NGN');
  const [eligibleCountries, setEligibleCountries] = useState('NG');
  const [termsVersion, setTermsVersion] = useState('v1');
  const [termsText, setTermsText] = useState('');
  const [brand, setBrand] = useState<'personal' | 'company'>('personal');
  const [salesModel, setSalesModel] = useState<'direct_digital' | 'affiliate' | 'reseller' | 'dropshipping'>('direct_digital');
  const [confirmDraftCreation, setConfirmDraftCreation] = useState(false);

  const selected = useMemo(
    () => items.find(item => item.candidateIndex === selectedIndex) ?? null,
    [items, selectedIndex],
  );

  const refreshOpportunities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await listIncomeCommerceOpportunities();
      setOpportunities(result.opportunities);
      if (selectedId && !result.opportunities.some(item => item.opportunity_id === selectedId)) {
        setSelectedId('');
        setItems([]);
        setSelectedIndex(null);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load income opportunities.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  const refreshCandidates = useCallback(async (opportunityId: string) => {
    if (!opportunityId) {
      setItems([]);
      setSelectedIndex(null);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await listIncomeCommerceReviewCandidates(opportunityId);
      setItems(result.candidates);
      setSelectedIndex(result.candidates[0]?.candidateIndex ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load current source evidence.');
      setItems([]);
      setSelectedIndex(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refreshOpportunities(); }, [refreshOpportunities]);

  useEffect(() => {
    if (selectedId) void refreshCandidates(selectedId);
    else {
      setItems([]);
      setSelectedIndex(null);
    }
  }, [selectedId, refreshCandidates]);

  useEffect(() => {
    if (!selected) return;
    setOfferTitle(selected.qualification.candidate.title.slice(0, 200));
    setEligibleCountries(selected.qualification.applicantCountryEvidence.countryCode);
    setTermsText('');
    if (selected.qualification.candidate.channel === 'productized_service') setSalesModel('direct_digital');
    setConfirmDraftCreation(false);
  }, [selectedIndex, selected?.qualification.sourceCapture.captureId, selected?.qualification.applicantCountryEvidence.countryCode, selected?.qualification.candidate.title, selected?.qualification.candidate.channel]);

  const recordReview = async (decision: Decision) => {
    if (!selected || !selectedId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await recordIncomeCommerceOwnerReview(selectedId, {
        captureId: selected.qualification.sourceCapture.captureId,
        sourceSha256: selected.qualification.sourceCapture.contentSha256,
        candidateIndex: selected.candidateIndex,
        decision,
        note: reviewNote,
      });
      setNotice('Owner review recorded. Automated source verification remains not verified.');
      setReviewNote('');
      await refreshCandidates(selectedId);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to record owner review.');
    } finally {
      setSaving(false);
    }
  };

  const createDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected || !selectedId || selected.review?.decision !== 'confirmed_by_owner') return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const countries = eligibleCountries.split(',').map(value => value.trim().toUpperCase()).filter(Boolean);
      const result = await createIncomeOpportunityCommerceOfferDraft(selectedId, {
        captureId: selected.qualification.sourceCapture.captureId,
        sourceSha256: selected.qualification.sourceCapture.contentSha256,
        candidateIndex: selected.candidateIndex,
        action: 'create_commerce_offer_draft',
        confirmDraftCreation: true,
        offerTitle,
        amountMinorUnits,
        currency,
        eligibleCountries: countries,
        termsVersion,
        termsText,
        brand,
        salesModel,
      });
      setNotice(result.created
        ? 'Commerce offer draft created. It is not approved, published, or payable.'
        : 'The matching commerce offer draft already exists; no duplicate was created.');
      setConfirmDraftCreation(false);
      setAmountMinorUnits('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create commerce offer draft.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Income opportunities → Commerce drafts</h2>
        <p className="mt-1 text-xs text-slate-600">
          Review the retained source evidence, then separately authorize creation of an internal offer draft.
          Owner review does not independently verify source claims.
        </p>
      </div>

      {error && <p role="alert" className="rounded-md bg-rose-50 p-3 text-xs text-rose-700">{error}</p>}
      {notice && <p role="status" className="rounded-md bg-slate-50 p-3 text-xs text-slate-700">{notice}</p>}

      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[240px] flex-1 text-xs font-medium text-slate-700">
          Your income opportunities
          <select value={selectedId} onChange={event => setSelectedId(event.target.value)}
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select an opportunity</option>
            {opportunities.map(item => (
              <option key={item.opportunity_id} value={item.opportunity_id}>
                {item.listing_title} · {item.operator_name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => void refreshOpportunities()} disabled={loading}
          className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-50">
          Refresh
        </button>
      </div>

      {selectedId && items.length === 0 && !loading && (
        <p className="text-xs text-slate-500">No qualification candidates are available for the latest source capture.</p>
      )}

      {items.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Source candidates</h3>
            {items.map(item => (
              <button key={item.candidateIndex} type="button"
                onClick={() => setSelectedIndex(item.candidateIndex)}
                className={`w-full rounded-lg border p-3 text-left ${selectedIndex === item.candidateIndex ? 'border-slate-900 bg-slate-50' : 'border-slate-200'}`}>
                <span className="block text-sm font-medium text-slate-900">{item.qualification.candidate.title}</span>
                <span className="mt-1 block text-[11px] text-slate-500">
                  {item.qualification.candidate.channel.replaceAll('_', ' ')} · {item.review?.decision?.replaceAll('_', ' ') ?? 'pending owner review'}
                </span>
              </button>
            ))}
          </div>

          {selected && (
            <div className="space-y-3">
              <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">{selected.qualification.candidate.title}</h3>
                <p className="text-xs text-slate-600">{selected.qualification.candidate.evidence.join(' ')}</p>
                <a href={selected.qualification.sourceCapture.finalUrl} target="_blank" rel="noreferrer"
                  className="break-all text-xs text-blue-700 underline">Open retained official source</a>
                <p className="break-all text-[10px] text-slate-500">
                  Capture {selected.qualification.sourceCapture.captureId} · SHA-256 {selected.qualification.sourceCapture.contentSha256}
                </p>
                <p className="text-[11px] text-amber-700">
                  Source trust: unknown · Claims: not verified · {selected.qualification.verification.status.replaceAll('_', ' ')}
                </p>
                {selected.review ? (
                  <p className="text-xs text-slate-700">Owner decision: {selected.review.decision.replaceAll('_', ' ')} · {new Date(selected.review.reviewedAt).toLocaleString()}</p>
                ) : (
                  <>
                    <label className="block text-xs text-slate-600">Owner review note (optional)
                      <textarea value={reviewNote} onChange={event => setReviewNote(event.target.value)} maxLength={2000} rows={2}
                        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={saving} onClick={() => void recordReview('confirmed_by_owner')}
                        className="rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Confirm owner review</button>
                      <button type="button" disabled={saving} onClick={() => void recordReview('needs_more_evidence')}
                        className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 disabled:opacity-50">Needs more evidence</button>
                      <button type="button" disabled={saving} onClick={() => void recordReview('rejected_by_owner')}
                        className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-rose-700 disabled:opacity-50">Reject</button>
                    </div>
                  </>
                )}
              </div>

              {selected.review?.decision === 'confirmed_by_owner' && !['productized_service','digital_product_and_licensing'].includes(selected.qualification.candidate.channel) && (
                <p className="rounded-md border border-slate-200 p-3 text-xs text-slate-600">This income channel is not supported by the current commerce offer catalog. No draft can be created from it.</p>
              )}

              {selected.review?.decision === 'confirmed_by_owner' && ['productized_service','digital_product_and_licensing'].includes(selected.qualification.candidate.channel) && (
                <form onSubmit={createDraft} className="rounded-lg border border-slate-200 p-3 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">Create an internal commerce offer draft</h3>
                  <p className="text-[11px] text-slate-500">This action does not approve the offer, contact a buyer, start checkout, or request payment.</p>
                  <label className="block text-xs text-slate-600">Offer title
                    <input required maxLength={200} value={offerTitle} onChange={event => setOfferTitle(event.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-slate-600">Price in minor units
                      <input required inputMode="numeric" pattern="[1-9][0-9]*" value={amountMinorUnits} onChange={event => setAmountMinorUnits(event.target.value)}
                        placeholder="e.g. 50000 kobo" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                    </label>
                    <label className="text-xs text-slate-600">Currency
                      <select value={currency} onChange={event => setCurrency(event.target.value as 'NGN' | 'USD')}
                        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                        <option value="NGN">NGN</option><option value="USD">USD</option>
                      </select>
                    </label>
                  </div>
                  <label className="block text-xs text-slate-600">Eligible country codes (comma-separated)
                    <input required value={eligibleCountries} onChange={event => setEligibleCountries(event.target.value)}
                      placeholder="NG, US" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="text-xs text-slate-600">Brand
                      <select value={brand} onChange={event => setBrand(event.target.value as 'personal' | 'company')}
                        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                        <option value="personal">Personal</option><option value="company">Company</option>
                      </select>
                    </label>
                    <label className="text-xs text-slate-600">Sales model
                      <select value={salesModel} onChange={event => setSalesModel(event.target.value as typeof salesModel)}
                        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
                        <option value="direct_digital">Direct sales</option>
                        {selected.qualification.candidate.channel !== 'productized_service' && <>
                          <option value="affiliate">Affiliate</option><option value="reseller">Reseller</option><option value="dropshipping">Dropshipping</option>
                        </>}
                      </select>
                    </label>
                  </div>
                  <label className="block text-xs text-slate-600">Terms version
                    <input required maxLength={80} value={termsVersion} onChange={event => setTermsVersion(event.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <label className="block text-xs text-slate-600">Buyer-facing terms
                    <textarea required minLength={20} maxLength={20000} rows={4} value={termsText} onChange={event => setTermsText(event.target.value)}
                      placeholder="Describe scope, delivery, timing, revisions, refunds and support."
                      className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
                  </label>
                  <label className="flex items-start gap-2 text-xs text-slate-700">
                    <input type="checkbox" required checked={confirmDraftCreation} onChange={event => setConfirmDraftCreation(event.target.checked)} className="mt-0.5" />
                    I explicitly authorize Jerry to create this internal commerce offer draft only.
                  </label>
                  <button type="submit" disabled={saving || !confirmDraftCreation}
                    className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-50">
                    {saving ? 'Saving…' : 'Create commerce draft'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
