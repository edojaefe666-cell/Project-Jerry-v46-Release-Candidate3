import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeImageWithModelFallback, synthesizeSpeechWithModelFallback, transcribeAudioWithModelFallback } from './multimodalAdapters';

// Provider requests in this suite use mocked fetch implementations only.
process.env.JERRY_PAID_SERVICES_ENABLED = '1';

const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const image = { prompt: 'Read this image', mimeType: 'image/png', base64Data: 'aGVsbG8=', configuration: { google: { apiKey: 'g-key', model: 'gemini-test' } } };

test('does not send multimodal requests while pre-revenue spending is disabled', async () => {
  const previous = process.env.JERRY_PAID_SERVICES_ENABLED;
  let called = false;
  try {
    process.env.JERRY_PAID_SERVICES_ENABLED = '0';
    await assert.rejects(() => analyzeImageWithModelFallback({
      ...image,
      fetchImpl: async () => { called = true; return response({}); },
    }), /Hosted provider spending is disabled/);
    assert.equal(called, false);
  } finally {
    process.env.JERRY_PAID_SERVICES_ENABLED = previous ?? '1';
  }
});

test('blocks hosted speech and transcription before network access while pre-revenue spending is disabled', async () => {
  const previous = process.env.JERRY_PAID_SERVICES_ENABLED;
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return response({ text: 'unexpected' }); };
  try {
    process.env.JERRY_PAID_SERVICES_ENABLED = '0';
    await assert.rejects(() => synthesizeSpeechWithModelFallback({
      text: 'Hello', configuration: { openai: { apiKey: 'must-not-be-used' } },
      fetchImpl: fetchImpl as typeof fetch,
    }), /Hosted provider spending is disabled/);
    await assert.rejects(() => transcribeAudioWithModelFallback({
      audioBase64: 'AQIDBA==', mimeType: 'audio/webm',
      configuration: { openai: { apiKey: 'must-not-be-used' } },
      fetchImpl: fetchImpl as typeof fetch,
    }), /Hosted provider spending is disabled/);
    assert.equal(calls, 0);
  } finally {
    process.env.JERRY_PAID_SERVICES_ENABLED = previous ?? '1';
  }
});

test('sends image bytes to Google using a server-side API key header', async () => {
  let url = '';
  let headers: HeadersInit | undefined;
  let request: any;
  const result = await analyzeImageWithModelFallback({ ...image, fetchImpl: async (input, init) => {
    url = String(input); headers = init?.headers; request = JSON.parse(String(init?.body));
    return response({ candidates: [{ content: { parts: [{ text: '{"analysis":"read"}' }] } }] });
  } });
  assert.equal(result.provider, 'google');
  assert.equal(result.text, '{"analysis":"read"}');
  assert.match(url, /gemini-test/);
  assert.equal(new Headers(headers).get('x-goog-api-key'), 'g-key');
  assert.equal(request.contents[0].parts[0].inlineData.data, 'aGVsbG8=');
  assert.doesNotMatch(url, /g-key/);
});

test('falls back to OpenAI vision when Google fails', async () => {
  let calls = 0;
  const result = await analyzeImageWithModelFallback({ ...image, configuration: {
    google: { apiKey: 'g-key' }, openai: { apiKey: 'o-key', model: 'vision-test' },
  }, fetchImpl: async (_input, init) => {
    calls += 1;
    if (calls === 1) return response({}, 503);
    const body = JSON.parse(String(init?.body));
    assert.equal(body.messages[0].content[1].image_url.url, 'data:image/png;base64,aGVsbG8=');
    return response({ choices: [{ message: { content: 'Image read' } }] });
  } });
  assert.equal(calls, 2);
  assert.equal(result.provider, 'openai');
  assert.equal(result.text, 'Image read');
});

test('rejects unsupported media and malformed or oversized payloads before network access', async () => {
  let called = false;
  const fetchImpl = async () => { called = true; return response({}); };
  await assert.rejects(() => analyzeImageWithModelFallback({ ...image, mimeType: 'text/html', fetchImpl }), /Unsupported image/);
  await assert.rejects(() => analyzeImageWithModelFallback({ ...image, base64Data: 'not base64!', fetchImpl }), /Invalid or oversized/);
  assert.equal(called, false);
});

test('fails closed when no vision provider is configured', async () => {
  await assert.rejects(() => analyzeImageWithModelFallback({ ...image, configuration: {} }), /No vision provider/);
});

