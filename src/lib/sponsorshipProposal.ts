import { scoreSponsorFit, type SponsorFitEvidence } from './sponsorshipFit';

export type EvidenceMaturity = 'implemented_tested' | 'implemented_not_fully_tested' | 'planned';

export interface SponsorProposalOpportunity {
  programmeName: string;
  sponsorName: string;
  officialProgrammeUrl: string;
  officialSourceVerified: boolean;
  eligibility: 'confirmed_eligible' | 'confirmed_ineligible' | 'unknown';
  sponsorObjective: string;
  publishedBenefits: string[];
  applicationDeadline?: string;
  upfrontFeeStatus: 'none_confirmed' | 'required' | 'unknown';
  fitEvidence: SponsorFitEvidence;
}

export interface JerryCapabilityEvidence {
  capability: string;
  maturity: EvidenceMaturity;
  evidenceReference?: string;
  measurableResult?: string;
}

export interface SponsorPilotPlan {
  problemToSolve: string;
  proposedWorkflow: string;
  durationWeeks: number;
  successMeasures: string[];
  deliverables: string[];
  ownerApprovedScope: boolean;
}

export interface SponsorshipProposalInput {
  opportunity: SponsorProposalOpportunity;
  projectDescription: string;
  capabilities: JerryCapabilityEvidence[];
  pilot: SponsorPilotPlan;
}

export interface SponsorshipProposalResult {
  status: 'ready_for_owner_review' | 'blocked';
  blockers: string[];
  proposal?: string;
}

/**
 * Creates a non-binding, evidence-led proposal draft. It never submits an
 * application, accepts terms, promises an award, or upgrades planned features
 * into delivered capabilities.
 */
export function buildSponsorshipProposalDraft(input: SponsorshipProposalInput): SponsorshipProposalResult {
  const blockers: string[] = [];
  const { opportunity, pilot } = input;
  const fit = scoreSponsorFit(opportunity.fitEvidence);

  if (!opportunity.programmeName.trim()) blockers.push('Programme name is required.');
  if (!opportunity.sponsorName.trim()) blockers.push('Sponsor name is required.');
  if (!/^https:\/\//i.test(opportunity.officialProgrammeUrl)) blockers.push('An HTTPS official programme URL is required.');
  if (!opportunity.officialSourceVerified) blockers.push('The programme source has not been independently verified as official.');
  if (opportunity.eligibility !== 'confirmed_eligible') blockers.push(
    opportunity.eligibility === 'confirmed_ineligible'
      ? 'Jerry is not eligible for this programme.'
      : 'Applicant and geographic eligibility must be confirmed before drafting a submission-ready proposal.',
  );
  if (opportunity.upfrontFeeStatus !== 'none_confirmed') blockers.push('Any application or participation fee must be checked; pay-to-apply opportunities are not permitted.');
  if (fit.status !== 'qualified_for_owner_review') {
    blockers.push(`Sponsor fit is ${fit.status} (${fit.score}/100); resolve the scoring blockers and verification items before proposal review.`);
    blockers.push(...fit.blockers, ...fit.verificationNeeded);
  }
  if (!opportunity.sponsorObjective.trim()) blockers.push('A source-grounded sponsor objective is required.');
  if (!input.projectDescription.trim()) blockers.push('A truthful project description is required.');
  if (input.capabilities.length === 0) blockers.push('At least one current Jerry capability must be documented.');
  for (const item of input.capabilities) {
    if (item.maturity === 'implemented_tested' && !item.evidenceReference?.trim()) {
      blockers.push(`Test evidence is missing for capability: ${item.capability}.`);
    }
  }
  if (!pilot.problemToSolve.trim()) blockers.push('A sponsor-relevant problem statement is required.');
  if (!pilot.proposedWorkflow.trim()) blockers.push('A bounded pilot workflow is required.');
  if (!Number.isInteger(pilot.durationWeeks) || pilot.durationWeeks < 1 || pilot.durationWeeks > 12) {
    blockers.push('Pilot duration must be between 1 and 12 weeks.');
  }
  if (pilot.successMeasures.length === 0 || pilot.successMeasures.some((item) => !item.trim())) {
    blockers.push('At least one measurable pilot success criterion is required.');
  }
  if (pilot.deliverables.length === 0 || pilot.deliverables.some((item) => !item.trim())) {
    blockers.push('At least one concrete pilot deliverable is required.');
  }
  if (!pilot.ownerApprovedScope) blockers.push('The owner must approve the proposed scope before the proposal is treated as ready.');

  if (blockers.length) return { status: 'blocked', blockers: [...new Set(blockers)] };

  const capabilities = input.capabilities.map((item) => {
    const maturityLabel = item.maturity === 'implemented_tested'
      ? 'Implemented and tested'
      : item.maturity === 'implemented_not_fully_tested'
        ? 'Implemented; further validation remains'
        : 'Planned; not represented as currently available';
    const evidence = item.evidenceReference ? ` Evidence: ${item.evidenceReference}.` : '';
    const result = item.measurableResult ? ` Observed result: ${item.measurableResult}.` : '';
    return `- ${item.capability}: ${maturityLabel}.${evidence}${result}`;
  }).join('\n');

  const deadline = opportunity.applicationDeadline
    ? `Published deadline: ${opportunity.applicationDeadline}.`
    : 'No application deadline was supplied in the verified programme record; confirm before submission.';

  const proposal = [
    `# Non-binding sponsorship proposal: ${opportunity.programmeName}`,
    '',
    `**Prepared for:** ${opportunity.sponsorName}`,
    `**Official programme:** ${opportunity.officialProgrammeUrl}`,
    `**Sponsor objective:** ${opportunity.sponsorObjective}`,
    `**Evidence-backed sponsor fit:** ${fit.score}/100 (qualified for owner review; not an award probability).`,
    `**Published benefits:** ${opportunity.publishedBenefits.length ? opportunity.publishedBenefits.join('; ') : 'No specific benefit amount or package is assumed.'}`,
    deadline,
    '',
    '## Project',
    input.projectDescription.trim(),
    '',
    '## Relevant capability evidence',
    capabilities,
    '',
    '## Proposed bounded pilot',
    `**Problem:** ${pilot.problemToSolve}`,
    `**Workflow:** ${pilot.proposedWorkflow}`,
    `**Duration:** ${pilot.durationWeeks} week(s)`,
    '**Success measures:**',
    ...pilot.successMeasures.map((item) => `- ${item}`),
    '**Deliverables:**',
    ...pilot.deliverables.map((item) => `- ${item}`),
    '',
    '## Governance and limitations',
    'The pilot will proceed only under a mutually approved written scope, privacy and security review, and agreed data-handling terms. Planned or incompletely tested capabilities are explicitly labelled above. No customer volume, revenue, ROI, user growth, certification, exclusivity or delivery outcome is guaranteed. Any budget, use of funds, legal commitment or external submission requires separate owner authorization.',
    '',
    '## Requested next step',
    'A discussion to validate sponsor fit and agree a small, measurable pilot scope. This draft is non-binding and is not an application submission or acceptance of programme terms.',
  ].join('\n');

  return { status: 'ready_for_owner_review', blockers: [], proposal };
}
