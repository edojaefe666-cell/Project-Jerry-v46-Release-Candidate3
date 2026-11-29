export type GoalPlanCategory = 'Revenue' | 'Product' | 'Automation' | 'Investment';
export interface ValidatedGoalPlanStep {
  title: string; tools: string[]; resources: string[]; instructions: string;
  dependencies: string[]; deadline: string; completionCheck: string;
}
export interface ValidatedGoalPlan {
  title: string; strategy: string; category: GoalPlanCategory;
  requiredSkills: string; technologyStack: string; marketDemandSummary: string;
  profitabilityPotential: string;
  phases: Array<{ title: string; milestones: Array<{ title: string; targetDate: string;
    tasks: Array<{ title: string; subtasks: Array<{ title: string; actionSteps: ValidatedGoalPlanStep[] }> }> }> }>;
}

const record = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Goal plan ${label} must be an object.`);
  return value as Record<string, unknown>;
};
const text = (value: unknown, label: string, min: number, max: number): string => {
  if (typeof value !== 'string') throw new Error(`Goal plan ${label} must be text.`);
  const result = value.trim();
  if (result.length < min || result.length > max) throw new Error(`Goal plan ${label} must contain ${min}–${max} characters.`);
  return result;
};
const list = (value: unknown, label: string, min: number, max: number): unknown[] => {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new Error(`Goal plan ${label} must contain ${min}–${max} items.`);
  return value;
};
const dateOnly = (value: unknown, label: string): string => {
  const result = text(value, label, 10, 10);
  const parsed = Date.parse(`${result}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(result) || !Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== result) {
    throw new Error(`Goal plan ${label} must be a real YYYY-MM-DD date.`);
  }
  return result;
};

/**
 * Validates model output before it can become an owner-visible eight-level goal.
 * Rejects truncated or oversized trees instead of silently manufacturing empty
 * milestones, tasks, subtasks, action steps or completion criteria.
 */
export function validateGeneratedGoalPlan(value: unknown): ValidatedGoalPlan {
  const root = record(value, 'root');
  const title = text(root.title, 'title', 4, 160);
  const strategy = text(root.strategy, 'strategy', 10, 4_000);
  const categories: GoalPlanCategory[] = ['Revenue', 'Product', 'Automation', 'Investment'];
  if (!categories.includes(root.category as GoalPlanCategory)) throw new Error('Goal plan category is invalid.');
  const phasesInput = list(root.phases, 'phases', 2, 8);
  let totalMilestones = 0, totalTasks = 0, totalSubtasks = 0, totalSteps = 0;
  const enforceTreeLimits = () => {
    if (totalMilestones > 80 || totalTasks > 400 || totalSubtasks > 800 || totalSteps > 1_600) {
      throw new Error('Goal plan exceeds the maximum supported planning size.');
    }
  };
  const phases = phasesInput.map((phaseValue, phaseIndex) => {
    const phase = record(phaseValue, `phase ${phaseIndex + 1}`);
    const milestonesInput = list(phase.milestones, `phase ${phaseIndex + 1} milestones`, 1, 20);
    totalMilestones += milestonesInput.length;
    enforceTreeLimits();
    const milestones = milestonesInput.map((milestoneValue, milestoneIndex) => {
      const milestone = record(milestoneValue, `milestone ${milestoneIndex + 1}`);
      const tasksInput = list(milestone.tasks, 'tasks', 1, 20);
      totalTasks += tasksInput.length;
      enforceTreeLimits();
      const tasks = tasksInput.map((taskValue, taskIndex) => {
        const task = record(taskValue, `task ${taskIndex + 1}`);
        const subtasksInput = list(task.subtasks, 'subtasks', 1, 20);
        totalSubtasks += subtasksInput.length;
        enforceTreeLimits();
        const subtasks = subtasksInput.map((subtaskValue, subtaskIndex) => {
          const subtask = record(subtaskValue, `subtask ${subtaskIndex + 1}`);
          const stepsInput = list(subtask.actionSteps, 'action steps', 1, 20);
          totalSteps += stepsInput.length;
          enforceTreeLimits();
          const actionSteps = stepsInput.map((stepValue, stepIndex) => {
            const step = record(stepValue, `action step ${stepIndex + 1}`);
            const tools = list(step.tools ?? [], 'tools', 0, 20).map((item, index) => text(item, `tool ${index + 1}`, 1, 160));
            const resources = list(step.resources ?? [], 'resources', 0, 20).map((item, index) => text(item, `resource ${index + 1}`, 1, 300));
            const dependencies = list(step.dependencies ?? [], 'dependencies', 0, 30).map((item, index) => text(item, `dependency ${index + 1}`, 1, 240));
            return {
              title: text(step.title, `action step ${stepIndex + 1} title`, 3, 180),
              tools, resources,
              instructions: text(step.instructions, 'action instructions', 10, 4_000),
              dependencies,
              deadline: dateOnly(step.deadline, 'action deadline'),
              completionCheck: text(step.completionCheck, 'completion check', 5, 1_000),
            };
          });
          return { title: text(subtask.title, 'subtask title', 3, 180), actionSteps };
        });
        return { title: text(task.title, 'task title', 3, 180), subtasks };
      });
      const targetDate = milestone.targetDate === undefined
        ? new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10)
        : dateOnly(milestone.targetDate, 'milestone target date');
      return { title: text(milestone.title, 'milestone title', 3, 180), targetDate, tasks };
    });
    return { title: text(phase.title, 'phase title', 3, 180), milestones };
  });
  const optional = (key: string, max: number, fallback: string) => root[key] === undefined
    ? fallback : text(root[key], key, 1, max);
  return {
    title, strategy, category: root.category as GoalPlanCategory,
    requiredSkills: optional('requiredSkills', 2_000, 'To be confirmed during planning'),
    technologyStack: optional('technologyStack', 2_000, 'To be selected after technical validation'),
    marketDemandSummary: optional('marketDemandSummary', 3_000, 'Not independently researched; validate demand before committing resources.'),
    profitabilityPotential: optional('profitabilityPotential', 3_000, 'No revenue forecast supplied; validate with customer evidence.'),
    phases,
  };
}
