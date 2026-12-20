export type FlutterwaveTransferStatus = 'NEW' | 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'UNKNOWN';
export type PayoutTransferOutcome = 'submitted' | 'successful' | 'failed' | 'review';

export function classifyFlutterwaveTransferStatus(status: FlutterwaveTransferStatus): PayoutTransferOutcome {
  switch (status) {
    case 'NEW':
    case 'PENDING': return 'submitted';
    case 'SUCCESSFUL': return 'successful';
    case 'FAILED': return 'failed';
    default: return 'review';
  }
}

/** A failure before the transfer POST is certain not to have submitted money. */
export function classifyPayoutSubmissionFailure(input: { submissionMayHaveStarted: boolean }): 'review' | 'ambiguous' {
  return input.submissionMayHaveStarted ? 'ambiguous' : 'review';
}
