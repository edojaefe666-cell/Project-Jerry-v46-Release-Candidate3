# Jerry cross-platform product and commercial architecture

Status: required Stage 2 acceptance contract. This document does not claim that all clients exist or are released.

## Product rule

Jerry is one coordinated product with shared identity, authorization, memory, goals, customer/prospect records, offer catalogue, canonical commerce orders, payment-provider records, settlement/reconciliation, double-entry journal, fulfilment evidence and financial reporting. Clients are platform-specific interfaces to these shared services. Do not create separate CRMs, customer identities, payment ledgers, financial engines or payout rails for individual platforms.

Required operating targets:

- macOS
- Android 15 (API 35); retain Android API 29 compatibility verification where required by the Stage 2 release gate
- Windows
- iOS

The same owner-controlled account and tenant-scoped data must be available across supported clients. Device registration, session revocation, step-up authentication and permission prompts must remain consistent with the shared security model.

## Current repository evidence and gap

At this candidate revision, the repository contains an `android-native/` project and a shared TypeScript/React/Vite application. The inspected repository tree does not contain dedicated `ios/`, `macos/` or `windows/` native project directories. A responsive browser experience can be used as a cross-platform access surface, but it is not proof of installable native clients, offline/background execution, platform-specific integrations or app-store readiness.

Therefore:
- Android native project presence is not proof of Android 15 device acceptance; emulator/device build, install and workflow tests must pass.
- The shared web application can be validated in current Safari/iOS, macOS browsers and Windows browsers, but browser validation must be reported separately from native packaging.
- iOS, macOS and Windows native packages remain unimplemented until their project/build/signing/test evidence exists.
- Do not label a platform "supported" based only on source compatibility or a successful build on another operating system.

## Shared service boundary

All clients must use the same authenticated API/service boundary. The server remains authoritative for:
- owner and tenant authorization, device trust, approvals and audit events;
- customer/prospect lifecycle, consent/suppression and owner-approved outreach;
- offer eligibility, pricing, order creation and fulfilment state;
- payment-provider checkout, verified webhooks, settlement and refunds;
- reconciliation, journal posting, revenue recognition, cost allocation and net-profit reporting;
- sponsorship/grant/airdrop evidence and the distinction between opportunities, pledges, settled funds and verified token receipts.

Clients may cache presentation data, but must not locally invent financial state, bypass approval gates, hold provider secrets or authorize withdrawals. Sensitive actions require server-side authorization and immutable audit evidence. A device being online or authenticated does not itself authorize an external commitment or financial action.

## Commercial reach across platform ecosystems

Jerry must support discovery, qualification, conversion, fulfilment and retention for legitimate customers and income channels that can be reached from different platforms and marketplaces, including:

- direct business websites and customer referrals;
- app stores and software marketplaces, subject to each store's rules;
- SaaS, API, integration and developer ecosystems;
- productized AI, automation, integration and professional services;
- subscriptions, maintenance and recurring support;
- affiliate/referral programmes with disclosed relationships and valid terms;
- open-source bounties, grants, sponsorships and innovation pilots;
- digital products, templates, reports and other lawful software assets.

A platform is a route to customers, not an automatic source of income. Each channel needs source verification, geographic and applicant eligibility, platform-policy review, fees, tax handling, customer consent, delivery capability and verified settlement. Do not scrape restricted services, spam prospects, misrepresent capabilities, or submit applications/accept terms without owner authorization. Keep the zero-operating-budget rule unless the owner approves a specific cost.

## Delivery sequence

1. **Shared responsive client:** verify core customer, commercial and owner-control workflows in supported desktop and mobile browsers. Add installable PWA capabilities only where the actual platform supports them; document limitations.
2. **Android:** build, install and test the native client on API 29 and API 35, including shared authentication/state, device security, customer workflows and financial read-only views.
3. **iOS:** establish an iOS project, signing/build pipeline and simulator/device tests; verify permissions, secure storage, notifications and platform policy.
4. **macOS:** establish a signed macOS package and tests for secure storage, updates, permissions, accessibility and shared workflows.
5. **Windows:** establish a signed Windows package and tests for secure storage, updates, permissions, accessibility and shared workflows.
6. **Cross-device convergence:** test one owner account and one customer/order journey across all four platform clients; verify revocation, conflict handling, audit continuity and financial consistency.

This sequence may overlap where safe, but no platform can inherit another platform's pass status. Packaging/signing credentials must be owner-controlled. Do not spend money on signing, store accounts, hardware or services without explicit owner approval.

## Platform acceptance matrix

| Platform | Minimum evidence before claiming support |
|---|---|
| Android 15 | Native build; API 35 emulator/device install; authentication; secure storage; permission and lifecycle tests; shared customer/order state; API and security tests |
| iOS | iOS build and signed install; supported simulator/device tests; secure storage; permissions/background behavior; shared customer/order state; API and security tests |
| macOS | macOS build and signed install; supported macOS tests; secure storage; permissions/accessibility/update tests; shared customer/order state; API and security tests |
| Windows | Windows build and signed install; supported Windows tests; secure storage; permissions/accessibility/update tests; shared customer/order state; API and security tests |

