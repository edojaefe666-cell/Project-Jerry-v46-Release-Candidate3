/** Explicitly grandfathered duplicate four-digit migration prefixes.
 * Filenames sort lexically; changing these names or adding another collision
 * requires an intentional migration-sequence review.
 */
const ALLOWED_DUPLICATE_PREFIXES: Readonly<Record<string, readonly string[]>> = {
  '0012': ['0012_shared_security_approvals.sql', '0012_wallet_journal_outbox_reviews.sql'],
  '0013': ['0013_emergency_stop_request_idempotency.sql', '0013_shared_rate_limits.sql'],
};

export function validateMigrationFilenameSequence(files: readonly string[]): string | null {
  const numbered = files.filter((name) => /^\d{4}_.+\.sql$/.test(name)).slice().sort();
  const byPrefix = new Map<string, string[]>();
  for (const name of numbered) {
    const prefix = name.slice(0, 4);
    const group = byPrefix.get(prefix) ?? [];
    group.push(name);
    byPrefix.set(prefix, group);
  }
  const actual = Object.fromEntries([...byPrefix.entries()].filter(([, group]) => group.length > 1));
  const expected = Object.fromEntries(Object.entries(ALLOWED_DUPLICATE_PREFIXES));
  const actualKeys = Object.keys(actual).sort();
  const expectedKeys = Object.keys(expected).sort();
  if (JSON.stringify(actualKeys) !== JSON.stringify(expectedKeys)) {
    return 'SQL migration duplicate prefixes changed; update the explicit reviewed allowlist before applying migrations.';
  }
  for (const prefix of expectedKeys) {
    if (JSON.stringify(actual[prefix]) !== JSON.stringify(expected[prefix])) {
      return `SQL migration filenames or lexical order changed for grandfathered prefix ${prefix}; review the sequence before applying migrations.`;
    }
  }
  return null;
}
