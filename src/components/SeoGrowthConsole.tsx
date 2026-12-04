import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, ClipboardList, FileSearch, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import type { SeoPageAudit } from '../lib/seoGrowthEngine';
import type { KeywordResearchResult } from '../lib/seoKeywordResearch';
import { SeoContentCalendarPanel } from './SeoContentCalendarPanel';

type AuditResponse = {
  audit: SeoPageAudit;
  evidenceOnly: true;
  liveCrawlPerformed: false;
  dispatchAllowed: false;
  savedAudit: AuditHistoryItem;
};

type HistoryResponse = { audits: AuditHistoryItem[]; ownerScoped: true };

type AuditHistoryItem = { id: string; auditedAt: string; audit: SeoPageAudit };

const EXAMPLE_EVIDENCE = {
  url: 'https://example.com/product',
  title: 'Example product page | Brand',
  metaDescription: 'A clear, accurate summary of the product page for visitors and searchers.',
  canonicalUrl: 'https://example.com/product',
  robotsMeta: 'index,follow',
  language: 'en',
  viewportMeta: 'width=device-width, initial-scale=1',
  headings: [{ level: 1, text: 'Example product' }],
  images: [{ src: '/product.webp', alt: 'Example product shown from the front' }],
  internalLinkCount: 4,
  externalLinkCount: 1,
  wordCount: 420,
  structuredDataTypes: ['Product'],
  sitemapAdvertised: true,
  robotsTxtChecked: true,
  robotsTxtAllowsPage: true,
  mobileUsable: true,
  performanceScore: 88,
};

const severityStyles: Record<string, string> = {
  critical: 'border-rose-200 bg-rose-50 text-rose-800',
  high: 'border-orange-200 bg-orange-50 text-orange-800',
  medium: 'border-amber-200 bg-amber-50 text-amber-800',
  low: 'border-slate-200 bg-slate-50 text-slate-700',
  info: 'border-blue-200 bg-blue-50 text-blue-800',
};

