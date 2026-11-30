export type TechnicalDisciplineId =
  | 'interdisciplinary_computing'
  | 'systems_networks_cloud'
  | 'robotics_autonomous_systems'
  | 'software_engineering'
  | 'cybersecurity_information_assurance'
  | 'data_science_big_data'
  | 'artificial_intelligence_machine_learning';

export interface TechnicalDiscipline {
  id: TechnicalDisciplineId;
  name: string;
  foundations: string[];
  capabilities: string[];
  collaboratingDisciplines: string[];
  practicalOutcomes: string[];
}

export const TECHNICAL_DISCIPLINES: readonly TechnicalDiscipline[] = [
  {
    id: 'interdisciplinary_computing',
    name: 'Joint and Interdisciplinary Computing',
    foundations: ['computer science', 'mathematics', 'physics', 'philosophy', 'financial computing'],
    capabilities: ['mathematical and computational modelling', 'formal reasoning', 'physical-system simulation', 'computational finance', 'ethical and philosophical analysis'],
    collaboratingDisciplines: ['systems_networks_cloud', 'robotics_autonomous_systems', 'software_engineering', 'data_science_big_data', 'artificial_intelligence_machine_learning'],
    practicalOutcomes: ['cross-disciplinary problem solving', 'financial technology', 'simulation and optimization', 'evidence-based technical decisions'],
  },
  {
    id: 'systems_networks_cloud',
    name: 'Computer Systems, Networks and Cloud Computing',
    foundations: ['operating systems', 'distributed computing', 'computer architecture', 'computer networks', 'cloud infrastructure'],
    capabilities: ['systems design', 'network protocols and diagnostics', 'distributed services', 'scalable cloud architecture', 'reliability and performance engineering'],
    collaboratingDisciplines: ['software_engineering', 'cybersecurity_information_assurance', 'data_science_big_data', 'artificial_intelligence_machine_learning'],
    practicalOutcomes: ['secure cloud platforms', 'resilient distributed applications', 'networked services', 'infrastructure automation'],
  },
  {
    id: 'robotics_autonomous_systems',
    name: 'Robotics and Autonomous Systems',
    foundations: ['computer science', 'sensors', 'control systems', 'mechanics', 'embedded computing'],
    capabilities: ['sensor integration', 'perception and localization', 'motion and control planning', 'embedded software', 'simulation and hardware-in-the-loop testing'],
    collaboratingDisciplines: ['artificial_intelligence_machine_learning', 'software_engineering', 'cybersecurity_information_assurance', 'systems_networks_cloud'],
    practicalOutcomes: ['robotic prototypes', 'autonomous navigation', 'industrial automation', 'safe human-machine interaction'],
  },
  {
    id: 'software_engineering',
    name: 'Software Engineering',
    foundations: ['software architecture', 'application development', 'programming languages', 'testing', 'software lifecycle management'],
    capabilities: ['requirements engineering', 'modular architecture', 'implementation', 'automated and integration testing', 'code review', 'maintenance and release engineering'],
    collaboratingDisciplines: ['systems_networks_cloud', 'cybersecurity_information_assurance', 'data_science_big_data', 'artificial_intelligence_machine_learning'],
    practicalOutcomes: ['maintainable applications', 'reliable APIs', 'tested products', 'managed large-scale software systems'],
  },
  {
    id: 'cybersecurity_information_assurance',
    name: 'Cybersecurity and Information Assurance',
    foundations: ['network defense', 'cryptography', 'secure systems', 'identity and access management', 'ethical security testing'],
    capabilities: ['threat modelling', 'defensive monitoring', 'cryptographic design review', 'vulnerability assessment', 'incident response', 'security assurance'],
    collaboratingDisciplines: ['systems_networks_cloud', 'software_engineering', 'data_science_big_data', 'robotics_autonomous_systems'],
    practicalOutcomes: ['protected digital infrastructure', 'secure applications', 'risk reduction', 'auditable security controls'],
  },
  {
    id: 'data_science_big_data',
    name: 'Data Science and Big Data Analytics',
    foundations: ['statistics', 'probability', 'data mining', 'databases', 'data engineering'],
    capabilities: ['data preparation and quality', 'statistical modelling', 'exploratory analysis', 'large-scale data processing', 'visualization', 'reproducible evaluation'],
    collaboratingDisciplines: ['artificial_intelligence_machine_learning', 'interdisciplinary_computing', 'systems_networks_cloud', 'software_engineering'],
    practicalOutcomes: ['decision-support insights', 'forecasting', 'data products', 'measurable analytics'],
  },
  {
    id: 'artificial_intelligence_machine_learning',
    name: 'Artificial Intelligence and Machine Learning',
    foundations: ['intelligent systems', 'neural networks', 'natural language processing', 'machine learning', 'automated decision-making'],
    capabilities: ['model selection and evaluation', 'training and inference pipelines', 'language and multimodal systems', 'agentic workflow design', 'bias and robustness evaluation'],
    collaboratingDisciplines: ['data_science_big_data', 'software_engineering', 'cybersecurity_information_assurance', 'robotics_autonomous_systems', 'systems_networks_cloud'],
    practicalOutcomes: ['useful AI applications', 'decision-support tools', 'automation with human oversight', 'evaluated intelligent systems'],
  },
] as const;

