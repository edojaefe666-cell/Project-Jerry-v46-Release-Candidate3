# Jerry Online Phone — Engineering Plan and Cost Gate

**Requirement:** JERRY-COMMS-PHONE-001  
**Selected configuration:** UK mobile-range number (+44 7), cloud-hosted service, desired network egress city Birmingham, UK.  
**Current implementation state:** persistent database foundation committed; provider, number, Birmingham egress and Android calling client are not activated.

## 1. Owner-approved product direction

Jerry Online Phone is a cloud telephony capability, not a SIM in the Android handset. The UK number must remain reachable while the cloud provider is available, even when the Android application is closed. Jerry's Android app/browser client separately reports its presence as online, connecting or offline.

Required behaviour:

- Receive calls and SMS on a UK +44 7 mobile-range number.
- Place outbound calls and send SMS only within owner-authorized scopes.
- Route incoming calls to Jerry's authenticated live client when a registered device is online.
- If no authorized client is reachable, play the configured “NOT AVAILABLE” greeting and store the recording in Jerry's private encrypted storage.
- Show separate provider-number health and Android-client presence. Never display the handset as online merely because the carrier number is reachable.
- Retain missed-call, delivery and voicemail metadata, with owner-controlled retention and deletion.
- Notify the owner of missed calls, new messages, voicemail, provider outages and unusual usage.
- Provide a hard suspend/release path and an owner-controlled emergency stop.

## 2. Selected provider candidate

Twilio is the initial provider adapter candidate because it publishes UK mobile-number, voice and two-way SMS capabilities and supports programmable voice/webhooks. It is not yet connected to a Jerry production account.

A UK mobile-range number is not a guarantee of acceptance by WhatsApp or other third-party verification services. Jerry must not bypass KYC, geographic restrictions, OTP controls or platform terms. Do not use the number to impersonate a carrier subscriber or to create fake accounts. A provider-issued virtual number may be rejected by a third-party service.

## 3. Published Twilio UK price baseline

Prices below were checked on 29 November 2026 against Twilio's public UK pricing pages. They are USD list prices, before tax, carrier surcharges, exchange conversion or any account-specific discounts. Provider pricing can change.

| Charge | Published price |
|---|---:|
| UK mobile number rental | $2.50 / month |
| Incoming UK voice | $0.0100 / minute |
| Outgoing UK landline voice | $0.0158 / minute |
| Outgoing UK mobile voice | $0.0305 / minute |
| Incoming SMS | $0.0075 / segment |
| Outgoing SMS | $0.056 / segment |
| Browser/app voice leg | $0.0040 / minute |
| TURN relay, Europe | $0.40 / GB |

The minimum recurring number rental is therefore $2.50/month before usage and tax. SMS is billed per segment. Voicemail recording, storage, transcription, retention, media transfer, and any additional application hosting must be priced separately before activation; this document does not invent those charges.

References:
- https://www.twilio.com/en-us/sms/pricing/gb
- https://www.twilio.com/en-us/voice/pricing/gb
- https://www.twilio.com/en-us/guidelines/gb/regulatory
- https://www.twilio.com/en-us/guidelines/gb/sms

### UK regulatory onboarding

Twilio's UK mobile-number guidance for individuals requests government-issued proof of identity and allows the address to be anywhere in the world. It also requires a reachable, valid mobile contact number that was not itself acquired from a CPaaS provider. The number remains subject to inventory, account approval and the provider's current onboarding rules. Use truthful owner details and genuine documents only.

## 4. Birmingham cloud network constraint

The existing Render deployment platform does not currently list a UK or Birmingham service region. Its published regions are Oregon, Ohio, Virginia, Frankfurt and Singapore:
https://render.com/docs/regions

Consequently, a Render service cannot truthfully claim to have a Birmingham-origin public IP merely because Jerry's application setting says Birmingham. A separate egress gateway/proxy with a verifiable Birmingham geolocation would be needed. The gateway provider, region, static-IP option, logging/privacy terms, availability, and monthly/traffic charges must be assessed before selecting it.

Render's published dedicated outbound IP add-on is $100/month per IP set for eligible Pro workspaces and higher; it provides three IP addresses in a selected Render region, not a Birmingham region. It is not a solution to the Birmingham requirement by itself:
https://render.com/changelog/add-dedicated-outbound-ips-to-your-workspace