test('OpenAI speech synthesis returns actual audio bytes and maps unsupported voice names safely', async () => {
  let request: any;
  const result = await synthesizeSpeechWithModelFallback({
    text: 'Hello from Jerry', voice: 'Charon', configuration: { openai: { apiKey: 'o-key' } },
    fetchImpl: async (_input, init) => {
      request = JSON.parse(String(init?.body));
      return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'audio/mpeg' } });
    },
  });
  assert.equal(request.voice, 'onyx');
  assert.equal(result.audioBase64, 'AQID');
  assert.equal(result.mimeType, 'audio/mpeg');
  assert.equal(result.provider, 'openai');
});

test('OpenAI transcription sends audio as multipart and returns provider transcript', async () => {
  let request: RequestInit | undefined;
  const result = await transcribeAudioWithModelFallback({
    audioBase64: 'AQIDBA==', mimeType: 'audio/webm', configuration: { openai: { apiKey: 'o-key' } },
    fetchImpl: async (_input, init) => {
      request = init;
      return response({ text: 'Turn on Jerry.' });
    },
  });
  assert.equal(result.transcript, 'Turn on Jerry.');
  assert.equal(result.provider, 'openai');
  assert.ok(request?.body instanceof FormData);
  assert.equal((request?.headers as Record<string,string>).authorization, 'Bearer o-key');
});

test('transcription rejects uploads larger than the server JSON body budget', async () => {
  let called = false;
  await assert.rejects(() => transcribeAudioWithModelFallback({
    audioBase64: 'A'.repeat(10_000_001), mimeType: 'audio/webm',
    configuration: { openai: { apiKey: 'o-key' } },
    fetchImpl: async () => { called = true; return response({ text: 'unexpected' }); },
  }), /Invalid or oversized/);
  assert.equal(called, false);
});

test('transcription rejects invalid media and malformed audio without network access', async () => {
  let called = false;
  const fetchImpl = async () => { called = true; return response({ text: 'no' }); };
  await assert.rejects(() => transcribeAudioWithModelFallback({
    audioBase64: 'AQID', mimeType: 'text/plain', configuration: { openai: { apiKey: 'o-key' } }, fetchImpl,
  }), /Unsupported audio/);
  await assert.rejects(() => transcribeAudioWithModelFallback({
    audioBase64: 'not base64!', mimeType: 'audio/webm', configuration: { openai: { apiKey: 'o-key' } }, fetchImpl,
  }), /Invalid or oversized/);
  assert.equal(called, false);
});

test('vision cancellation aborts active provider and prevents fallback', async () => {
 const controller=new AbortController();let calls=0;const fetchImpl:typeof fetch=async(_i,init)=>{calls++;return await new Promise<Response>((_r,reject)=>init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}));};
 const pending=analyzeImageWithModelFallback({...image,signal:controller.signal,configuration:{google:{apiKey:'g-key'},openai:{apiKey:'o-key'}},fetchImpl});
 await new Promise(resolve=>setImmediate(resolve));controller.abort(new Error('owner stop'));await assert.rejects(pending,/owner stop/);assert.equal(calls,1);
});
test('speech cancellation aborts active provider and prevents fallback', async () => {
 const controller=new AbortController();let calls=0;const fetchImpl:typeof fetch=async(_i,init)=>{calls++;return await new Promise<Response>((_r,reject)=>init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}));};
 const pending=synthesizeSpeechWithModelFallback({text:'hello',signal:controller.signal,configuration:{openai:{apiKey:'o-key'},google:{apiKey:'g-key'}},fetchImpl});
 await new Promise(resolve=>setImmediate(resolve));controller.abort(new Error('owner stop'));await assert.rejects(pending,/owner stop/);assert.equal(calls,1);
});
test('vision refuses a provider body when emergency stop occurs during JSON parsing', async () => {
  const controller = new AbortController();
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    const res = response({ candidates: [{ content: { parts: [{ text: 'must not be accepted' }] } }] });
    res.json = async () => {
      controller.abort(new Error('owner stop during vision body read'));
      return { candidates: [{ content: { parts: [{ text: 'must not be accepted' }] } }] };
    };
    return res;
  };
  await assert.rejects(() => analyzeImageWithModelFallback({
    ...image, signal: controller.signal,
    configuration: { google: { apiKey: 'g-key' }, openai: { apiKey: 'o-key' } },
    fetchImpl: fetchImpl as typeof fetch,
  }), /owner stop during vision body read/);
  assert.equal(calls, 1);
});

