import { useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Circle, Clock3, ShieldCheck } from 'lucide-react';
import type { AutonomousTask, Goal } from '../lib/types';
import { deriveGoalProgress, deriveTaskProgress, OPERATING_STAGES, summarizeTaskProgress } from '../lib/operatingBrainProgress';
import { searchWorkforceCapabilities, WORKFORCE_CAPABILITIES, WORKFORCE_DOMAINS } from '../lib/agentWorkforceRegistry';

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
  const [capabilitySearch, setCapabilitySearch] = useState('');
  const progress = useMemo(() => deriveTaskProgress(tasks, goals), [tasks, goals]);
  const goalProgress = useMemo(() => deriveGoalProgress(goals, tasks), [goals, tasks]);
  const capabilities = useMemo(() => searchWorkforceCapabilities(capabilitySearch), [capabilitySearch]);
  const capabilitiesByDomain = useMemo(() => WORKFORCE_DOMAINS.map(domain => ({
    ...domain,
    capabilities: capabilities.filter(capability => capability.domainId === domain.id),
  })).filter(domain => domain.capabilities.length > 0), [capabilities]);
  const verifiedCapabilityCount = WORKFORCE_CAPABILITIES.filter(capability => capability.status === 'implemented_verified').length;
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
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-950">Complete workforce capability register</h2>
            <p className="mt-1 text-sm text-slate-600">
              All {WORKFORCE_CAPABILITIES.length} registered capabilities across {WORKFORCE_DOMAINS.length} domains. A capability is checked only after its adapter and verification evidence are registered as implemented and verified.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{verifiedCapabilityCount} verified</span>
        </div>
        <label htmlFor="operating-brain-capability-search" className="mt-4 block text-xs font-medium text-slate-600">Find a capability</label>
        <input
          id="operating-brain-capability-search"
          type="search"
          value={capabilitySearch}
          onChange={event => setCapabilitySearch(event.target.value)}
          placeholder="Search capabilities or domains"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
        />
        <div className="mt-4 space-y-5">
          {capabilitiesByDomain.map(domain => (
            <div key={domain.id}>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">{domain.name}</h3>
                <span className="text-xs text-slate-500">{domain.capabilities.length} capabilities</span>
              </div>
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
                {domain.capabilities.map(capability => {
                  const checked = capability.status === 'implemented_verified';
                  const statusText = capability.status === 'implemented_verified' ? 'Verified' :
                    capability.status === 'implemented_pending_verification' ? 'Needs verification' :
                    capability.status === 'in_progress' ? 'In progress' :
                    capability.status === 'unavailable' ? 'Unavailable' :
                    capability.status === 'approval_required' ? 'Approval required' : 'Planned';
                  return (
                    <li key={capability.id} className="flex items-center gap-3 px-3 py-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        readOnly
                        tabIndex={-1}
                        aria-label={checked ? `${capability.name}: verified` : `${capability.name}: not verified`}
                        className="h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-600"
                      />
                      <span className="min-w-0 flex-1 text-sm text-slate-800">{capability.name}</span>
                      <span className="shrink-0 text-xs text-slate-500">{statusText}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {capabilitiesByDomain.length === 0 && (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">No registered capabilities match this search.</p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-950">Owner objectives and execution checklist</h2>
        <p className="mt-1 text-sm text-slate-600">These rows come from Jerry's authenticated workspace. A task is checked only when its status is completed and it contains a deliverable record.</p>
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-slate-800">Objectives</h3>
          {goalProgress.length === 0 ? (
            <p className="mt-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">No owner objectives are recorded yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-100">
              {goalProgress.map(goal => (
                <li key={goal.id} className="flex items-start gap-3 px-3 py-3">
                  <input
                    type="checkbox"
                    checked={goal.checked}
                    readOnly
                    tabIndex={-1}
                    aria-label={goal.checked ? `${goal.title}: verified complete` : `${goal.title}: not verified complete`}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-emerald-600"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900">{goal.title}</p>
                    <p className="mt-1 text-xs text-slate-500">{goal.status.replace('_', ' ')} · {goal.verifiedTaskCount}/{goal.taskCount} tasks evidence-verified</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-5 border-t border-slate-100 pt-4">
          <h3 className="text-sm font-semibold text-slate-800">Execution tasks</h3>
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
        </div>
      </section>
    </section>
  );
}
