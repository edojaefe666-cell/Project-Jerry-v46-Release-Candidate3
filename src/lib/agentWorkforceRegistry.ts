import type { Agent } from "./orchestration/model.ts";
type ExecutionMode = Agent["executionMode"];

/** Minimal trusted registry projection; database agent IDs are opaque strings,
 * not necessarily branded orchestration UUIDs. */
export interface WorkforceAgentProjection {
  id: string;
  status: Agent["status"];
  capabilityTags: string[];
  executionMode: ExecutionMode;
}

/**
 * Machine-readable index for Jerry's AI Agent Workforce.
 * This is a capability discovery/eligibility registry, not an execution runtime.
 * Catalogue entries remain planned until a concrete adapter and evidence-backed tests exist; only an explicitly implemented capability may enter pending verification.
 */
export type CapabilityStatus =
  | "planned"
  | "in_progress"
  | "implemented_pending_verification"
  | "implemented_verified"
  | "unavailable"
  | "approval_required";

export type CapabilityActionClass =
  | "analysis"
  | "drafting"
  | "connected_read"
  | "external_action"
  | "regulated_support";

export interface WorkforceDomain {
  id: string;
  name: string;
  description: string;
}

export interface WorkforceCapability {
  id: string;
  domainId: string;
  ordinal: number;
  name: string;
  actionClass: CapabilityActionClass;
  requiredTags: readonly string[];
  status: CapabilityStatus;
}

const domainRows: Array<[string, string, string]> = [
  ["business_intelligence", "Business intelligence and venture development", "Discover, validate and manage legitimate business opportunities."],
  ["ecommerce_sales", "E-commerce and online sales", "Product research, merchandising and sales operations."],
  ["marketing_growth", "Marketing, advertising and growth", "Audience research, campaigns, lead research and performance analysis."],
  ["content_products", "Content and digital products", "Original content, publishing and digital product development."],
  ["customer_service", "Customer service and communications", "Customer support, service operations and communication preparation."],
  ["research_intelligence", "Research, intelligence and verification", "Source-grounded research, monitoring and evidence checks."],
  ["software_engineering", "Software, technology and product engineering", "Software design, implementation, testing and maintenance."],
  ["administration_productivity", "Administration and productivity", "Documents, records, scheduling and workflow operations."],
  ["finance_support", "Finance and accounting support", "Bookkeeping assistance, budgets and financial analysis."],
  ["education_training", "Education, learning and training", "Tutoring, learning materials and training support."],
  ["recruitment_career", "Recruitment and career support", "Job research, applications and career preparation."],
  ["travel_logistics", "Travel, logistics and supply chain", "Travel research, delivery and supply-chain coordination."],
  ["social_community", "Social media and community operations", "Community management preparation and public engagement analysis."],
  ["cybersecurity", "Cybersecurity, privacy and resilience", "Defensive monitoring, authorised security checks and resilience."],
  ["specialist_industry", "Specialist professional and industry support", "Administrative and research support for specialist sectors."]
];

