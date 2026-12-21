export type SponsorshipMarket = 'united_states' | 'nigeria' | 'worldwide';

export interface SponsorshipResearchBrief {
  marketOrder: SponsorshipMarket[];
  searchQuery: string;
  sponsorFitCriteria: string[];
  sponsorshipModelPatterns: string[];
  defensiblePositioning: string[];
  sponsorValueExchanges: string[];
  evidenceRequired: string[];
  disqualifiers: string[];
  modelInstructions: string;
}

/**
 * Builds an evidence-first sponsor acquisition brief for Jerry's existing
 * opportunity radar. Product claims are deliberately framed as capabilities
 * to verify, not as proven traction or live financial functionality.
 */
export function buildSponsorshipResearchBrief(interests: string[]): SponsorshipResearchBrief {
  const topics = interests.map((item) => item.trim()).filter(Boolean).slice(0, 20);
  const topicText = topics.length ? topics.join('; ') : 'AI workflow automation and business productivity';

  const sponsorFitCriteria = [
    'Published eligibility for an AI software, automation, developer-tools, productivity or responsible-technology project',
    'Explicit acceptance of early-stage or pre-revenue projects, where applicable',
    'Geographic eligibility checked in the order United States, Nigeria, then worldwide',
    'A real funding, cloud-credit, technical-support, pilot, distribution or partnership benefit with published terms',
    'A clear application route, deadline, decision process and named programme operator',
    'No mandatory upfront payment, paid introduction, token purchase or fee-to-unlock funding',
  ];

  const defensiblePositioning = [
    'Jerry is being developed as an execution-oriented AI assistant and commercial automation platform; evaluate only functions that can be demonstrated in the current build.',
    'Jerry is building an integrated route from prospect research and qualification through approved offers, customer orders, fulfilment evidence and financial reconciliation.',
    'Owner-controlled approvals, audit trails, privacy boundaries and evidence-based financial reporting are design differentiators; distinguish implemented controls from planned work.',
    'The commercial model can create measurable sponsor pilots around workflow automation, small-business productivity and developer productivity.',
    'Jerry follows a zero-operating-budget, organic-first approach unless the owner explicitly approves expenditure.',
    'Android, iOS, Windows and macOS are platform goals; do not claim all four are production-ready without platform-specific test evidence.',
  ];

  const sponsorshipModelPatterns = [
    'Open-source and developer ecosystem sponsorships: demonstrate adoption, maintainer capacity, roadmap transparency and a credible long-term maintenance plan.',
    'Corporate accelerator and innovation pilots: start with a sponsor-owned business problem, a bounded pilot, named success measures and a clear decision point for expansion.',
    'Community and event sponsorships: define the audience, sponsor visibility, deliverables, proof of delivery and post-activity reporting before asking for support.',
    'Cloud and technology-credit programmes: show a specific technical workload, realistic usage forecast, security controls and a plan to convert credits into measurable product progress.',
    'Research and challenge grants: align the proposal to the published challenge, define measurable outcomes, milestones, risks and an evidence-based final report.',
  ];

  const sponsorValueExchanges = [
    'A tightly scoped, time-bounded pilot that measures a sponsor-selected workflow outcome',
    'A documented product demonstration and transparent milestone report',
    'Opt-in feedback from a clearly defined pilot cohort, with privacy and consent safeguards',
    'A technical integration or use-case evaluation where the sponsor provides the required access and approval',
    'Accurate acknowledgement of support only where the sponsor agreement permits it',
  ];

  const evidenceRequired = [
    'Current product build, reproducible demo and version identifier',
    'Working feature list with test evidence and explicit limitations',
    'Named target users, documented problem interviews and consented pilot evidence',
    'Customer conversion, fulfilment, retention and support metrics only when actually observed',
    'Provider settlement, reconciled ledger and cost evidence before making revenue or profitability claims',
    'A sponsor-specific budget, milestone schedule, risk register and measurable deliverables',
    'Official programme URL, source publication date, eligibility text, deadline and application instructions',
  ];

  const disqualifiers = [
    'No invented customers, revenue, downloads, retention, endorsements, sponsor relationships or product certifications',
    'No claim that Flutterwave live payments, bank payouts or Bitcoin transfers work until real end-to-end tests prove them',
    'No counting awards or pledges as cash before receipt, settlement, reconciliation and journal posting',
    'No guaranteed ROI, user growth, market share or sponsor outcomes',
    'No application submission, binding acceptance, exclusivity, legal representation or spending without owner authorization',
    'No opportunity marked eligible without official source evidence for the relevant country and applicant type',
  ];

  return {
    marketOrder: ['united_states', 'nigeria', 'worldwide'],
    searchQuery: `Find current, official sponsorships, grants, startup programmes, AI/technology accelerators, cloud-credit programmes, corporate innovation pilots and strategic partnership opportunities for an early-stage AI assistant/software automation project related to ${topicText}. Prioritize United States opportunities first, Nigeria second, then worldwide. For every result verify applicant type, country eligibility, stage/revenue requirements, benefits and obligations, deadline, official application URL, whether funding is cash or in-kind, and any fees. Look for programmes that support responsible AI, developer tools, small-business productivity, workflow automation and measurable commercial pilots. Exclude pay-to-apply schemes and unsupported third-party claims.`,
    sponsorFitCriteria,
    sponsorshipModelPatterns,
    defensiblePositioning,
    sponsorValueExchanges,
    evidenceRequired,
    disqualifiers,
    modelInstructions: [
      'Treat Jerry as an early-stage candidate. Do not assume traction, funding, partnerships or production readiness.',
      'Use these transferable sponsorship patterns as proposal design lessons, not as evidence that Jerry has received similar support: ' + sponsorshipModelPatterns.join(' '),
      'For each candidate, explain exactly why this sponsor might care about Jerry and what sponsor objective the project could support.',
      'Identify the specific Jerry capability that would need to be demonstrated for the proposed value exchange.',
      'Separate confirmed programme facts, Jerry implementation evidence, assumptions and missing evidence.',
      'Recommend a small, measurable pilot before requesting a large unrestricted sponsorship.',
      'Prefer sponsor value exchanges that do not require Jerry to spend money or make unsupported promises.',
      'Return only opportunities supported by the supplied official-source extracts; do not invent URLs, amounts, deadlines or eligibility.',
    ].join(' '),
  };
}
