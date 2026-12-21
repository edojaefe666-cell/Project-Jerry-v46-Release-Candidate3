import { useMemo } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Circle, Clock3, ShieldCheck } from 'lucide-react';
import type { AutonomousTask, Goal } from '../lib/types';
import { deriveTaskProgress, OPERATING_STAGES, summarizeTaskProgress } from '../lib/operatingBrainProgress';

interface JerryOperatingBrainProps {
  tasks: AutonomousTask[];
  goals: Goal[];
}

const statusLabel = {
  foundation: 'Foundation present',
  partial: 'In progress',
  planned: 'Not built',
} as const;

export function JerryOperatingBrain({ tasks, goals }: JerryOperatingBrainProps) {
  const progress = useMemo(() => deriveTaskProgress(tasks, goals), [tasks, goals]);
  const summary = useMemo(() => summarizeTaskProgress(tasks), [tasks]);
  const foundationCount = OPERATING_STAGES.filter(stage => stage.status === 'foundation').length;

  return (
    <section className="space-y-6" aria-labelledby="operating-brain-title">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-blue-50 p-3 text-blue-700"><Activity className="h-6 w-6" /></div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-blue-700">Jerry autonomous operating system</p>
            <h1 id="operating-brain-title" className="text-xl font-bold text-slate-950">Operating Brain</h1>
            <p className="mt-1 text-sm text-slate-600">A live view of implementation foundations and owner-task progress. A checkbox means evidence-backed completion, not an estimate.</p>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            ['Tasks', summary.total],
            ['Verified', summary.verified],
            ['Active', summary.active],
            ['Awaiting approval', summary.awaitingApproval],
            ['Needs recovery', summary.blocked],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{value}</p>
            </div>
          ))}
        </div>
      </header>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-950">Autonomous capability roadmap</h2>
            <p className="mt-1 text-sm text-slate-600">{foundationCount} of {OPERATING_STAGES.length} stages have an implemented foundation. Partial foundations are deliberately not checked.</p>
          </div>
          <ShieldCheck className="h-5 w-5 shrink-0 text-slate-500" />
        </div>
        <ol className="mt-4 space-y-3">
          {OPERATING_STAGES.map((stage, index) => {
            const checked = stage.status === 'foundation';
            return (
              <li key={stage.id} className="flex gap-3 rounded-xl border border-slate-100 p-3">
                <div className="pt-0.5" aria-label={checked ? 'Foundation present' : 'Not fully implemented'}>
                  <input type="checkbox" checked={checked} readOnly tabIndex={-1} className="h-4 w-4 rounded border-slate-300 accent-blue-700" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-slate-400">{String(index + 1).padStart(2, '0')}</span>
                    <h3 className="text-sm font-semibold text-slate-900">{stage.title}</h3>
                    <span className={stage.status === 'foundation' ? 'rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700' : stage.status === 'partial' ? 'rounded-full bg-amber-50 px-2 py-0.5 text-xs text-amber-800' : 'rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600'}>{statusLabel[stage.status]}</span>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{stage.description}</p>
                  <p className="mt-1 text-xs text-slate-500">{stage.evidence}</p>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-950">Owner objectives and execution checklist</h2>
        <p className="mt-1 text-sm text-slate-600">These rows come from Jerry's authenticated workspace. A task is checked only when its status is completed and it contains a deliverable record.</p>
        {progress.length === 0 ? (
          <div className="mt-4 rounded-xl bg-slate-50 p-5 text-sm text-slate-600">No owner tasks are recorded yet. Add an authorized objective in Tasks & Recovery to track it here.</div>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {progress.map(task => (
              <li key={task.id} className="flex items-start gap-3 py-3">
                <input type="checkbox" checked={task.checked} readOnly tabIndex={-1} aria-label={task.checked ? 'Verified task completion' : 'Task not verified complete'} className="mt-1 h-4 w-4 rounded border-slate-300 accent-emerald-600" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-slate-900">{task.title}</p>
                  <p className="mt-1 text-xs text-slate-500">{task.goalTitle} · {task.status.replace('_', ' ')}</p>
                  {task.evidence && <p className="mt-2 break-words rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">Evidence: {task.evidence}</p>}
                </div>
                {(task.status === 'interrupted' || task.status === 'rejected') ? <AlertTriangle className="mt-0.5 h-4 w-4 text-amber-600" /> : task.checked ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" /> : task.status === 'running' ? <Clock3 className="mt-0.5 h-4 w-4 text-blue-600" /> : <Circle className="mt-0.5 h-4 w-4 text-slate-300" />}
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
