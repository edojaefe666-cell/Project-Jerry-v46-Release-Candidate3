import { Router } from 'express';
import { createOAuthPkceMaterial, matchesOAuthNonce, OAUTH_READ_ONLY_SCOPES } from '../lib/integrationOAuthState.ts';
import { exchangeGoogleAuthorizationCode, verifyGoogleIdToken } from '../lib/googleOAuth.ts';
import { encryptIntegrationCredential } from '../lib/integrationCredentialCrypto.ts';
import { persistOAuthState, consumeOAuthState } from '../db/integrationOAuthStateStore.ts';
import { saveConnectedIntegrationCredential } from '../db/integrationCredentialStore.ts';
import { createSharedOwnerRateLimiter } from '../db/rateLimitStore.ts';
import { acquireSharedExecutionLease, readSharedExecutionControl } from '../db/executionControl.ts';
import { SecurityStore } from '../lib/securityStore.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';

export const googleOAuthRouter = Router();
googleOAuthRouter.use(requireAuth);
const localSecurityStore = new SecurityStore();

type GoogleProvider = 'google_search_console' | 'google_analytics';
const providers = new Set<GoogleProvider>(['google_search_console', 'google_analytics']);

function getOwnerUid(req: AuthRequest): string | null {
  const configuredOwner = process.env.JERRY_OWNER_UID?.trim();
  const authenticatedOwner = req.user?.uid?.trim();
  if (!configuredOwner || !authenticatedOwner || configuredOwner !== authenticatedOwner) return null;
  return authenticatedOwner;
}

function readGoogleConfiguration(): { clientId: string; clientSecret: string; redirectUri: string } | null {
  const clientId = process.env.JERRY_GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.JERRY_GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const redirectUri = process.env.JERRY_GOOGLE_OAUTH_REDIRECT_URI?.trim();
  if (!clientId || !clientSecret || !redirectUri || clientId.length > 512 ||
      clientSecret.length > 2048 || redirectUri.length > 2048) return null;
  try {
    const parsed = new URL(redirectUri);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash) return null;
    return { clientId, clientSecret, redirectUri: parsed.toString() };
  } catch { return null; }
}

async function ownerAndStopGuard(req: AuthRequest, res: import('express').Response): Promise<string | null> {
  const ownerUid = getOwnerUid(req);
  if (!ownerUid) {
    res.status(403).json({ error: 'Only the configured Jerry owner may connect Google integrations.' });
    return null;
  }
  if (process.env.JERRY_EMERGENCY_STOP === '1') {
    res.status(423).json({ error: 'Jerry emergency stop is active; integrations are suspended.' });
    return null;
  }
  try {
    if (localSecurityStore.getEmergencyStop().stopped) {
      res.status(423).json({ error: 'Jerry emergency stop is active; integrations are suspended.' });
      return null;
    }
    const control = await readSharedExecutionControl();
    if (control.stopped) {
      res.status(423).json({ error: 'Jerry emergency stop is active; integrations are suspended.' });
      return null;
    }
  } catch {
    res.status(503).json({ error: 'Jerry execution control is unavailable; integration changes are blocked.' });
    return null;
  }
  return ownerUid;
}

googleOAuthRouter.post(
  '/:provider/:integrationId/start',
  createSharedOwnerRateLimiter('google-oauth-start', 10, 15 * 60 * 1000),
  async (req: AuthRequest, res) => {
    const ownerUid = await ownerAndStopGuard(req, res);
    if (!ownerUid) return;
    const provider = req.params.provider as GoogleProvider;
    const integrationId = req.params.integrationId;
    const config = readGoogleConfiguration();
    if (!providers.has(provider) || !/^[A-Za-z0-9_-]{8,128}$/.test(integrationId) || !config) {
      res.status(503).json({ error: 'Google OAuth is unavailable or the requested integration is unsupported.' });
      return;
    }
    try {
      const scopes = [...(OAUTH_READ_ONLY_SCOPES[provider] ?? [])];
      const material = createOAuthPkceMaterial({
        context: { ownerUid, provider, integrationId },
        redirectUri: config.redirectUri,
        scopes,
      });
      await persistOAuthState({ material, authenticatedOwnerUid: ownerUid });
      const authorization = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authorization.search = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: 'code',
        scope: scopes.join(' '),
        state: material.state,
        nonce: material.nonce,
        code_challenge: material.codeChallenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
      }).toString();
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
      res.status(201).json({
        authorizationUrl: authorization.toString(),
        provider,
        integrationId,
        expiresAt: material.expiresAt,
        scopes,
      });
    } catch {
      res.status(503).json({ error: 'A secure Google authorization transaction could not be created.' });
    }
  },
);