Do not route all Jerry traffic through an unreviewed proxy. The intended design is an explicit cloud egress policy for approved server-side traffic, with direct provider webhook ingress and private service-to-service authentication. Do not alter the owner's Android GPS or claim the handset's public IP has changed.

## 5. Persistence foundation

Migration `0030_jerry_online_phone.sql` adds owner-scoped tables for:
- provider number configuration and activation approval references;
- registered Android device presence and heartbeat;
- signed provider webhook inbox deduplication;
- encrypted SMS content and delivery metadata;
- call lifecycle metadata and voicemail object references;
- append-only phone audit events.

Migration `0031_jerry_phone_message_delivery_state.sql` permits delivery-state transitions while preventing changes to message identity and encrypted content.\n\nMigration `0032_jerry_phone_call_acceptance_grants.sql` stores hashed, short-lived, single-use incoming-call acceptance permits bound to the owner, approved device, active phone service and specific ringing call.

These migrations do not create a Twilio account, buy a number, receive live messages, route calls, store actual voicemail recordings, or create a Birmingham egress IP. They must pass CI and migration review before any deployment.

## 6. Required implementation sequence

1. **Provider adapter:** implement Twilio signature validation using the exact configured public webhook URL; reject unsigned or replayed callbacks; verify provider account and number ownership. Never trust a webhook body alone for billing or identity.
2. **Owner configuration:** authenticated, single-owner endpoints to view provider status, capabilities, number, usage and activation approval state. Do not expose provider secrets to the browser or APK.
3. **Inbound SMS:** persist only encrypted message body and encrypted endpoints; apply owner-scoped access, retention limits, abuse controls and audit events.
4. **Inbound calls:** use a short-lived, authenticated WebRTC/browser-app token; route only to the owner's active registered devices. Use voicemail when all devices are offline.
5. **Outbound calls/SMS:** require an explicit owner-authorized operation, rate limits, destination policy, spend ceiling and idempotency key. No autonomous bulk messaging, marketing or premium destinations.
6. **Voicemail:** encrypted private object storage, owner-only playback, retention controls, deletion audit, and no public object URLs.
7. **Presence:** Android heartbeat with signed device identity; derive online/connecting/offline from server-observed heartbeat expiry. A missed heartbeat must show offline, not silently assume availability.
8. **Android 10 client:** integrate the Twilio Voice SDK and Firebase Messaging, register owner-approved devices with short-lived tokens, build incoming-call notifications and accept/reject/audio controls, then connect the message inbox and voicemail playback. Request microphone/notification permissions only when needed. Native cellular call-control services are not substitutes for cloud VoIP.
9. **Verification:** unit/integration tests for signature spoofing, replay, tenant isolation, encryption, retention, call routing, offline fallback, emergency stop, provider outages and spend caps.

## 7. Financial and security approval gate

No number may be purchased, no paid provider account activated, no proxy/gateway purchased, no recurring subscription enabled, and no billable traffic intentionally generated until the owner approves a written activation request that states:

- exact provider and account owner;
- exact number and capabilities;
- one-time and monthly recurring charges;
- usage rates, estimated budget and hard spend limit;
- tax, currency conversion and renewal/cancellation terms;
- Birmingham egress provider, actual city/IP verification evidence and separate cost;
- data retention, recording, encryption and access rules;
- approval expiry and cancellation procedure.

The approval must be explicit, authenticated, scoped, revocable and auditable. No historical or general approval can be reused. The emergency stop overrides call routing, outbound messages and every queued external action.

## 8. Current status

- UK mobile-range number selected: **yes, as a design choice**.
- Twilio chosen as initial provider candidate: **yes, not connected**.
- Persistent database groundwork: **committed, not yet CI/migration verified**.
- UK number purchased or assigned: **no**.
- Calls/SMS/voicemail live: **no**.
- Birmingham cloud egress provisioned or verified: **no**.
- Paid activation or spending approved: **no**.

## 9. Implemented code foundation (not yet deployed)

