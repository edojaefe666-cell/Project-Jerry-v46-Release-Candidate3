import { EngineeringControlPlane, type EngineeringWorkItem } from './engineeringControlPlane.ts';
import { createMultiPropertyGrowthPlans, type GrowthProperty, type PropertyGrowthPlan } from './digitalDominancePortfolio.ts';

export interface DigitalDominanceCapability {
  id: 'digital_dominance';
  label: 'Digital Dominance Engine';
  description: string;
  agentRoles: ['seo_specialist', 'digital_marketer'];
  modes: ['plan', 'audit_preparation', 'content_strategy', 'measurement_review'];
  externalWritesEnabled: false;
  paidBudgetMinorUnits: 0;
}
export interface DigitalDominanceBrainResult {
  capability: DigitalDominanceCapability;
  plans: PropertyGrowthPlan[];
  workItems: Array<{ propertyId: string; workItem: EngineeringWorkItem }>;
}
export const DIGITAL_DOMINANCE_CAPABILITY: DigitalDominanceCapability = {
  id: 'digital_dominance',
  label: 'Digital Dominance Engine',
  description: 'Coordinate authorized multi-property SEO, content strategy, social growth planning and measurement reviews.',
  agentRoles: ['seo_specialist', 'digital_marketer'],
  modes: ['plan', 'audit_preparation', 'content_strategy', 'measurement_review'],
  externalWritesEnabled: false,
  paidBudgetMinorUnits: 0
};

/**
 * Registers safe planning tasks in Jerry's existing engineering work queue.
 * This does not authenticate the supplied approval references, connect providers,
 * crawl a public website, publish content, contact customers, or spend money.
 * Those execution paths must use the authenticated owner/tenant and provider
 * authorization services before any external access is implemented.
 */
export function enqueueDigitalDominancePortfolio(
  controlPlane: Pick<EngineeringControlPlane, 'createWorkItem'>,
  projectId: string,
  properties: GrowthProperty[]
): DigitalDominanceBrainResult {
  if (!controlPlane || typeof controlPlane.createWorkItem !== 'function' ||
      typeof projectId !== 'string' || !projectId.trim()) {
    throw new Error('A Jerry engineering control plane and project ID are required.');
  }
  const plans = createMultiPropertyGrowthPlans(properties);
  const workItems: DigitalDominanceBrainResult['workItems'] = [];
  for (const plan of plans) {
    const seo = controlPlane.createWorkItem(projectId, {
      title: 'Prepare search visibility plan: ' + plan.propertyId,
      description: 'Prepare a technical and content SEO work brief for authorized property ' +
        plan.propertyId + ' (' + plan.canonicalOrigin + '). Cover Google, Bing, DuckDuckGo, Yahoo and Brave discovery, crawlability, indexing readiness, international targeting and evidence required. Planning only; do not access external services.',
      agentRole: 'seo_specialist'
    });
    workItems.push({ propertyId: plan.propertyId, workItem: seo });
    const social = controlPlane.createWorkItem(projectId, {
      title: 'Prepare social growth strategy: ' + plan.propertyId,
      description: 'Prepare platform-native content and measurement recommendations for authorized property ' +
        plan.propertyId + '. Allowed channels for this task: ' + (plan.socialPlatforms.join(', ') || 'none') +
        '. Drafts and recommendations only; do not connect accounts, publish, contact users or spend money.',
      agentRole: 'digital_marketer'
    });
    workItems.push({ propertyId: plan.propertyId, workItem: social });
  }
  return { capability: DIGITAL_DOMINANCE_CAPABILITY, plans, workItems };
}
