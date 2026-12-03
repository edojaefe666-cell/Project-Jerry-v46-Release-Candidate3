# Google Search Console and Analytics OAuth

This is an owner-only, read-only OAuth connection foundation. It does not publish content, change Search Console properties, modify Analytics settings, or authorize paid services.

## Server configuration

Set these values only in the backend secret manager:

- `JERRY_OWNER_UID`: the configured owner's Firebase UID.
- `JERRY_GOOGLE_OAUTH_CLIENT_ID`: Google OAuth web client ID.
- `JERRY_GOOGLE_OAUTH_CLIENT_SECRET`: Google OAuth client secret.
- `JERRY_GOOGLE_OAUTH_REDIRECT_URI`: the exact HTTPS redirect/relay URI registered in Google Cloud Console.

The configured redirect URI is canonicalized and must use HTTPS without URL credentials or a fragment. The value used in the authorization request and token exchange comes from this server configuration; clients cannot override it.

The encryption keyring must already be configured using the existing `JERRY_INTEGRATION_ENCRYPTION_KEYRING` and `JERRY_INTEGRATION_ENCRYPTION_KEY_VERSION` settings. Do not generate or rotate production keys as part of connecting an account.

## Supported providers and scopes

- `google_search_console`: `https://www.googleapis.com/auth/webmasters.readonly` plus `openid`.
- `google_analytics`: `https://www.googleapis.com/auth/analytics.readonly` plus `openid`.

The server rejects any unexpected, missing, or broader granted scope set. No write scopes are allowed.

## Authenticated owner flow

All endpoints require the normal Firebase bearer-token authentication middleware and the authenticated UID must equal `JERRY_OWNER_UID`.

1. The owner client calls `POST /api/integrations/google/oauth/:provider/:integrationId/start`, where provider is one of the two values above and integrationId is an opaque 8–128 character identifier matching `[A-Za-z0-9_-]`.
2. The client receives a short-lived authorization URL and sends the owner's browser to Google. Google consent remains a user action.
3. Google redirects to the exact configured redirect URI. That redirect/relay page must return the authorization `code` and `state` to the authenticated owner client without logging either value or exposing them to analytics/third-party scripts.
4. The authenticated client submits only `{ "code": "...", "state": "..." }` to `POST /api/integrations/google/oauth/:provider/:integrationId/callback`. The backend validates the authenticated owner, provider/integration binding, one-time state, exact redirect URI, PKCE verifier, Google token signature and claims, and nonce before storing anything.

The callback relay is not implemented as a public unauthenticated endpoint. Do not change it to trust a client-supplied owner UID or arbitrary redirect URI. If the client cannot preserve the owner's authenticated session across the Google redirect, implement a separately reviewed secure relay/session design before enabling the connection UI.

## Storage and emergency stop

Access and refresh tokens are encrypted server-side using the versioned integration credential keyring and stored through the owner-scoped credential store. Raw tokens and client secrets are never returned to the client. A successful connection creates an audit record.

The local and shared Jerry emergency stops block both authorization initiation and callback processing. Shared execution-control storage errors fail closed. Rate limits are enforced using the shared owner rate-limit store.

## Current limitations

This PR supplies the authenticated server-side start and callback primitives. It does not yet implement the browser redirect/relay page, Android connection UI, token refresh/revocation lifecycle, or provider API reads. No Google account is connected until those client pieces exist and the owner completes Google's consent. Do not mark an integration connected manually.