The development branch now contains:
- `src/lib/jerryPhoneProvider.ts`: Twilio request-signature validation, AES-256-GCM field encryption and delivery-status normalization.
- `src/routes/jerryPhone.ts`: authenticated read-only service status, approved-device presence heartbeat, owner-only encrypted SMS inbox, signed inbound-SMS webhook and signed SMS delivery-status callback.
- `src/components/JerryPhonePanel.tsx`: Jerry workspace screen showing provider-number status separately from app online/offline presence, plus the owner-only SMS inbox and paid-activation lock.
- `src/App.tsx` and `src/lib/types.ts`: add the Online Phone workspace tab.
- `src/lib/jerryPhoneProvider.test.ts`: unit coverage for signature verification, tampering, encryption envelope and delivery-state mapping.
- `server.ts`: mounts the router at `/api/jerry/phone`.
- `package.json`: adds the provider security tests to the test suite.
- `drizzle/0030_jerry_online_phone.sql` and `0031_jerry_phone_message_delivery_state.sql`: persistence and encrypted-message immutability controls.

### Required secret configuration (not set by this change)

- `TWILIO_ACCOUNT_SID`: Twilio account SID, stored only as a cloud secret.
- `TWILIO_AUTH_TOKEN`: Twilio auth token, stored only as a cloud secret.
- `TWILIO_API_KEY_SID` and `TWILIO_API_KEY_SECRET`: server-side API key credentials used only to mint 60-second incoming-only Voice SDK tokens.
- `TWILIO_PUSH_CREDENTIAL_SID`: Twilio Push Credential SID (`CR...`) linked to the Firebase Cloud Messaging v1 project. Keep it server-side; the Voice token endpoint fails closed until this is configured.
- `JERRY_PHONE_TWILIO_INBOUND_SMS_WEBHOOK_URL`: exact public HTTPS URL configured for the Twilio inbound SMS webhook, including path and any query string.
- `JERRY_PHONE_TWILIO_SMS_STATUS_WEBHOOK_URL`: exact public HTTPS URL configured for Twilio SMS status callbacks.
- `JERRY_PHONE_TWILIO_VOICE_INBOUND_WEBHOOK_URL`: exact public HTTPS URL configured for inbound voice callbacks.
- `JERRY_PHONE_TWILIO_VOICEMAIL_WEBHOOK_URL`: exact public HTTPS URL configured for completed voicemail recording callbacks.
- `JERRY_PHONE_TWILIO_VOICE_ACTION_WEBHOOK_URL`: exact public HTTPS URL configured as the TwiML Record action callback.
- `JERRY_PHONE_DATA_ENCRYPTION_KEY`: base64-encoded random 32-byte AES key, held only in the cloud secret manager and backed up/recovered under Jerry's key-management policy.

Do not put any of these values in Android assets, source control, client JavaScript, logs or support tickets. A missing secret causes webhook processing to fail closed.

### Current API surface

- `GET /api/jerry/phone/status`: owner-authenticated, no-store status. Device presence becomes offline when its last heartbeat is older than 90 seconds.
- `GET /api/jerry/phone/messages`: owner-only SMS inbox; encrypted fields are decrypted server-side for this no-store response.
- `POST /api/jerry/phone/presence/heartbeat`: owner-authenticated heartbeat from a device registration that is already approved. This endpoint updates presence only.
- `POST /api/jerry/phone/webhooks/twilio/sms/inbound`: signature-verified inbound SMS; encrypted phone endpoints and body are persisted; webhook event IDs are deduplicated.
- `POST /api/jerry/phone/webhooks/twilio/sms/status`: signature-verified outbound-message delivery callback. No outbound sender is currently enabled.
- `POST /api/jerry/phone/webhooks/twilio/voice/inbound`: signature-verified incoming call; answers with the “NOT AVAILABLE” notice and a maximum 120-second voicemail recording prompt. Live app answering is not yet implemented.
- `POST /api/jerry/phone/webhooks/twilio/voice/action`: signature-verified Record action callback, which closes the call record even when the caller leaves no message.
- `POST /api/jerry/phone/webhooks/twilio/voicemail/recording`: signature-verified recording callback; downloads media only from the expected Twilio recording URL, encrypts it with AES-256-GCM and copies it to Jerry's private object storage.
- `GET /api/jerry/phone/calls`: owner-only call history.
- `GET /api/jerry/phone/voicemails`: owner-only voicemail index.
- `POST /api/jerry/phone/voice/token`: issues a 60-second incoming-only Twilio Voice token only to an active, owner-approved device whose heartbeat is fresh and online, and only when `TWILIO_PUSH_CREDENTIAL_SID` is configured; the token includes that FCM push credential and has no outgoing grant.\n- `POST /api/jerry/phone/voice/accept/authorize`: issues a 30-second random permit for one specific inbound call in `ringing` state, after checking owner identity, approved/online device, active voice service and emergency stop. Only the permit hash is stored.\n- `POST /api/jerry/phone/voice/accept/consume`: atomically consumes that permit once, rechecking device approval, fresh presence, active voice service, call state and emergency stop immediately before the native client attempts acceptance.
- `GET /api/jerry/phone/voicemails/:callId/audio`: owner-scoped private retrieval; audio is decrypted server-side and returned with no-store headers.