googleOAuthRouter.post(
  '/:provider/:integrationId/callback',
  createSharedOwnerRateLimiter('google-oauth-callback', 10, 15 * 60 * 1000),
  async (req: AuthRequest, res) => {
    const ownerUid = await ownerAndStopGuard(req, res);
    if (!ownerUid) return;
    const provider = req.params.provider as GoogleProvider;
    const integrationId = req.params.integrationId;
    const body = req.body as Record<string, unknown> | undefined;
    if (!providers.has(provider) || !/^[A-Za-z0-9_-]{8,128}$/.test(integrationId) ||
        !body || typeof body !== 'object' || Array.isArray(body) ||
        Object.keys(body).some(key => key !== 'code' && key !== 'state') ||
        typeof body.code !== 'string' || body.code.length < 8 || body.code.length > 4096 ||
        typeof body.state !== 'string' || body.state.length < 32 || body.state.length > 256) {
      res.status(400).json({ error: 'The Google OAuth callback payload is invalid.' });
      return;
    }
    const config = readGoogleConfiguration();
    if (!config) {
      res.status(503).json({ error: 'Google OAuth is not configured.' });
      return;
    }
    let successPayload: { connected: true; provider: GoogleProvider; integrationId: string; grantedScopes: string[]; expiresAt: string } | null = null;
    try {
      // Hold the shared stop-row lease across code exchange and credential persistence.
      // Owner stop takes FOR UPDATE and therefore cannot commit during this protected section.
      const executionLease = await acquireSharedExecutionLease();
      try {
      const transaction = await consumeOAuthState({
        rawState: body.state,
        authenticatedOwnerUid: ownerUid,
        context: { provider, integrationId },
        exactRedirectUri: config.redirectUri,
      });
      if (!transaction) {
        res.status(400).json({ error: 'Google authorization state is invalid, expired, mismatched, or already used.' });
        return;
      }
      const tokens = await exchangeGoogleAuthorizationCode({
        code: body.code,
        codeVerifier: transaction.codeVerifier,
        redirectUri: transaction.redirectUri,
        clientId: config.clientId,
        clientSecret: config.clientSecret,
      });
      await verifyGoogleIdToken({
        idToken: tokens.id_token,
        clientId: config.clientId,
        expectedNonceSha256: transaction.nonceSha256,
      }).then(claims => {
        if (!matchesOAuthNonce(transaction.nonceSha256, claims.nonce)) {
          throw new Error('Google identity nonce did not match the owner authorization transaction.');
        }
      });
      const grantedScopes = tokens.scope.split(/\s+/).filter(Boolean);
      const requestedScopes = transaction.scopes;
      if (requestedScopes.length !== grantedScopes.length ||
          requestedScopes.some(scope => !grantedScopes.includes(scope)) ||
          grantedScopes.some(scope => !requestedScopes.includes(scope))) {
        res.status(403).json({ error: 'Google did not grant the complete requested read-only scope set.' });
        return;
      }
      const expiresAt = new Date(Date.now() + tokens.expires_in * 1000).toISOString();
      const credentialPayload = JSON.stringify({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        token_type: tokens.token_type,
        scope: grantedScopes,
        expires_at: expiresAt,
      });
      const envelope = encryptIntegrationCredential(transaction.context, credentialPayload);
      // Recheck process-local/out-of-band stops immediately before the durable write.
      // The shared database stop remains protected by executionLease until finally.
      if (process.env.JERRY_EMERGENCY_STOP === '1' || localSecurityStore.getEmergencyStop().stopped) {
        res.status(423).json({ error: 'Jerry emergency stop is active; integration changes are suspended.' });
        return;
      }
      await saveConnectedIntegrationCredential({
        authenticatedOwnerUid: ownerUid,
        integrationId,
        provider,
        envelope,
        grantedScopes,
        expiresAt,
      });
      successPayload = { connected: true, provider, integrationId, grantedScopes, expiresAt };
      } finally {
        await executionLease.release();
      }
      if (successPayload) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Pragma', 'no-cache');
        res.status(200).json(successPayload);
      }
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Google authorization could not be completed safely. Start a new owner-authorized connection.' });
      }
    }
  },
);
