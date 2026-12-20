# Jerry Android 2.12.3-native-shell — upgrade, revenue and roadmap plan

**Candidate package:** `com.projectjerry.android`  
**Candidate version:** `2.12.3-native-shell` (`versionCode=2`)  
**Android support:** API 29 minimum; compile/target SDK 35  
**Current engineering gate:** Stage 2 — Security & Android Verification  
**Commercial sequence:** United States → Nigeria → Worldwide

## 1. Preserve the existing Jerry product

The Android application is a native Android shell hosting the bundled React/Jerry application through AndroidX WebViewAssetLoader at the local HTTPS origin `https://localhost`. The web bundle is packaged in the APK; API calls use the configured HTTPS backend origin, Firebase ID-token authentication and idempotency keys. The WebView blocks cleartext traffic, file access, mixed content and non-HTTPS navigation.

Keep the nine original destinations intact:

1. Command Hub
2. Jerry Brain
3. Goals & 8-Level Plans
4. Tasks & Recovery
5. Jerry Business
6. Jerry Wallet
7. Voice & Vision
8. Self-Growth & Code
9. Memory & System

Approval Center and Device Management are additional governance/security surfaces; they must not replace or rename any of the original nine. Preserve existing owner records, encrypted memory, backups, device keys and account data. Do not uninstall Jerry, clear app data, reset the workspace or duplicate the self-upgrade engine as part of an upgrade.

### Installed-APK continuity gate

The repository baseline inspected for this candidate reported versionName `2.12.2-native-shell`, versionCode `1`; this branch sets the candidate to `2.12.3-native-shell`, versionCode `2`. The package ID remains `com.projectjerry.android`.

An in-place Android update also requires:
- the installed APK's versionCode to be lower than the candidate;
- the installed APK and candidate to have the same signing certificate;
- the candidate to be built with the owner-controlled release keystore and the correct HTTPS backend/Firebase release configuration.

The pull-request CI build produces a diagnostic debug APK, not a guaranteed upgrade APK for the physical phone. The release workflow's connected signing path is opt-in and requires owner-managed secrets/variables. Do not install this candidate over the existing phone app until the installed APK versionCode and signer certificate are compared and the matching release-signed candidate is built. No physical phone has been inspected or modified by this repository workflow.

## 2. Money-making models retained from Jerry's existing business concepts

These are product/business models to validate, not claims of live revenue.

### A. Productized B2B services
- Freight invoice / carrier-bill variance audit pack: ingest approved sample documents, validate extracted values, reconcile line items, and deliver a human-reviewed PDF/CSV exception report.
- Document extraction and structured-data cleanup: convert customer-authorized invoices, receipts or operational documents into schema-validated outputs.
- Jerry Business Growth Intelligence report: business and competitor research, three evidence-backed growth opportunities, customer-acquisition recommendations, a 30-day action plan, revenue/expense assumptions and a human-reviewed consultation.

### B. Automation templates and implementation
- Pre-scoped onboarding and workflow setup.
- Billing, invoice, document intake, reconciliation and notification automation.
- Fixed-scope setup fees for a documented workflow, with acceptance criteria and a handover pack.

### C. Managed automation and advisory retainers
- Monthly workflow monitoring, exception handling, improvements and reporting.
- Business operations / growth intelligence reviews.
- Recurring support with explicit service levels, included usage, overage rules, cancellation and refund terms.

### D. AI micro-tools and metered API licensing
- Document extraction endpoints with schema validation.
- Compliance/invoice anomaly checks and webhooks.
- Per-document, per-batch or tiered API usage, with metering, quotas, cost controls and usage receipts.

### E. Data and API feeds
- Licensed, lawful, customer-authorized normalized operational data or event feeds.
- Webhook/API access with documented provenance, refresh frequency, data rights, retention and rate limits.
- Do not sell personal, confidential or third-party data without a lawful basis and explicit rights.