### Explicitly not complete

The current code does **not** yet:
- purchase, reserve or activate a phone number;
- provision Twilio resources or perform paid API requests;
- send outbound SMS or place outbound calls;
- answer or route incoming voice calls;
- provide a live inbound Dial/Client route or end-to-end verified live-call service. Native Twilio invite retention, owner-triggered accept/reject controls, microphone permission gating, call-state reporting and explicit hang-up are now implemented as development scaffolding, but the current inbound webhook remains voicemail-only;
- configure Birmingham egress or verify an IP geolocation;
- render a Jerry Online Phone screen in the Android app.

These are remaining engineering tasks, not capabilities to imply from the database and webhook foundation. Provider webhook handling must pass CI and deployment security review before any production configuration is attempted.

### Inbound voice and voicemail implementation notes

Inbound Twilio calls now have a voicemail-only fallback while Jerry's live app calling client is unfinished. The caller hears a clear “NOT AVAILABLE” notice, then may leave a message for up to 120 seconds. The recording callback is signature-verified; the recording URL is restricted to the expected Twilio account and recording SID; media downloads are bounded; voicemail audio is AES-256-GCM encrypted before upload to the existing private Neon object-storage bucket. The owner-only playback endpoint decrypts only after verifying the authenticated account owns the call. No public storage URL is returned. The backend can issue a 60-second incoming-only Voice SDK token to an online, approved device only when the server-side FCM Push Credential SID is configured; the token carries that push credential SID and does not grant outgoing calling.

