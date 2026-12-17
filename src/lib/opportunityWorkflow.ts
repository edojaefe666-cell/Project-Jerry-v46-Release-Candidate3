import type { OpportunityAlert } from './types';

export type OpportunityReviewDecision = 'reviewed' | 'dismissed';

/** Owner review changes workflow state only; it never creates a goal or financial event. */
export function reviewOpportunityAlert(
  alerts: OpportunityAlert[],
  id: string,
  decision: OpportunityReviewDecision,
): OpportunityAlert[] {
  if (!Array.isArray(alerts) || typeof id !== 'string' || !id.trim() ||
      (decision !== 'reviewed' && decision !== 'dismissed')) {
    throw new Error('Opportunity review request is invalid.');
  }
  const index = alerts.findIndex((alert) => alert.id === id);
  if (index < 0) throw new Error('Opportunity alert was not found.');
  const current = alerts[index];
  const allowed = current.status === 'new' ||
    (current.status === 'reviewed' && decision === 'dismissed');
  if (!allowed) throw new Error('Opportunity alert cannot make that status transition.');
  return alerts.map((alert, itemIndex) =>
    itemIndex === index ? { ...alert, status: decision } : alert
  );
}
