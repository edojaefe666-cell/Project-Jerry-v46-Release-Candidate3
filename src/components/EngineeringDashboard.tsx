import { useCallback, useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Bot, CheckCircle2, Clock3, GitBranch, Plus, RefreshCw, ShieldAlert, ShieldCheck, Workflow } from 'lucide-react';
import { apiFetch, apiJson } from '../lib/apiClient';

type Agent = { role: string; label: string; capability: string; executionMode: string; connected: boolean };
type Project = { id: string; name: string; kind: 'new' | 'existing'; description: string; status: string; createdAt: string; updatedAt: string };
type WorkItem = { id: string; projectId: string; title: string; description: string; agentRole: string; status: string; approvalRequired: boolean; approvalId: string | null; verification: string | null; createdAt: string; updatedAt: string; dependsOn: string[] };
type Checkpoint = { id: string; label: string; gitHead: string | null; totalBytes: number; createdAt: string };
type WorkspaceObject = { id: string; relativePath: string; contentType: string; byteSize: number; updatedAt: string };
type AuditEntry = { id: string; event: string; details: string; createdAt: string };
type ProjectDetail = { project: Project; workItems: WorkItem[]; checkpoints: Checkpoint[]; workspaceObjects: WorkspaceObject[]; audit: AuditEntry[]; checkpointStorageAvailable: boolean };
type OwnerApproval = { id: string; status: 'pending' | 'approved' | 'rejected'; consumedAt?: string };

const statusStyle: Record<string, string> = {
  queued: 'border-sky-500/30 bg-sky-500/10 text-sky-200',
  running: 'border-amber-500/30 bg-amber-500/10 text-amber-200',
  awaiting_approval: 'border-orange-500/30 bg-orange-500/10 text-orange-200',
  paused: 'border-slate-500/30 bg-slate-500/10 text-slate-300',
  interrupted: 'border-rose-500/30 bg-rose-500/10 text-rose-200',
  verifying: 'border-violet-500/30 bg-violet-500/10 text-violet-200',
  completed: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
  failed: 'border-red-500/30 bg-red-500/10 text-red-200',
  blocked: 'border-red-500/30 bg-red-500/10 text-red-200',
};
const dateText = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