Required voice callbacks must be configured as exact HTTPS URLs in the cloud secret manager. The existing `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, and `JERRY_STORAGE_BUCKET` storage configuration must also be available. Missing configuration fails closed. The caller hears “NOT AVAILABLE” and is asked to leave a message after the beep. Voicemail retention/deletion controls and Twilio-side recording cleanup still need implementation. The encrypted recording ingestion and owner-scoped playback foundation are implemented in the backend, but must still pass the current CI and deployment security review.

**Important distinction:** this delivers inbound calls to voicemail, not a live Jerry conversation. The Android app cannot yet answer a live Twilio call or place an outbound call. The server token endpoint is a foundation only; the browser/Android Voice SDK client and incoming call UI are not yet connected. Those require the Voice SDK/WebRTC client, short-lived owner-bound access tokens, call routing/presence handling, scoped per-call owner approval and Android 10 incoming-call UI. Outbound calling remains disabled.


### Native FCM invite-receive foundation (partially connected)

The Android branch now contains `JerryTwilioMessagingService`, registered for Firebase Messaging. It passes FCM data payloads to Twilio Voice SDK `Voice.handleMessage`, retains a received `CallInvite` in process memory, clears it when Twilio reports cancellation, and posts a generic notification that opens Jerry for review. It deliberately exposes no notification-level answer/reject action and performs no automatic call control.

This is only the invite-receive foundation:
- No Firebase project configuration or valid `google-services.json` is present; real FCM delivery is not configured or verified.
- An owner-triggered registration flow now requests the backend's short-lived incoming-only token and invokes `Voice.register` through the trusted Android bridge, but end-to-end registration is not verified because Firebase and Twilio push credentials are not configured.
- No native accept/reject screen or call audio lifecycle is wired yet.
- Android 13+ notification permission must be requested by an owner-facing UI before notifications can appear; this service does not silently request it.
- Pending invites are held only in process memory and are lost if Android kills the app process. They are not persisted to disk.
- Live phone routing remains disabled; inbound calls continue to receive the configured voicemail fallback.

Twilio SDK reference: `Voice.handleMessage(Context, Map<String,String>, MessageListener)`, with `onCallInvite` and `onCancelledCallInvite` callbacks. The SDK documentation requires keeping the invite object alive until accepted, rejected, or cancelled.

The trusted Android WebMessage bridge also exposes the owner-triggered `requestIncomingCallNotifications` command. On Android 13 and newer it invokes the system notification permission prompt and returns the grant result to the requesting trusted main-frame UI; on Android 10–12 it reports that no runtime notification permission is required. Jerry does not request this permission silently at app startup.

The Online Phone panel now shows an Android-only **Allow alerts** control when the native bridge is present. It calls `requestNativeIncomingCallNotifications` only after the owner taps it and displays the resulting permission state. This permission only enables the operating system to display the generic incoming-invite notification; it does not register the device with Twilio or enable call answering.

### Owner-triggered native FCM registration foundation

The Android trusted bridge now accepts a short-lived incoming-only Twilio Voice access token and performs the SDK's FCM registration natively. It obtains the Firebase Messaging token inside Android and calls `Voice.register(accessToken, RegistrationChannel.FCM, fcmToken, RegistrationListener)`; the FCM token is not returned to the WebView. The Online Phone panel requests the access token only after the owner taps **Register device**, and the backend still checks the active phone service, approved device, fresh online heartbeat, configured Twilio credentials and emergency stop before issuing it. The panel also requires notification permission first.

This is not a production-ready live-call path yet. The repository has no Firebase project configuration, and no valid `google-services.json` or Twilio Push Credential is configured. Consequently, actual FCM token retrieval and Twilio registration cannot succeed until the owner supplies valid project configuration and the backend secrets are securely provisioned. No placeholder configuration has been added. The incoming-call invite notification opens Jerry for review; the native development scaffold now includes explicit owner Answer/Reject controls and call lifecycle callbacks, but it is not end-to-end usable until Firebase/Twilio push configuration and separately approved live routing are supplied. Inbound voice remains voicemail-only.

The Firebase messaging service now marks the Twilio registration as stale whenever Firebase rotates the FCM token. A successful owner-triggered Voice.register clears that marker. The app does not reuse an expired Voice token or automatically register in the background; after a token change, the owner must reopen Online Phone and explicitly register again so the backend can issue a fresh, approved incoming-only token.

Before calling the SDK, the native bridge parses the backend JWT claims and checks the expected Jerry identity shape, Twilio account/key identifiers, incoming grant, push-credential SID and short expiry window. The backend remains the token issuer and Twilio performs its own signature validation during registration; this local check is an additional fail-closed guard, not a replacement for server authentication.


### Native incoming-call lifecycle scaffold (not live routing)

The Android development branch now includes:
- Twilio FCM invite retention in process memory, cancellation handling, and a private app broadcast to the trusted Jerry activity.
- A pending-call event that survives WebView startup/reload, without writing call invites or caller data to disk.
- Explicit owner Answer and Reject controls in the Jerry phone panel; opening the notification alone never answers.
- Before Answer can consume the server's call-specific, 30-second, single-use permit, Jerry requests microphone access from the trusted Android WebView. If permission is denied, the permit is not requested or consumed.
- Native acceptance requires the matching retained CallInvite and already-granted Android microphone permission. Twilio call listener callbacks report connecting, connected, reconnecting, failed and disconnected states.
- Explicit Hang up calls the Twilio SDK disconnect method; activity destruction also attempts safe call cleanup.

**Important routing boundary:** the current inbound Twilio webhook intentionally still tells callers “NOT AVAILABLE” and offers voicemail. It does not return a live Dial/Client instruction, so this webhook does not yet deliver incoming client invites to the Android app. Do not infer live call answering from the native scaffold. Do not change the caller greeting or routing without separate owner direction. Firebase project configuration, Twilio Push Credential SID, provider resources, live routing approval and end-to-end tests remain outstanding. No number has been purchased or activated, and no paid resources are enabled.