export interface TechnicalTaskProfile {
  title: string;
  description: string;
  keywords?: string[];
}

export interface TechnicalTaskAssessment {
  primary: TechnicalDisciplineId[];
  supporting: TechnicalDisciplineId[];
  collaborationRequired: boolean;
  rationale: string;
}

const KEYWORDS: Record<TechnicalDisciplineId, string[]> = {
  interdisciplinary_computing: ['mathematics', 'physics', 'philosophy', 'financial computing', 'computational finance', 'optimization', 'simulation'],
  systems_networks_cloud: ['operating system', 'distributed', 'network', 'cloud', 'infrastructure', 'architecture', 'scaling'],
  robotics_autonomous_systems: ['robot', 'robotics', 'sensor', 'control system', 'autonomous', 'mechanics', 'embedded'],
  software_engineering: ['software', 'application', 'api', 'architecture', 'testing', 'code', 'development', 'lifecycle'],
  cybersecurity_information_assurance: ['security', 'cybersecurity', 'cryptography', 'encryption', 'threat', 'vulnerability', 'ethical hacking', 'defense'],
  data_science_big_data: ['data science', 'big data', 'statistics', 'analytics', 'database', 'data mining', 'forecast', 'dataset'],
  artificial_intelligence_machine_learning: ['artificial intelligence', 'machine learning', 'neural network', 'natural language', 'model', 'intelligent system', 'automated decision'],
};

