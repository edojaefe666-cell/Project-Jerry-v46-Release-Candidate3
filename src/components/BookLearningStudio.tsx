import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CheckCircle2, RefreshCw, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';

type VaultBook = { id: string; fileName: string; contentType: string; byteSize: number };
type ReadingProgress = { id: string; bookId: string; bookTitle?: string; status: string; totalChunks: number; processedChunks: number; sourceCoverage: string };
type PatchDelivery = { id: string; proposalId: string; status: 'blocked' | 'prepared_for_owner_review'; createdAt: string; blockers: string[]; verificationDigest: string; sourceSha256: string; testSha256: string; patchSha256: string; runnerRequestId: string; applied: false; deployed: false };
type PatchDeliveryResponse = { deliveries?: PatchDelivery[]; error?: string };
type UpgradeProposal = {
  id: string;
  title: string;
  status: string;
  digest: string;
  sourceBookTitle?: string;
  proposal: { lessonIds: string[];
    title: string; rationale: string; affectedAreas: string[];
    proposedChange: string; verificationPlan: string[]; risks: string[]; rollbackPlan: string;
  };
};

export function BookLearningStudio() {
  const [files, setFiles] = useState<VaultBook[]>([]);
  const [selectedFileId, setSelectedFileId] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [proposals, setProposals] = useState<UpgradeProposal[]>([]);
  const [patchDeliveries, setPatchDeliveries] = useState<PatchDelivery[]>([]);
  const [progress, setProgress] = useState<ReadingProgress[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [report, setReport] = useState<{
    book: { title: string }; totalChunks: number; processedChunks: number;
    extractedCharacters: number; newLessons: number; matchedLessons: Array<{ title: string; disposition: string }>;
    proposals: UpgradeProposal[]; sourceCoverage: string;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [fileResponse, proposalResponse, progressResponse, deliveryResponse] = await Promise.all([
        apiFetch('/api/storage/files'),
        apiFetch('/api/book-learning/proposals'),
        apiFetch('/api/book-learning/progress'),
        apiFetch('/api/jerry/book-patch-reviews'),
      ]);
      const fileData = await fileResponse.json() as { files?: VaultBook[]; error?: string };
      const proposalData = await proposalResponse.json() as { proposals?: UpgradeProposal[]; error?: string };
      const progressData = await progressResponse.json() as { progress?: ReadingProgress[]; error?: string };
      const deliveryData = await deliveryResponse.json() as PatchDeliveryResponse;
      if (!fileResponse.ok || !Array.isArray(fileData.files)) throw new Error(fileData.error || 'Private vault files could not be loaded.');
      if (!proposalResponse.ok || !Array.isArray(proposalData.proposals)) throw new Error(proposalData.error || 'Book proposals could not be loaded.');
      if (!progressResponse.ok || !Array.isArray(progressData.progress)) throw new Error(progressData.error || 'Book reading progress could not be loaded.');
      if (!deliveryResponse.ok || !Array.isArray(deliveryData.deliveries)) throw new Error(deliveryData.error || 'Book patch review records could not be loaded.');
      setFiles(fileData.files.filter(file => ['application/pdf', 'text/plain', 'text/markdown', 'application/epub+zip', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.contentType) || /\.(pdf|txt|md|epub|docx)$/i.test(file.fileName)));
      setProposals(proposalData.proposals);
      setProgress(progressData.progress);
      setPatchDeliveries(deliveryData.deliveries);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Book learning data is unavailable.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!busy) return;
    let active = true;
    const refreshProgress = async () => {
      try {
        const response = await apiFetch('/api/book-learning/progress');
        const payload = await response.json() as { progress?: ReadingProgress[] };
        if (active && response.ok && Array.isArray(payload.progress)) setProgress(payload.progress);
      } catch { /* transient progress polling errors do not cancel the book analysis */ }
    };
    void refreshProgress();
    const timer = window.setInterval(() => { void refreshProgress(); }, 2500);
    return () => { active = false; window.clearInterval(timer); };
  }, [busy]);



  const processBook = async () => {
    if (!selectedFileId || busy) return;
    setBusy(true); setMessage('Preparing the private book and resuming from the last saved chunk…'); setReport(null);
    try {
      let completedPayload: {
        book?: { title: string }; totalChunks?: number; processedChunks?: number;
        extractedCharacters?: number; newLessons?: number; enrichedLessons?: number;
        matchedLessons?: Array<{ title: string; disposition: string }>;
        proposals?: UpgradeProposal[]; sourceCoverage?: string; status?: string;
      } | null = null;
      for (let requestIndex = 0; requestIndex < 122; requestIndex += 1) {
        const response = await apiFetch('/api/book-learning/process', {
          method: 'POST', body: JSON.stringify({ fileId: selectedFileId, title: title.trim(), author: author.trim() }),
        });
        const payload = await response.json() as {
          error?: string; book?: { title: string }; totalChunks?: number; processedChunks?: number;
          extractedCharacters?: number; newLessons?: number; enrichedLessons?: number;
          matchedLessons?: Array<{ title: string; disposition: string }>;
          proposals?: UpgradeProposal[]; sourceCoverage?: string; status?: string;
        };
        if (!response.ok) throw new Error(payload.error || 'Jerry could not process the next book chunk.');
        if (payload.status === 'processing') {
          setMessage(`Reading ${payload.book?.title || title || 'book'}: ${payload.processedChunks ?? 0}/${payload.totalChunks ?? 0} chunks saved. Jerry is continuing sequentially.`);
          continue;
        }
        if (payload.status === 'completed' && payload.book && payload.sourceCoverage === 'complete') {
          completedPayload = payload;
          break;
        }
        throw new Error('Jerry did not confirm complete source coverage. The saved progress can be resumed.');
      }
      if (!completedPayload) throw new Error('The book exceeded the current 120-chunk processing limit or did not finish. Its saved progress can be resumed.');
      setReport({
        book: completedPayload.book!, totalChunks: completedPayload.totalChunks ?? 0,
        processedChunks: completedPayload.processedChunks ?? 0,
        extractedCharacters: completedPayload.extractedCharacters ?? 0,
        newLessons: completedPayload.newLessons ?? 0,
        matchedLessons: completedPayload.matchedLessons ?? [],
        proposals: completedPayload.proposals ?? [],
        sourceCoverage: completedPayload.sourceCoverage!,
      });
      setMessage(`Book analysis completed. ${completedPayload.newLessons ?? 0} new lessons saved and ${completedPayload.enrichedLessons ?? 0} related lessons enriched.`);
      await load();
    } catch (error) {
      setMessage((error instanceof Error ? error.message : 'Book learning failed.') + ' Select the same book and run again to resume from saved chunks.');
      await load();
    } finally { setBusy(false); }
  };

  const preparePatchReview = async (proposal: UpgradeProposal) => {
    if (busy) return;
    if (!window.confirm('Prepare a hash-bound code-review package and run the configured isolated verification? This does not apply, commit, merge or deploy code.')) return;
    setBusy(true); setMessage('Preparing isolated code review…');
    try {
      const idempotencyKey = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `book-review-${proposal.id}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const response = await apiFetch(`/api/jerry/book-patch-reviews/${encodeURIComponent(proposal.id)}/prepare`, {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({}),
      });
      const payload = await response.json() as { error?: string; delivery?: PatchDelivery };
      if (!response.ok || !payload.delivery) throw new Error(payload.error || 'Patch review could not be prepared.');
      setMessage(payload.delivery.status === 'prepared_for_owner_review'
        ? 'Isolated verification passed. A hash-bound review package is ready; no code was applied.'
        : 'Review preparation was blocked. See the recorded verification blockers below.');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Patch review preparation failed.');
      await load();
    } finally { setBusy(false); }
  };

  const decide = async (proposal: UpgradeProposal, decision: 'approve' | 'reject') => {
    const action = decision === 'approve' ? 'approve this exact proposal for isolated code review' : 'reject this proposal';
    if (!window.confirm(`Are you sure you want to ${action}? Approval does not apply code, merge a change, or deploy Jerry.`)) return;
    setBusy(true); setMessage('Recording your decision…');
    try {
      const response = await apiFetch(`/api/jerry/book-patch-reviews/${encodeURIComponent(proposal.id)}/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision: decision === 'approve' ? 'approved_for_code_review' : 'rejected' }),
      });
      const payload = await response.json() as { error?: string; nextStep?: string };
      if (!response.ok) throw new Error(payload.error || 'Owner decision could not be saved.');
      setMessage(payload.nextStep || 'Decision recorded.');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Owner decision failed.');
    } finally { setBusy(false); }
  };

  return (
    <section className="rounded-xl border border-indigo-200 bg-white p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><BookOpen className="h-5 w-5 text-indigo-600" /><h2 className="text-sm font-semibold text-slate-900">Jerry Book Learning &amp; Intelligence</h2></div>
          <p className="mt-1 text-xs text-slate-500">Choose a selectable-text PDF, TXT, Markdown, EPUB or DOCX book already stored in your private vault. Jerry studies it in bounded chunks, compares lessons with shared knowledge and saves only distinct insights.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || busy} aria-label="Refresh book learning" className="rounded-lg border border-slate-300 p-2 text-slate-600 disabled:opacity-50"><RefreshCw className="h-4 w-4" /></button>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <label className="space-y-1 text-xs text-slate-600">Private book file
          <select value={selectedFileId} onChange={event => { setSelectedFileId(event.target.value); const file = files.find(item => item.id === event.target.value); if (file && !title) setTitle(file.fileName.replace(/\.(pdf|txt|md|epub|docx)$/i, '')); }} disabled={loading || busy} className="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm">
            <option value="">Choose from private vault…</option>
            {files.map(file => <option key={file.id} value={file.id}>{file.fileName} ({Math.ceil(file.byteSize / 1024)} KB)</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs text-slate-600">Book title
          <input value={title} onChange={event => setTitle(event.target.value)} maxLength={240} placeholder="Book title" className="w-full rounded-lg border border-slate-300 p-2 text-sm" />
        </label>
        <label className="space-y-1 text-xs text-slate-600">Author (optional)
          <input value={author} onChange={event => setAuthor(event.target.value)} maxLength={160} placeholder="Author name" className="w-full rounded-lg border border-slate-300 p-2 text-sm" />
        </label>
      </div>
      <button type="button" onClick={() => void processBook()} disabled={!selectedFileId || busy || loading} className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">
        {busy ? 'Processing / saving…' : 'Read book and learn'}
      </button>
      {busy && <div className="rounded-lg bg-indigo-50 p-3 text-xs text-indigo-800" role="status">Sequential analysis is in progress. Jerry will not report completion until every extracted chunk has been processed.</div>}
      {progress.slice(0, 5).map(item => <div key={item.id} className="rounded-lg border border-slate-100 p-2">
        <div className="flex items-center justify-between gap-2 text-xs"><span className="truncate font-medium text-slate-700">{item.bookTitle || 'Book reading'}</span><span className="text-slate-500">{item.status.replace(/_/g, ' ')}</span></div>
        <div className="mt-1 flex justify-between text-[11px] text-slate-500"><span>{item.processedChunks}/{item.totalChunks} chunks</span><span>{item.sourceCoverage === 'complete' ? 'Complete coverage' : 'Incomplete coverage'}</span></div>
      </div>)}
      {busy && progress.filter(item => item.status === 'processing').slice(0, 1).map(item => <div key={item.id} className="space-y-1">
        <div className="flex justify-between text-xs text-slate-600"><span>Reading {item.bookTitle || 'selected book'}</span><span>{item.processedChunks}/{item.totalChunks} chunks</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: String(item.totalChunks ? Math.min(100, item.processedChunks / item.totalChunks * 100) : 0) + '%' }} /></div>
      </div>)}
      {message && <p className="text-xs text-slate-600" role="status">{message}</p>}
      {report && <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 space-y-1 text-xs text-emerald-900">
        <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> Complete coverage of extracted text: {report.book.title}</p>
        <p>{report.processedChunks}/{report.totalChunks} chunks · {report.extractedCharacters.toLocaleString()} characters · {report.newLessons} new lessons saved · {report.matchedLessons.length} duplicate/related lessons reviewed</p>
      </div>}
      {report?.matchedLessons?.length ? <div className="space-y-1"><h3 className="text-xs font-semibold text-slate-800">Compared with existing knowledge</h3>{report.matchedLessons.map((item, index) => <p key={index} className="text-xs text-slate-600">{item.disposition === 'duplicate' ? 'Duplicate skipped' : 'Related lesson flagged for enrichment'}: {item.title}</p>)}</div> : null}
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-indigo-600" /><h3 className="text-xs font-semibold text-slate-900">Code improvement proposals — owner review</h3></div>
        <p className="text-xs text-slate-500">Approval only authorizes a separate isolated code-review and test workflow. It does not change code, deploy, spend money or bypass existing security approvals.</p>
        {proposals.length === 0 ? <p className="text-xs text-slate-500">No book-derived code proposals are awaiting review.</p> : proposals.map(proposal => (
          <article key={proposal.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-semibold text-slate-900">{proposal.proposal.title}</h4><span className="text-[10px] text-slate-500">{proposal.status.replaceAll('_', ' ')}</span></div>
            <p className="text-xs text-slate-500">Source book: {proposal.sourceBookTitle || 'Owner-recommended book'} · linked lesson records: {proposal.proposal.lessonIds.join(', ')}</p>
            <p className="text-xs text-slate-600">{proposal.proposal.rationale}</p>
            <p className="text-xs text-slate-700"><strong>Proposed:</strong> {proposal.proposal.proposedChange}</p>
            <p className="text-xs text-slate-600"><strong>Areas:</strong> {proposal.proposal.affectedAreas.join(', ')}</p>
            <p className="text-xs text-slate-600"><strong>Verification:</strong> {proposal.proposal.verificationPlan.join(' · ')}</p>
            <p className="text-xs text-slate-600"><strong>Risks:</strong> {proposal.proposal.risks.join(' · ')}</p>
            <p className="text-xs text-slate-600"><strong>Rollback:</strong> {proposal.proposal.rollbackPlan}</p>
            {proposal.status === 'pending_owner_approval' ? <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" disabled={busy} onClick={() => void decide(proposal, 'approve')} className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-xs text-white disabled:opacity-40"><ShieldCheck className="h-3.5 w-3.5" /> Approve for code review</button>
              <button type="button" disabled={busy} onClick={() => void decide(proposal, 'reject')} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-2 text-xs text-rose-700 disabled:opacity-40"><XCircle className="h-3.5 w-3.5" /> Reject</button>
            </div> : <p className="text-[11px] text-slate-500">Decision recorded. No production code was changed.</p>}
          </article>
        ))}
      </div>
      <div className="border-t border-slate-100 pt-4 space-y-3">
        <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-indigo-600" /><h3 className="text-xs font-semibold text-slate-900">Verified patch-review packages</h3></div>
        <p className="text-xs text-slate-500">Packages are owner-scoped and hash-bound to the approved proposal, source, tests and isolated runner request. They are review artifacts only.</p>
        {proposals.filter(proposal => proposal.status !== 'pending_owner_approval').map(proposal => {
          const delivery = patchDeliveries.find(item => item.proposalId === proposal.id);
          return <div key={proposal.id} className="rounded-lg border border-slate-200 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-medium text-slate-800">{proposal.proposal.title}</span><span className="text-[10px] text-slate-500">{delivery?.status?.replaceAll('_', ' ') || 'No package yet'}</span></div>
            {!delivery ? <button type="button" disabled={busy} onClick={() => void preparePatchReview(proposal)} className="rounded-lg border border-indigo-200 px-3 py-2 text-xs font-semibold text-indigo-700 disabled:opacity-40">Prepare isolated review package</button> : <>
              <p className="break-all text-[10px] text-slate-500">Verification SHA-256: {delivery.verificationDigest}</p>
              <p className="text-[10px] text-slate-500">Source {delivery.sourceSha256.slice(0, 16)}… · Tests {delivery.testSha256.slice(0, 16)}… · Patch {delivery.patchSha256.slice(0, 16)}…</p>
              {delivery.blockers.length > 0 && <ul className="list-disc pl-4 text-xs text-rose-700">{delivery.blockers.map((blocker, index) => <li key={index}>{blocker}</li>)}</ul>}
              <p className="text-[10px] text-slate-500">Applied: no · Deployed: no · Runner: {delivery.runnerRequestId || 'not available'}</p>
            </>}
          </div>;
        })}
        {patchDeliveries.length === 0 && proposals.length === 0 && <p className="text-xs text-slate-500">No owner-approved proposals or patch-review packages yet.</p>}
      </div>
    </section>
  );
}
