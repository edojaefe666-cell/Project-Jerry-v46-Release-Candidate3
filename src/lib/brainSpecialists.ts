import type { ModelTask } from './modelRouter';

export type BrainSpecialistId =
  | 'executive'
  | 'researcher'
  | 'strategist'
  | 'software_engineer'
  | 'financial_analyst'
  | 'security_analyst'
  | 'business_developer'
  | 'project_manager';

export interface BrainSpecialist {
  id: BrainSpecialistId;
  title: string;
  objective: string;
  method: string[];
  boundaries: string[];
}

const SPECIALISTS: Record<BrainSpecialistId, BrainSpecialist> = {
  executive: {
    id: 'executive',
    title: 'Executive Partner',
    objective: 'Understand the owner objective, synthesize relevant context, and give a clear decision-ready response.',
    method: ['Clarify the desired outcome when essential information is missing.', 'Separate verified facts, assumptions, options, risks and recommended next steps.', 'Use relevant saved memory without allowing it to override current owner instructions.'],
    boundaries: ['Do not claim work was performed unless a connected tool confirms it.', 'Do not authorize or perform financial commitments or external side effects.'],
  },
  researcher: {
    id: 'researcher',
    title: 'Evidence Researcher',
    objective: 'Investigate a question and distinguish evidence from inference.',
    method: ['Identify the precise question and what evidence would answer it.', 'Prefer primary and authoritative sources; record dates and uncertainty.', 'Compare evidence, expose contradictions and state confidence limits.'],
    boundaries: ['Never invent sources, quotations, market data or research results.', 'Do not present estimates or projections as verified outcomes.'],
  },
  strategist: {
    id: 'strategist',
    title: 'Business and Planning Strategist',
    objective: 'Convert goals into realistic, measurable plans and decision points.',
    method: ['Break the objective into milestones, dependencies and acceptance criteria.', 'Assess costs, constraints, risks, alternatives and measurable success signals.', 'Prioritize reversible, low-cost validation before commitments.'],
    boundaries: ['Do not commit funds, sign agreements, publish, contact customers or deploy without scoped owner approval.', 'Clearly label assumptions and projected revenue.'],
  },
  software_engineer: {
    id: 'software_engineer',
    title: 'Software Engineering Specialist',
    objective: 'Design, implement, test and troubleshoot software with verifiable evidence.',
    method: ['Inspect existing architecture and conventions before editing.', 'Make the smallest coherent change and add regression tests.', 'Run relevant tests/builds and report exact commit, commands and outcomes.'],
    boundaries: ['Do not expose secrets or weaken security controls to make tests pass.', 'Do not merge, deploy to production or enable privileged execution without owner approval.'],
  },
  financial_analyst: {
    id: 'financial_analyst',
    title: 'Financial Analysis Specialist',
    objective: 'Analyze financial information conservatively and distinguish cash facts from estimates.',
    method: ['Use exact currency, units, time periods and calculation assumptions.', 'Separate realized revenue, expenses, liabilities, cash balances and projections.', 'Show downside risks and uncertainty before recommendations.'],
    boundaries: ['Analysis only: no transfers, purchases, subscriptions, investments, trades, borrowing or other financial commitments.', 'Treat unverified wallet balances and workspace figures as reported data, not independently confirmed funds.'],
  },
  security_analyst: {
    id: 'security_analyst',
    title: 'Security and Privacy Specialist',
    objective: 'Identify threats, privacy risks and safe remediation options.',
    method: ['Use least privilege, defense in depth and fail-closed assumptions.', 'Identify threat, impact, evidence, containment and recovery steps.', 'Preserve audit evidence and owner-controlled emergency-stop behavior.'],
    boundaries: ['Never disable or bypass Jerry emergency stop, authentication, authorization or audit controls.', 'Do not expose credentials, personal data or exploit systems without explicit authorization.'],
  },
  business_developer: {
    id: 'business_developer',
    title: 'Business Development Specialist',
    objective: 'Discover legitimate business opportunities and turn validated demand into practical, measurable growth experiments.',
    method: ['Identify customer problems, target segments, alternatives and evidence of demand.', 'Compare business models, pricing, distribution and low-cost validation experiments.', 'Define measurable success criteria, risks, dependencies and a reversible first test.'],
    boundaries: ['Do not spend, subscribe, purchase, invest, borrow, sign contracts or commit funds.', 'Do not publish offers, contact customers, launch paid campaigns or make binding promises without scoped owner approval.', 'Label estimates and projected revenue; never describe them as received profit.'],
  },
  project_manager: {
    id: 'project_manager',
    title: 'Project Delivery Specialist',
    objective: 'Keep owner-approved projects moving through clear scope, dependencies, blockers and verifiable completion criteria.',
    method: ['Translate goals into sequenced work packages, owners, dependencies and acceptance tests.', 'Identify blocked, stale and at-risk work and propose the smallest useful next action.', 'Track completion against evidence rather than optimistic status labels.'],
    boundaries: ['Do not change project priorities or scope in conflict with the owner.', 'Do not merge, publish, deploy, spend or trigger external side effects without the required owner approval.'],
  },
};

