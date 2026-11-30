import type { ValidatedGoalPlan } from './goalPlanValidation';
import type { ExecutionGoal, GoalTask, GoalTaskKind } from './goalExecutionControlPlane';

export interface GoalPlanBridgeOptions {
  idFactory?: () => string;
  now?: () => string;
}

const HIGH_IMPACT: Array<{ kind: GoalTaskKind; pattern: RegExp }> = [
  { kind: 'financial', pattern: /\b(pay|purchase|buy|sell|spend|invest|trade|transfer|withdraw|deposit|borrow|loan|subscribe|payment|invoice|fund|capital commitment|budget|fee|paid advertising|send (?:money|funds|crypto|payment)|cash out|cash in|place (?:an? )?order|exchange currency|convert currency|wire transfer|remit(?:tance)?)\b/i },
  { kind: 'deployment', pattern: /\b(deploy|publish|production|release to users|go live|submit to app store|roll out|launch release)\b/i },
  { kind: 'external_action', pattern: /\b(contact|email|message|send|call|submit form|create account|change account|sign contract|outreach|post|upload|share|invite|notify|delete|remove|revoke|cancel|terminate|register|book|schedule)\b/i },
];

function classifyTask(value: string): { kind: GoalTaskKind; requiresApproval: boolean } {
  for (const item of HIGH_IMPACT) {
    if (item.pattern.test(value)) return { kind: item.kind, requiresApproval: true };
  }
  if (/\b(code|implement|build|develop|integrate|program|software|app|api|database|test suite)\b/i.test(value)) {
    return { kind: 'engineering', requiresApproval: false };
  }
  if (/\b(research|investigate|compare|validate demand|interview|benchmark|market analysis)\b/i.test(value)) {
    return { kind: 'research', requiresApproval: false };
  }
  if (/\b(write|draft|design content|article|copywriting|documentation|landing page)\b/i.test(value)) {
    return { kind: 'content', requiresApproval: false };
  }
  if (/\b(plan|strategy|prioritize|roadmap|milestone|scope|requirements)\b/i.test(value)) {
    return { kind: 'planning', requiresApproval: false };
  }
  // Unknown operations are not assumed safe; review is required before execution.
  return { kind: 'operations', requiresApproval: true };
}

function approvalReasonFor(kind: GoalTaskKind): string {
  if (kind === 'financial') {
    return 'Financial approval must be separately authenticated and scoped to the exact amount and currency, recipient or destination, purpose, funding source, fees, timing and risks. No financial action is authorized by this draft.';
  }
  if (kind === 'deployment') {
    return 'Deployment approval must identify the exact version, production destination, scope, expected impact, rollback plan and verification evidence. No deployment is authorized by this draft.';
  }
  if (kind === 'operations') return 'This task is not classified as a known low-risk autonomous activity. The owner must review its exact scope, inputs, outputs, affected systems and recovery path before execution.';
  return 'External-action approval must identify the exact recipient or account, channel, action and final content or payload. No external communication or account change is authorized by this draft.';
}

function assertAcyclic(tasks: GoalTask[]): void {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) throw new Error('Execution draft dependencies must not contain cycles.');
    if (visited.has(id)) return;
    visiting.add(id);
    const task = byId.get(id);
    if (!task) throw new Error('Execution draft dependency references an unknown task.');
    for (const dependency of task.dependsOn) visit(dependency);
    visiting.delete(id);
    visited.add(id);
  };
  for (const task of tasks) visit(task.id);
}

/**
 * Converts a validated Brain plan into a reviewable execution draft.
 * It does not authorize the goal, dispatch tasks, spend funds, or call external systems.
 * High-impact steps remain required plan items but cannot start without separate owner approval.
 */