const capabilityRows: Array<[string, CapabilityActionClass]> = [
  ["Discover legitimate business opportunities","analysis"],["Research markets and customer demand","analysis"],["Analyse competitors and substitutes","analysis"],["Identify unmet customer needs","analysis"],["Compare business models","analysis"],["Draft business plans","drafting"],["Estimate startup and operating costs","analysis"],["Model revenue, margins and break-even points","analysis"],["Research suppliers and distribution options","analysis"],["Identify potential business partners","analysis"],["Propose new revenue streams","analysis"],["Monitor business performance","connected_read"],["Identify operational cost reductions","analysis"],["Prepare business proposals","drafting"],["Assess commercial risks and assumptions","analysis"],
  ["Research products and product demand","analysis"],["Build product shortlists","drafting"],["Draft product descriptions","drafting"],["Organise product catalogues","drafting"],["Monitor inventory records","connected_read"],["Answer routine product questions","drafting"],["Track order status from connected systems","connected_read"],["Prepare invoices and quotations","drafting"],["Triage customer complaints","drafting"],["Compare product pricing","analysis"],["Monitor competitor prices","analysis"],["Recommend relevant products","analysis"],["Prepare sales performance reports","analysis"],["Prepare follow-up messages","drafting"],["Identify abandoned-cart opportunities","connected_read"],
  ["Research target audiences","analysis"],["Develop marketing strategies","drafting"],["Draft advertising copy","drafting"],["Create social-media content","drafting"],["Prepare content calendars","drafting"],["Research trends and search demand","analysis"],["Analyse campaign performance","connected_read"],["Research prospective customers","analysis"],["Prepare email campaigns","drafting"],["Generate and qualify sales leads","analysis"],["Draft promotional articles","drafting"],["Research search-engine keywords","analysis"],["Monitor public brand mentions","connected_read"],["Analyse customer feedback","analysis"],["Recommend marketing experiments","analysis"],
  ["Draft articles and blog posts","drafting"],["Draft e-books","drafting"],["Create educational materials","drafting"],["Outline online courses","drafting"],["Prepare presentations","drafting"],["Draft video scripts","drafting"],["Prepare podcast outlines","drafting"],["Draft newsletters","drafting"],["Plan publishing schedules","drafting"],["Create templates and downloadable resources","drafting"],["Research publication topics","analysis"],["Edit and proofread content","drafting"],["Translate content","drafting"],["Summarise books and reports within copyright limits","analysis"],["Develop digital-product ideas","analysis"],
  ["Answer FAQs using approved knowledge sources","drafting"],["Operate website chat support where integrated","external_action"],["Draft customer-enquiry responses","drafting"],["Categorise complaints and support requests","analysis"],["Create and update support tickets","external_action"],["Prepare customer follow-ups","drafting"],["Schedule appointments with permission","external_action"],["Organise customer records in approved systems","connected_read"],["Identify recurring customer problems","analysis"],["Prepare customer satisfaction reports","analysis"],
  ["Search approved Internet sources","analysis"],["Compare information across independent sources","analysis"],["Research companies and organisations","analysis"],["Research industries and sectors","analysis"],["Find public business information","analysis"],["Monitor news and relevant developments","analysis"],["Analyse market trends","analysis"],["Research public grant and funding opportunities","analysis"],["Find competitions and business programmes","analysis"],["Compare service providers","analysis"],["Verify claims against authoritative sources","analysis"],["Prepare cited research reports","drafting"],["Monitor material changes in selected topics","connected_read"],["Organise findings into searchable knowledge stores","external_action"],
  ["Write and explain code","drafting"],["Build and maintain websites","external_action"],["Develop mobile applications","external_action"],["Design and implement APIs","external_action"],["Design and maintain databases","external_action"],["Write and run software tests","external_action"],["Diagnose software defects","analysis"],["Review source code","analysis"],["Improve performance and reliability","external_action"],["Automate approved workflows","external_action"],["Design and build specialised AI agents","external_action"],["Monitor connected servers and services","connected_read"],["Analyse technical logs and errors","analysis"],["Prepare technical documentation","drafting"],["Check and remediate authorised security weaknesses","external_action"],["Maintain software projects and dependencies","external_action"],
  ["Organise files and folders","external_action"],["Draft reports","drafting"],["Manage task lists","external_action"],["Track milestones and deadlines","connected_read"],["Organise calendars","external_action"],["Summarise meetings and action items","analysis"],["Extract information from documents","analysis"],["Create and update spreadsheets","external_action"],["Analyse spreadsheet data","analysis"],["Prepare invoices and quotations","drafting"],["Organise business records","external_action"],["Monitor outstanding tasks","connected_read"],["Prepare reminders","drafting"],["Track project progress","connected_read"],["Identify workflow inefficiencies","analysis"],
  ["Categorise permitted financial transactions","connected_read"],["Track business expenses","connected_read"],["Prepare budgets","analysis"],["Calculate revenue","analysis"],["Calculate profit and loss","analysis"],["Prepare financial summaries","analysis"],["Monitor cash-flow records","connected_read"],["Compare supplier costs","analysis"],["Flag unusual transactions for review","analysis"],["Organise tax records for professional review","drafting"],["Monitor financial targets","analysis"],["Analyse business financial performance","analysis"],
  ["Explain educational subjects","drafting"],["Break down difficult concepts","drafting"],["Prepare study plans","drafting"],["Generate practice questions","drafting"],["Evaluate practice exercises","analysis"],["Support language learning","drafting"],["Develop training-course outlines","drafting"],["Research learning materials","analysis"],["Track learning progress","connected_read"],["Provide tutoring support","drafting"],
  ["Research job opportunities","analysis"],["Research prospective employers","analysis"],["Draft CVs and résumés","drafting"],["Draft cover letters","drafting"],["Compare job requirements with stated skills","analysis"],["Organise job applications","external_action"],["Prepare interview practice","drafting"],["Schedule interviews with permission","external_action"],["Research salary ranges","analysis"],["Prepare onboarding materials","drafting"],
  ["Research travel destinations","analysis"],["Compare accommodation options","analysis"],["Draft travel itineraries","drafting"],["Compare transport options","analysis"],["Track deliveries through connected services","connected_read"],["Monitor shipment status","connected_read"],["Organise delivery schedules","external_action"],["Compare logistics providers","analysis"],
  ["Manage content calendars","external_action"],["Monitor public comments","connected_read"],["Analyse audience interests","analysis"],["Draft community responses","drafting"],["Research relevant creators and influencers","analysis"],["Analyse engagement metrics","analysis"],["Prepare community reports","analysis"],["Identify potential partnerships","analysis"],["Monitor public brand mentions and reputation","connected_read"],
  ["Monitor suspicious login activity","connected_read"],["Detect unusual system behaviour","analysis"],["Check authorised systems for vulnerabilities","external_action"],["Monitor service availability","connected_read"],["Review security logs","analysis"],["Flag suspicious messages and phishing","analysis"],["Monitor backup status","connected_read"],["Prepare security reports","drafting"],["Alert owner to potential threats","drafting"],["Contain threats within authorised boundaries","external_action"],
  ["Organise legal documents and research legal information","regulated_support"],["Research real-estate markets","analysis"],["Organise property listings","external_action"],["Research agricultural markets","analysis"],["Organise farm and crop records","connected_read"],["Support healthcare administration","regulated_support"],["Research scientific literature","analysis"],["Prepare engineering calculations for qualified review","regulated_support"],["Track construction projects","connected_read"],["Monitor manufacturing processes","connected_read"],["Analyse supply chains","analysis"],["Organise insurance documents","regulated_support"],["Research procurement options","analysis"],["Support nonprofit administration","drafting"],["Research public-sector information and opportunities","analysis"],["Analyse environmental data","analysis"]
];