test('vision rejects a response body that completes after its request timeout', async () => {
  const fetchImpl = async () => {
    const res = response({ candidates: [{ content: { parts: [{ text: 'late response' }] } }] });
    res.json = async () => {
      await new Promise(resolve => setTimeout(resolve, 1_050));
      return { candidates: [{ content: { parts: [{ text: 'late response' }] } }] };
    };
    return res;
  };
  await assert.rejects(() => analyzeImageWithModelFallback({
    ...image, timeoutMs: 1_000, fetchImpl: fetchImpl as typeof fetch,
  }), /timed out/);
});

test('speech refuses audio bytes when emergency stop occurs during response reading', async () => {
  const controller = new AbortController();
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    const res = new Response(new Uint8Array([1, 2, 3]));
    res.arrayBuffer = async () => {
      controller.abort(new Error('owner stop during speech body read'));
      return new Uint8Array([1, 2, 3]).buffer;
    };
    return res;
  };
  await assert.rejects(() => synthesizeSpeechWithModelFallback({
    text: 'hello', signal: controller.signal,
    configuration: { openai: { apiKey: 'o-key' }, google: { apiKey: 'g-key' } },
    fetchImpl: fetchImpl as typeof fetch,
  }), /owner stop during speech body read/);
  assert.equal(calls, 1);
});

test('transcription refuses transcript when emergency stop occurs during JSON parsing', async () => {
  const controller = new AbortController();
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    const res = response({ text: 'must not be accepted' });
    res.json = async () => {
      controller.abort(new Error('owner stop during transcript body read'));
      return { text: 'must not be accepted' };
    };
    return res;
  };
  await assert.rejects(() => transcribeAudioWithModelFallback({
    audioBase64: 'AQIDBA==', mimeType: 'audio/webm', signal: controller.signal,
    configuration: { openai: { apiKey: 'o-key' }, google: { apiKey: 'g-key' } },
    fetchImpl: fetchImpl as typeof fetch,
  }), /owner stop during transcript body read/);
  assert.equal(calls, 1);
});

test('transcription cancellation aborts active provider and prevents fallback', async () => {
 const controller=new AbortController();let calls=0;const fetchImpl:typeof fetch=async(_i,init)=>{calls++;return await new Promise<Response>((_r,reject)=>init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')),{once:true}));};
 const pending=transcribeAudioWithModelFallback({audioBase64:'AQIDBA==',mimeType:'audio/webm',signal:controller.signal,configuration:{google:{apiKey:'g-key'},openai:{apiKey:'o-key'}},fetchImpl});
 await new Promise(resolve=>setImmediate(resolve));controller.abort(new Error('owner stop'));await assert.rejects(pending,/owner stop/);assert.equal(calls,1);
});


test('speech synthesis carries an explicit Arabic locale hint to the provider', async () => {
  let request: any;
  const result = await synthesizeSpeechWithModelFallback({
    text: 'مرحبا بك في جيري', language: 'ar', configuration: { openai: { apiKey: 'o-key' } },
    fetchImpl: async (_input, init) => {
      request = JSON.parse(String(init?.body));
      return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    },
  });
  assert.match(request.instructions, /Speak in ar/);
  assert.equal(result.mimeType, 'audio/mpeg');
});

test('transcription passes African language locale hints and rejects malformed locale tags', async () => {
  let request: RequestInit | undefined;
  await transcribeAudioWithModelFallback({
    audioBase64: 'AQIDBA==', mimeType: 'audio/webm', language: 'yo',
    configuration: { openai: { apiKey: 'o-key' } },
    fetchImpl: async (_input, init) => { request = init; return response({ text: 'Báwo ni' }); },
  });
  assert.ok(request?.body instanceof FormData);
  assert.equal((request?.body as FormData).get('language'), 'yo');
  let called = false;
  await assert.rejects(() => transcribeAudioWithModelFallback({
    audioBase64: 'AQIDBA==', mimeType: 'audio/webm', language: 'not a locale',
    configuration: { openai: { apiKey: 'o-key' } },
    fetchImpl: async () => { called = true; return response({ text: 'unexpected' }); },
  }), /Language must be a valid/);
  assert.equal(called, false);
});
