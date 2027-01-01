import test from 'node:test';
import assert from 'node:assert/strict';
import {
  verifyAirdropTransfer,
  verifySponsorshipSettlement,
  type TrustedChainTransfer,
  type TrustedSponsorshipSettlement,
} from './receiptEvidenceVerification.ts';

const settled: TrustedSponsorshipSettlement = {
  providerAccountRef: 'merchant-account-1', settlementReference: 'settle-123',
  status: 'settled', amountMinorUnits: '12500', currency: 'USD',
  settledAt: '2026-12-19T10:00:00.000Z', providerEvidenceReference: 'provider-record-abc',
};
const expectedSponsor = {
  ownerUid: 'owner-1', providerAccountRef: 'merchant-account-1',
  settlementReference: 'settle-123', amountMinorUnits: '12500', currency: 'USD',
};

test('sponsorship settlement requires matching authenticated settled provider record', async () => {
  const result = await verifySponsorshipSettlement(expectedSponsor, {
    fetchSettlement: async () => settled,
  }, new Date('2026-12-19T12:00:00.000Z'));
  assert.match(result.evidenceSha256, /^[a-f0-9]{64}$/);
  assert.equal(result.evidenceReference, 'provider-record-abc');
});

test('sponsorship rejects pledge/pending, reversed, wrong account, amount and currency', async () => {
  for (const change of [
    { status: 'pending' as const }, { status: 'reversed' as const },
    { providerAccountRef: 'another-account' }, { amountMinorUnits: '12501' },
    { currency: 'NGN' },
  ]) {
    await assert.rejects(verifySponsorshipSettlement(expectedSponsor, {
      fetchSettlement: async () => ({ ...settled, ...change }),
    }));
  }
});

test('sponsorship rejects missing provider evidence and future settlement timestamps', async () => {
  await assert.rejects(verifySponsorshipSettlement(expectedSponsor, {
    fetchSettlement: async () => ({ ...settled, providerEvidenceReference: '' }),
  }));
  await assert.rejects(verifySponsorshipSettlement(expectedSponsor, {
    fetchSettlement: async () => ({ ...settled, settledAt: '2027-01-01T00:00:00.000Z' }),
  }, new Date('2026-12-19T12:00:00.000Z')));
});

const chainTransfer: TrustedChainTransfer = {
  networkId: 'eip155:1', transactionHash: '0x' + 'a'.repeat(64),
  receiptStatus: 'success', recipientAddress: '0x' + 'b'.repeat(40),
  tokenContract: '0x' + 'c'.repeat(40), tokenAmountAtomicUnits: '1000000',
  blockNumber: 100, blockHash: '0x' + 'd'.repeat(64),
  canonicalBlockHash: '0x' + 'd'.repeat(64), latestBlockNumber: 105,
  providerEvidenceReference: 'rpc:eth-mainnet:receipt-abc',
};
const expectedAirdrop = {
  ownerUid: 'owner-1', networkId: 'eip155:1',
  recipientAddress: '0x' + 'b'.repeat(40), tokenContract: '0x' + 'c'.repeat(40),
  transactionHash: '0x' + 'a'.repeat(64), tokenAmountAtomicUnits: '1000000',
};

test('airdrop verifies exact recipient, contract, amount and canonical finality', async () => {
  const result = await verifyAirdropTransfer(expectedAirdrop, {
    fetchTransfer: async () => chainTransfer,
  }, new Date('2026-12-19T12:00:00.000Z'));
  assert.equal(result.confirmations, 6);
  assert.match(result.evidenceSha256, /^[a-f0-9]{64}$/);
});

test('airdrop rejects wrong recipient, token, amount, network and failed transaction', async () => {
  for (const change of [
    { recipientAddress: '0x' + 'e'.repeat(40) },
    { tokenContract: '0x' + 'f'.repeat(40) },
    { tokenAmountAtomicUnits: '1000001' },
    { networkId: 'eip155:10' },
    { receiptStatus: 'reverted' as const },
  ]) {
    await assert.rejects(verifyAirdropTransfer(expectedAirdrop, {
      fetchTransfer: async () => ({ ...chainTransfer, ...change }),
    }));
  }
});

test('airdrop rejects reorganized/noncanonical block and shallow finality', async () => {
  await assert.rejects(verifyAirdropTransfer(expectedAirdrop, {
    fetchTransfer: async () => ({ ...chainTransfer, canonicalBlockHash: '0x' + 'e'.repeat(64) }),
  }), /not canonical/);
  await assert.rejects(verifyAirdropTransfer(expectedAirdrop, {
    fetchTransfer: async () => ({ ...chainTransfer, latestBlockNumber: 104 }),
  }), /insufficient finality/);
});

test('airdrop rejects absent trusted evidence and malformed transaction identifiers', async () => {
  await assert.rejects(verifyAirdropTransfer(expectedAirdrop, {
    fetchTransfer: async () => null,
  }));
  await assert.rejects(verifyAirdropTransfer({ ...expectedAirdrop, transactionHash: '0x123' }, {
    fetchTransfer: async () => chainTransfer,
  }));
});
