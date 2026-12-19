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

## 5. Stage 2 security and Android acceptance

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

## 6. Overall eight-stage engineering roadmap

1. **Foundation & Private Storage** — merged baseline; preserve owner-scoped private storage and deletion protections.
2. **Security & Android Verification** — current stage; finish owner/device/recovery/revocation gates and Android API 29/35 smoke.
3. **Emergency STOP & Autonomous Execution Safety** — shared fail-closed stop/lease enforcement, execution approvals, real adapter evidence, recovery and audit.
4. **Device & Account Management** — owner-approved device enrollment/revocation, recovery, account lifecycle and safe upgrade continuity.
5. **Financial Systems** — payment-provider/bank integration, signed webhooks, settlement verification, immutable double-entry ledger, refunds/fees/taxes, reconciliation, P&L and available-funds policy.
6. **Global Sales & Business Expansion** — validate the US paid pilot, then Nigeria, then worldwide; productize services and only scale offers supported by customer evidence.
7. **Investor & Grant Implementation** — evidence-backed operating metrics, legal entity/eligibility review, data room, budgets and milestone reporting.
8. **APK & Final Production Release** — release signing, version continuity, migration/backup/rollback, security review, physical-device verification and owner-approved rollout.

Do not mark a stage complete until implementation, tests, independent review, owner approval, merge and the required release evidence are all present.
