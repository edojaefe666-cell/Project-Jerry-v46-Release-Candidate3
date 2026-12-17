const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export type BootstrapEnvironment = Record<string, string | undefined>;

/**
 * The bootstrap harness creates and drops databases and PostgreSQL roles.
 * Validate its separate administrative connection before constructing a Pool.
 */
export function validateBootstrapAdminTarget(env: BootstrapEnvironment = process.env): void {
  if (env.NODE_ENV !== "test") {
    throw new Error("The SQL migration bootstrap harness is permitted only in NODE_ENV=test.");
  }

  const host = (env.PGHOST || "").trim().toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new Error("The SQL migration bootstrap administrator must connect to a loopback host.");
  }

  const port = Number(env.PGPORT || 5432);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("The SQL migration bootstrap administrator port must be a valid TCP port.");
  }

  if (!env.PGUSER?.trim() || !env.PGPASSWORD || !env.PGDATABASE?.trim()) {
    throw new Error("PGUSER, PGPASSWORD, and PGDATABASE are required for the disposable bootstrap harness.");
  }
  if (env.PGDATABASE.trim() !== "postgres") {
    throw new Error("The bootstrap administrator database must be the dedicated local postgres maintenance database.");
  }
}
