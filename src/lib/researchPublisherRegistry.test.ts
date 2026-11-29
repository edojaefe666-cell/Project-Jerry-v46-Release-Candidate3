import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveResearchPublisherIdentity } from './researchPublisherRegistry.ts';

const registry = [
  {
    publisherId: 'daily-journal',
    primaryHost: 'daily.example',
    aliases: ['news.daily.example'],
    verificationReference: 'https://daily.example/about/company',
    verifiedAt: '2026-11-20T00:00:00.000Z',
  },
  {
    publisherId: 'wire-alpha',
    primaryHost: 'wire-alpha.example',
    aliases: ['wire-alpha-news.example'],
    syndicationGroupId: 'wire-family',
    verificationReference: 'https://wire-alpha.example/licensing',
    verifiedAt: '2026-11-20T00:00:00.000Z',
  },
  {
    publisherId: 'wire-beta',
    primaryHost: 'wire-beta.example',
    aliases: [],
    syndicationGroupId: 'wire-family',
    verificationReference: 'https://wire-beta.example/licensing',
    verifiedAt: '2026-11-20T00:00:00.000Z',
  },
] as const;

test('resolves exact primary hosts and reviewed aliases', () => {
  assert.equal(resolveResearchPublisherIdentity('https://daily.example/story', registry)?.publisherId, 'daily-journal');
  assert.equal(resolveResearchPublisherIdentity('https://news.daily.example/story', registry)?.publisherId, 'daily-journal');
  assert.equal(resolveResearchPublisherIdentity('https://unlisted.example/story', registry), null);
});

test('does not infer a parent publisher identity for an unregistered subdomain', () => {
  assert.equal(resolveResearchPublisherIdentity('https://unknown.daily.example/story', registry), null);
});

test('rejects duplicate host aliases and duplicate publisher identities', () => {
  assert.throws(() => resolveResearchPublisherIdentity('https://daily.example', [
    ...registry,
    { publisherId: 'other-journal', primaryHost: 'other.example', aliases: ['news.daily.example'], verificationReference: 'review', verifiedAt: '2026-11-20' },
  ]), /duplicate host alias/);
  assert.throws(() => resolveResearchPublisherIdentity('https://daily.example', [
    ...registry,
    { publisherId: 'daily-journal', primaryHost: 'other.example', aliases: [], verificationReference: 'review', verifiedAt: '2026-11-20' },
  ]), /duplicate publisher ID/);
});

test('rejects malformed registry records and invalid source URLs', () => {
  assert.throws(() => resolveResearchPublisherIdentity('https://daily.example', [
    { publisherId: 'x', primaryHost: 'daily.example', aliases: [], verificationReference: 'review', verifiedAt: '2026-11-20' },
  ]), /malformed/);
  assert.equal(resolveResearchPublisherIdentity('javascript:alert(1)', registry), null);
});

test('requires HTTPS provenance and rejects future-dated registry verification', () => {
  assert.throws(() => resolveResearchPublisherIdentity('https://daily.example', [
    { publisherId: 'daily-journal', primaryHost: 'daily.example', aliases: [], verificationReference: 'http://daily.example/about', verifiedAt: '2026-11-20' },
  ]), /malformed/);
  assert.throws(() => resolveResearchPublisherIdentity('https://daily.example', [
    { publisherId: 'daily-journal', primaryHost: 'daily.example', aliases: [], verificationReference: 'https://daily.example/about', verifiedAt: '2999-01-01' },
  ]), /malformed/);
});
