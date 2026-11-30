# Phase 6.26 — Canonical source identity across refreshes

## Purpose
Prevent harmless URL representation differences from creating false source additions/removals or duplicate source records in research refresh history.

## Implementation
- Research refresh parsing rejects source URLs longer than 2,048 characters.
- URLs must remain HTTP(S), without embedded credentials.
- Source matching canonicalizes with the platform URL parser and removes fragments before comparing snapshots.
- Duplicate canonical URLs within one snapshot are rejected, including URLs differing only by fragment.
- Query strings are retained because they can affect the resource returned by a server; no query sorting or parameter removal is inferred.
- Source content hashes remain the basis for content-change detection. URL canonicalization does not imply content equivalence.

## Regression coverage
- A source URL with a different fragment matches the previous canonical source and does not appear as a new/missing pair.
- Duplicate fragment variants in one snapshot are rejected.
- Existing source-change and append-only snapshot tests remain registered.

## Boundaries
Canonical URL matching is not publisher identity verification. Redirects, aliases, tracking parameters, changed query strings, and moved content may still produce separate source identities. The original stored URL is retained for traceability in the report.

## Verification
Tests are registered in the package test command. No successful CI, local test, Android build, emulator acceptance, or production deployment is claimed until independently verified.