### F. Subscription software
- The existing FreightLedger reconciliation concept can become a subscription product only after the workflow is implemented, validated with design partners, secured, supported and measured.
- Subscription tiers, usage limits and support commitments must be clear; recurring billing must be cancellable and auditable.

### Proposed initial commercial packaging (hypotheses only)
- `$99` Starter Growth Report.
- `$249` Growth Strategy.
- `$399/month` Business Intelligence retainer.

These prices are unvalidated experiments, not market-verified rates, commitments or guaranteed earnings. Test willingness to pay with real prospects before committing to delivery scope. The first paid pilot market is the United States; Nigeria is the next commercial expansion stage, then worldwide.

## 3. End-to-end process that turns work into real money

1. **Find and qualify a buyer.** Define a specific business segment and costly problem. Record the prospect, source, consent/legitimate contact basis, discovery notes and next action.
2. **Scope the offer.** Specify deliverables, acceptance criteria, data access, deadline, price, currency, tax treatment, refund/cancellation terms and support boundary.
3. **Obtain the order.** Create a unique customer/order/invoice record. A proposal, lead, pipeline amount or signed order is not revenue.
4. **Initiate payment.** Use a supported payment provider's hosted checkout/invoice flow. Store the provider reference and an idempotency key. Never store card credentials or provider secrets in the APK.
5. **Verify provider confirmation.** Validate webhook signatures, provider account identity, amount, currency, order reference and event replay/idempotency. A client redirect or screenshot is not proof.
6. **Verify settlement.** Confirm that funds have actually settled to the business account or verified wallet; account for fees, reversals, refunds and chargebacks. A payment marked successful by a browser alone is not available cash.
7. **Post immutable double-entry accounting.** Record the verified settlement, fee, tax/liability treatment and customer/order link. Preserve source evidence and audit trail.
8. **Reconcile.** Match provider settlement/bank statement/wallet evidence to ledger entries; investigate unmatched, duplicated, partial, reversed and refunded payments.
9. **Report performance.** Produce revenue, expenses, gross margin, operating profit, tax liabilities and cash availability from reconciled entries—not editable dashboard numbers.
10. **Release funds only under policy.** Available business funds are calculated after fees, refunds, taxes, obligations and reserves. Operating expenses, hosting, subscriptions, transfers and other commitments require explicit owner approval under the existing policy.

Required evidence states stay separate: displayed/projected → payment initiated → provider-confirmed → independently settled → ledger-posted → reconciled revenue. Only the last reconciled state may count as actual revenue/profit. Wallet valuation is not business revenue.

## 4. Current implementation boundary

The current application contains business/opportunity planning, a BTC-focused wallet UI, transaction/journal foundations and financial policy tests. This does not establish a live card processor, bank connection, brokerage, full accounting platform, CRM/email/calendar integration or verified customer receipts. Do not claim those integrations exist.

The following fail-closed data-integrity changes are part of this candidate:
- Fresh workspace bootstrap starts with a zero profit reserve and no seeded wallet holdings, daily profit history, ventures, closed sales reports or income streams.
- Business venture and income-stream records distinguish projected amounts from actual amounts. Legacy/missing evidence status is treated as unverified.
- Business dashboards and income projections include business actuals only when the server marks the record `verified_from_ledger`.
- Wallet portfolio valuation includes only live on-chain assets with a recorded sync time. Unverified snapshots are labelled as such, excluded from portfolio totals and cannot be used by the transfer form.
- New venture creation records a plan and projections, not a paying customer, actual revenue, actual expense or validated market research.
- Regression tests cover empty financial bootstrap, exclusion of unverified wallet/income/sales data, and retention of projections separately from actuals.

### Existing-workspace caution

These changes alter new-workspace defaults and UI aggregation rules. They do not silently rewrite existing persisted workspaces. If legacy sample amounts such as a `$1,450` reserve or historical venture figures were already persisted, preserve them until a separately reviewed, narrowly fingerprinted reconciliation determines whether each is demo data or owner data. Do not zero, delete or migrate a real owner's records by assumption.

