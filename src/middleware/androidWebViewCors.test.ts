import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import express from 'express';
import { once } from 'node:events';
import test from 'node:test';
import { androidWebViewCors, JERRY_ANDROID_WEBVIEW_ORIGIN } from './androidWebViewCors.ts';

async function request(options: {
  method?: string;
  origin?: string;
  requestedMethod?: string;
  requestedHeaders?: string;
}) {
  const app = express();
  app.use(androidWebViewCors);
  app.all('/api/test', (_req, res) => res.status(200).json({ ok: true }));
  const server: Server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    return await fetch(`http://127.0.0.1:${address.port}/api/test`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.origin ? { Origin: options.origin } : {}),
        ...(options.requestedMethod ? { 'Access-Control-Request-Method': options.requestedMethod } : {}),
        ...(options.requestedHeaders ? { 'Access-Control-Request-Headers': options.requestedHeaders } : {}),
      },
    });
  } finally {
    server.close();
    await once(server, 'close');
  }
}

test('allows the exact Android WebView origin and varies by Origin', async () => {
  const response = await request({ origin: JERRY_ANDROID_WEBVIEW_ORIGIN });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), JERRY_ANDROID_WEBVIEW_ORIGIN);
  assert.match(response.headers.get('vary') ?? '', /Origin/i);
});

test('answers preflight for the exact authenticated Jerry API headers', async () => {
  const response = await request({
    method: 'OPTIONS',
    origin: JERRY_ANDROID_WEBVIEW_ORIGIN,
    requestedMethod: 'POST',
    requestedHeaders: 'authorization, content-type, idempotency-key, x-jerry-challenge-id, x-jerry-device-signature',
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), JERRY_ANDROID_WEBVIEW_ORIGIN);
  assert.equal(response.headers.get('access-control-allow-methods')?.includes('POST'), true);
  assert.equal(response.headers.get('access-control-allow-headers'), 'authorization, content-type, idempotency-key, x-jerry-challenge-id, x-jerry-device-signature');
});

test('does not grant CORS access to arbitrary website origins', async () => {
  const response = await request({ origin: 'https://attacker.example' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});

test('rejects preflight for unsupported methods', async () => {
  const response = await request({
    method: 'OPTIONS',
    origin: JERRY_ANDROID_WEBVIEW_ORIGIN,
    requestedMethod: 'TRACE',
  });
  assert.equal(response.status, 403);
});

test('rejects unapproved request headers', async () => {
  const response = await request({
    method: 'OPTIONS',
    origin: JERRY_ANDROID_WEBVIEW_ORIGIN,
    requestedMethod: 'POST',
    requestedHeaders: 'authorization, x-unapproved-control',
  });
  assert.equal(response.status, 400);
});

test('rejects malformed or excessive requested headers', async () => {
  const response = await request({
    method: 'OPTIONS',
    origin: JERRY_ANDROID_WEBVIEW_ORIGIN,
    requestedMethod: 'POST',
    requestedHeaders: Array.from({ length: 25 }, (_, index) => `x-test-${index}`).join(','),
  });
  assert.equal(response.status, 400);
});