export function assessTechnicalTask(task: TechnicalTaskProfile): TechnicalTaskAssessment {
  const text = [task.title, task.description, ...(task.keywords ?? [])].join(' ').toLowerCase();
  const matches = TECHNICAL_DISCIPLINES
    .map((discipline) => ({
      id: discipline.id,
      score: KEYWORDS[discipline.id].reduce((score, keyword) => score + (text.includes(keyword) ? 1 : 0), 0),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);
  const primary = matches.filter((entry) => entry.score === matches[0]?.score).map((entry) => entry.id);
  const supporting = matches.filter((entry) => entry.score < matches[0]?.score).map((entry) => entry.id);
  return {
    primary,
    supporting,
    collaborationRequired: primary.length + supporting.length > 1,
    rationale: matches.length
      ? 'Suggested disciplines are inferred from task language and must be confirmed against requirements; this is not a claim of expert certification.'
      : 'No specialist discipline could be inferred confidently; ask clarifying questions and research the relevant foundations before proceeding.',
  };
}

export function getTechnicalDiscipline(id: TechnicalDisciplineId): TechnicalDiscipline | undefined {
  return TECHNICAL_DISCIPLINES.find((discipline) => discipline.id === id);
}


export interface IntegratedEngineeringPlan {
  disciplines: TechnicalDisciplineId[];
  workstreams: Array<{
    discipline: TechnicalDisciplineId;
    focus: string[];
    validation: string[];
  }>;
  integrationChecks: string[];
  ownerApprovalBoundaries: string[];
}

/**
 * Builds a cross-disciplinary plan. Explicitly selected disciplines are always
 * retained; inferred disciplines are added as supporting collaborators.
 * This plans work only and never authorizes external execution.
 */
export function createIntegratedEngineeringPlan(
  task: TechnicalTaskProfile,
  selected: TechnicalDisciplineId[] = [],
): IntegratedEngineeringPlan {
  const assessment = assessTechnicalTask(task);
  const requested = [...new Set([...selected, ...assessment.primary, ...assessment.supporting])];
  const valid = requested.filter((id) => getTechnicalDiscipline(id));
  const disciplines = valid.length ? valid : [];
  const workstreams = disciplines.map((id) => {
    const discipline = getTechnicalDiscipline(id)!;
    return {
      discipline: id,
      focus: discipline.capabilities.slice(0, 4),
      validation: discipline.practicalOutcomes.slice(0, 3).map((outcome) => `Verify: ${outcome}`),
    };
  });
  return {
    disciplines,
    workstreams,
    integrationChecks: [
      'Confirm shared requirements, assumptions, interfaces and measurable success criteria across all participating disciplines.',
      'Check mathematical models and physical assumptions against observed data or validated simulation where applicable.',
      'Review architecture, interoperability, reliability, security, privacy and operational constraints together.',
      'Test each workstream independently and then run end-to-end integration and failure-mode tests.',
      'Record evidence, limitations, unresolved questions and residual risks before declaring completion.',
    ],
    ownerApprovalBoundaries: [
      'Planning, research and local tests do not authorize production deployment, external publication, account access or data disclosure.',
      'Physical actuation and autonomous operation require explicit scoped owner approval and an effective emergency stop.',
      'Purchases, payments, investments and other financial commitments require separate explicit scoped owner approval.',
    ],
  };
}

export type KnowledgeEvidenceStatus = 'verified' | 'provisional' | 'unverified';

export interface TechnicalKnowledgeClaim {
  claim: string;
  evidence: string[];
  confidence: number;
  independentlyReproduced: boolean;
}

export interface TechnicalKnowledgeAssessment {
  status: KnowledgeEvidenceStatus;
  confidence: number;
  reasons: string[];
}

/**
 * Jerry may label a claim verified only when traceable evidence exists and
 * the result has been independently reproduced. Confidence alone is not proof.
 */
export function assessTechnicalKnowledge(
  claim: TechnicalKnowledgeClaim,
): TechnicalKnowledgeAssessment {
  const reasons: string[] = [];
  const confidence = Number.isFinite(claim.confidence)
    ? Math.max(0, Math.min(1, claim.confidence))
    : 0;
  const hasEvidence = Array.isArray(claim.evidence)
    && claim.evidence.some((item) => typeof item === 'string' && item.trim().length >= 8);
  if (!claim.claim.trim()) reasons.push('The claim is empty and cannot be assessed.');
  if (!hasEvidence) reasons.push('Traceable supporting evidence is missing.');
  if (!claim.independentlyReproduced) reasons.push('Independent reproduction or verification is missing.');
  if (confidence < 0.7) reasons.push('Confidence is below the provisional threshold.');
  const status: KnowledgeEvidenceStatus = !claim.claim.trim() || !hasEvidence
    ? 'unverified'
    : claim.independentlyReproduced && confidence >= 0.7
      ? 'verified'
      : 'provisional';
  return { status, confidence, reasons };
}
