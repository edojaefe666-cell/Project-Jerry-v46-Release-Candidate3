import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/apiClient';
import { SelfDevelopmentProposals } from './SelfDevelopmentProposals';

interface LedgerSummary {
  asOf: string;
  eventCount: number;
  totals: {
    verifiedSettledReceiptsUsd: number;
    refundsAndChargebacksUsd: number;
    providerAndBankFeesUsd: number;
    operatingExpensesUsd: number;
    taxObligationsUsd: number;
    protectedReservesUsd: number;
    existingCommitmentsUsd: number;
    pendingEventCount: number;
    excludedEventCount: number;
    reconciled: boolean;
  };
  operatingProfitUsd: number;
  availableSurplusUsd: number;
}

function money(value: number): string {
  if (!Number.isFinite(value)) return 'Unavailable';
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 2,
  }).format(value);
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </section>
  );
}

export function WealthLedgerDashboard({ idToken, active }: { idToken: string | null; active: boolean }) {
  const [summary, setSummary] = useState<LedgerSummary | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let current = true;
    if (!active) return () => { current = false; };
    if (!idToken) {
      setSummary(null);
      setError('Sign in to view your owner-scoped financial ledger.');
      return () => { current = false; };
    }
    setLoading(true);
    setError('');
    apiFetch('/api/wealth/ledger/summary', {
      headers: { Authorization: `Bearer ${idToken}` },
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('Jerry could not reconcile the authoritative financial ledger.');
        const payload = await response.json() as { summary?: LedgerSummary; financialExecutionAuthorized?: boolean };
        if (!payload.summary || payload.financialExecutionAuthorized !== false ||
            payload.summary.totals?.reconciled !== true) {
          throw new Error('The financial summary failed its safety and reconciliation checks.');
        }
        if (current) setSummary(payload.summary);
      })
      .catch((cause: unknown) => {
        if (current) {
          setSummary(null);
          setError(cause instanceof Error ? cause.message : 'Financial ledger unavailable.');
        }
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [idToken, active, refreshKey]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">Wealth & Self-Development Fund</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Read-only figures from Jerry's owner-scoped, append-only financial ledger. Estimates and pending receipts do not count as available funds.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setRefreshKey((value) => value + 1)}
          disabled={loading || !idToken}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50"
        >
          {loading ? 'Refreshing…' : 'Refresh ledger'}
        </button>
      </div>

      {error && <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{error}</div>}
      {loading && !summary && <div className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Reconciling financial records…</div>}

      {summary && (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Metric label="Verified settled receipts" value={money(summary.totals.verifiedSettledReceiptsUsd)} detail="Provider/bank evidence with verified FX valuation" />
            <Metric label="Operating profit" value={money(summary.operatingProfitUsd)} detail="After refunds, chargebacks, fees and operating expenses" />
            <Metric label="Available business surplus" value={money(summary.availableSurplusUsd)} detail="After taxes, protected reserves and existing commitments" />
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold text-slate-900">Ledger reconciliation</h3>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">Reconciled snapshot</span>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3">
              <div><dt className="text-xs text-slate-500">Ledger events</dt><dd className="mt-1 font-semibold text-slate-900">{summary.eventCount}</dd></div>
              <div><dt className="text-xs text-slate-500">Pending events</dt><dd className="mt-1 font-semibold text-slate-900">{summary.totals.pendingEventCount}</dd></div>
              <div><dt className="text-xs text-slate-500">Excluded/reversed</dt><dd className="mt-1 font-semibold text-slate-900">{summary.totals.excludedEventCount}</dd></div>
              <div><dt className="text-xs text-slate-500">Refunds & chargebacks</dt><dd className="mt-1 font-semibold text-slate-900">{money(summary.totals.refundsAndChargebacksUsd)}</dd></div>
              <div><dt className="text-xs text-slate-500">Fees</dt><dd className="mt-1 font-semibold text-slate-900">{money(summary.totals.providerAndBankFeesUsd)}</dd></div>
              <div><dt className="text-xs text-slate-500">Operating expenses</dt><dd className="mt-1 font-semibold text-slate-900">{money(summary.totals.operatingExpensesUsd)}</dd></div>
              <div><dt className="text-xs text-slate-500">Tax obligations</dt><dd className="mt-1 font-semibold text-slate-900">{money(summary.totals.taxObligationsUsd)}</dd></div>
              <div><dt className="text-xs text-slate-500">Protected reserves</dt><dd className="mt-1 font-semibold text-slate-900">{money(summary.totals.protectedReservesUsd)}</dd></div>
              <div><dt className="text-xs text-slate-500">Existing commitments</dt><dd className="mt-1 font-semibold text-slate-900">{money(summary.totals.existingCommitmentsUsd)}</dd></div>
            </dl>
            <p className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500">
              Snapshot time: {new Date(summary.asOf).toLocaleString()}
            </p>
          </section>
        </>
      )}

      <SelfDevelopmentProposals idToken={idToken} active={active} />

      <section className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <h3 className="font-semibold text-slate-900">Owner-controlled development funding</h3>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          This dashboard reports accounting capacity only. It does not create a wallet, authorize a purchase, or permit Jerry to spend. Every financial commitment still requires your separate, authenticated, amount- and purpose-specific approval.
        </p>
      </section>
    </div>
  );
}
