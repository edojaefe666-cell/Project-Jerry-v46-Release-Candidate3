export interface OpportunityMonitorConfiguration {
  enabled: boolean;
  interests: string[];
  availableCapitalUsd: number;
  intervalSeconds: number;
}
export function validateOpportunityMonitorConfiguration(value: unknown):
  | { ok: true; value: OpportunityMonitorConfiguration }
  | { ok: false; error: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok:false,error:'Monitor configuration must be an object.' };
  const input=value as Record<string,unknown>;
  if (typeof input.enabled !== 'boolean') return { ok:false,error:'Monitor enabled must be a boolean.' };
  if (!Array.isArray(input.interests) || input.interests.length<1 || input.interests.length>20 ||
      input.interests.some(v=>typeof v!=='string'||!v.trim()||v.trim().length>100)) return {ok:false,error:'Provide 1–20 non-empty interests of at most 100 characters.'};
  if (typeof input.availableCapitalUsd!=='number'||!Number.isFinite(input.availableCapitalUsd)||input.availableCapitalUsd<0||input.availableCapitalUsd>1_000_000_000) return {ok:false,error:'Available capital is outside the supported range.'};
  if (!Number.isInteger(input.intervalSeconds)||Number(input.intervalSeconds)<86400||Number(input.intervalSeconds)>2592000) return {ok:false,error:'Monitoring interval must be between 24 hours and 30 days.'};
  return {ok:true,value:{enabled:input.enabled,interests:[...new Set((input.interests as string[]).map(v=>v.trim()))],availableCapitalUsd:input.availableCapitalUsd,intervalSeconds:Number(input.intervalSeconds)}};
}
export function opportunityMonitorRetryDelaySeconds(consecutiveFailures:number):number {
  if (!Number.isInteger(consecutiveFailures)||consecutiveFailures<1) throw new Error('Failure count must be a positive integer.');
  return Math.min(86400,300*(2**Math.min(consecutiveFailures-1,9)));
}
