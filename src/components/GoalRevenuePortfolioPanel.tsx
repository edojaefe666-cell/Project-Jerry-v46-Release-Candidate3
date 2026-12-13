import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import type { BusinessVenture, Goal, WalletTransaction } from '../lib/types';

interface GoalRevenueItem {
  goalId: string;
  title: string;
  linkedProposalStatus: string;
  linkedVentureCount: number;
  projectedMonthlyProfitUsd: number | null;
  verifiedGoalRevenueUsd: number | null;
  verifiedGoalGrossRevenueUsd: number | null;
  verifiedGoalReversedUsd: number | null;
  verifiedVentureRevenueUsd: number | null;
  verifiedVentureGrossRevenueUsd: number | null;
  verifiedVentureReversedUsd: number | null;
  revenueAttribution: 'verified_financial_evidence_attributed' | 'not_available_in_owner_ledger';
  taskCounts: {
    total: number;
    queued: number;
    running: number;
    awaitingApproval: number;
    interrupted: number;
    completed: number;
    rejected: number;
  };
}

interface Attribution {
  transactionId: string;
  goalId: string | null;
  ventureId: string | null;
  usdRevenue: number;
  journalEntryId: string;
}

interface ProviderReceipt {
  financialEventId: string;
  provider: 'paystack' | 'flutterwave' | 'stripe' | 'paypal';
  currency: string;
  sourceAmountMinor: number;
  usdRevenue: number;
  grossUsdRevenue: number;
  reversedUsdRevenue: number;
  verifiedAt: string;
  evidenceReference: string;
  goalId: string | null;
  ventureId: string | null;
  auditId: string | null;
}

interface PaystackRefundReviewItem {
  refundEventId: string; refundReference: string; transactionReference: string;
  providerTransactionId: string; amountMinor: string; verifiedAt: string;
  receiptEventId: string | null; receiptAmountMinor: string | null;
  cumulativeReversedMinor: string; remainingReceiptMinor: string | null; canLink: boolean;
}

interface GoalRevenuePortfolioResponse {
  portfolio: {
    asOf: string;
    goals: GoalRevenueItem[];
    ownerLedger: {
      reconciled: boolean;
      eventCount: number;
      verifiedSettledReceiptsUsd: number;
      operatingProfitUsd: number;
      availableSurplusUsd: number;
      pendingEventCount: number;
    };
    forecastDisclaimer: string;
    attributionDisclaimer: string;
  };
  financialExecutionAuthorized: false;
}

const usd = (value: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 2,
}).format(value);
const usdMinor = (value: string) => {
  const minor = BigInt(value);
  return `${(minor / 100n).toLocaleString('en-US')}.${(minor % 100n).toString().padStart(2, '0')}`;
};

