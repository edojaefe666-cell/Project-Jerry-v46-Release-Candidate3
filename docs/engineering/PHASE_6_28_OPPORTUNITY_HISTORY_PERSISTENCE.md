# Phase 6.28 — Owner-scoped opportunity history persistence

## Integration
- Added `saveOwnerOpportunitySignalTrend`, a server-side service that compares two snapshots and persists the resulting trend through an injected owner-scoped memory writer.
- The caller supplies authenticated owner UID/email from server authentication. Snapshot owner scope is overwritten with the authenticated UID; caller-provided tenant identity is not trusted.
- Emergency-stop and request-abort checks run before comparison, before persistence, and after persistence. A stop during the underlying persistence call cannot roll back a committed write; the service reports the interruption and the immutable record remains available for audit.
- Persistence is injected so the service uses the application's existing owner-scoped memory boundary and does not write directly to a database or bypass access controls.
- Unicode topic normalization in the pure comparison helper was corrected to use actual Unicode property and whitespace regexes.

## Verification boundaries
Regression tests use an injected fake owner-scoped writer to assert the exact authenticated identity and that emergency-stop/abort states block writes. They do not substitute for PostgreSQL integration, tenant-isolation verification, or production route integration. No public API route is added in this stage.