For every platform, additionally test:
- customer discovery and qualification with consent/suppression safeguards;
- owner-reviewed offers and order creation;
- payment status and settlement evidence read from the shared server;
- delivery, refunds/disputes and customer support state;
- read-only financial reporting and evidence-gap visibility;
- session/device revocation and audit continuity;
- offline/reconnect and concurrent edits without duplicate orders or financial events.

## Release truth

Report each platform independently as `NOT_STARTED`, `IN_PROGRESS`, `BUILD_VERIFIED`, `INSTALL_VERIFIED` or `WORKFLOW_VERIFIED`. Only `WORKFLOW_VERIFIED` counts toward the Stage 2 platform gate. A web browser pass is reported as browser/PWA coverage, never as a native-client pass.

The commercial acceptance gate is separate: platform availability does not prove customers, revenue or profit. The $100/day net-profit target remains NOT PROVEN until repeatable customer-to-settled-cash-to-reconciled-journal-to-net-profit evidence is independently verified. The later $1,440/day target must use the same shared commercial and financial engine.

## Shared web-app install surface (initial implementation)

The shared Vite client now includes `public/manifest.webmanifest`, a scalable `public/jerry-app-icon.svg`, and document metadata linking the manifest, theme color, mobile viewport safe-area support and mobile web-app launch hints. This is a browser-install surface only. No service worker or offline data cache is introduced; authenticated workspace, customer and financial data must continue to come from the server and must not be cached indiscriminately on shared devices.

Validation still required before claiming installability on a given browser/OS: serve the production build over HTTPS, verify manifest and icon fetches, test the browser's install/Add to Home Screen flow, verify standalone launch and safe-area layout, and confirm sign-in/session revocation. Safari/iOS may require a platform-specific raster touch icon and native packaging; this SVG manifest icon alone does not prove iOS home-screen polish or App Store support. The web-app manifest does not replace the dedicated iOS, macOS or Windows native projects.

## Platform-neutral commercial workspace contract

The shared client contract is implemented in `src/lib/commerceWorkspace.ts`. It composes the existing authenticated offer, prospect, customer and order API operations into one typed snapshot for any platform shell. It uses partial-failure reporting so a failed API section is never silently presented as an empty customer or order pipeline. The snapshot explicitly keeps outbound messaging, checkout, payment actions and withdrawals disabled; it does not confer financial authority.

Prospect review and contact permission are separate: unknown permission may be queued for owner review but cannot be contacted. Contact eligibility requires explicit opt-in or a public business contact classification, and suppression always blocks contact. This is a client-side convenience policy only; server-side authorization and consent enforcement remain mandatory.

Contract tests cover complete/partial/unavailable service responses, disabled financial actions, and prospect permission/suppression rules. The tests are included in the repository's standard `npm test` script. This is a shared data contract, not yet a complete cross-platform UI or evidence that any native client is shipped.

The concrete web-client adapter `src/lib/gscCommerceWorkspaceAdapter.ts` now binds that contract to Jerry's existing authenticated offer, prospect, customer and order endpoints. Platform-specific shells can reuse the same adapter contract and snapshot semantics; they must not create independent customer or payment records.

## Shared authenticated transport contract

The platform-neutral authenticated transport is defined in `src/lib/platformApiContract.ts`. A native or browser shell supplies its current identity session, a current-UID reader and its platform fetch implementation. The contract validates a clean HTTPS backend origin, restricts requests to canonical `/api/` paths, obtains an identity-bound ID token, checks that the initiating identity is still active after token refresh, requires idempotency keys for writes, and rejects redirects. Tests in `src/lib/platformApiContract.test.ts` cover origin validation, authenticated request construction, identity changes, route restrictions, missing sessions and write idempotency. The contract is included in the standard test script.

This module is an adapter boundary, not a platform sign-in implementation. Each native shell still needs a verified identity-provider integration and must supply a trustworthy current-session/UID source. Server-side authorization, tenant scoping, device trust and owner approvals remain authoritative; a valid client token alone does not grant owner privileges.

## Android web-shell transport integration

The existing Android application hosts the bundled React client in a WebView and obtains Google credentials through Android Credential Manager, then completes Firebase sign-in in the shared web client. Authenticated HTTPS `/api/` calls from the web client now pass through the same platform-neutral transport contract in `src/lib/platformApiContract.ts`. The Android shell supplies no separate customer identity, commerce API, payment state or ledger. The configured `VITE_API_BASE_URL` remains the HTTPS backend origin; the native app contains no backend secret.

This integration is conditional on a signed-in Firebase identity and an HTTPS API origin. Local development and existing `Request`-object call paths retain the previous transport path. Android API 29/API 35 builds, install tests and end-to-end owner/customer workflow tests remain required; source integration alone is not a platform acceptance pass.
