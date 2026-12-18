import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMigrationFilenameSequence } from './migrationFilenamePolicy.ts';

const approved = [
  '0000_foundational_schema.sql',
  '0012_shared_security_approvals.sql',
  '0012_wallet_journal_outbox_reviews.sql',
  '0013_emergency_stop_request_idempotency.sql',
  '0013_shared_rate_limits.sql',
  '0044_owner_memory_recovery_envelopes.sql',
];

test('accepts only the explicitly grandfathered duplicate migration prefixes', () => {
  assert.equal(validateMigrationFilenameSequence(approved), null);
});

test('rejects a new duplicate prefix', () => {
  assert.match(
    validateMigrationFilenameSequence([...approved, '0044_unreviewed_collision.sql']) ?? '',
    /duplicate prefixes changed/,
  );
});

test('rejects renamed or reordered grandfathered migration files', () => {
  assert.match(
    validateMigrationFilenameSequence(approved.map((name) =>
      name === '0012_wallet_journal_outbox_reviews.sql' ? '0012_z_wallet_journal_outbox_reviews.sql' : name)) ?? '',
    /filenames or lexical order changed/,
  );
});

test('ignores non-migration files and preserves lexical execution order', () => {
  assert.equal(validateMigrationFilenameSequence([...approved, 'README.md', 'meta/_journal.json']), null);
});