## 5. Stage 2 income-first delivery order (owner-approved sequence)

The Stage 2 execution order is explicitly income-first. Do not spend the final Android emulator verification gate while the income-generating product is still incomplete.

### Gate A — a sellable, deliverable offer
### First productized-service candidate (proposal only; not yet owner-approved)

- **Working title:** Invoice and Freight-Bill Variance Audit Pack.
- **Buyer:** US or Nigerian small businesses, freight forwarders, importers or finance teams that already handle invoices and freight bills.
- **Problem:** Manual comparison can miss duplicate charges, rate differences, quantity mismatches, unexplained fees and missing supporting documents.
- **Proposed deliverable:** A structured comparison workbook/report, exception list, source-document references and a concise review summary.
- **Input boundary:** Customer supplies only documents they are authorized to share. Redact unnecessary personal, banking and tax identifiers. No tax, legal, customs-brokerage or audit certification is implied.
- **Human review:** Jerry may assist with extraction and comparison, but a human must verify material discrepancies and approve the deliverable before customer release.
- **Pricing:** Not set. Establish USD/NGN price only after time/cost measurement and buyer validation; never invent a price or revenue forecast.
- **Acceptance:** Customer agrees the scope and sample format before purchase; completion and customer acceptance are recorded before revenue is considered earned under the applicable accounting policy.

This candidate is a hypothesis to validate, not evidence of market demand or a live service. Do not publish it, contact prospects, accept an order or charge a customer until the owner approves the final scope, price, terms, delivery capacity and lawful data-handling process.

- Define a narrow initial B2B offer with a real buyer, problem, scope, price, currency, turnaround, acceptance criteria, data-handling terms, refund/cancellation terms and support boundary.
- Prioritize productized services that can be delivered with current capabilities: document extraction/cleanup, invoice or freight-bill variance audit packs, and evidence-backed business growth research.
- Distinguish a catalog draft from an approved offer, a lead from a customer, a proposal from an order, and an order from revenue.
- Validate demand with actual prospect conversations and paid-pilot evidence. Do not fabricate customer demand or publish unsupported claims.

### Gate B — prospect-to-customer workflow
- Record prospect source, legitimate contact basis, segment, problem, qualification evidence, consent/preferences where applicable, next action and outcome.
- Generate owner-reviewed proposals and scopes from approved templates.
- Require explicit owner approval before outreach, proposal submission, contract acceptance, public claims or commitments.
- Persist order, customer, deliverable, acceptance and support records with owner isolation and audit history.
- Do not claim a CRM, email integration or autonomous outbound sales capability unless it is actually connected, implemented and tested.

### Gate C — payment-to-settlement-to-ledger
- Complete provider test-mode checkout, signed webhook verification, provider transaction lookup, amount/currency/order/account matching, replay protection and idempotent event processing.
- Complete independent settlement evidence, fee/refund/chargeback accounting, immutable double-entry journal posting and reconciliation.
- Separate projected pipeline, signed order, initiated checkout, provider-confirmed payment, settled funds, ledger-posted revenue and reconciled net profit.
- Keep live transactions disabled until provider onboarding, legal/compliance checks, owner-controlled credentials and a separately approved production release are complete.

### Gate D — fulfill, retain and measure
- Deliver the paid service/software with customer-authorized data access and recorded acceptance evidence.
- Track direct costs, provider/model usage, payment fees, refunds, taxes, support time and other operating expenses.
- Calculate gross margin and net profit only from reconciled records.
- Add repeatable subscription/retainer or metered-service workflows only after fulfillment, billing, cancellation and support behavior are implemented.
- Treat sponsorship pledges as receivables until receipt, settlement and reconciliation; treat airdrops as digital assets only after independent on-chain verification, never as dependable daily cash income.

