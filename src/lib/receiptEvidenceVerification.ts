import { createHash } from 'node:crypto';

/**
 * Trust boundary for receipt evidence.
 *
 * Implementations of these sources belong on the server and must authenticate
 * the provider API / query a trusted RPC endpoint themselves. Never construct
 * a source from client request fields or accept client-supplied verification
 * booleans. This module deliberately contains no live provider credentials.
 */

export interface SponsorshipSettlementExpectation {
  ownerUid: string;
  providerAccountRef: string;
  settlementReference: string;
  amountMinorUnits: string;
  currency: string;
}

export interface TrustedSponsorshipSettlement {
  providerAccountRef: string;
  settlementReference: string;
  status: 'pending' | 'settled' | 'reversed' | 'unknown';
  amountMinorUnits: string;
  currency: string;
  settledAt: string | null;
  providerEvidenceReference: string;
}

export interface SponsorshipSettlementSource {
  /** Must fetch and authenticate the record directly with the provider/bank. */
  fetchSettlement(reference: string): Promise<TrustedSponsorshipSettlement | null>;
}

export interface AirdropTransferExpectation {
  ownerUid: string;
  networkId: string;
  recipientAddress: string;
  tokenContract: string;
  transactionHash: string;
  tokenAmountAtomicUnits: string;
  minimumConfirmations?: number;
}

export interface TrustedChainTransfer {
  networkId: string;
  transactionHash: string;
  receiptStatus: 'success' | 'reverted' | 'unknown';
  recipientAddress: string;
  tokenContract: string;
  tokenAmountAtomicUnits: string;
  blockNumber: number;
  blockHash: string;
  canonicalBlockHash: string | null;
  latestBlockNumber: number;
  providerEvidenceReference: string;
}

export interface TrustedChainEvidenceSource {
  /** Must query the intended chain and verify receipt + canonical block data. */
  fetchTransfer(networkId: string, transactionHash: string): Promise<TrustedChainTransfer | null>;
}

export interface VerifiedReceiptEvidence {
  evidenceSha256: string;
  verifiedAt: string;
  evidenceReference: string;
  confirmations: number;
}

const INTEGER = /^(0|[1-9][0-9]*)$/;
const HASH = /^0x[a-fA-F0-9]{64}$/;
const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

function required(value: string, label: string): string {
  const result = value?.trim();
  if (!result || result.length > 512) throw new Error(label + ' is required.');
  return result;
}

