import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, Clock3, Loader2, Plus, RefreshCw, ShieldCheck, type LucideIcon } from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import type { Task, TaskKind, TaskStatus } from '../lib/orchestration/model';
import { summarizeTaskPortfolio } from '../lib/orchestration/taskPortfolio';

const KINDS: TaskKind[] = ['research', 'analysis', 'planning', 'engineering', 'marketing', 'customer_operations', 'financial', 'external_communication', 'verification', 'maintenance', 'purchase', 'investment', 'contract', 'deployment', 'device_action'];
const STATUSES: TaskStatus[] = ['discovered', 'evaluated', 'planned', 'waiting_for_approval', 'authorized', 'queued', 'executing', 'verifying', 'verified', 'completed', 'blocked', 'failed', 'interrupted', 'recovery_required', 'cancelled', 'rejected'];

type TaskPayload = { tasks?: Task[]; count?: number; error?: string };
type CreatePayload = { task?: Task; replayed?: boolean; error?: string; executionStatus?: string; workforcePlan?: { status?: string; eligibleAgentCount?: number; specialist?: string } };

const statusLabel = (status: TaskStatus) => status.replace(/_/g, ' ');
const statusTone = (status: TaskStatus) => {
  if (status === 'completed' || status === 'verified') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (status === 'blocked' || status === 'failed' || status === 'recovery_required') return 'bg-rose-50 text-rose-800 border-rose-200';
  if (status === 'waiting_for_approval') return 'bg-amber-50 text-amber-800 border-amber-200';
  if (status === 'executing' || status === 'queued') return 'bg-blue-50 text-blue-800 border-blue-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
};