### Gate E — sponsorship and airdrop pathways
- Implement the full discovery, source verification, eligibility, owner review/approval, submission/claim, evidence, receipt and reconciliation lifecycles defined in `docs/STAGE2_SPONSORSHIP_AIRDROP.md`.
- Add owner-scoped persistence, APIs, idempotency, audit trails and negative tests; a migration or specification alone is not a working feature.
- Never submit sponsorship applications, accept agreements, sign wallet transactions, connect wallets to unverified sites or spend funds without explicit owner authorization.

### Gate F — income evidence and commercial readiness
- Demonstrate at least one real, independently verified paid customer transaction in an appropriately authorized environment before claiming first revenue.
- Demonstrate repeatability across multiple completed transactions or billing periods before describing income as repeatable.
- Report gross receipts, settled receipts, fees, direct costs, refunds, taxes, gross margin and net profit separately.
- Keep the $100/day net-income objective as a business target, not a forecast or guarantee. Estimate it only from observed conversion, volume, pricing, fulfillment capacity, costs and reconciled results.

### Final Stage 2 verification — platforms, then Android emulators
- Complete code-level, API, database, security, financial, sponsorship, airdrop, fulfillment and regression testing before emulator verification.
- Verify the required Android 15/API 35, iOS, Windows and macOS compatibility; API 29 remains the Android minimum-compatibility check.
- Run Android API 29 and API 35 emulator suites as the final Stage 2 verification gate, after the income-generating product and all preceding checks are complete.
- Produce the installable Android APK only after the final gate, with signing/version continuity checks and no claim that a debug artifact is a production upgrade.
- If CI automatically queues an emulator workflow from an already-pushed commit, record it as an incidental run; do not use it to declare the final emulator gate complete or to reorder remaining implementation work.

## 6. Stage 2 security and final Android acceptance

Stage 2 remains open until all applicable gates pass on the exact candidate SHA:
- owner-only authentication and owner-scoped device enrollment;
- signed device challenges and Android Keystore key custody;
- replay prevention and server-side signature verification;
- encrypted memory exchange and recovery-envelope protections;
- revocation parity between Android signer and server verifier;
- API 29 and API 35 emulator smoke, including native instrumentation and recovery lifecycle tests;
- full HTTP middleware, tenant isolation, device revocation and migration/manifest tests;
- independent review, formal review-thread resolution and owner approval.

The Android API 29/API 35 smoke run for PR #209 is a separate candidate and must finish with recorded results. This financial-integrity branch requires its own CI and emulator verification. A passing debug build is not a production release and does not prove an upgrade can be installed over the phone's current APK.

No production database change, Firebase mutation, deployment, payment, paid resource, credential change, phone-data change or Emergency STOP change is authorized by this plan.

## 7. Overall eight-stage engineering roadmap

1. **Foundation & Private Storage** — merged baseline; preserve owner-scoped private storage and deletion protections.
2. **Stage 2 income-first product completion** — complete the sellable offer, customer, payment, settlement, ledger, fulfillment, sponsorship and airdrop systems; finish platform compatibility and run Android API 29/35 emulators last.
3. **Emergency STOP & Autonomous Execution Safety** — shared fail-closed stop/lease enforcement, execution approvals, real adapter evidence, recovery and audit.
4. **Device & Account Management** — owner-approved device enrollment/revocation, recovery, account lifecycle and safe upgrade continuity.
5. **Financial Systems** — payment-provider/bank integration, signed webhooks, settlement verification, immutable double-entry ledger, refunds/fees/taxes, reconciliation, P&L and available-funds policy.
6. **Global Sales & Business Expansion** — validate the US paid pilot, then Nigeria, then worldwide; productize services and only scale offers supported by customer evidence.
7. **Investor & Grant Implementation** — evidence-backed operating metrics, legal entity/eligibility review, data room, budgets and milestone reporting.
8. **APK & Final Production Release** — release signing, version continuity, migration/backup/rollback, security review, physical-device verification and owner-approved rollout.

Do not mark a stage complete until implementation, tests, independent review, owner approval, merge and the required release evidence are all present.