export function EngineeringDashboard() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [approvals, setApprovals] = useState<OwnerApproval[]>([]);
  const [detail, setDetail] = useState<ProjectDetail | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [executionBlocked, setExecutionBlocked] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [projectName, setProjectName] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectKind, setProjectKind] = useState<'new' | 'existing'>('new');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskRole, setTaskRole] = useState('research');

  const refresh = useCallback(async (preferredId?: string) => {
    setLoading(true); setError('');
    try {
      const results = await Promise.all([
        apiJson<{ projects: Project[] }>('/api/engineering/projects'),
        apiJson<{ agents: Agent[] }>('/api/engineering/agents'),
        apiJson<{ executionBlocked?: boolean }>('/api/security/emergency-stop'),
        apiJson<{ approvals: OwnerApproval[] }>('/api/security/approvals'),
      ]);
      setProjects(results[0].projects ?? []);
      setAgents(results[1].agents ?? []);
      setExecutionBlocked(Boolean(results[2].executionBlocked));
      setApprovals(results[3].approvals ?? []);
      const nextId = preferredId || selectedId || results[0].projects?.[0]?.id || '';
      setSelectedId(nextId);
      if (nextId) setDetail(await apiJson<ProjectDetail>('/api/engineering/projects/' + encodeURIComponent(nextId)));
      else setDetail(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Jerry could not load the engineering workspace.');
    } finally { setLoading(false); }
  }, [selectedId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const counts = useMemo(() => {
    const items = detail?.workItems ?? [];
    return {
      total: items.length,
      queued: items.filter(item => item.status === 'queued').length,
      active: items.filter(item => item.status === 'running').length,
      completed: items.filter(item => item.status === 'completed').length,
    };
  }, [detail]);

  const createProject = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await apiJson<{ project: Project }>('/api/engineering/projects', {
        method: 'POST', body: JSON.stringify({ name: projectName, description: projectDescription, kind: projectKind }),
      });
      setProjectName(''); setProjectDescription(''); await refresh(result.project.id);
    } catch (err) { setError(err instanceof Error ? err.message : 'Project creation failed.'); }
    finally { setBusy(false); }
  };

  const createTask = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selectedId) return; setBusy(true); setError('');
    try {
      await apiJson('/api/engineering/projects/' + encodeURIComponent(selectedId) + '/tasks', {
        method: 'POST', body: JSON.stringify({ title: taskTitle, description: taskDescription, agentRole: taskRole }),
      });
      setTaskTitle(''); setTaskDescription(''); await refresh(selectedId);
    } catch (err) { setError(err instanceof Error ? err.message : 'Task creation failed.'); }
    finally { setBusy(false); }
  };

  const changeStatus = async (item: WorkItem, status: string) => {
    setBusy(true); setError('');
    try {
      await apiJson('/api/engineering/tasks/' + encodeURIComponent(item.id) + '/status', {
        method: 'PUT', body: JSON.stringify({ status }),
      });
      await refresh(selectedId);
    } catch (err) { setError(err instanceof Error ? err.message : 'Task update failed.'); }
    finally { setBusy(false); }
  };

  const requestTaskApproval = async (item: WorkItem) => {
    setBusy(true); setError('');
    try {
      await apiJson('/api/engineering/tasks/' + encodeURIComponent(item.id) + '/approval', { method: 'POST' });
      await refresh(selectedId);
    } catch (err) { setError(err instanceof Error ? err.message : 'Owner approval request failed.'); }
    finally { setBusy(false); }
  };

  const releaseApprovedTask = async (item: WorkItem) => {
    if (!item.approvalId) return;
    setBusy(true); setError('');
    try {
      await apiJson('/api/engineering/tasks/' + encodeURIComponent(item.id) + '/release', {
        method: 'POST', body: JSON.stringify({ approvalId: item.approvalId }),
      });
      await refresh(selectedId);
    } catch (err) { setError(err instanceof Error ? err.message : 'Approved task release failed.'); }
    finally { setBusy(false); }
  };

  const downloadWorkspaceFile = async (file: WorkspaceObject) => {
    if (!selectedId) return;
    setBusy(true); setError('');
    try {
      const result = await apiJson<{ url: string }>('/api/engineering/projects/' + encodeURIComponent(selectedId) +
        '/files/' + encodeURIComponent(file.id) + '/download');
      const link = document.createElement('a');
      link.href = result.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.click();
    } catch (err) { setError(err instanceof Error ? err.message : 'Workspace download failed.'); }
    finally { setBusy(false); }
  };

  const uploadWorkspaceFile = async (file?: File) => {
    if (!file || !selectedId) return;
    if (file.size < 1 || file.size > 512 * 1024) {
      setError('Workspace files must be between 1 byte and 512 KB.');
      return;
    }
    setBusy(true); setError('');
    try {
      const response = await apiFetch('/api/engineering/projects/' + encodeURIComponent(selectedId) + '/files', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-jerry-relative-path': file.name,
          'x-jerry-file-type': file.type || 'application/octet-stream',
        },
        body: file,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof payload?.error === 'string' ? payload.error : 'Workspace upload failed.');
      await refresh(selectedId);
    } catch (err) { setError(err instanceof Error ? err.message : 'Workspace upload failed.'); }
    finally { setBusy(false); }
  };

  const createCheckpoint = async () => {
    if (!detail) return; setBusy(true); setError('');
    try {
      await apiJson('/api/engineering/projects/' + encodeURIComponent(detail.project.id) + '/checkpoints', {
        method: 'POST', body: JSON.stringify({ label: 'Owner checkpoint — ' + new Date().toISOString() }),
      });
      await refresh(selectedId);
    } catch (err) { setError(err instanceof Error ? err.message : 'Checkpoint creation failed.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5 pb-8">
      <section className="rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-slate-900 via-slate-900 to-cyan-950/40 p-5 shadow-xl shadow-black/20">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300"><Workflow size={14} /> Jerry engineering control plane</div>
            <h2 className="text-2xl font-bold text-white">Engineering command centre</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">Manage owner-scoped projects, queued work, dependencies, checkpoints and audit evidence. Specialist labels are coordination roles, not claims of autonomous agents.</p>
          </div>
          <button onClick={() => void refresh(selectedId)} disabled={loading || busy} className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-slate-200 hover:bg-white/10 disabled:opacity-50"><RefreshCw size={15} /> Refresh</button>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <span className={'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ' + (executionBlocked === null ? 'border-slate-600 text-slate-300' : executionBlocked ? 'border-rose-500/40 bg-rose-500/10 text-rose-200' : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200')}>
            {executionBlocked ? <ShieldAlert size={13} /> : <ShieldCheck size={13} />}
            {executionBlocked === null ? 'Emergency-stop status unknown' : executionBlocked ? 'Emergency stop engaged — changes blocked' : 'Emergency stop clear'}
          </span>
          <span className="rounded-full border border-slate-600 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-300">{agents.filter(agent => agent.connected).length} connected workers</span>
          <span className="rounded-full border border-slate-600 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-300">{agents.length} specialist roles</span>
        </div>
      </section>

      {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200"><AlertTriangle size={17} className="mt-0.5 shrink-0" />{error}</div>}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: 'Work items', value: counts.total, icon: <GitBranch size={16} /> },
          { label: 'Queued', value: counts.queued, icon: <Clock3 size={16} /> },
          { label: 'Running', value: counts.active, icon: <Activity size={16} /> },
          { label: 'Verified complete', value: counts.completed, icon: <CheckCircle2 size={16} /> },
        ].map(card => <div key={card.label} className="rounded-xl border border-white/10 bg-slate-900/70 p-4"><div className="flex items-center justify-between text-xs text-slate-400"><span>{card.label}</span>{card.icon}</div><div className="mt-2 text-2xl font-bold text-white">{card.value}</div></div>)}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.8fr)]">
        <section className="space-y-4 rounded-2xl border border-white/10 bg-slate-900/70 p-4">
          <div className="flex items-center justify-between gap-3"><h3 className="font-semibold text-white">Projects and work queue</h3><span className="text-xs text-slate-400">{projects.length} projects</span></div>
          {projects.length > 0 && <select aria-label="Select engineering project" value={selectedId} onChange={event => { setSelectedId(event.target.value); void refresh(event.target.value); }} className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2.5 text-sm text-white">{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select>}
          {!detail && !loading && <p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">No engineering project yet. Create one to begin tracking real work.</p>}
          {detail && <>
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="font-semibold text-white">{detail.project.name}</h4><p className="mt-1 text-xs text-slate-400">{detail.project.kind === 'new' ? 'New build' : 'Existing system'} · Updated {dateText(detail.project.updatedAt)}</p></div><button type="button" onClick={() => void createCheckpoint()} disabled={busy || executionBlocked !== false || !detail.checkpointStorageAvailable} className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/30 px-3 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-400/10 disabled:opacity-40"><GitBranch size={14} /> Create checkpoint</button></div>
            <div className="space-y-2">
              {detail.workItems.map(item => <article key={item.id} className="rounded-xl border border-white/10 bg-slate-950/70 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h5 className="break-words text-sm font-semibold text-white">{item.title}</h5><p className="mt-1 text-xs text-slate-400">{item.agentRole.replaceAll('_', ' ')} · {item.dependsOn.length} dependencies</p></div><span className={'rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ' + (statusStyle[item.status] ?? statusStyle.queued)}>{item.status.replaceAll('_', ' ')}</span></div>
                <p className="mt-2 text-xs leading-5 text-slate-300">{item.description}</p>
                {item.approvalRequired && <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-orange-200"><ShieldAlert size={13} /> Owner approval required
                  {(() => {
                    const approval = approvals.find(value => value.id === item.approvalId);
                    if (item.status === 'awaiting_approval' && approval?.status === 'approved' && !approval.consumedAt) {
                      return <button onClick={() => void releaseApprovedTask(item)} disabled={busy || executionBlocked !== false} className="rounded-lg border border-emerald-400/30 px-2.5 py-1.5 text-emerald-200 disabled:opacity-40">Release approved task</button>;
                    }
                    if (item.status === 'awaiting_approval' && approval?.status === 'pending') {
                      return <span className="text-slate-400">Decision pending in Security Approvals</span>;
                    }
                    if (['awaiting_approval', 'paused', 'interrupted'].includes(item.status)) {
                      return <button onClick={() => void requestTaskApproval(item)} disabled={busy} className="rounded-lg border border-orange-400/30 px-2.5 py-1.5 text-orange-200 disabled:opacity-40">{item.approvalId ? 'Request fresh approval' : 'Request owner approval'}</button>;
                    }
                    return null;
                  })()}
                </div>}
                {item.verification && <p className="mt-2 text-xs text-emerald-200">Evidence: {item.verification}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.status === 'queued' && <button onClick={() => void changeStatus(item, 'paused')} disabled={busy || executionBlocked !== false} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 disabled:opacity-40">Pause</button>}
                  {item.status === 'paused' && <button onClick={() => void changeStatus(item, 'queued')} disabled={busy || executionBlocked !== false} className="rounded-lg border border-cyan-400/30 px-2.5 py-1.5 text-xs text-cyan-200 disabled:opacity-40">Return to queue</button>}
                  {item.status === 'queued' && <span className="self-center text-[11px] text-slate-500">Execution unavailable until a worker is connected.</span>}
                </div>
              </article>)}
              {detail.workItems.length === 0 && <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-400">No work items recorded for this project yet.</p>}
            </div>
            <div className="space-y-2 rounded-xl border border-white/10 bg-slate-950/50 p-3">
              <div className="flex items-center justify-between"><h5 className="text-sm font-semibold text-white">Saved checkpoints</h5><span className="text-xs text-slate-400">{detail.checkpoints.length}</span></div>
              {detail.checkpoints.map(checkpoint => <div key={checkpoint.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-white/5 pt-2 text-xs">
                <span className="text-slate-200">{checkpoint.label}</span>
                <span className="text-slate-500">{dateText(checkpoint.createdAt)} · {Math.round((checkpoint.totalBytes ?? 0) / 1024)} KB</span>
              </div>)}
              {detail.checkpoints.length === 0 && <p className="text-xs text-slate-500">No saved checkpoints yet.</p>}
            </div>
          </>}
        </section>

        <div className="space-y-5">
          <form onSubmit={createProject} className="space-y-3 rounded-2xl border border-white/10 bg-slate-900/70 p-4">
            <h3 className="flex items-center gap-2 font-semibold text-white"><Plus size={16} className="text-cyan-300" /> Create project</h3>
            <input value={projectName} onChange={event => setProjectName(event.target.value)} required minLength={2} maxLength={100} placeholder="Project name" className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500" />
            <textarea value={projectDescription} onChange={event => setProjectDescription(event.target.value)} required minLength={8} maxLength={2000} rows={3} placeholder="What are we building or improving?" className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500" />
            <select value={projectKind} onChange={event => setProjectKind(event.target.value as 'new' | 'existing')} className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2.5 text-sm text-white"><option value="new">New project</option><option value="existing">Existing system</option></select>
            <button disabled={busy || executionBlocked !== false} className="w-full rounded-xl bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40">Create project</button>
          </form>
          {detail && <form onSubmit={createTask} className="space-y-3 rounded-2xl border border-white/10 bg-slate-900/70 p-4">
            <h3 className="flex items-center gap-2 font-semibold text-white"><Plus size={16} className="text-cyan-300" /> Add queued work</h3>
            <input value={taskTitle} onChange={event => setTaskTitle(event.target.value)} required minLength={3} maxLength={140} placeholder="Task title" className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500" />
            <textarea value={taskDescription} onChange={event => setTaskDescription(event.target.value)} required minLength={5} maxLength={1500} rows={3} placeholder="Task description and expected outcome" className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500" />
            <select value={taskRole} onChange={event => setTaskRole(event.target.value)} className="w-full rounded-xl border border-white/10 bg-slate-950 px-3 py-2.5 text-sm text-white">{agents.map(agent => <option key={agent.role} value={agent.role}>{agent.label}</option>)}</select>
            <button disabled={busy || executionBlocked !== false} className="w-full rounded-xl border border-cyan-400/30 px-4 py-2.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-400/10 disabled:opacity-40">Add to queue</button>
          </form>}
          {detail && <section className="space-y-2 rounded-2xl border border-white/10 bg-slate-900/70 p-4">
            <h3 className="font-semibold text-white">Workspace files</h3>
            <p className="text-xs leading-5 text-slate-400">Upload source files into Jerry's private project workspace. Each file is limited to 512 KB.</p>
            {!detail.checkpointStorageAvailable && <p className="text-xs text-amber-200">Private storage credentials are not configured on the backend. Uploads and checkpoints remain disabled.</p>}
            <input type="file" onChange={event => { void uploadWorkspaceFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} disabled={busy || executionBlocked !== false || !detail.checkpointStorageAvailable} className="block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-950 disabled:opacity-40" />
            <div className="space-y-1 border-t border-white/5 pt-2">
              {detail.workspaceObjects.map(file => <div key={file.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate text-slate-200">{file.relativePath}</span>
                <span className="flex shrink-0 items-center gap-2 text-slate-500">{Math.round(file.byteSize / 1024)} KB
                  <button type="button" onClick={() => void downloadWorkspaceFile(file)} disabled={busy} className="rounded border border-white/10 px-2 py-1 text-cyan-200 disabled:opacity-40">Download</button>
                </span>
              </div>)}
              {detail.workspaceObjects.length === 0 && <p className="text-xs text-slate-500">No workspace files uploaded yet.</p>}
            </div>
          </section>}
        </div>
      </div>

      <section className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4"><h3 className="mb-3 flex items-center gap-2 font-semibold text-white"><Bot size={16} className="text-cyan-300" /> Specialist connection status</h3><div className="grid gap-2 sm:grid-cols-2">{agents.map(agent => <div key={agent.role} className="rounded-xl border border-white/10 bg-slate-950/60 p-3"><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium text-slate-200">{agent.label}</span><span className={'h-2 w-2 rounded-full ' + (agent.connected ? 'bg-emerald-400' : 'bg-slate-600')} /></div><p className="mt-1 text-[11px] leading-4 text-slate-400">{agent.capability}</p><p className="mt-2 text-[10px] uppercase tracking-wider text-slate-500">{agent.connected ? 'Connected' : 'Role only · not connected'}</p></div>)}</div></div>
        <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-4"><h3 className="mb-3 font-semibold text-white">Checkpoints and audit trail</h3>{detail?.checkpoints.length ? <div className="mb-4 space-y-2">{detail.checkpoints.slice(0, 5).map(checkpoint => <div key={checkpoint.id} className="rounded-lg border border-white/10 p-2.5"><p className="text-sm text-slate-200">{checkpoint.label}</p><p className="mt-1 text-[11px] text-slate-500">{dateText(checkpoint.createdAt)}{checkpoint.gitHead ? ' · ' + checkpoint.gitHead.slice(0, 8) : ''}</p></div>)}</div> : <p className="mb-4 text-xs text-slate-500">No checkpoints recorded yet.</p>}{detail?.audit.slice(0, 8).map(entry => <div key={entry.id} className="flex gap-3 border-t border-white/5 py-2"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" /><div className="min-w-0"><p className="break-words text-xs text-slate-300">{entry.event.replaceAll('.', ' ')}</p><p className="text-[10px] text-slate-500">{dateText(entry.createdAt)}</p></div></div>)}{!detail && <p className="text-xs text-slate-500">Select a project to inspect its evidence history.</p>}</div>
      </section>
      <p className="text-center text-[11px] leading-5 text-slate-500">Planning and tracking only. No connected worker is currently authorized to execute tasks. Production deployment, external publication, physical actuation and financial commitments remain separately approval-gated.</p>
    </div>
  );
}
