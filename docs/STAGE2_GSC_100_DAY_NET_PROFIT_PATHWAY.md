# Jerry $100/day net-profit pathway

Status: initial calculation policy implemented in the existing Global Sales Command (GSC) / financial-engine code path. This is not a live earnings feed, provider adapter, or proof of revenue.

## Target sequence

1. First milestone: USD 100/day net profit, measured per UTC reporting day from persisted, independently verified financial evidence.
2. Expansion milestone: USD 1/minute equivalent to USD 1,440/day, using the same GSC orders, provider settlements, journal, reconciliations, cost evidence, reserves and owner-controlled payout pathway. Do not create a second CRM, payment ledger, accounting system or withdrawal rail.

Targets are goals, not guarantees. Do not convert NGN or other currencies to USD without a documented, approved FX source and conversion journal. Report each currency separately until then.

## Calculation policy

The new src/lib/gscNetProfitTarget.ts provides a deterministic evidence gate. A daily receipt can contribute only when it has a settlement reference, reconciliation reference, journal reference, exact currency and amount, and is explicitly recognized as earned revenue. A deferred sponsorship receipt is not earned revenue merely because it settled or was posted to deferred income.

The calculation deducts refunds, chargebacks, provider fees, direct delivery costs, attributable acquisition costs and operating costs to compute net profit. Tax/required reserves are reported separately as post-reserve cash and are not mislabeled as operating expenses. Each category must have an explicit completeness attestation from the trusted server-side reporting layer. Missing coverage, malformed evidence, duplicate settlement references, mixed currencies, or unrecognized receipts produce NOT_PROVEN; missing costs are never treated as zero. A negative result is LOSS.

The function is a pure policy layer: it does not authenticate adapters, read the database, or accept a client-facing verified=true flag as proof. Production integration must build its entries from existing GSC canonical orders, provider-confirmed settlements, independent reconciliation records and posted journal entries, with cost coverage derived from the same ledger/accounting source. Do not expose the function directly to untrusted request bodies.

## Commercial execution loop

Use the existing GSC funnel and canonical payment order:
- source and qualify prospects lawfully; enforce suppression and consent;
- validate one narrow customer problem and willingness to pay;
- use an owner-approved, accurately scoped offer;
- convert through existing canonical payment orders and approved provider checkout;
- count only settled, reconciled and journal-posted funds;
- deliver and record customer acceptance;
- record refunds, disputes, provider fees, delivery/acquisition/operating costs and reserves;
- report daily net profit and evidence gaps;
- repeat only where fully loaded contribution is positive and delivery quality is sustainable.

Stage 2 remains zero-spend unless the owner explicitly authorizes a specific cost. No outreach, offer terms, external commitments, checkout activation, payment or withdrawal is authorized by this policy.


## Cross-platform operation and customer acquisition

Jerry is required to operate as one coordinated product across:
- **macOS**
- **Android 15 (API 35)**
- **Windows**
- **iOS**

The same owner-controlled Jerry identity, goals, customer/prospect records, approved offers, canonical commerce orders, provider settlement records, journal, reconciliations and net-profit reporting must work across these clients. Do not fork the commercial engine, CRM, ledger or payout logic by platform.

Commercial workflows must also reach customers and legitimate income channels across platform ecosystems and markets: direct business websites, app stores and platform marketplaces where permitted, developer ecosystems, SaaS directories, integration marketplaces, affiliate/referral programmes, paid automation and software services, productized professional services, bounties, grants and sponsorship programmes. Each channel requires its own eligibility, terms, customer consent, fee, tax, platform-policy and payout checks. Do not assume a platform listing, integration or account is already approved.

The platform clients are interfaces to the shared service and financial engine, not separate businesses. Customer discovery, qualification, owner-approved outreach, sales, delivery, retention and financial measurement should be coordinated centrally and remain auditable across devices.

**Current truth:** this is an explicit product and acceptance requirement, not a statement that all four clients are already implemented or released. The current Stage 2 candidate still needs actual macOS, Android 15, Windows and iOS project/build/device verification. An Android-only pass cannot establish cross-platform readiness.

## Acceptance gates

- [ ] Trusted server-side aggregator reads the existing GSC order, settlement, reconciliation, journal and cost records under owner/tenant scope.
- [ ] All cost categories have source-backed coverage; unknown is not zero.
- [ ] Unit tests and PostgreSQL integration tests cover paid, pending, failed, refunded, disputed, duplicate, cross-currency, missing-cost and negative-profit cases.
- [ ] End-to-end proof links prospect → approved offer → canonical order → provider settlement → reconciliation → journal → accepted fulfilment → net-profit report.
- [ ] Multiple independent customers and repeatable positive fully loaded net profit are evidenced; one isolated sale is not repeatability.
- [ ] Owner-controlled payout flow is tested separately; profit is not automatically withdrawable cash.
- [ ] Android API 29 and Android 15 (API 35), macOS, Windows and iOS build, install, authentication, shared-state, customer acquisition, commerce, financial-reporting and security gates pass before Stage 2 completion.

The USD 100/day target is achieved only when the trusted report returns TARGET_MET on the required repeatable evidence window. Expansion to USD 1,440/day uses the same report with a different target amount; no second engine is permitted.
