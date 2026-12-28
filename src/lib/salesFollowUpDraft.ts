export type SalesFollowUpPermission = 'unknown' | 'opted_in' | 'opted_out' | 'public_business_contact';

export interface SalesFollowUpDraftInput {
  businessName: string;
  recipientName?: string;
  buyerProblem: string;
  evidenceSummary: string;
  contactPermissionStatus: SalesFollowUpPermission;
  suppressed: boolean;
}

export interface SalesFollowUpDraft {
  status: 'draft_ready' | 'blocked';
  subject: string | null;
  body: string | null;
  permissionStatus: SalesFollowUpPermission;
  suppressionApplied: boolean;
  sendAllowed: false;
  ownerApprovalRequired: true;
  reasons: string[];
}

export interface GscProspectSalesDraftSource {
  id: string;
  buyerProblem: string;
  evidenceSummary: string;
  contactPermissionStatus: SalesFollowUpPermission;
  suppressed: boolean;
}

function clean(value: unknown, label: string, maxLength: number, optional = false): string {
  if (optional && (value === undefined || value === null || value === '')) return '';
  if (typeof value !== 'string') throw new Error(`A valid ${label} is required.`);
  const result = value.trim();
  if (!result || result.length > maxLength || /[\u0000-\u001f\u007f]/.test(result)) {
    throw new Error(`A valid ${label} is required.`);
  }
  return result;
}

/**
 * Creates a factual, owner-reviewable sales follow-up draft from supplied evidence.
 * This function never sends messages, infers consent, changes lead state, or
 * authorizes contact. Suppression and opt-out block draft creation.
 */
export function createSalesFollowUpDraft(input: SalesFollowUpDraftInput): SalesFollowUpDraft {
  if (!input || typeof input !== 'object') throw new Error('Sales follow-up input is required.');
  const businessName = clean(input.businessName, 'business name', 160);
  const recipientName = clean(input.recipientName, 'recipient name', 100, true);
  const buyerProblem = clean(input.buyerProblem, 'buyer problem evidence', 600);
  const evidenceSummary = clean(input.evidenceSummary, 'source evidence summary', 800);
  if (!['unknown', 'opted_in', 'opted_out', 'public_business_contact'].includes(input.contactPermissionStatus)) {
    throw new Error('A valid contact permission status is required.');
  }

  const blocked = input.suppressed || input.contactPermissionStatus === 'opted_out';
  if (blocked) {
    return {
      status: 'blocked', subject: null, body: null,
      permissionStatus: input.contactPermissionStatus, suppressionApplied: input.suppressed,
      sendAllowed: false, ownerApprovalRequired: true,
      reasons: [input.suppressed ? 'Prospect is suppressed; follow-up drafting is blocked.' : 'Prospect opted out; follow-up drafting is blocked.'],
    };
  }

  const greeting = recipientName ? `Hi ${recipientName},` : 'Hello,';
  const subject = `A thought about ${businessName}'s workflow`;
  const body = [
    greeting,
    '',
    `I came across information indicating that ${buyerProblem}`,
    '',
    `The source note we have is: ${evidenceSummary}`,
    '',
    'Would it be useful to compare notes on whether a simpler workflow could reduce that administrative effort? If this is not relevant, please feel free to disregard this message.',
    '',
    'Best,',
    '[Your name]',
  ].join('\n');

  return {
    status: 'draft_ready', subject, body,
    permissionStatus: input.contactPermissionStatus, suppressionApplied: false,
    sendAllowed: false, ownerApprovalRequired: true,
    reasons: [
      'Draft uses only the supplied business-problem and source-evidence fields.',
      input.contactPermissionStatus === 'opted_in'
        ? 'Recorded opt-in is present; a separate owner approval is still required before sending.'
        : input.contactPermissionStatus === 'public_business_contact'
          ? 'Public business contact classification is not consent; sending remains blocked pending applicable permission and owner review.'
          : 'Contact permission is unknown; sending is blocked until permission is verified.',
    ],
  };
}

/** Build from a persisted GSC prospect snapshot; company name remains explicit input because the prospect schema stores segment, not a verified business name. */
export function createSalesFollowUpDraftFromProspect(
  prospect: GscProspectSalesDraftSource,
  businessName: string,
  recipientName?: string,
): SalesFollowUpDraft {
  if (!prospect || typeof prospect !== 'object' || !clean(prospect.id, 'prospect ID', 80)) {
    throw new Error('A persisted prospect record is required.');
  }
  return createSalesFollowUpDraft({
    businessName,
    recipientName,
    buyerProblem: prospect.buyerProblem,
    evidenceSummary: prospect.evidenceSummary,
    contactPermissionStatus: prospect.contactPermissionStatus,
    suppressed: prospect.suppressed,
  });
}
