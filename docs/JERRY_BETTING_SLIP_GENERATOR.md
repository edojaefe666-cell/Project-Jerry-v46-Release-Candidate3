# Jerry Betting-Slip Generator

## Purpose
A free-first, owner-controlled football prediction organiser. It collects predictions and market prices, lets the owner select multiple fixtures, calculates accumulator arithmetic, produces a copyable manual checklist, and records settled outcomes for transparent performance tracking.

## Phase 1 delivered in this branch
- Pure TypeScript accumulator calculator (decimal odds multiplication and raw implied probability).
- Validation for missing/invalid odds, stale/settled/void selections, and slips over 20 selections.
- Copyable plain-text checklist clearly labelled as **not** a SportyBet booking code.
- Neutral gross-return calculator that only runs when the owner enters a stake.
- Historical-confidence gate: a model-generated percentage cannot pass the historical 70% filter. Historical calibration requires a sample size of at least 30 and supporting evidence URLs.
- Explicit warnings that accumulator probability assumes independence and is not a guaranteed outcome.

## Product flow
1. Select date, competitions and markets.
2. Import or enter fixtures and predictions; retain source, timestamp, odds provider and evidence links.
3. Show each estimate with provenance: historical calibration, model estimate, or unverified.
4. Apply an optional minimum historical-confidence filter. If evidence/sample size is missing, show **unverified** rather than inventing a percentage.
5. Owner selects or removes legs. Show current price timestamp and stale-price warnings.
6. Calculate combined decimal odds and clearly labelled raw implied probability.
7. Copy a manual checklist for the owner to recreate in SportyBet. The owner must confirm live markets/prices and generate any real booking code inside SportyBet.
8. Record final scores and win/loss/push/void outcomes; report settled hit rate with sample size and source links.

## Safety and integrity rules
- No SportyBet account login, wallet connection, deposits, withdrawals, bet placement, stake submission, or booking-code fabrication.
- No automatic staking or recommendation of a stake.
- No claim that a prediction is 70% likely unless it is supported by a defined historical calibration dataset, sample size, time window, and auditable sources.
- Keep model-estimated probability separate from historical hit rate.
- Never present raw implied accumulator probability as a calibrated chance of winning; selections may be correlated.
- Store no bookmaker credentials or payment data.
- Default to free/manual data entry until an owner-approved, legitimate data provider is selected. Do not activate paid feeds or services.

## Phase 2 progress
- [x] Historical results calibration utility with win/loss/push/void separation.
- [x] Date-window filtering, duplicate-record rejection, evidence URL collection and auditable sample counts.
- [x] Conservative Wilson lower confidence bound (90%, 95% or 99%) alongside observed hit rate.
- [x] Historical threshold gate requires the minimum sample, Wilson lower bound at/above threshold, and valid evidence URLs.
- [x] Owner-scoped PostgreSQL migration for prediction and settlement history.
- [x] Parameterized persistence store with owner-scoped reads/writes, immutable one-time settlement, HTTP(S) evidence requirements and bounded history pagination.
- [x] Framework-neutral authenticated API boundary for prediction writes, settlement writes and owner-scoped history reads; owner UID/verifier are derived from the injected verified principal, never request data.
- [x] Emergency-stop gate blocks all history writes and fails closed if stop-state lookup is unavailable.
- [x] API validates pagination before storage access, ignores client-supplied owner IDs on reads, and requires explicit owner confirmation before recording a settlement.
- [ ] Bind the API boundary to the real application's verified auth/session middleware and HTTP router (not present in the visible source tree).
- [ ] Apply migration in a disposable test database and run the complete test suite.
- [ ] Jerry UI screen and local persistence.
- [ ] Free/manual fixture and odds provider adapter with attribution, update timestamps, caching and rate-limit handling.
- [ ] Export format tailored to the bookmaker's current selection labels (still manual; no direct booking).

## Verification status
The pure calculation, calibration, persistence, and framework-neutral API boundary modules plus their Node test cases are committed. Tests have **not** been executed in this repository session: the visible root has no package manifest, test command, HTTP router, or authentication middleware. The API boundary is not yet a live endpoint. Bind it to the actual verified-session middleware when the complete application workspace is restored, then run the full suite and migration against a disposable database. Do not mark the feature fully tested until CI runs the tests.
