import type { TrustedReceiptOutcome } from './taskExecutionTrustedReceipt.ts';

export type RecoveryDisposition =
  | 'no_retry_provider_reports_settled'
  | 'wait_provider_reports_accepted'
  | 'owner_review_provider_reports_rejected'
  | 'owner_review_provider_reports_not_found'
  | 'blocked_no_trusted_receipt';

export interface RecoveryAssessment {
  disposition:RecoveryDisposition;
  retryPermitted:false;
  freshOwnerApprovalRequired:true;
  independentOutcomeConfirmed:false;
  ledgerTransitionPermitted:false;
  dispatchPermitted:false;
  reason:string;
}

/**
 * Evidence-only decision aid. A provider receipt never authorizes replay,
 * clears quarantine, changes a ledger state, or proves absence of side effects.
 * Any future recovery must be a separately created task with a fresh,
 * exact owner approval after human reconciliation.
 */
export function assessTrustedReceiptRecovery(outcome:TrustedReceiptOutcome|null):RecoveryAssessment {
  const common={
    retryPermitted:false as const,
    freshOwnerApprovalRequired:true as const,
    independentOutcomeConfirmed:false as const,
    ledgerTransitionPermitted:false as const,
    dispatchPermitted:false as const,
  };
  switch(outcome) {
    case 'settled':
      return {...common,disposition:'no_retry_provider_reports_settled',
        reason:'Provider reports settlement. Do not replay; reconcile the external reference with the owner.'};
    case 'accepted':
      return {...common,disposition:'wait_provider_reports_accepted',
        reason:'Provider reports acceptance, not final settlement. Keep the execution quarantined and await authoritative final evidence.'};
    case 'rejected':
      return {...common,disposition:'owner_review_provider_reports_rejected',
        reason:'Provider reports rejection. Owner review and independent checks are required; rejection alone does not prove no side effect.'};
    case 'not_found':
      return {...common,disposition:'owner_review_provider_reports_not_found',
        reason:'Provider reports no matching record. This is not proof that no side effect occurred; owner review and independent checks are required.'};
    default:
      return {...common,disposition:'blocked_no_trusted_receipt',
        reason:'No trusted provider receipt is available. Preserve quarantine and do not retry.'};
  }
}