export const WORKFORCE_DOMAINS: readonly WorkforceDomain[] = Object.freeze(
  domainRows.map(([id, name, description]) => Object.freeze({ id, name, description }))
);

const domainForOrdinal = (ordinal: number): string => {
  if (ordinal <= 15) return domainRows[0][0];
  if (ordinal <= 30) return domainRows[1][0];
  if (ordinal <= 45) return domainRows[2][0];
  if (ordinal <= 60) return domainRows[3][0];
  if (ordinal <= 70) return domainRows[4][0];
  if (ordinal <= 84) return domainRows[5][0];
  if (ordinal <= 100) return domainRows[6][0];
  if (ordinal <= 115) return domainRows[7][0];
  if (ordinal <= 127) return domainRows[8][0];
  if (ordinal <= 137) return domainRows[9][0];
  if (ordinal <= 147) return domainRows[10][0];
  if (ordinal <= 155) return domainRows[11][0];
  if (ordinal <= 164) return domainRows[12][0];
  if (ordinal <= 174) return domainRows[13][0];
  return domainRows[14][0];
};

export const WORKFORCE_CAPABILITIES: readonly WorkforceCapability[] = Object.freeze(
  capabilityRows.map(([name, actionClass], index) => {
    const ordinal = index + 1;
    const domainId = domainForOrdinal(ordinal);
    const domain = domainRows.find(([id]) => id === domainId)!;
    const localNumber = capabilityRows.slice(0, index).filter((_, priorIndex) => domainForOrdinal(priorIndex + 1) === domainId).length + 1;
    return Object.freeze({
      id: `${domainId}.${String(localNumber).padStart(2, "0")}`,
      domainId,
      ordinal,
      name,
      actionClass,
      requiredTags: Object.freeze([domainId]),
      status: (domainId === "research_intelligence" && localNumber === 1 ? "implemented_pending_verification" : "planned") as CapabilityStatus
    });
  })
);

export function getWorkforceCapability(id: string): WorkforceCapability | undefined {
  return WORKFORCE_CAPABILITIES.find(capability => capability.id === id);
}

export function searchWorkforceCapabilities(query: string): WorkforceCapability[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [...WORKFORCE_CAPABILITIES];
  return WORKFORCE_CAPABILITIES.filter(capability => {
    const domain = domainRows.find(([id]) => id === capability.domainId);
    const haystack = `${capability.id} ${capability.name} ${domain?.[1] ?? ""} ${capability.domainId}`.toLocaleLowerCase();
    return terms.every(term => haystack.includes(term));
  });
}

export function agentsForWorkforceCapability(
  capabilityId: string,
  agents: readonly WorkforceAgentProjection[],
  minimumMode: ExecutionMode = "advisory",
  verifiedAgentCapabilities: ReadonlySet<string> = new Set(),
): WorkforceAgentProjection[] {
  const capability = getWorkforceCapability(capabilityId);
  if (!capability || !["implemented_pending_verification", "implemented_verified"].includes(capability.status)) return [];
  const rank: Record<ExecutionMode, number> = { advisory: 0, prepare: 1, preauthorized: 2 };
  return agents.filter(agent =>
    verifiedAgentCapabilities.has(`${agent.id}:${capabilityId}`) &&
    agent.status === "available" &&
    capability.requiredTags.every(tag => agent.capabilityTags.includes(tag)) &&
    rank[agent.executionMode] >= rank[minimumMode]
  );
}

export function workforceRegistrySummary() {
  const byDomain = WORKFORCE_DOMAINS.map(domain => ({
    domainId: domain.id,
    name: domain.name,
    capabilityCount: WORKFORCE_CAPABILITIES.filter(capability => capability.domainId === domain.id).length
  }));
  return {
    domainCount: WORKFORCE_DOMAINS.length,
    capabilityCount: WORKFORCE_CAPABILITIES.length,
    statusCounts: WORKFORCE_CAPABILITIES.reduce<Record<CapabilityStatus, number>>((counts, capability) => {
      counts[capability.status] += 1;
      return counts;
    }, {
      planned: 0,
      in_progress: 0,
      implemented_pending_verification: 0,
      implemented_verified: 0,
      unavailable: 0,
      approval_required: 0
    }),
    byDomain
  };
}
