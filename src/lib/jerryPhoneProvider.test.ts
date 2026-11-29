import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildInboundVoicemailTwiml,
  buildTwilioSignature,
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
  const xml = buildInboundVoicemailTwiml('https://jerry.example.com/api/jerry/phone/webhooks/twilio/voicemail/recording?source=twilio&v=1');
  assert.match(xml, /Live app calling is not available yet/);
  assert.match(xml, /maxLength="120"/);
  assert.match(xml, /playBeep="true"/);
  assert.match(xml, /recordingStatusCallback="https:\/\/jerry\.example\.com\/api\/jerry\/phone\/webhooks\/twilio\/voicemail\/recording\?source=twilio&amp;v=1"/);
  assert.throws(() => buildInboundVoicemailTwiml('http://jerry.example.com/callback'));
  assert.throws(() => buildInboundVoicemailTwiml('https://user:pass@jerry.example.com/callback'));
});
