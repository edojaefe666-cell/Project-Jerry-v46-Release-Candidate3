import { createPool } from './index.ts';
import {
  finalizeSharedApprovalReservation,
  getSharedApproval,
  reserveSharedApproval,
} from './approvalStore.ts';
import { postJournalEntry } from './journal.ts';
import {
  buildAirdropReceiptJournal,
  buildSponsorshipReceiptJournal,
} from '../lib/opportunityJournalPolicy.ts';

export type OpportunityJournalResult = {
  action: 'posted' | 'already-posted';
  journalEntryId: string;
};

function requireApprovalReference(actual: string | null, supplied: string): void {
  if (!actual || actual !== supplied) throw new Error('The opportunity does not reference this owner approval.');
}

/**
 * Posts sponsor cash only after receipt and independent settlement evidence are
 * stored by a trusted provider/bank evidence verifier. Approval scope is exact,
 * owner-bound, and consumed after the idempotent journal write and source link.
 */
export async function journalSponsorshipReceipt(input: {
  uid: string;
  opportunityId: string;
  approvalId: string;
}): Promise<OpportunityJournalResult> {
  const pool = createPool();
  const result = await pool.query(
    `SELECT id::text, sponsor_name, program_name, status, amount_minor_units::text,
            currency, receipt_evidence_sha256, settlement_reference,
            settlement_evidence_sha256, settlement_verified_at,
            owner_approval_audit_ref, journal_entry_ref
       FROM sponsorship_opportunities
      WHERE user_id = (SELECT id FROM users WHERE uid=$1) AND id=$2::uuid`,
    [input.uid, input.opportunityId],
  );
  if (!result.rowCount) throw new Error('Sponsorship opportunity was not found for this owner.');
  const row = result.rows[0];
  requireApprovalReference(row.owner_approval_audit_ref, input.approvalId);
  const reservationId = 'opportunity-journal:sponsorship:' + row.id;
  if (row.journal_entry_ref) {
    const approval = await getSharedApproval(input.approvalId, input.uid);
    if (!approval || approval.status !== 'approved') throw new Error('The linked owner approval is unavailable.');
    if (!approval.consumedAt && !await finalizeSharedApprovalReservation(input.approvalId, input.uid, reservationId)) {
      throw new Error('Existing sponsorship journal posting requires approval-consumption reconciliation.');
    }
    return { action: 'already-posted', journalEntryId: String(row.journal_entry_ref) };
  }
  const posting = buildSponsorshipReceiptJournal({
    ownerUid: input.uid,
    opportunityId: row.id,
    status: row.status,
    amountMinorUnits: row.amount_minor_units,
    currency: row.currency,
    receiptEvidenceSha256: row.receipt_evidence_sha256,
    settlementReference: row.settlement_reference,
    settlementEvidenceSha256: row.settlement_evidence_sha256,
    settlementVerifiedAt: row.settlement_verified_at ? new Date(row.settlement_verified_at).toISOString() : null,
    ownerApprovalId: input.approvalId,
  });
  const scope = {
    operation: 'sponsorship_receipt',
    opportunityId: row.id,
    sponsor: row.sponsor_name,
    program: row.program_name,
    amountMinorUnits: row.amount_minor_units,
    currency: row.currency,
    settlementReference: row.settlement_reference,
  };
  const approval = await reserveSharedApproval(
    input.approvalId, 'high_impact_change', input.uid, reservationId, scope,
  );
  if (!approval) throw new Error('A current, owner-approved sponsorship receipt approval with the exact scope is required.');
  const entry = await postJournalEntry({
    uid: input.uid,
    idempotencyKey: posting.idempotencyKey,
    description: posting.description,
    lines: posting.lines,
  });
  const linked = await pool.query(
    `UPDATE sponsorship_opportunities
        SET status='settled', journal_entry_ref=$3, updated_at=now()
      WHERE user_id=(SELECT id FROM users WHERE uid=$1) AND id=$2::uuid
        AND status IN ('received','settled')
        AND receipt_evidence_sha256 IS NOT NULL
        AND settlement_reference IS NOT NULL
        AND settlement_evidence_sha256 IS NOT NULL
        AND settlement_verified_at IS NOT NULL
      RETURNING id`,
    [input.uid, row.id, entry.id],
  );
  if (!linked.rowCount) throw new Error('Journal posted but sponsorship source could not be linked; retry with the same approval to repair.');
  const consumed = await finalizeSharedApprovalReservation(input.approvalId, input.uid, reservationId);
  if (!consumed) throw new Error('Journal is linked, but owner approval consumption needs reconciliation.');
  return { action: entry.replayed ? 'already-posted' : 'posted', journalEntryId: entry.id };
}