export function SeoGrowthConsole() {
  const [evidenceText, setEvidenceText] = useState(JSON.stringify(EXAMPLE_EVIDENCE, null, 2));
  const [audit, setAudit] = useState<SeoPageAudit | null>(null);
  const [history, setHistory] = useState<AuditHistoryItem[]>([]);
  const [contentPlanOpen, setContentPlanOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [keywordSeeds, setKeywordSeeds] = useState('website design Lagos\nsmall business website development\ne-commerce website Nigeria');
  const [keywordAudience, setKeywordAudience] = useState('Small businesses and online sellers');
  const [keywordMarket, setKeywordMarket] = useState('Nigeria');
  const [keywordResult, setKeywordResult] = useState<KeywordResearchResult | null>(null);
  const [keywordLoading, setKeywordLoading] = useState(false);
  const [keywordError, setKeywordError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch('/api/brain/seo/audits?limit=8')
      .then(async (response) => {
        const payload = await response.json() as Partial<HistoryResponse> & { error?: string };
        if (!response.ok || !Array.isArray(payload.audits) || payload.ownerScoped !== true) {
          throw new Error(payload.error || 'Saved SEO history could not be loaded.');
        }
        if (active) setHistory(payload.audits);
      })
      .catch((caught) => {
        if (active) setError(caught instanceof Error ? caught.message : 'Saved SEO history could not be loaded.');
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []);

  const historyComparison = useMemo(() => {
    if (history.length < 2) return null;
    const latest = history[0];
    const previous = history.slice(1).find((item) => item.audit.url === latest.audit.url);
    if (!previous) return null;
    return {
      delta: latest.audit.score - previous.audit.score,
      previousScore: previous.audit.score,
      currentScore: latest.audit.score,
    };
  }, [history]);

  const contentPlan = useMemo(() => {
    if (!audit) return [];
    return [...audit.findings]
      .filter((finding) => finding.severity !== 'info')
      .sort((a, b) => b.scoreImpact - a.scoreImpact)
      .map((finding, index) => ({
        order: index + 1,
        title: finding.title,
        action: finding.recommendation,
        reason: finding.evidence,
      }));
  }, [audit]);

  const runKeywordResearch = async (event: FormEvent) => {
    event.preventDefault();
    if (keywordLoading) return;
    const seedKeywords = keywordSeeds.split(/\r?\n|,/).map(item => item.trim()).filter(Boolean);
    setKeywordError(null);
    setKeywordResult(null);
    setKeywordLoading(true);
    try {
      const response = await apiFetch('/api/brain/seo/keywords/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seedKeywords, audience: keywordAudience, market: keywordMarket }),
      });
      const payload = await response.json() as { result?: KeywordResearchResult; error?: string; liveSearchPerformed?: boolean; publishingAllowed?: boolean };
      if (!response.ok || !payload.result) throw new Error(payload.error || 'Keyword planning failed.');
      if (payload.liveSearchPerformed !== false || payload.publishingAllowed !== false) throw new Error('Unexpected keyword research response.');
      setKeywordResult(payload.result);
    } catch (caught) {
      setKeywordError(caught instanceof Error ? caught.message : 'Keyword research request failed.');
    } finally {
      setKeywordLoading(false);
    }
  };

  const runAudit = async (event: FormEvent) => {
    event.preventDefault();
    if (loading) return;
    setError(null);
    setAudit(null);
    setContentPlanOpen(false);
    let evidence: unknown;
    try {
      evidence = JSON.parse(evidenceText);
    } catch {
      setError('Evidence must be valid JSON. Review the editor and try again.');
      return;
    }
    setLoading(true);
    try {
      const response = await apiFetch('/api/brain/seo/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(evidence),
      });
      const payload = await response.json() as Partial<AuditResponse> & { error?: string };
      if (!response.ok || !payload.audit) {
        throw new Error(payload.error || 'Jerry could not complete this SEO audit.');
      }
      if (payload.liveCrawlPerformed !== false || payload.dispatchAllowed !== false) {
        throw new Error('Unexpected audit response. No result was accepted.');
      }
      if (!payload.savedAudit?.id || !payload.savedAudit.auditedAt) throw new Error('Audit result was returned without a persisted history receipt.');
      setAudit(payload.audit);
      setHistory((previous) => [payload.savedAudit!, ...previous.filter((item) => item.id !== payload.savedAudit!.id)].slice(0, 8));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'SEO audit request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-blue-700">Digital Growth Engine</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-950">SEO Audit Console</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">Review supplied page evidence, prioritize technical fixes, and turn findings into an actionable content brief.</p>
        </div>
        <span className="inline-flex items-center gap-2 self-start rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
          <ShieldCheck className="h-3.5 w-3.5" /> Owner-authenticated
        </span>
      </header>

      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Research planning</p><h2 className="mt-1 text-lg font-semibold text-slate-950">Keyword clusters and content briefs</h2><p className="mt-1 text-xs text-slate-500">Build structured hypotheses from seed phrases. No live search or volume estimates are claimed.</p></div>
          <ClipboardList className="h-6 w-6 text-blue-700" />
        </div>
        <form onSubmit={(event) => void runKeywordResearch(event)} className="grid gap-3 md:grid-cols-3">
          <label className="text-xs font-medium text-slate-700 md:col-span-3">Seed keywords (one per line)
            <textarea value={keywordSeeds} onChange={event => setKeywordSeeds(event.target.value)} rows={4} className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-700">Target audience
            <input value={keywordAudience} onChange={event => setKeywordAudience(event.target.value)} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" />
          </label>
          <label className="text-xs font-medium text-slate-700">Target market
            <input value={keywordMarket} onChange={event => setKeywordMarket(event.target.value)} maxLength={160} className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-sm" />
          </label>
          <div className="flex items-end"><button type="submit" disabled={keywordLoading} className="w-full rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{keywordLoading ? 'Building clusters…' : 'Research keywords'}</button></div>
        </form>
        {keywordError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-xs text-rose-800">{keywordError}</p>}
        {keywordResult && <>
          <div className="flex flex-wrap gap-2 text-[11px] text-slate-600"><span className="rounded-full bg-slate-100 px-2.5 py-1">{keywordResult.evidence.seedCount} unique seeds</span><span className="rounded-full bg-slate-100 px-2.5 py-1">{keywordResult.clusters.length} clusters</span><span className="rounded-full bg-slate-100 px-2.5 py-1">No live volume data</span></div>
          <div className="grid gap-3 lg:grid-cols-2">
            {keywordResult.briefs.map((brief, index) => <article key={keywordResult.clusters[index]?.id ?? brief.primaryKeyword} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-900">{brief.primaryKeyword}</h3><span className="text-[10px] uppercase text-slate-500">{brief.intent}</span></div>
              <p className="mt-2 text-xs text-slate-600">Supporting: {brief.supportingKeywords.join(', ') || 'None supplied'}</p>
              <p className="mt-2 text-xs font-medium text-slate-800">Title draft: {brief.suggestedTitle}</p>
              <p className="mt-1 text-xs text-slate-600">{brief.suggestedMetaDescription}</p>
              <ol className="mt-3 list-decimal space-y-1 pl-4 text-xs text-slate-600">{brief.outline.map(item => <li key={item}>{item}</li>)}</ol>
              <p className="mt-3 text-[10px] text-slate-500">Validate live demand and SERP intent before production.</p>
            </article>)}
          </div>
          <ul className="list-disc space-y-1 pl-5 text-[11px] text-amber-800">{keywordResult.limitations.map(item => <li key={item}>{item}</li>)}</ul>
        </>}
      </section>

      {keywordResult && <SeoContentCalendarPanel briefs={keywordResult.briefs} />}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 xl:col-span-7">
          <div className="flex items-center gap-2">
            <FileSearch className="h-5 w-5 text-blue-700" />
            <h2 className="text-base font-semibold text-slate-900">Page evidence</h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-500">Paste JSON evidence collected from a page inspection or audit tool. The example is illustrative, not a live scan.</p>
          <form onSubmit={(event) => void runAudit(event)} className="space-y-3">
            <label htmlFor="seo-evidence" className="block text-xs font-medium text-slate-700">Evidence JSON</label>
            <textarea
              id="seo-evidence"
              value={evidenceText}
              onChange={(event) => setEvidenceText(event.target.value)}
              rows={22}
              spellCheck={false}
              className="w-full rounded-xl border border-slate-300 bg-slate-950 p-4 font-mono text-xs leading-relaxed text-emerald-100 outline-none focus:ring-2 focus:ring-blue-600"
            />
            {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</div>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" onClick={() => { setEvidenceText(JSON.stringify(EXAMPLE_EVIDENCE, null, 2)); setError(null); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <RefreshCw className="h-3.5 w-3.5" /> Load example
              </button>
              <button type="submit" disabled={loading} className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
                {loading ? 'Auditing evidence…' : 'Run SEO audit'}
              </button>
            </div>
          </form>
          <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>This console does not crawl the URL, query Google, alter your website, or publish content. Results are limited to the evidence you submit.</p>
          </div>
        </section>

        <section className="space-y-4 xl:col-span-5">
          {audit ? (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-slate-500">Evidence-based page score</p>
                    <p className="mt-1 break-all text-sm font-semibold text-slate-900">{audit.url}</p>
                  </div>
                  <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-2xl bg-slate-900 text-white">
                    <span className="text-2xl font-bold tabular-nums">{audit.grade}</span>
                    <span className="text-[10px] text-slate-300">Grade</span>
                  </div>
                </div>
                <div className="mt-5 flex items-end justify-between">
                  <span className="text-4xl font-semibold tabular-nums text-slate-950">{audit.score}<span className="text-base text-slate-400">/100</span></span>
                  <span className="text-xs text-slate-500">{audit.evidenceCoverage}% evidence coverage</span>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-700" style={{ width: `${audit.score}%` }} /></div>
                <p className="mt-3 text-sm leading-relaxed text-slate-600">{audit.summary}</p>
                <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-800">Evidence only</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">No live crawl</span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">No dispatch</span>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-slate-900">Prioritized findings</h2>
                  <span className="text-xs text-slate-500">{audit.findings.length} findings</span>
                </div>
                <div className="mt-3 max-h-[440px] space-y-3 overflow-y-auto">
                  {audit.findings.length === 0 ? <p className="text-sm text-slate-500">No findings were raised from the supplied evidence.</p> : audit.findings.map((finding) => (
                    <article key={finding.id} className={`rounded-xl border p-3 ${severityStyles[finding.severity] ?? severityStyles.info}`}>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-xs font-semibold">{finding.title}</h3>
                        <span className="shrink-0 text-[10px] font-semibold uppercase">{finding.severity}</span>
                      </div>
                      <p className="mt-1 text-[11px] opacity-80">{finding.evidence}</p>
                      <p className="mt-2 text-xs leading-relaxed">{finding.recommendation}</p>
                    </article>
                  ))}
                </div>
                {audit.limitations.length > 0 && <p className="mt-3 border-t border-slate-100 pt-3 text-[11px] leading-relaxed text-slate-500">Limitations: {audit.limitations.join(' ')}</p>}
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2"><ClipboardList className="h-4 w-4 text-blue-700" /><h2 className="text-sm font-semibold text-slate-900">Improvement plan</h2></div>
                  <button type="button" onClick={() => setContentPlanOpen((open) => !open)} className="text-xs font-semibold text-blue-700 hover:text-blue-900">{contentPlanOpen ? 'Hide plan' : 'Build plan'}</button>
                </div>
                {contentPlanOpen && <ol className="mt-3 space-y-3">{contentPlan.map((item) => <li key={item.order} className="border-l-2 border-blue-200 pl-3"><p className="text-xs font-semibold text-slate-900">{item.order}. {item.title}</p><p className="mt-1 text-xs leading-relaxed text-slate-600">{item.action}</p><p className="mt-1 text-[10px] text-slate-400">{item.reason}</p></li>)}</ol>}
                <p className="mt-3 text-[11px] text-slate-500">Draft recommendations only. Website edits, content publishing and paid promotion still require explicit owner approval.</p>
              </div>
            </>
          ) : (
            <div className="flex min-h-[360px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <FileSearch className="h-9 w-9 text-slate-300" />
              <h2 className="mt-3 text-sm font-semibold text-slate-800">Your audit will appear here</h2>
              <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500">Submit page evidence to see the score, indexing and content findings, and recommended next steps.</p>
            </div>
          )}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-slate-900">Saved audit history</h2>
              <span className="text-[10px] text-slate-400">Owner-scoped · PostgreSQL</span>
              {historyComparison && <span className={`text-[10px] font-semibold ${historyComparison.delta > 0 ? 'text-emerald-700' : historyComparison.delta < 0 ? 'text-rose-700' : 'text-slate-500'}`}>{historyComparison.delta > 0 ? '+' : ''}{historyComparison.delta} points vs previous same-page audit</span>}
            </div>
            {historyLoading ? <p className="mt-3 text-xs text-slate-500">Loading saved audits…</p> : history.length === 0 ? <p className="mt-3 text-xs text-slate-500">No saved audits yet.</p> : <ul className="mt-3 space-y-2">{history.map((item) => <li key={item.id} className="flex items-center justify-between gap-3 border-t border-slate-100 pt-2"><div className="min-w-0"><p className="truncate text-xs font-medium text-slate-800">{item.audit.url}</p><p className="text-[10px] text-slate-400">{new Date(item.auditedAt).toLocaleString()}</p></div><span className="shrink-0 font-mono text-xs font-semibold text-slate-700">{item.audit.score}/100 · {item.audit.grade}</span></li>)}</ul>}
          </div>
        </section>
      </div>
    </div>
  );
}
