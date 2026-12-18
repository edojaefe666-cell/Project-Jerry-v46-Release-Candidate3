const FORBIDDEN_CONNECTION_PARAMETERS = new Set([
  'ssl',
  'sslmode',
  'sslcert',
  'sslkey',
  'sslrootcert',
  'sslpassword',
  'sslnegotiation',
  'uselibpqcompat',
  'host',
  'hostaddr',
  'port',
  'dbname',
  'database',
  'user',
  'password',
]);

/**
 * Validate the PostgreSQL URI before passing it to node-postgres.
 *
 * node-postgres documents that SSL-related URI parameters replace the
 * explicit `ssl` config object. The application owns TLS verification and
 * the URI must not override either the TLS policy or the URI's host/port/db.
 */
export function assertSafePostgresConnectionUrl(
  value: string,
  variableName = 'DATABASE_URL',
): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`${variableName} must be a valid PostgreSQL URL.`);
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error(`${variableName} must use the PostgreSQL protocol.`);
  }

  const forbidden = [...parsed.searchParams.keys()]
    .map((key) => key.toLowerCase())
    .filter((key) => FORBIDDEN_CONNECTION_PARAMETERS.has(key));

  if (forbidden.length) {
    throw new Error(
      `${variableName} contains connection-string overrides (${[...new Set(forbidden)].join(', ')}); remove them so Jerry's verified TLS and endpoint configuration cannot be replaced.`,
    );
  }

  return value;
}

export function resolveRuntimeDatabaseUrl(
  env: { DATABASE_URL?: string } = process.env,
): string | undefined {
  const value = env.DATABASE_URL?.trim();
  return value ? assertSafePostgresConnectionUrl(value, 'DATABASE_URL') : undefined;
}
