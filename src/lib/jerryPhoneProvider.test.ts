import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildInboundVoicemailTwiml,
  buildTwilioSignature,
  createTwilioIncomingVoiceToken,
  decryptPhoneField,
  decryptVoicemailAudio,
  encryptPhoneField,
  encryptVoicemailAudio,
  mapTwilioMessageStatus,
  verifyTwilioSignature,
} from './jerryPhoneProvider.ts';

const token = 'test-auth-token';
const url = 'https://jerry.example.com/api/jerry/phone/webhooks/twilio/sms/inbound';
const parameters = {
  MessageSid: 'SM0123456789abcdef0123456789abcdef',
  From: '+447700900123',
  To: '+447700900456',
  Body: 'hello',
};

test('Twilio signature is deterministic and parameter-order independent', () => {
  const signature = buildTwilioSignature(token, url, parameters);
  assert.equal(verifyTwilioSignature(token, url, parameters, signature), true);
  assert.equal(verifyTwilioSignature(token, url, {
    Body: parameters.Body,
    To: parameters.To,
    From: parameters.From,
    MessageSid: parameters.MessageSid,
  }, signature), true);
});

test('Twilio signature rejects body, URL, token and signature tampering', () => {
  const signature = buildTwilioSignature(token, url, parameters);
  assert.equal(verifyTwilioSignature(token, url, { ...parameters, Body: 'changed' }, signature), false);
  assert.equal(verifyTwilioSignature(token, url + '?changed=1', parameters, signature), false);
  assert.equal(verifyTwilioSignature('wrong-token', url, parameters, signature), false);
  assert.equal(verifyTwilioSignature(token, url, parameters, 'invalid'), false);
  assert.equal(verifyTwilioSignature(token, url, parameters, undefined), false);
});

test('encrypted phone fields use randomized authenticated encryption envelopes', () => {
  const key = Buffer.alloc(32, 7).toString('base64');
  const first = encryptPhoneField('private message', key);
  const second = encryptPhoneField('private message', key);
  assert.notEqual(first, second);
  const envelope = JSON.parse(Buffer.from(first, 'base64').toString('utf8'));
  assert.equal(envelope.version, 1);
  assert.equal(envelope.algorithm, 'AES-256-GCM');
  assert.ok(envelope.iv);
  assert.ok(envelope.tag);
  assert.ok(envelope.ciphertext);
  assert.equal(JSON.stringify(envelope).includes('private message'), false);
  assert.equal(decryptPhoneField(first, key), 'private message');
  assert.throws(() => decryptPhoneField(first, Buffer.alloc(32, 8).toString('base64')));
});

test('phone encryption rejects missing or invalid key material', () => {
  assert.throws(() => encryptPhoneField('x', ''), /32 bytes/);
  assert.throws(() => encryptPhoneField('x', Buffer.alloc(16).toString('base64')), /32 bytes/);
});

test('Twilio delivery statuses are normalized without treating unknown values as delivered', () => {
  assert.equal(mapTwilioMessageStatus('queued'), 'queued');
  assert.equal(mapTwilioMessageStatus('sending'), 'sending');
  assert.equal(mapTwilioMessageStatus('sent'), 'sent');
  assert.equal(mapTwilioMessageStatus('delivered'), 'delivered');
  assert.equal(mapTwilioMessageStatus('undelivered'), 'undelivered');
  assert.equal(mapTwilioMessageStatus('failed'), 'failed');
  assert.equal(mapTwilioMessageStatus('unknown-status'), 'failed');
});

test('voicemail audio is encrypted before storage and rejects tampering', () => {
  const key = Buffer.alloc(32, 11).toString('base64');
  const audio = Buffer.from('synthetic voicemail audio bytes');
  const encrypted = encryptVoicemailAudio(audio, key);
  assert.notDeepEqual(encrypted, audio);
  assert.deepEqual(decryptVoicemailAudio(encrypted, key), audio);
  const tampered = Buffer.from(encrypted);
  tampered[tampered.length - 1] ^= 1;
  assert.throws(() => decryptVoicemailAudio(tampered, key));
  assert.throws(() => decryptVoicemailAudio(encrypted, Buffer.alloc(32, 12).toString('base64')));
  assert.throws(() => encryptVoicemailAudio(Buffer.alloc(0), key));
});

test('voicemail TwiML includes a caller notice, bounded recording and validated callback', () => {
  const xml = buildInboundVoicemailTwiml(
    'https://jerry.example.com/api/jerry/phone/webhooks/twilio/voicemail/recording?source=twilio&v=1',
    'https://jerry.example.com/api/jerry/phone/webhooks/twilio/voice/action',
  );
  assert.match(xml, /NOT AVAILABLE/);
  assert.match(xml, /Please leave a message after the tone/);
  assert.doesNotMatch(xml, /Live app calling is not available yet/);
  assert.match(xml, /maxLength="120"/);
  assert.match(xml, /playBeep="true"/);
  assert.match(xml, /recordingStatusCallback="https:\/\/jerry\.example\.com\/api\/jerry\/phone\/webhooks\/twilio\/voicemail\/recording\?source=twilio&amp;v=1"/);
  assert.match(xml, /action="https:\/\/jerry\.example\.com\/api\/jerry\/phone\/webhooks\/twilio\/voice\/action"/);
  assert.throws(() => buildInboundVoicemailTwiml('http://jerry.example.com/callback', 'https://jerry.example.com/action'));
  assert.throws(() => buildInboundVoicemailTwiml('https://jerry.example.com/callback', 'https://user:pass@jerry.example.com/action'));
});

test('incoming Twilio voice token is short-lived and has no outbound grant', () => {
  const now = new Date('2026-11-29T00:00:00.000Z');
  const result = createTwilioIncomingVoiceToken({
    accountSid: `AC${'a'.repeat(32)}`,
    apiKeySid: `SK${'b'.repeat(32)}`,
    apiKeySecret: 'a-secure-test-api-key-secret-value',
    identity: 'jerry_owner_1234567890',
    pushCredentialSid: `CR${'c'.repeat(32)}`,
    ttlSeconds: 600,
    now,
  });
  const [headerPart, payloadPart, signature] = result.token.split('.');
  const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
  assert.equal(header.alg, 'HS256');
  assert.equal(header.cty, 'twilio-fpa;v=1');
  assert.equal(payload.grants.voice.incoming.allow, true);
  assert.equal(payload.grants.voice.push_credential_sid, `CR${'c'.repeat(32)}`);
  assert.equal(payload.grants.voice.outgoing, undefined);
  assert.equal(payload.exp - payload.iat, 600);
  assert.ok(signature.length > 20);
  assert.equal(result.expiresAt, '2026-11-29T00:10:00.000Z');
});

test('incoming Twilio voice token rejects invalid account keys and excessive lifetime', () => {
  const base = {
    accountSid: `AC${'a'.repeat(32)}`,
    apiKeySid: `SK${'b'.repeat(32)}`,
    apiKeySecret: 'a-secure-test-api-key-secret-value',
    identity: 'jerry_owner_1234567890',
    now: new Date('2026-11-29T00:00:00.000Z'),
  };
  assert.throws(() => createTwilioIncomingVoiceToken({ ...base, ttlSeconds: 10 }));
  assert.throws(() => createTwilioIncomingVoiceToken({ ...base, apiKeySid: 'bad' }));
  assert.throws(() => createTwilioIncomingVoiceToken({ ...base, identity: 'owner with spaces' }));
  assert.throws(() => createTwilioIncomingVoiceToken({ ...base, pushCredentialSid: 'not-a-push-credential' }));
});
