import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { requestNativeIncomingCallNotifications } from './nativeDeviceSigning.ts';

test('notification permission request is explicit and returns Android grant state', async () => {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: webcrypto });
  const responses: Array<{ granted: unknown; required: unknown }> = [
    { granted: true, required: false },
    { granted: false, required: true },
    { granted: 'yes', required: true },
  ];
  const bridge = {
    onmessage: null as ((event: MessageEvent<string>) => void) | null,
    postMessage(raw: string) {
      const request = JSON.parse(raw) as { type: string; requestId: string };
      assert.equal(request.type, 'requestIncomingCallNotifications');
      const response = responses.shift();
      assert.ok(response);
      queueMicrotask(() => bridge.onmessage?.({
        data: JSON.stringify({ ok: true, requestId: request.requestId, ...response }),
      } as MessageEvent<string>));
    },
  };
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { JerryNativeAuth: bridge },
  });

  assert.deepEqual(await requestNativeIncomingCallNotifications(), {
    granted: true,
    required: false,
  });
  assert.deepEqual(await requestNativeIncomingCallNotifications(), {
    granted: false,
    required: true,
  });
  await assert.rejects(
    requestNativeIncomingCallNotifications(),
    /valid notification permission status/,
  );
});