export function GoalRevenuePortfolioPanel(props: {
  goals: Goal[];
  ventures: BusinessVenture[];
  transactions: WalletTransaction[];
}) {
  const { goals, ventures, transactions } = props;
  const [data, setData] = useState<GoalRevenuePortfolioResponse['portfolio'] | null>(null);
  const [attributions, setAttributions] = useState<Attribution[]>([]);
  const [providerEvents, setProviderEvents] = useState<ProviderReceipt[]>([]);
  const [refundReviews, setRefundReviews] = useState<PaystackRefundReviewItem[]>([]);
  const [refundReviewSavingId, setRefundReviewSavingId] = useState<string | null>(null);

  const [selectedProviderEventId, setSelectedProviderEventId] = useState('');
  const [providerGoalId, setProviderGoalId] = useState('');
  const [providerVentureId, setProviderVentureId] = useState('');
  const [providerSaving, setProviderSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTransactionId, setSelectedTransactionId] = useState('');
  const [selectedGoalId, setSelectedGoalId] = useState('');
  const [selectedVentureId, setSelectedVentureId] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [portfolioResponse, attributionResponse, providerResponse, refundResponse] = await Promise.all([
      apiFetch('/api/jerry/goal-revenue-portfolio', { method: 'GET', cache: 'no-store' }),
      apiFetch('/api/wallet/revenue-attribution', { method: 'GET', cache: 'no-store' }),
      apiFetch('/api/wallet/provider-revenue-attribution', { method: 'GET', cache: 'no-store' }),
      apiFetch('/api/payments/paystack/refunds/review', { method: 'GET', cache: 'no-store' }),
    ]);
    const [portfolioPayload, attributionPayload, providerPayload, refundPayload] = await Promise.all([
      portfolioResponse.json().catch(() => ({})),
      attributionResponse.json().catch(() => ({})),
      providerResponse.json().catch(() => ({})),
      refundResponse.json().catch(() => ({})),
    ]);
    if (!portfolioResponse.ok || !portfolioPayload.portfolio) {
      throw new Error(portfolioPayload.error || 'Goal revenue portfolio is unavailable.');
    }
    if (!attributionResponse.ok || !Array.isArray(attributionPayload.attributions)) {
      throw new Error(attributionPayload.error || 'Revenue attribution records are unavailable.');
    }
    setData(portfolioPayload.portfolio as GoalRevenuePortfolioResponse['portfolio']);
    setAttributions(attributionPayload.attributions as Attribution[]);
    if (!providerResponse.ok || !Array.isArray(providerPayload.events)) throw new Error(providerPayload.error || 'Provider receipts are unavailable.');
    setProviderEvents(providerPayload.events as ProviderReceipt[]);
    if (!refundResponse.ok || !Array.isArray(refundPayload.items)) throw new Error(refundPayload.error || 'Paystack refund review is unavailable.');
    setRefundReviews(refundPayload.items as PaystackRefundReviewItem[]);
  }, []);

  useEffect(() => {
    let current = true;
    Promise.all([
      apiFetch('/api/jerry/goal-revenue-portfolio', { method: 'GET', cache: 'no-store' }),
      apiFetch('/api/wallet/revenue-attribution', { method: 'GET', cache: 'no-store' }),
      apiFetch('/api/wallet/provider-revenue-attribution', { method: 'GET', cache: 'no-store' }),
      apiFetch('/api/payments/paystack/refunds/review', { method: 'GET', cache: 'no-store' }),
    ]).then(async ([portfolioResponse, attributionResponse, providerResponse, refundResponse]) => {
      const [portfolioPayload, attributionPayload, providerPayload, refundPayload] = await Promise.all([
        portfolioResponse.json().catch(() => ({})),
        attributionResponse.json().catch(() => ({})),
        providerResponse.json().catch(() => ({})),
        refundResponse.json().catch(() => ({})),
      ]);
      if (!portfolioResponse.ok || !portfolioPayload.portfolio) {
        throw new Error(portfolioPayload.error || 'Goal revenue portfolio is unavailable.');
      }
      if (!attributionResponse.ok || !Array.isArray(attributionPayload.attributions)) {
        throw new Error(attributionPayload.error || 'Revenue attribution records are unavailable.');
      }
      if (!providerResponse.ok || !Array.isArray(providerPayload.events)) {
        throw new Error(providerPayload.error || 'Provider receipts are unavailable.');
      }
      if (!refundResponse.ok || !Array.isArray(refundPayload.items)) {
        throw new Error(refundPayload.error || 'Paystack refund review is unavailable.');
      }
      if (current) {
        setData(portfolioPayload.portfolio as GoalRevenuePortfolioResponse['portfolio']);
        setAttributions(attributionPayload.attributions as Attribution[]);
        setProviderEvents(providerPayload.events as ProviderReceipt[]);
        setRefundReviews(refundPayload.items as PaystackRefundReviewItem[]);
      }
    }).catch(reason => {
      if (current) setError(reason instanceof Error ? reason.message : 'Portfolio unavailable.');
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);


  const handlePaystackRefundReview = async (refundEventId: string) => {
    setRefundReviewSavingId(refundEventId);
    setNotice(null);
    try {
      const response = await apiFetch(`/api/payments/paystack/refunds/${encodeURIComponent(refundEventId)}/link`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'LINK_VERIFIED_REFUND' }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.linked !== true || !payload.result) throw new Error(payload.error || 'Refund reconciliation was rejected.');
      setNotice('Verified Paystack refund linked to its original receipt. Net revenue has been reconciled.');
      await refresh();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Refund reconciliation failed.');
    } finally {
      setRefundReviewSavingId(null);
    }
  };

  const selectedProviderEvent = providerEvents.find(item => item.financialEventId === selectedProviderEventId);
  const handleProviderAttribute = async () => {
    if (!selectedProviderEventId || (!providerGoalId && !providerVentureId)) {
      setNotice('Choose a verified provider receipt and at least one goal or venture.');
      return;
    }
    const venture = ventures.find(item => item.id === providerVentureId);
    if (venture?.linkedGoalId && providerGoalId && venture.linkedGoalId !== providerGoalId) {
      setNotice('The selected venture belongs to a different goal.');
      return;
    }
    setProviderSaving(true);
    setNotice(null);
    try {
      const response = await apiFetch('/api/wallet/provider-revenue-attribution', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          financialEventId: selectedProviderEventId,
          requestKey: `provider-ui-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          goalId: providerGoalId || null,
          ventureId: providerVentureId || null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.attribution) throw new Error(payload.error || 'Provider receipt attribution was rejected.');
      setNotice(payload.attribution.duplicate
        ? 'This provider receipt already has the selected attribution.'
        : 'Verified provider receipt attribution saved to the owner audit trail.');
      setSelectedProviderEventId('');
      setProviderGoalId('');
      setProviderVentureId('');
      await refresh();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Provider attribution failed.');
    } finally {
      setProviderSaving(false);
    }
  };

  const attributedTransactionIds = useMemo(
    () => new Set(attributions.map(item => item.transactionId)),
    [attributions],
  );
  const verifiedTransactions = useMemo(() => transactions.filter(tx =>
    tx.type === 'business_revenue' &&
    tx.asset === 'BTC' &&
    tx.network === 'Bitcoin Mainnet' &&
    tx.status === 'confirmed' &&
    tx.isVerifiedOnChain === true &&
    Number.isFinite(tx.usdValue) &&
    (tx.usdValue ?? 0) > 0
  ), [transactions]);
  const eligibleTransactions = useMemo(
    () => verifiedTransactions.filter(tx => !attributedTransactionIds.has(tx.id)),
    [verifiedTransactions, attributedTransactionIds],
  );
  const selectedAttribution = attributions.find(item => item.transactionId === selectedTransactionId);
  const selectedVenture = ventures.find(item => item.id === selectedVentureId);
  const handleAttribute = async () => {
    if (!selectedTransactionId || (!selectedGoalId && !selectedVentureId)) {
      setNotice('Choose a verified receipt and at least one goal or venture.');
      return;
    }
    if (selectedVenture?.linkedGoalId && selectedGoalId && selectedVenture.linkedGoalId !== selectedGoalId) {
      setNotice('The selected venture belongs to a different goal. Choose its linked goal or clear the goal selection.');
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const response = await apiFetch('/api/wallet/revenue-attribution', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transactionId: selectedTransactionId,
          goalId: selectedGoalId || null,
          ventureId: selectedVentureId || null,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.attribution) {
        throw new Error(payload.error || 'Revenue attribution was rejected.');
      }
      setNotice(payload.attribution.replayed
        ? 'This receipt already had the selected attribution. No change was needed.'
        : 'Verified receipt attribution saved. The change is recorded in the owner audit trail and the portfolio has been refreshed.');
      setSelectedTransactionId('');
      setSelectedGoalId('');
      setSelectedVentureId('');
      await refresh();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Revenue attribution failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Goal-to-Revenue Portfolio</h2>
          <p className="mt-1 text-xs text-slate-500">Verified settlement evidence, business forecasts and delivery progress stay separate.</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-600">Read-only reporting · Owner-controlled attribution</span>
      </div>
      {loading && <p className="text-xs text-slate-500">Loading reconciled portfolio…</p>}
      {error && <p role="status" className="text-xs text-amber-700">{error}</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-[10px] text-slate-500">Owner verified receipts</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{usd(data.ownerLedger.reconciled ? data.ownerLedger.verifiedSettledReceiptsUsd : 0)}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-[10px] text-slate-500">Operating profit</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{usd(data.ownerLedger.reconciled ? data.ownerLedger.operatingProfitUsd : 0)}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-[10px] text-slate-500">Available surplus</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{usd(data.ownerLedger.reconciled ? data.ownerLedger.availableSurplusUsd : 0)}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-[10px] text-slate-500">Pending ledger events</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{data.ownerLedger.pendingEventCount}</p>
            </div>
          </div>
          {!data.ownerLedger.reconciled && <p className="text-xs text-amber-700">Owner financial summary is not reconciled. Financial totals are masked.</p>}
          <div className="rounded-lg border border-slate-200 p-3 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">Attribute a verified business receipt</h3>
              <p className="mt-1 text-[10px] text-slate-500">Only confirmed, on-chain-verified Bitcoin business receipts appear here. The server independently rechecks the transaction and its posted, unreversed journal entry.</p>
            </div>
            <div className="grid gap-2 md:grid-cols-3">
              <label className="space-y-1 text-[10px] text-slate-600">
                <span>Verified receipt</span>
                <select className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs" value={selectedTransactionId} onChange={event => {
                  const nextId = event.target.value;
                  const existing = attributions.find(item => item.transactionId === nextId);
                  setSelectedTransactionId(nextId);
                  setSelectedGoalId(existing?.goalId ?? '');
                  setSelectedVentureId(existing?.ventureId ?? '');
                }}>
                  <option value="">Select a receipt</option>
                  {verifiedTransactions.map(tx => {
                    const current = attributions.find(item => item.transactionId === tx.id);
                    return (
                      <option key={tx.id} value={tx.id}>
                        {tx.id.slice(0, 18)} · {usd(tx.usdValue ?? 0)}{current ? ' · currently attributed' : ''}
                      </option>
                    );
                  })}
                </select>
              </label>
              <label className="space-y-1 text-[10px] text-slate-600">
                <span>Goal (optional if venture selected)</span>
                <select className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs" value={selectedGoalId} onChange={event => setSelectedGoalId(event.target.value)}>
                  <option value="">No goal selected</option>
                  {goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[10px] text-slate-600">
                <span>Venture (optional)</span>
                <select className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs" value={selectedVentureId} onChange={event => setSelectedVentureId(event.target.value)}>
                  <option value="">No venture selected</option>
                  {ventures.map(venture => <option key={venture.id} value={venture.id}>{venture.name}</option>)}
                </select>
              </label>
            </div>
            {selectedVenture?.linkedGoalId && <p className="text-[10px] text-slate-500">Selected venture is linked to goal {goals.find(goal => goal.id === selectedVenture.linkedGoalId)?.title ?? selectedVenture.linkedGoalId}.</p>}
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => void handleAttribute()} disabled={saving || !selectedTransactionId || (!selectedGoalId && !selectedVentureId)} className="rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? 'Saving…' : selectedAttribution ? 'Update attribution' : 'Attribute verified receipt'}
              </button>
              <span className="text-[10px] text-slate-500">{eligibleTransactions.length} eligible, unattributed receipt(s) · {attributions.length} currently attributed</span>
            </div>
            {notice && <p role="status" className="text-xs text-slate-600">{notice}</p>}
            {eligibleTransactions.length === 0 && <p className="text-[10px] text-slate-500">No eligible unattributed Bitcoin business receipts are available in this workspace.</p>}
          </div>

          <div className="rounded-lg border border-slate-200 p-3 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">Attribute a verified payment-provider receipt</h3>
              <p className="mt-1 text-[10px] text-slate-500">Paystack, Flutterwave, Stripe and PayPal receipts appear only after independent verification and durable USD valuation. NGN receipts require matching verified Paystack settlement and FX evidence.</p>
            </div>
            <div className="grid gap-2 md:grid-cols-3">
              <label className="space-y-1 text-[10px] text-slate-600">
                <span>Verified provider receipt</span>
                <select className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs" value={selectedProviderEventId} onChange={event => {
                  const nextId = event.target.value;
                  const existing = providerEvents.find(item => item.financialEventId === nextId);
                  setSelectedProviderEventId(nextId);
                  setProviderGoalId(existing?.goalId ?? '');
                  setProviderVentureId(existing?.ventureId ?? '');
                }}>
                  <option value="">Select a provider receipt</option>
                  {providerEvents.map(item => (
                    <option key={item.financialEventId} value={item.financialEventId}>
                      {item.provider.toUpperCase()} · gross {usd(item.grossUsdRevenue)} · reversed {usd(item.reversedUsdRevenue)} · net {usd(item.usdRevenue)}{item.goalId || item.ventureId ? ' · attributed' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-[10px] text-slate-600">
                <span>Goal</span>
                <select className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs" value={providerGoalId} onChange={event => setProviderGoalId(event.target.value)}>
                  <option value="">No goal selected</option>
                  {goals.map(goal => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-[10px] text-slate-600">
                <span>Venture</span>
                <select className="w-full rounded-md border border-slate-200 bg-white p-2 text-xs" value={providerVentureId} onChange={event => setProviderVentureId(event.target.value)}>
                  <option value="">No venture selected</option>
                  {ventures.map(venture => <option key={venture.id} value={venture.id}>{venture.name}</option>)}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => void handleProviderAttribute()} disabled={providerSaving || !selectedProviderEventId || (!providerGoalId && !providerVentureId)} className="rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
                {providerSaving ? 'Saving…' : selectedProviderEvent?.auditId ? 'Update provider attribution' : 'Attribute provider receipt'}
              </button>
              <span className="text-[10px] text-slate-500">{providerEvents.filter(item => !item.goalId && !item.ventureId).length} unassigned · {providerEvents.length} verified provider receipts</span>
            </div>
          </div>
          <div className="rounded-lg border border-amber-200 p-3 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-slate-800">Paystack refund reconciliation · owner review</h3>
              <p className="mt-1 text-[10px] text-slate-500">Independently verified USD refunds remain outside net revenue until you confirm their original receipt link. NGN refunds remain pending and excluded from USD reporting.</p>
            </div>
            {refundReviews.length === 0 && <p className="text-[10px] text-slate-500">No unlinked verified USD Paystack refunds currently require owner review.</p>}
            {refundReviews.map(item => (
              <article key={item.refundEventId} className="rounded-md border border-slate-100 p-2 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="text-[10px] text-slate-600">
                    <p className="font-semibold text-slate-800">Refund {item.refundReference}</p>
                    <p>Original transaction: {item.transactionReference}</p>
                    <p>Refund amount: {usdMinor(item.amountMinor)} · verified {new Date(item.verifiedAt).toLocaleString()}</p>
                    <p>{item.receiptEventId ? `Original receipt found · ${usdMinor(item.receiptAmountMinor!)} · already reversed ${usdMinor(item.cumulativeReversedMinor)}` : 'Original receipt not uniquely matched'}</p>
                  </div>
                  <button type="button" onClick={() => void handlePaystackRefundReview(item.refundEventId)} disabled={!item.canLink || refundReviewSavingId !== null} className="rounded-md bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-50">
                    {refundReviewSavingId === item.refundEventId ? 'Reconciling…' : 'Confirm receipt link'}
                  </button>
                </div>
                {!item.canLink && <p className="text-[10px] text-amber-700">Linking is blocked: verify the original receipt and remaining refundable balance before manual accounting review.</p>}
              </article>
            ))}
          </div>
          <div className="space-y-2">
            {data.goals.length === 0 && <p className="text-xs text-slate-500">No goals have been added yet.</p>}
            {data.goals.map(goal => (
              <article key={goal.goalId} className="rounded-lg border border-slate-100 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-800">{goal.title}</h3>
                    <p className="mt-1 text-[10px] text-slate-500">{goal.linkedVentureCount} linked venture(s) · {goal.taskCounts.completed}/{goal.taskCounts.total} tasks completed · {goal.linkedProposalStatus.replaceAll('_', ' ')}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-slate-500">Net verified goal revenue</p>
                    <p className="text-sm font-semibold text-slate-900">{goal.verifiedGoalRevenueUsd === null ? 'Unavailable' : usd(goal.verifiedGoalRevenueUsd)}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[10px] text-slate-500">
                  <span>Venture net: {goal.verifiedVentureRevenueUsd === null ? 'Unavailable' : usd(goal.verifiedVentureRevenueUsd)}</span>
                  <span>Goal gross: {goal.verifiedGoalGrossRevenueUsd === null ? 'Unavailable' : usd(goal.verifiedGoalGrossRevenueUsd)}</span>
                  <span>Reversals: {goal.verifiedGoalReversedUsd === null ? 'Unavailable' : usd(goal.verifiedGoalReversedUsd)}</span>
                  <span>Venture gross: {goal.verifiedVentureGrossRevenueUsd === null ? 'Unavailable' : usd(goal.verifiedVentureGrossRevenueUsd)}</span>
                  <span>Venture reversals: {goal.verifiedVentureReversedUsd === null ? 'Unavailable' : usd(goal.verifiedVentureReversedUsd)}</span>
                  <span>Projected monthly profit: {goal.projectedMonthlyProfitUsd === null ? 'No complete forecast' : usd(goal.projectedMonthlyProfitUsd) + ' estimated'}</span>
                </div>
              </article>
            ))}
          </div>
          <p className="text-[10px] leading-relaxed text-slate-500">{data.attributionDisclaimer} {data.forecastDisclaimer}</p>
        </>
      )}
    </section>
  );
}