/**
 * Posts an airdrop only as a distinct token-denominated asset/equity pair.
 * It never posts USD/BTC cash and never treats token value as realized profit.
 */
export async function journalVerifiedAirdropClaim(input: {
  uid: string;
  claimId: string;
  approvalId: string;
}): Promise<OpportunityJournalResult> {
  const pool = createPool();
  const result = await pool.query(
    `SELECT id::text, status, wallet_address, transaction_hash, token_contract,
            network_id, token_amount_numeric::text, token_decimals, confirmations,
            finality_verified_at, token_evidence_sha256, owner_authorization_audit_ref,
            journal_entry_ref
       FROM airdrop_claims
      WHERE user_id=(SELECT id FROM users WHERE uid=$1) AND id=$2::uuid`,
    [input.uid, input.claimId],
  );
  if (!result.rowCount) throw new Error('Airdrop claim was not found for this owner.');
  const row = result.rows[0];
  requireApprovalReference(row.owner_authorization_audit_ref, input.approvalId);
  const reservationId = 'opportunity-journal:airdrop:' + row.id;
  if (row.journal_entry_ref) {
    const approval = await getSharedApproval(input.approvalId, input.uid);
    if (!approval || approval.status !== 'approved') throw new Error('The linked owner approval is unavailable.');
    if (!approval.consumedAt && !await finalizeSharedApprovalReservation(input.approvalId, input.uid, reservationId)) {
      throw new Error('Existing airdrop journal posting requires approval-consumption reconciliation.');
    }
    return { action: 'already-posted', journalEntryId: String(row.journal_entry_ref) };
  }
  const posting = buildAirdropReceiptJournal({
    ownerUid: input.uid,
    claimId: row.id,
    status: row.status,
    tokenContract: row.token_contract,
    networkId: row.network_id,
    transactionHash: row.transaction_hash,
    tokenAmountAtomicUnits: row.token_amount_numeric,
    tokenDecimals: row.token_decimals === null ? null : Number(row.token_decimals),
    confirmations: row.confirmations === null ? null : Number(row.confirmations),
    finalityVerifiedAt: row.finality_verified_at ? new Date(row.finality_verified_at).toISOString() : null,
    tokenEvidenceSha256: row.token_evidence_sha256,
    ownerApprovalId: input.approvalId,
  });
  const scope = {
    operation: 'airdrop_claim_receipt',
    claimId: row.id,
    walletAddress: row.wallet_address,
    transactionHash: row.transaction_hash,
    tokenContract: row.token_contract,
    networkId: row.network_id,
    tokenAmountAtomicUnits: row.token_amount_numeric,
    tokenDecimals: Number(row.token_decimals),
  };
  const approval = await reserveSharedApproval(
    input.approvalId, 'high_impact_change', input.uid, reservationId, scope,
  );
  if (!approval) throw new Error('A current, owner-approved airdrop claim approval with the exact scope is required.');
  const entry = await postJournalEntry({
    uid: input.uid,
    idempotencyKey: posting.idempotencyKey,
    description: posting.description,
    lines: posting.lines,
  });
  const linked = await pool.query(
    `UPDATE airdrop_claims SET journal_entry_ref=$3, updated_at=now()
      WHERE user_id=(SELECT id FROM users WHERE uid=$1) AND id=$2::uuid
        AND status IN ('onchain_verified','reconciled')
        AND token_evidence_sha256 IS NOT NULL
        AND finality_verified_at IS NOT NULL
        AND token_decimals IS NOT NULL
      RETURNING id`,
    [input.uid, row.id, entry.id],
  );
  if (!linked.rowCount) throw new Error('Journal posted but airdrop source could not be linked; retry with the same approval to repair.');
  const consumed = await finalizeSharedApprovalReservation(input.approvalId, input.uid, reservationId);
  if (!consumed) throw new Error('Journal is linked, but owner approval consumption needs reconciliation.');
  return { action: entry.replayed ? 'already-posted' : 'posted', journalEntryId: entry.id };
}