export function PersistentTaskCommandCenter({ idToken }: { idToken: string | null }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | TaskStatus>('all');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<TaskKind>('research');
  const [priority, setPriority] = useState('3');
  const [dueAt, setDueAt] = useState('');
  const [dependencyTaskIds, setDependencyTaskIds] = useState<string[]>([]);
  const [editingDependenciesFor, setEditingDependenciesFor] = useState<string | null>(null);
  const [dependencyDraft, setDependencyDraft] = useState<string[]>([]);
  const [savingDependenciesFor, setSavingDependenciesFor] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    if (!idToken) { setTasks([]); setError('Sign in to load your private durable task records.'); return; }
    setLoading(true); setError(null);
    try {
      const response = await apiFetch('/api/jerry/tasks?limit=100', { headers: { Authorization: `Bearer ${idToken}` } });
      const payload = await response.json() as TaskPayload;
      if (!response.ok || !Array.isArray(payload.tasks)) throw new Error(payload.error || 'Could not load durable tasks.');
      setTasks(payload.tasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load durable tasks.');
    } finally { setLoading(false); }
  }, [idToken]);

  useEffect(() => { void loadTasks(); }, [loadTasks]);

  const counts = useMemo(() => ({
    total: tasks.length,
    active: tasks.filter(t => !['completed', 'cancelled', 'rejected'].includes(t.status)).length,
    approvals: tasks.filter(t => t.status === 'waiting_for_approval').length,
    blocked: tasks.filter(t => ['blocked', 'failed', 'interrupted', 'recovery_required'].includes(t.status)).length,
    verified: tasks.filter(t => t.status === 'verified' || t.status === 'completed').length,
  }), [tasks]);

  const filtered = useMemo(() => filter === 'all' ? tasks : tasks.filter(t => t.status === filter), [tasks, filter]);
  const taskById = useMemo(() => new Map(tasks.map(t => [t.id, t])), [tasks]);
  const portfolio = useMemo(() => summarizeTaskPortfolio(tasks), [tasks]);
  const reviewQueue = portfolio.insights.filter(item => item.readyForReview).slice(0, 4);
  const deadlineAlerts = portfolio.insights.filter(item => item.deadlineState === 'overdue' || item.deadlineState === 'due_soon').slice(0, 4);


  const ownerTransitions: Partial<Record<TaskStatus, TaskStatus[]>> = {
    discovered: ['evaluated', 'rejected', 'cancelled'],
    evaluated: ['planned', 'blocked', 'rejected', 'cancelled'],
    planned: ['waiting_for_approval', 'blocked', 'cancelled'],
    waiting_for_approval: ['blocked', 'rejected', 'cancelled'],
    blocked: ['planned', 'cancelled', 'rejected'],
  };

  const transitionTask = async (task: Task, to: TaskStatus) => {
    if (!idToken || transitioningId) return;
    setTransitioningId(task.id); setError(null); setNotice(null);
    try {
      const response = await apiFetch(`/api/jerry/tasks/${encodeURIComponent(task.id)}/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ to, reason: 'Owner reviewed in Jerry Task Command Center.' }),
      });
      const payload = await response.json() as { error?: string; transition?: { from: TaskStatus; to: TaskStatus; taskVersion: number } };
      if (!response.ok || !payload.transition) throw new Error(payload.error || 'Task review transition was not saved.');
      setNotice(`Task moved from ${statusLabel(payload.transition.from)} to ${statusLabel(payload.transition.to)}. No execution was started.`);
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Task review transition failed.');
      await loadTasks();
    } finally { setTransitioningId(null); }
  };

  const saveTaskDependencies = async (task: Task) => {
    if (!idToken || savingDependenciesFor) return;
    setSavingDependenciesFor(task.id); setError(null); setNotice(null);
    try {
      const response = await apiFetch(`/api/jerry/tasks/${encodeURIComponent(task.id)}/dependencies`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({ dependencyTaskIds: dependencyDraft, expectedVersion: task.version }),
      });
      const payload = await response.json() as { task?: Task; error?: string };
      if (!response.ok || !payload.task) throw new Error(payload.error || 'Prerequisites were not saved.');
      setNotice('Prerequisites updated. No task was queued or executed.');
      setEditingDependenciesFor(null); setDependencyDraft([]);
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Prerequisite update failed.');
      await loadTasks();
    } finally { setSavingDependenciesFor(null); }
  };

  const createTask = async (event: FormEvent) => {
    event.preventDefault();
    if (!idToken || !title.trim() || saving) return;
    setSaving(true); setError(null); setNotice(null);
    const idempotencyKey = `jerry-task-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
    try {
      const response = await apiFetch('/api/jerry/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}`, 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify({ title: title.trim(), description: description.trim(), kind, priority: Number(priority), dependencyTaskIds, dueAt: dueAt ? new Date(dueAt).toISOString() : null }),
      });
      const payload = await response.json() as CreatePayload;
      if (!response.ok || !payload.task) throw new Error(payload.error || 'Task was not saved.');
      setNotice(payload.replayed ? 'Existing task returned safely for this idempotent request.' : 'Task saved to your private PostgreSQL task registry. It is discovered/planning-only; no agent was dispatched.');
      setTitle(''); setDescription(''); setDependencyTaskIds([]); setDueAt('');
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Task creation failed.');
    } finally { setSaving(false); }
  };

  return (
    <div className="space-y-5">
      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-base font-semibold text-slate-900">Jerry Task Command Center</h1>
            <p className="mt-1 text-xs text-slate-500">Live tenant-scoped task records · durable PostgreSQL · workforce planning only</p>
          </div>
          <button type="button" onClick={() => void loadTasks()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Refresh records
          </button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {([
            ['Total records', counts.total, CircleDashed],
            ['Active', counts.active, Clock3],
            ['Awaiting approval', counts.approvals, ShieldCheck],
            ['Blocked / recovery', counts.blocked, AlertTriangle],
            ['Verified outcomes', counts.verified, CheckCircle2],
          ] as Array<[string, number, LucideIcon]>).map(([label, value, Icon]) => (
            <div key={String(label)} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><Icon className="h-3.5 w-3.5" />{label}</div>
              <div className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-900">{value as number}</div>
            </div>
          ))}
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-relaxed text-blue-900">
          <strong>Execution boundary:</strong> this screen creates and reads durable planning records only. Agent assignment remains empty until separately authorized; task creation does not queue, execute, spend, contact customers, deploy, or consume an approval.
        </div>
      </section>

      {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">{notice}</div>}
      {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>}

      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <h2 className="text-sm font-semibold text-slate-900">Register a task</h2>
        <p className="mt-1 text-xs text-slate-500">Creates a durable task with an idempotency key and an initial discovered status.</p>
        <form onSubmit={createTask} className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
          <label className="sm:col-span-5 text-xs font-medium text-slate-700">Task title
            <input value={title} onChange={e => setTitle(e.target.value)} required maxLength={160} placeholder="e.g. Validate a low-cost SaaS niche" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" />
          </label>
          <label className="sm:col-span-3 text-xs font-medium text-slate-700">Work category
            <select value={kind} onChange={e => setKind(e.target.value as TaskKind)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900">
              {KINDS.map(k => <option key={k} value={k}>{k.replace(/_/g, ' ')}</option>)}
            </select>
          </label>
          <label className="sm:col-span-2 text-xs font-medium text-slate-700">Priority
            <select value={priority} onChange={e => setPriority(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900">
              {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} {n === 1 ? '(highest)' : n === 5 ? '(lowest)' : ''}</option>)}
            </select>
          </label>
          <div className="sm:col-span-2 flex items-end">
            <button type="submit" disabled={!idToken || saving || !title.trim()} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3 py-2.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Save task
            </button>
          </div>
          <div className="sm:col-span-12 rounded-lg border border-slate-200 p-3">
            <div className="text-xs font-medium text-slate-700">Prerequisite tasks (finish-to-start)</div>
            <p className="mt-1 text-[11px] text-slate-500">Optional. This task will remain blocked from downstream admission until every selected prerequisite is completed and verified.</p>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {tasks.filter(task => !['completed', 'cancelled', 'rejected'].includes(task.status)).map(task => (
                <label key={task.id} className="flex items-start gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={dependencyTaskIds.includes(task.id)}
                    onChange={event => setDependencyTaskIds(current => event.target.checked
                      ? [...current, task.id]
                      : current.filter(id => id !== task.id))}
                    className="mt-0.5 rounded border-slate-300"
                  />
                  <span><span className="font-medium">{task.title}</span><span className="ml-1 text-slate-500">· {task.status.replace(/_/g, ' ')}</span></span>
                </label>
              ))}
              {tasks.filter(task => !['completed', 'cancelled', 'rejected'].includes(task.status)).length === 0 && (
                <p className="text-[11px] text-slate-500">No existing prerequisite tasks. Save this task first, then create other tasks that depend on it.</p>
              )}
            </div>
          </div>
          <label className="sm:col-span-4 text-xs font-medium text-slate-700">Target deadline (optional)
            <input type="datetime-local" value={dueAt} onChange={e => setDueAt(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" />
          </label>
          <label className="sm:col-span-12 text-xs font-medium text-slate-700">Description / expected outcome
            <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={4000} rows={2} placeholder="Describe the intended result, constraints and evidence needed. Do not include passwords or secrets." className="mt-1 w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" />
          </label>
        </form>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Task portfolio intelligence</h2>
          <p className="mt-1 text-xs text-slate-500">Dependency-aware planning insights from the loaded task records. Recommendations only; no task is automatically changed or executed.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Ready for owner review', portfolio.readyForReview],
            ['Dependency blocked', portfolio.blocked],
            ['Overdue', portfolio.overdue],
            ['Due within 48 hours', portfolio.dueSoon],
          ].map(([label, value]) => (
            <div key={String(label)} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="text-[11px] text-slate-500">{label}</div>
              <div className="mt-1 font-mono text-xl font-semibold text-slate-900">{value}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 p-3">
            <h3 className="text-xs font-semibold text-slate-800">Critical dependency chain</h3>
            <p className="mt-1 text-[11px] text-slate-500">Longest prerequisite chain: {portfolio.criticalPathLength} task(s). Chain length is not a duration estimate.</p>
            {portfolio.criticalPathTaskIds.length > 0
              ? <ol className="mt-2 space-y-1 text-[11px] text-slate-700">{portfolio.criticalPathTaskIds.map((id, index) => <li key={id}>{index + 1}. {taskById.get(id)?.title ?? id}</li>)}</ol>
              : <p className="mt-2 text-[11px] text-slate-500">No tasks have been registered yet.</p>}
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <h3 className="text-xs font-semibold text-slate-800">Suggested owner review queue</h3>
            {reviewQueue.length > 0
              ? <ul className="mt-2 space-y-2">{reviewQueue.map(item => <li key={item.taskId} className="text-[11px]"><span className="font-medium text-slate-800">{item.title}</span><span className="ml-1 text-slate-500">· priority {item.priority}/5</span></li>)}</ul>
              : <p className="mt-2 text-[11px] text-slate-500">No unblocked planning tasks are currently awaiting review.</p>}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 p-3">
          <h3 className="text-xs font-semibold text-slate-800">Deadline watch</h3>
          {deadlineAlerts.length > 0
            ? <ul className="mt-2 space-y-2">{deadlineAlerts.map(item => <li key={item.taskId} className="flex flex-wrap justify-between gap-2 text-[11px]"><span className="font-medium text-slate-800">{item.title}</span><span className={item.deadlineState === 'overdue' ? 'font-semibold text-rose-700' : 'font-semibold text-amber-700'}>{item.deadlineState === 'overdue' ? 'Overdue' : 'Due within 48 hours'} · {item.dueAt ? new Date(item.dueAt).toLocaleString() : ''}</span></li>)}</ul>
            : <p className="mt-2 text-[11px] text-slate-500">No overdue or near-deadline tasks with recorded due dates.</p>}
          <p className="mt-2 text-[10px] text-slate-400">Deadline alerts use valid dueAt or targetAt metadata. Missing dates are never guessed.</p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-sm font-semibold text-slate-900">Persistent task register</h2><p className="mt-1 text-xs text-slate-500">{tasks.length} record(s) loaded from the owner tenant</p></div>
          <select aria-label="Filter tasks by status" value={filter} onChange={e => setFilter(e.target.value as 'all' | TaskStatus)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700">
            <option value="all">All statuses</option>
            {STATUSES.map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
        </div>
        {loading && tasks.length === 0 ? <div className="py-10 text-center text-xs text-slate-500"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Loading durable task records…</div>
          : filtered.length === 0 ? <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">No task records match this view. Create a task above to begin.</div>
          : <div className="space-y-3">
            {filtered.map(task => {
              const specialist = typeof task.metadata?.brainSpecialist === 'string' ? task.metadata.brainSpecialist : 'Not selected';
              const dependencies = task.dependencyTaskIds.map(id => taskById.get(id)?.title ?? `Missing task ${id.slice(0, 8)}`);
              const dependencyBlockers = task.dependencyTaskIds.filter(id => {
                const prerequisite = taskById.get(id);
                return !prerequisite || prerequisite.status !== 'completed' || !prerequisite.verificationId;
              });
              return <article key={task.id} className="rounded-lg border border-slate-200 p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0"><h3 className="break-words text-sm font-semibold text-slate-900">{task.title}</h3><p className="mt-1 text-xs text-slate-600">{task.description || 'No description supplied.'}</p></div>
                  <span className={`inline-flex w-fit shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-semibold capitalize ${statusTone(task.status)}`}>{statusLabel(task.status)}</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-600 sm:grid-cols-4">
                  <div><span className="text-slate-400">Category</span><div className="font-medium capitalize text-slate-800">{task.kind.replace(/_/g, ' ')}</div></div>
                  <div><span className="text-slate-400">Priority</span><div className="font-medium text-slate-800">{task.priority} / 5</div></div>
                  <div><span className="text-slate-400">Brain specialist</span><div className="font-medium capitalize text-slate-800">{specialist.replace(/_/g, ' ')}</div></div>
                  <div><span className="text-slate-400">Agent / engine</span><div className="font-medium text-slate-800">{task.assignedAgentId || task.assignedEngineId ? 'Assigned in registry' : 'Unassigned'}</div></div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-[10px]">
                  <span className="rounded border border-slate-200 px-2 py-1 text-slate-600">Approval: {task.authorizationId ? 'authorization linked' : task.status === 'waiting_for_approval' ? 'owner decision pending' : 'not linked'}</span>
                  <span className="rounded border border-slate-200 px-2 py-1 text-slate-600">Verification: {task.verificationId ? 'evidence linked' : 'not recorded'}</span>
                  <span className="rounded border border-slate-200 px-2 py-1 text-slate-600">Attempts: {task.attemptCount} / {task.maxAttempts}</span>
                </div>
                {dependencies.length > 0 && (
                  <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
                    <p className="font-semibold">Prerequisites: {dependencies.join(' · ')}</p>
                    <p className="mt-1">{dependencyBlockers.length === 0
                      ? 'All prerequisites are completed and independently verified.'
                      : `Blocked by ${dependencyBlockers.length} prerequisite(s): ${dependencyBlockers.map(id => taskById.get(id)?.title ?? `Missing task ${id.slice(0, 8)}`).join(' · ')}. Each must reach completed with a verification record.`}</p>
                  </div>
                )}
                <div className="mt-3 border-t border-slate-100 pt-3">
                  {editingDependenciesFor === task.id ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold text-slate-700">Edit finish-to-start prerequisites</p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {tasks.filter(candidate => candidate.id !== task.id).map(candidate => (
                          <label key={candidate.id} className="flex items-start gap-2 text-[11px] text-slate-700">
                            <input type="checkbox" checked={dependencyDraft.includes(candidate.id)}
                              onChange={event => setDependencyDraft(current => event.target.checked
                                ? [...current, candidate.id] : current.filter(id => id !== candidate.id))}
                              className="mt-0.5 rounded border-slate-300" />
                            <span>{candidate.title}<span className="ml-1 text-slate-400">· {statusLabel(candidate.status)}</span></span>
                          </label>
                        ))}
                        {tasks.length <= 1 && <p className="text-[11px] text-slate-500">Create another task before adding a prerequisite.</p>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={savingDependenciesFor !== null}
                          onClick={() => void saveTaskDependencies(task)}
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-[10px] font-medium text-white disabled:opacity-50">
                          {savingDependenciesFor === task.id ? 'Saving…' : 'Save prerequisites'}
                        </button>
                        <button type="button" disabled={savingDependenciesFor !== null}
                          onClick={() => { setEditingDependenciesFor(null); setDependencyDraft([]); }}
                          className="rounded-md border border-slate-300 px-3 py-1.5 text-[10px] font-medium text-slate-700 disabled:opacity-50">Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" disabled={savingDependenciesFor !== null || editingDependenciesFor !== null}
                      onClick={() => { setEditingDependenciesFor(task.id); setDependencyDraft([...task.dependencyTaskIds]); }}
                      className="rounded-md border border-slate-300 px-2.5 py-1.5 text-[10px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                      Edit prerequisites
                    </button>
                  )}
                </div>
                {task.failure && <p className="mt-2 text-[11px] text-rose-700">Blocker: {task.failure.message}</p>}
                {task.resultSummary && <p className="mt-2 rounded bg-slate-50 p-2 text-xs text-slate-700">Recorded result: {task.resultSummary}</p>}
                {ownerTransitions[task.status] && ownerTransitions[task.status]!.length > 0 && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <span className="text-[10px] font-medium text-slate-500">Owner review:</span>
                    {ownerTransitions[task.status]!.map(target => (
                      <button key={target} type="button" disabled={transitioningId !== null} onClick={() => void transitionTask(task, target)} className="rounded-md border border-slate-300 px-2.5 py-1.5 text-[10px] font-medium capitalize text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                        {transitioningId === task.id ? 'Saving…' : statusLabel(target)}
                      </button>
                    ))}
                  </div>
                )}
                <p className="mt-3 text-[10px] text-slate-400">Updated {new Date(task.updatedAt).toLocaleString()} · v{task.version} · {task.id}</p>
              </article>;
            })}
          </div>}
      </section>
    </div>
  );
}