export function createExecutionDraftFromGoalPlan(
  plan: ValidatedGoalPlan,
  options: GoalPlanBridgeOptions = {},
): ExecutionGoal {
  const rawIdFactory = options.idFactory ?? (() => globalThis.crypto.randomUUID());
  const issuedIds = new Set<string>();
  const idFactory = (): string => {
    const value = rawIdFactory();
    if (typeof value !== 'string' || !value.trim() || value.length > 128 || issuedIds.has(value)) {
      throw new Error('Execution draft identifiers must be unique non-empty strings.');
    }
    issuedIds.add(value);
    return value;
  };
  const now = options.now ?? (() => new Date().toISOString());
  const createdAt = now();
  const goalId = idFactory();
  const rows: Array<{ title: string; description: string; deadline: string; completionCheck: string; dependencies: string[]; kind: GoalTaskKind; requiresApproval: boolean; optional: boolean }> = [];

  for (const phase of plan.phases) {
    for (const milestone of phase.milestones) {
      for (const task of milestone.tasks) {
        for (const subtask of task.subtasks) {
          for (const step of subtask.actionSteps) {
            const context = [phase.title, milestone.title, task.title, subtask.title].join(' → ');
            const actionText = [step.title, step.instructions, ...step.tools, ...step.resources].join(' ');
            // Classify the action itself. Parent labels such as "Research" must
            // never downgrade an unknown command into an autonomous safe category.
            const classification = classifyTask(actionText);
            const contextualRisk = HIGH_IMPACT.find((item) => item.pattern.test(context));
            if (contextualRisk) {
              classification.kind = contextualRisk.kind;
              classification.requiresApproval = true;
            }
            rows.push({
              title: step.title,
              description: [
                `Plan path: ${context}`,
                `Instructions: ${step.instructions}`,
                `Tools: ${step.tools.join(', ') || 'None specified'}`,
                `Resources: ${step.resources.join(', ') || 'None specified'}`,
                `Deadline: ${step.deadline}`,
                `Completion check: ${step.completionCheck}`,
              ].join('\n'),
              deadline: step.deadline,
              completionCheck: step.completionCheck,
              dependencies: step.dependencies,
              kind: classification.kind,
              requiresApproval: classification.requiresApproval,
              optional: false,
            });
          }
        }
      }
    }
  }

  if (rows.length < 2 || rows.length > 1_600) throw new Error('Execution draft must contain 2–1,600 action steps.');
  const titleCounts = new Map<string, number>();
  for (const row of rows) titleCounts.set(row.title, (titleCounts.get(row.title) ?? 0) + 1);
  const taskIds = new Map<string, string>();
  rows.forEach((row) => {
    if (titleCounts.get(row.title) !== 1) throw new Error(`Action-step titles must be unique to resolve dependencies safely: ${row.title}`);
    taskIds.set(row.title, idFactory());
  });

  const tasks: GoalTask[] = rows.map((row) => {
    const missing = row.dependencies.filter((dependency) => !taskIds.has(dependency));
    if (missing.length) throw new Error(`Execution draft dependency does not match an action-step title: ${missing[0]}`);
    if (new Set(row.dependencies).size !== row.dependencies.length) {
      throw new Error(`Execution draft contains duplicate dependencies for: ${row.title}`);
    }
    if (row.dependencies.includes(row.title)) throw new Error(`Execution draft task cannot depend on itself: ${row.title}`);
    return {
      id: taskIds.get(row.title)!,
      title: row.title,
      description: row.description,
      kind: row.kind,
      status: row.requiresApproval ? 'awaiting_approval' : 'queued',
      dependsOn: row.dependencies.map((dependency) => taskIds.get(dependency)!),
      requiresApproval: row.requiresApproval,
      optional: row.optional,
      approvalReason: row.requiresApproval ? approvalReasonFor(row.kind) : undefined,
      attempts: 0,
      updatedAt: createdAt,
    };
  });
  assertAcyclic(tasks);

  return {
    id: goalId,
    title: plan.title,
    description: `Validated ${plan.category} plan. Strategy: ${plan.strategy}`,
    projectType: 'general',
    targetOutcome: plan.profitabilityPotential,
    status: 'proposed',
    tasks,
    createdAt,
    updatedAt: createdAt,
    version: 1,
  };
}
