# Jerry multi-provider live research setup

## Providers

Jerry has server-side adapters for three live search services:

| Provider | Secret name | Search source |
|---|---|---|
| Tavily | TAVILY_API_KEY | Tavily Search |
| Brave Search | BRAVE_SEARCH_API_KEY | Brave's own web index |
| Serper | SERPER_API_KEY | Google organic results through Serper |

At least two provider secrets must be configured for owner research review, research refresh, daily opportunity discovery, and Opportunity Radar. The server returns an unavailable response and does not issue search requests when fewer than two providers are configured.

## Configure secrets

1. Create provider accounts and API keys directly with the provider. Do not send keys in ChatGPT messages, commit them, or put them in Android/browser code.
2. In the Jerry hosting service's private environment-variable settings, add the secret names listed above for providers the owner has chosen to configure.
3. Set JERRY_DAILY_PROVIDER_OPERATION_LIMIT to a positive integer that the owner has explicitly approved.
4. Keep JERRY_PAID_SERVICES_ENABLED unset or set to 0 until the owner has separately approved hosted provider spending. The server-side spend gate blocks hosted provider requests unless it is exactly 1.
5. Redeploy/restart the service after configuring secrets.
6. While signed in as the owner, call GET /api/jerry/research/providers. It reports configured provider IDs and whether two-provider configuration is ready. It deliberately reports liveConnectivityVerified=false because configuration alone is not a live provider health check.
7. After the owner authorizes hosted spending and enables the spend gate, perform a small, owner-approved research test and verify the returned successfulResearchProviders and failedResearchProviders fields.

## Operational safeguards

- API keys are server-side only and are never returned by the status endpoint.
- One owner daily provider-operation reservation is made per configured adapter before a fan-out starts. Failed or ambiguous provider requests retain reservations.
- Provider calls share the owner's cancellation signal. Provider adapters have bounded request timeouts.
- A partial outage is reported and successful providers' sources may still be reviewed. All-provider failure returns no research result.
- Duplicate normalized URLs are merged while preserving every provider ID that returned the URL.
- Search-provider agreement is retrieval provenance, not independent publisher corroboration.
- Brave and Serper snippets are retrieved extracts, not proof that a claim is true. The evidence review still applies its quote, relevance, publisher, date, contradiction, and confidence checks.
- Jerry must never purchase credits, activate plans, or enable paid services without explicit scoped owner approval.

## API behavior

- GET /api/jerry/research/providers (authenticated): returns configured provider IDs, count, minimum count, paid-services gate state, and explicit false markers for credential exposure and live connectivity verification.
- POST /api/research/review (authenticated): requires two configured providers; saves provider success/failure summary with the owner research memory.
- Research refresh: requires two configured providers and carries the provider summary into the refreshed research snapshot.
- Daily opportunity discovery: requires two configured providers and returns provider coverage.
- POST /api/jerry/scan-opportunities (authenticated): requires two configured providers and returns provider coverage.

No provider key, subscription, credit purchase, or paid-service activation is provisioned by this code change.
