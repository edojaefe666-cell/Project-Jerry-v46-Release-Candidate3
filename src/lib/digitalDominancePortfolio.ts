import { calculateGrowthReport, createSearchVisibilityPlan, type GrowthBrief, type GrowthMeasurement, type GrowthReport, type SearchVisibilityPlan, type SocialPlatform } from './digitalDominanceEngine.ts';

export interface PropertyAuthorization {
  status: 'owner_verified' | 'delegated';
  approvalId: string;
  approvedScope: string;
}
export interface GrowthProperty {
  propertyId: string;
  brief: GrowthBrief;
  authorization: PropertyAuthorization;
  enabledSocialPlatforms: SocialPlatform[];
}
export interface PropertyGrowthPlan {
  propertyId: string;
  canonicalOrigin: string;
  plan: SearchVisibilityPlan;
  socialPlatforms: SocialPlatform[];
  publishingEnabled: false;
  paidBudgetMinorUnits: 0;
}
export interface PropertyMeasurement {
  propertyId: string;
  measurement: GrowthMeasurement;
}
export interface PortfolioReport {
  propertyReports: Array<{ propertyId: string; currency: string; report: GrowthReport }>;
  currencyTotals: Array<{ currency: string; properties: number; sessions: number; conversions: number; qualifiedLeads: number; verifiedRevenue: number }>;
}

function originOf(url: string): string {
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new Error('Each property needs a valid absolute URL.'); }
  if (parsed.protocol !== 'https:') throw new Error('Every managed property must use HTTPS.');
  if (parsed.username || parsed.password) throw new Error('Credentials are not allowed in property URLs.');
  return parsed.origin.toLowerCase();
}
const SUPPORTED_SOCIAL: SocialPlatform[] = ['facebook','instagram','tiktok','youtube','linkedin','x','pinterest'];
function validateProperty(p: GrowthProperty): void {
  if (!p || !/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(p.propertyId))
    throw new Error('Property IDs must be stable, unique identifiers.');
  if (!p.authorization || !['owner_verified','delegated'].includes(p.authorization.status) ||
      typeof p.authorization.approvalId !== 'string' || !p.authorization.approvalId.trim() || typeof p.authorization.approvedScope !== 'string' || !p.authorization.approvedScope.trim())
    throw new Error('An owner or delegated authorization reference is required for every property.');
  if (p.authorization.approvedScope !== 'digital-growth:manage-property')
    throw new Error('Authorization must explicitly cover digital-growth:manage-property.');
  if (!p.brief || !Array.isArray(p.enabledSocialPlatforms) || p.enabledSocialPlatforms.some(platform => !SUPPORTED_SOCIAL.includes(platform)) || new Set(p.enabledSocialPlatforms).size !== p.enabledSocialPlatforms.length)
    throw new Error('Social platform permissions must be a unique list.');
  originOf(p.brief.websiteUrl);
}

export function createMultiPropertyGrowthPlans(properties: GrowthProperty[]): PropertyGrowthPlan[] {
  if (!Array.isArray(properties) || properties.length < 1 || properties.length > 100)
    throw new Error('A portfolio must contain between 1 and 100 explicitly authorized properties.');
  const ids = new Set<string>();
  const origins = new Set<string>();
  return properties.map((property) => {
    validateProperty(property);
    const origin = originOf(property.brief.websiteUrl);
    if (ids.has(property.propertyId)) throw new Error('Duplicate property ID detected.');
    if (origins.has(origin)) throw new Error('Duplicate canonical website origin detected; register aliases under one property.');
    ids.add(property.propertyId);
    origins.add(origin);
    const plan = createSearchVisibilityPlan(property.brief);
    return {
      propertyId: property.propertyId,
      canonicalOrigin: origin,
      plan,
      socialPlatforms: [...property.enabledSocialPlatforms],
      publishingEnabled: false,
      paidBudgetMinorUnits: 0
    };
  });
}

export function createPortfolioReport(rows: PropertyMeasurement[]): PortfolioReport {
  if (!Array.isArray(rows) || rows.length > 1000) throw new Error('Portfolio measurement input is invalid.');
  const ids = new Set<string>();
  const propertyReports: PortfolioReport['propertyReports'] = [];
  const totals = new Map<string, PortfolioReport['currencyTotals'][number]>();
  for (const row of rows) {
    if (!row || typeof row.propertyId !== 'string' || !/^[a-z0-9][a-z0-9_-]{1,63}$/i.test(row.propertyId) || !row.measurement || ids.has(row.propertyId))
      throw new Error('Each property may appear only once in a portfolio reporting period.');
    ids.add(row.propertyId);
    const report = calculateGrowthReport(row.measurement);
    propertyReports.push({ propertyId: row.propertyId, currency: row.measurement.currency, report });
    const currency = row.measurement.currency;
    const current = totals.get(currency) ?? { currency, properties: 0, sessions: 0, conversions: 0, qualifiedLeads: 0, verifiedRevenue: 0 };
    current.properties += 1;
    current.sessions += row.measurement.sessions;
    current.conversions += row.measurement.conversions;
    current.qualifiedLeads += row.measurement.qualifiedLeads;
    current.verifiedRevenue += row.measurement.verifiedRevenue;
    totals.set(currency, current);
  }
  return { propertyReports, currencyTotals: [...totals.values()].sort((a,b) => a.currency.localeCompare(b.currency)) };
}

export const MULTI_PROPERTY_GROWTH_GUARDRAILS = {
  requiresExplicitAuthorizationPerProperty: true,
  noCrossPropertyPublishingPermission: true,
  publishingDisabledByDefault: true,
  paidBudgetMinorUnits: 0,
  noAutomaticCurrencyConversion: true,
  noCredentialCollection: true
} as const;