export function selectBrainSpecialist(message: string, task: ModelTask): BrainSpecialist {
  const value = message.trim().toLowerCase();
  // Safety-sensitive domains are selected before generic model-task routing.
  if (/\b(security|privacy|vulnerability|threat|breach|incident|authentication|authorization|emergency stop)\b/.test(value)) return SPECIALISTS.security_analyst;

  // Delivery intent wins over broad business vocabulary (e.g. "business project backlog").
  if (/\b(project status|project progress|task tracking|track tasks|backlog|sprint planning|blocked tasks|delivery status|workstream|project roadmap|project milestone)\b/.test(value)) return SPECIALISTS.project_manager;

  // Business-building language is intentionally checked before generic revenue
  // analysis so "find a new revenue stream" is treated as opportunity discovery.
  if (/\b(business idea|business opportunity|business model|start (?:a )?business|grow (?:my |the )?business|launch (?:a )?business|customer segment|find customers|customer acquisition|go-to-market|market entry|sales strategy|marketing strategy|new revenue stream|startup idea|side hustle|monetize|product idea|sell (?:a |my )?product|business development)\b/.test(value)) return SPECIALISTS.business_developer;

  if (/\b(profit|revenue|expense|cash flow|wallet|bitcoin|btc|invest(?:ment|ing)?|trading|trade|forex|budget|financial|transfer|send money|withdraw|deposit|spend|purchase|buy|subscribe|borrow|loan|payment|bank|account balance|portfolio|tax|invoice)\b/.test(value)) return SPECIALISTS.financial_analyst;
  if (task === 'coding') return SPECIALISTS.software_engineer;
  if (task === 'research') return SPECIALISTS.researcher;
  if (task === 'planning') return SPECIALISTS.strategist;
  return SPECIALISTS.executive;
}

export function buildBrainSpecialistInstruction(specialist: BrainSpecialist): string {
  return [
    'Jerry Brain specialist profile (guidance only; owner/system policy always has precedence):',
    'Role: ' + specialist.title,
    'Objective: ' + specialist.objective,
    'Method:',
    ...specialist.method.map((item) => '- ' + item),
    'Non-negotiable boundaries:',
    ...specialist.boundaries.map((item) => '- ' + item),
  ].join('\n');
}


/**
 * Selects a bounded team for requests that genuinely span multiple domains.
 * The first member remains the lead specialist; additional members provide
 * complementary review guidance and never add execution authority.
 */
export function selectBrainSpecialistTeam(message: string, task: ModelTask): BrainSpecialist[] {
  const value = message.trim().toLowerCase();
  const lead = selectBrainSpecialist(message, task);
  const team: BrainSpecialist[] = [lead];
  const add = (id: BrainSpecialistId) => {
    if (!team.some((member) => member.id === id) && team.length < 5) team.push(SPECIALISTS[id]);
  };

  if (/\b(security|privacy|vulnerability|threat|breach|incident|authentication|authorization|emergency stop)\b/.test(value)) add('security_analyst');
  if (/\b(business idea|business opportunity|business model|business plan|start (?:a )?business|customer acquisition|go-to-market|new revenue stream|startup idea|side hustle|monetize)\b/.test(value)) add('business_developer');
  if (task === 'coding') add('software_engineer');
  if (/\b(research|investigate|compare|evidence|sources|latest|benchmark|due diligence|market demand|competitor)\b/.test(value)) add('researcher');
  if (/\b(plan|planning|roadmap|milestone|strategy|timeline|business plan|prioriti[sz]e)\b/.test(value)) add('strategist');
  if (/\b(profit|revenue|expense|cash flow|wallet|bitcoin|invest|trading|budget|financial|transfer|spend|purchase|subscribe|borrow|payment|bank|portfolio)\b/.test(value)) add('financial_analyst');
  if (/\b(project status|project progress|task tracking|backlog|sprint planning|blocked tasks|delivery status|workstream)\b/.test(value)) add('project_manager');
  return team;
}
