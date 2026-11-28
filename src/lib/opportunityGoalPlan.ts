import type { Goal, OpportunityProjectProposal } from './types';

/** Convert an accepted proposal into a proposed eight-level plan; never authorize execution. */
export function buildOpportunityGoal(
  proposal: OpportunityProjectProposal,
  existingGoals: Goal[],
  goalId: string,
  createdAt: string,
): Goal {
  if (!proposal || proposal.status !== 'accepted') {
    throw new Error('Only an accepted owner proposal can become a goal draft.');
  }
  if (!Array.isArray(existingGoals) || !goalId.trim() ||
      !Number.isFinite(Date.parse(createdAt))) {
    throw new Error('Opportunity goal request is invalid.');
  }
  if (proposal.goalId || existingGoals.some((goal) => goal.id === goalId)) {
    throw new Error('A goal already exists for this accepted proposal.');
  }
  const plans = proposal.validationPlan.slice(0, 12);
  if (plans.length === 0) throw new Error('The proposal has no validation plan.');
  const phases = [
    {
      title: 'Evidence and legal due diligence',
      items: plans.slice(0, Math.max(1, Math.ceil(plans.length / 3))),
    },
    {
      title: 'Customer demand and commercial validation',
      items: plans.slice(Math.max(1, Math.ceil(plans.length / 3)), Math.max(2, Math.ceil(2 * plans.length / 3))),
    },
    {
      title: 'Decision-ready business case',
      items: plans.slice(Math.max(2, Math.ceil(2 * plans.length / 3))),
    },
  ].filter((phase) => phase.items.length > 0);
  const makeId = (prefix: string, index: number) => `${goalId}-${prefix}-${index + 1}`;
  const projectPhases = phases.map((phase, phaseIndex) => ({
    id: makeId('phase', phaseIndex),
    title: phase.title,
    milestones: [{
      id: makeId('milestone', phaseIndex),
      title: `Complete: ${phase.title}`,
      targetDate: '',
      tasks: phase.items.map((item, itemIndex) => ({
        id: makeId(`task-${phaseIndex}`, itemIndex),
        title: item,
        subtasks: [{
          id: makeId(`subtask-${phaseIndex}-${itemIndex}`, 0),
          title: 'Prepare evidence and record findings for owner review',
          actionSteps: [{
            id: makeId(`action-${phaseIndex}-${itemIndex}`, 0),
            title: 'Research using public information; document source, date, uncertainty and conclusion',
            execution: {
              tools: ['Jerry research and evidence workspace'],
              resources: ['Public information only; no paid tools or external commitments authorized'],
              instructions: 'Gather and compare public evidence. Do not contact customers, create accounts, publish content, purchase services, or commit funds. Record uncertainty and escalate material decisions to the owner.',
              dependencies: [],
              deadline: '',
              completionCheck: 'Evidence, source URL, retrieval date, assumptions and unresolved questions are recorded for owner review.',
              completed: false,
            },
          }],
        }],
      })),
    }],
  }));
  return {
    id: goalId,
    title: proposal.title,
    strategy: proposal.strategy,
    category: 'Revenue',
    status: 'proposed',
    origin: 'jerry_recommended',
    sourceProposalId: proposal.id,
    evaluation: {
      availableCapitalUsd: 0,
      requiredSkills: 'To be assessed during validation; no staffing or paid service is authorized.',
      weeklyHoursRequired: 0,
      technologyStack: 'To be selected after requirements and free options are evaluated.',
      marketDemandSummary: 'Unverified; validate using the attached research plan.',
      profitabilityPotential: 'Unknown. No revenue or profit forecast is verified by this planning record.',
    },
    phases: projectPhases,
    createdAt,
  };
}

export function linkOpportunityGoal(
  proposals: OpportunityProjectProposal[],
  proposalId: string,
  goalId: string,
): OpportunityProjectProposal[] {
  const index = proposals.findIndex((proposal) => proposal.id === proposalId);
  if (index < 0) throw new Error('Opportunity project proposal was not found.');
  const proposal = proposals[index];
  if (proposal.status !== 'accepted') {
    throw new Error('The proposal must be accepted by the owner before goal creation.');
  }
  if (proposal.goalId && proposal.goalId !== goalId) {
    throw new Error('A different goal is already linked to this proposal.');
  }
  return proposals.map((item, itemIndex) => itemIndex === index
    ? { ...item, goalId }
    : item);
}
