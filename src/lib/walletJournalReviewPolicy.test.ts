import test from 'node:test';
import assert from 'node:assert/strict';
import { isValidWalletJournalReviewLimit, parseWalletJournalReviewId } from './walletJournalReviewPolicy.ts';

test('review identifiers accept positive PostgreSQL bigint values only', () => {
  assert.equal(parseWalletJournalReviewId('1'), '1');
  assert.equal(parseWalletJournalReviewId('9223372036854775807'), '9223372036854775807');
  assert.equal(parseWalletJournalReviewId('0'), null);
  assert.equal(parseWalletJournalReviewId('-1'), null);
  assert.equal(parseWalletJournalReviewId('01'), null);
  assert.equal(parseWalletJournalReviewId('9223372036854775808'), null);
  assert.equal(parseWalletJournalReviewId('1.0'), null);
  assert.equal(parseWalletJournalReviewId('1;DROP TABLE users'), null);
  assert.equal(parseWalletJournalReviewId(1), null);
});

test('review list limits are bounded and integer-only', () => {
  assert.equal(isValidWalletJournalReviewLimit(1), true);
  assert.equal(isValidWalletJournalReviewLimit(50), true);
  assert.equal(isValidWalletJournalReviewLimit(0), false);
  assert.equal(isValidWalletJournalReviewLimit(51), false);
  assert.equal(isValidWalletJournalReviewLimit(1.5), false);
  assert.equal(isValidWalletJournalReviewLimit(Number.MAX_SAFE_INTEGER + 1), false);
});
