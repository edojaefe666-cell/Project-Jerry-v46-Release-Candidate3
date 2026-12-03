import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';

interface GoalRevenueItem {
  goalId: string;
  title: string;
  linkedProposalStatus: string;
  linkedVentureCount: number;
  projectedMonthlyProfitUsd: number | null;
  verifiedGoalRevenueUsd: number | null;
  verifiedVentureRevenueUsd: number | null;
  revenueAttribution: 'verified_journal_attributed' | 'not_available_in_owner_ledger';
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

export function GoalRevenuePortfolioPanel() {
  const [data, setData] = useState<GoalRevenuePortfolioResponse['portfolio'] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    apiFetch('/api/jerry/goal-revenue-portfolio', { method: 'GET', cache: 'no-store' })
      .then(async response => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || !payload.portfolio) {
          throw new Error(payload.error || 'Goal revenue portfolio is unavailable.');
        }
        if (current) setData(payload.portfolio as GoalRevenuePortfolioResponse['portfolio']);
      })
      .catch(reason => {
        if (current) setError(reason instanceof Error ? reason.message : 'Portfolio unavailable.');
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, []);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Goal-to-Revenue Portfolio</h2>
          <p className="mt-1 text-xs text-slate-500">Verified settlement evidence, business forecasts and delivery progress stay separate.</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-medium text-slate-600">Read-only · No spending authority</span>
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
                    <p className="text-[10px] text-slate-500">Verified goal revenue</p>
                    <p className="text-sm font-semibold text-slate-900">{goal.verifiedGoalRevenueUsd === null ? 'Unavailable' : usd(goal.verifiedGoalRevenueUsd)}</p>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[10px] text-slate-500">
                  <span>Venture revenue: {goal.verifiedVentureRevenueUsd === null ? 'Unavailable' : usd(goal.verifiedVentureRevenueUsd)}</span>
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
