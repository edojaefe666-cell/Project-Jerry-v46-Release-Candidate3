import { createHash } from 'node:crypto';
import type { JournalLineInput } from './doubleEntryJournal.ts';

export interface SponsorshipReceiptEvidence {
  ownerUid: string;
  opportunityId: string;
  status: string;
  amountMinorUnits: string | null;
  currency: string | null;
  receiptEvidenceSha256: string | null;
  settlementReference: string | null;
  settlementEvidenceSha256: string | null;
  settlementVerifiedAt: string | null;
  ownerApprovalId: string | null;
}

export interface AirdropReceiptEvidence {
  ownerUid: string;
  claimId: string;
  status: string;
  tokenContract: string | null;
  networkId: string | null;
  transactionHash: string | null;
  tokenAmountAtomicUnits: string | null;
  tokenDecimals: number | null;
  confirmations: number | null;
  finalityVerifiedAt: string | null;
  tokenEvidenceSha256: string | null;
  ownerApprovalId: string | null;
}

const SHA256 = /^[a-f0-9]{64}$/;
const INTEGER = /^(0|[1-9][0-9]*)$/;

function required(value: string | null | undefined, label: string): string {
  const clean = value?.trim();
  if (!clean || clean.length > 256) throw new Error(label + ' is required.');
  return clean;
}

/** Only independently settled fiat receipts may create a cash journal posting. */
export function buildSponsorshipReceiptJournal(input: SponsorshipReceiptEvidence): {
  idempotencyKey: string;
  description: string;
  lines: JournalLineInput[];
} {
  const ownerUid = required(input.ownerUid, 'Owner');
  const opportunityId = required(input.opportunityId, 'Sponsorship opportunity');
  if (!['received', 'settled', 'reconciled', 'closed'].includes(input.status)) {
    throw new Error('A pledge, award or unreceived sponsorship cannot be posted as cash.');
  }
  if (!input.ownerApprovalId) throw new Error('Owner approval is required before accepting sponsorship funds.');
  if (!input.receiptEvidenceSha256 || !SHA256.test(input.receiptEvidenceSha256) ||
      !input.settlementEvidenceSha256 || !SHA256.test(input.settlementEvidenceSha256) ||
      !input.settlementReference || !input.settlementVerifiedAt ||
      !Number.isFinite(Date.parse(input.settlementVerifiedAt))) {
    throw new Error('Independent receipt and settlement evidence are required.');
  }
  if (!input.amountMinorUnits || !INTEGER.test(input.amountMinorUnits) || BigInt(input.amountMinorUnits) <= 0n ||
      !input.currency || !/^[A-Z]{3}$/.test(input.currency)) {
    throw new Error('A positive integer amount and ISO currency are required.');
  }
  const asset = input.currency;
  const idempotencyKey = 'sponsorship-receipt:' + createHash('sha256').update(ownerUid + ':' + opportunityId).digest('hex');
  return {
    idempotencyKey,
    description: 'Verified sponsorship receipt ' + opportunityId,
    lines: [
      { accountCode: 'asset:' + asset.toLowerCase() + ':cash', asset, debitUnits: input.amountMinorUnits, creditUnits: '0' },
      { accountCode: 'income:' + asset.toLowerCase() + ':sponsorship', asset, debitUnits: '0', creditUnits: input.amountMinorUnits },
    ],
  };
}

/** Airdrops post in token atomic units to a non-cash asset/equity pair, never USD/BTC cash. */
export function buildAirdropReceiptJournal(input: AirdropReceiptEvidence): {
  idempotencyKey: string;
  description: string;
  lines: JournalLineInput[];
} {
  const ownerUid = required(input.ownerUid, 'Owner');
  const claimId = required(input.claimId, 'Airdrop claim');
  if (!['onchain_verified', 'reconciled'].includes(input.status)) {
    throw new Error('An unverified or merely eligible airdrop cannot be journaled.');
  }
  if (!input.ownerApprovalId) throw new Error('Owner authorization is required for an airdrop claim.');
  if (!input.tokenContract || !input.networkId || !input.transactionHash ||
      !input.tokenAmountAtomicUnits || !INTEGER.test(input.tokenAmountAtomicUnits) ||
      BigInt(input.tokenAmountAtomicUnits) <= 0n ||
      !Number.isInteger(input.tokenDecimals) || input.tokenDecimals! < 0 || input.tokenDecimals! > 36 ||
      !Number.isInteger(input.confirmations) || input.confirmations! < 6 ||
      !input.finalityVerifiedAt || !Number.isFinite(Date.parse(input.finalityVerifiedAt)) ||
      !input.tokenEvidenceSha256 || !SHA256.test(input.tokenEvidenceSha256)) {
    throw new Error('Verified chain, contract, recipient receipt, token precision and finality evidence are required.');
  }
  const tokenAsset = 'TKN_' + createHash('sha256')
    .update(input.networkId + ':' + input.tokenContract.toLowerCase()).digest('hex').slice(0, 16).toUpperCase();
  const idempotencyKey = 'airdrop-receipt:' + createHash('sha256').update(ownerUid + ':' + claimId).digest('hex');
  return {
    idempotencyKey,
    description: 'Verified airdrop token receipt ' + claimId + ' (' + input.networkId + ')',
    lines: [
      { accountCode: 'asset:token:' + tokenAsset.toLowerCase(), asset: tokenAsset, debitUnits: input.tokenAmountAtomicUnits, creditUnits: '0' },
      { accountCode: 'equity:token:' + tokenAsset.toLowerCase() + ':airdrop-clearing', asset: tokenAsset, debitUnits: '0', creditUnits: input.tokenAmountAtomicUnits },
    ],
  };
}