function sha256(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

/**
 * Confirms a settlement against a server-side authenticated source.
 * The caller must persist the returned evidence and its verification time;
 * a pledge/award is not a receipt and is never accepted here.
 */
export async function verifySponsorshipSettlement(
  expected: SponsorshipSettlementExpectation,
  source: SponsorshipSettlementSource,
  now: Date = new Date(),
): Promise<VerifiedReceiptEvidence> {
  const ownerUid = required(expected.ownerUid, 'Owner');
  const accountRef = required(expected.providerAccountRef, 'Provider account');
  const reference = required(expected.settlementReference, 'Settlement reference');
  if (!INTEGER.test(expected.amountMinorUnits) || BigInt(expected.amountMinorUnits) <= 0n) {
    throw new Error('Expected settlement amount must be a positive integer in minor units.');
  }
  if (!/^[A-Z]{3}$/.test(expected.currency)) throw new Error('Expected ISO currency is invalid.');

  const evidence = await source.fetchSettlement(reference);
  if (!evidence) throw new Error('Settlement was not found at the trusted provider.');
  if (evidence.providerAccountRef !== accountRef) throw new Error('Settlement belongs to a different provider account.');
  if (evidence.settlementReference !== reference) throw new Error('Provider settlement reference mismatch.');
  if (evidence.status !== 'settled') throw new Error('Provider has not confirmed a settled, unreversed receipt.');
  if (evidence.amountMinorUnits !== expected.amountMinorUnits || evidence.currency !== expected.currency) {
    throw new Error('Provider settlement amount or currency does not match the approved opportunity.');
  }
  if (!evidence.providerEvidenceReference?.trim()) throw new Error('Authenticated provider evidence reference is missing.');
  const settledAt = Date.parse(evidence.settledAt ?? '');
  if (!Number.isFinite(settledAt) || settledAt > now.getTime() + 60_000) {
    throw new Error('Provider settlement timestamp is missing or invalid.');
  }

  const verifiedAt = now.toISOString();
  return {
    evidenceSha256: sha256({
      ownerUid, accountRef, reference, status: evidence.status,
      amountMinorUnits: evidence.amountMinorUnits, currency: evidence.currency,
      settledAt: new Date(settledAt).toISOString(),
      providerEvidenceReference: evidence.providerEvidenceReference,
    }),
    verifiedAt,
    evidenceReference: evidence.providerEvidenceReference,
    confirmations: 0,
  };
}

/**
 * Verifies an exact token transfer against trusted chain evidence. Canonical
 * block hash equality is required to reject orphaned/reorganized transactions.
 * Confirmation depth is computed from the trusted latest block, not supplied
 * by the user or campaign metadata.
 */
export async function verifyAirdropTransfer(
  expected: AirdropTransferExpectation,
  source: TrustedChainEvidenceSource,
  now: Date = new Date(),
): Promise<VerifiedReceiptEvidence> {
  const ownerUid = required(expected.ownerUid, 'Owner');
  const networkId = required(expected.networkId, 'Network');
  const recipient = required(expected.recipientAddress, 'Recipient address');
  const contract = required(expected.tokenContract, 'Token contract');
  const txHash = required(expected.transactionHash, 'Transaction hash');
  if (!ADDRESS.test(recipient) || !ADDRESS.test(contract) || !HASH.test(txHash)) {
    throw new Error('Recipient, token contract or transaction hash is malformed.');
  }
  if (!INTEGER.test(expected.tokenAmountAtomicUnits) || BigInt(expected.tokenAmountAtomicUnits) <= 0n) {
    throw new Error('Expected token amount must be a positive integer in atomic units.');
  }
  const minimum = expected.minimumConfirmations ?? 6;
  if (!Number.isSafeInteger(minimum) || minimum < 1 || minimum > 100_000) {
    throw new Error('Minimum confirmation depth is invalid.');
  }

  const evidence = await source.fetchTransfer(networkId, txHash);
  if (!evidence) throw new Error('Token transfer was not found on the trusted network.');
  if (evidence.networkId !== networkId || evidence.transactionHash.toLowerCase() !== txHash.toLowerCase()) {
    throw new Error('Chain or transaction identity mismatch.');
  }
  if (evidence.receiptStatus !== 'success') throw new Error('Token transaction did not succeed.');
  if (evidence.recipientAddress.toLowerCase() !== recipient.toLowerCase()) throw new Error('Token recipient does not match the owner wallet.');
  if (evidence.tokenContract.toLowerCase() !== contract.toLowerCase()) throw new Error('Token contract does not match the campaign.');
  if (evidence.tokenAmountAtomicUnits !== expected.tokenAmountAtomicUnits) throw new Error('Token transfer amount does not match the expected claim.');
  if (!Number.isSafeInteger(evidence.blockNumber) || evidence.blockNumber < 0 ||
      !Number.isSafeInteger(evidence.latestBlockNumber) || evidence.latestBlockNumber < evidence.blockNumber) {
    throw new Error('Trusted chain block heights are invalid.');
  }
  if (!HASH.test(evidence.blockHash) || !evidence.canonicalBlockHash ||
      evidence.canonicalBlockHash.toLowerCase() !== evidence.blockHash.toLowerCase()) {
    throw new Error('Transaction block is not canonical; possible chain reorganization.');
  }
  const confirmations = evidence.latestBlockNumber - evidence.blockNumber + 1;
  if (confirmations < minimum) throw new Error('Token transfer has insufficient finality confirmations.');
  if (!evidence.providerEvidenceReference?.trim()) throw new Error('Trusted chain evidence reference is missing.');

  const verifiedAt = now.toISOString();
  return {
    evidenceSha256: sha256({
      ownerUid, networkId, recipient, contract, txHash: txHash.toLowerCase(),
      amount: evidence.tokenAmountAtomicUnits, blockNumber: evidence.blockNumber,
      blockHash: evidence.blockHash.toLowerCase(), latestBlockNumber: evidence.latestBlockNumber,
      confirmations, providerEvidenceReference: evidence.providerEvidenceReference,
    }),
    verifiedAt,
    evidenceReference: evidence.providerEvidenceReference,
    confirmations,
  };
}
