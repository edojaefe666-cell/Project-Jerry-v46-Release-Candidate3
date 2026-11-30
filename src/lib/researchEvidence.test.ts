import type { ResearchPublisherIdentity } from './researchPublisherRegistry.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { assessPredictiveScenario, summarizeResearchCoverage, verifyResearchClaim } from './researchEvidence.ts';

const asOf = new Date('2026-11-29T12:00:00.000Z');

test('corroborates a claim only with two independent current publisher domains', () => {
  const result = verifyResearchClaim({
    claim: 'A stated market trend is occurring.',
    asOf,
    evidence: [
      { sourceUrl: 'https://www.alpha.example/report', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 0.9 },
      { sourceUrl: 'https://beta.example/data', publishedAt: '2026-11-21', supportsClaim: true, contradictsClaim: false, relevance: 0.8 },
      { sourceUrl: 'https://alpha.example/duplicate', publishedAt: '2026-11-22', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    ],
  });
  assert.equal(result.assessment, 'corroborated');
  assert.equal(result.confidence, 'moderate');
  assert.equal(result.independentSourceCount, 2);
  assert.deepEqual(result.supportingSourceUrls, ['https://beta.example/data', 'https://www.alpha.example/report']);
  assert.deepEqual(result.contradictingSourceUrls, []);
});

test('one source, stale evidence, and low-relevance sources cannot verify a claim', () => {
  const result = verifyResearchClaim({
    claim: 'A claim',
    asOf,
    evidence: [
      { sourceUrl: 'https://one.example/a', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1 },
      { sourceUrl: 'https://two.example/b', publishedAt: '2020-01-01', supportsClaim: true, contradictsClaim: false, relevance: 1 },
      { sourceUrl: 'https://three.example/c', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 0.1 },
    ],
  });
  assert.equal(result.assessment, 'insufficient');
  assert.equal(result.staleSourceCount, 1);
});

test('does not treat undated source records as current corroboration', () => {
  const result = verifyResearchClaim({
    claim: 'A claim supported by one dated and one undated page.',
    asOf,
    evidence: [
      { sourceUrl: 'https://dated.example/report', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1 },
      { sourceUrl: 'https://undated.example/report', publishedAt: null, supportsClaim: true, contradictsClaim: false, relevance: 1 },
    ],
  });
  assert.equal(result.assessment, 'insufficient');
  assert.equal(result.independentSourceCount, 1);
  assert.equal(result.supportingSources.length, 1);
  assert.ok(result.reasons.some(reason => /lacked a publication date and were excluded/.test(reason)));
});

test('reports conflicting current evidence instead of hiding disagreement', () => {
  const result = verifyResearchClaim({
    claim: 'A disputed claim',
    asOf,
    evidence: [
      { sourceUrl: 'https://support.example/a', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 0.9 },
      { sourceUrl: 'https://against.example/b', publishedAt: '2026-11-21', supportsClaim: false, contradictsClaim: true, relevance: 0.9 },
    ],
  });
  assert.equal(result.assessment, 'conflicted');
  assert.equal(result.confidence, 'low');
  assert.equal(result.supportingSources.length, 1);
  assert.equal(result.contradictingSources.length, 1);
  assert.deepEqual(result.supportingSourceUrls, ['https://support.example/a']);
  assert.deepEqual(result.contradictingSourceUrls, ['https://against.example/b']);
});

test('rejects malformed claims and evidence overflow', () => {
  assert.throws(() => verifyResearchClaim({ claim: ' ', evidence: [] }), /Claim/);
  assert.throws(() => verifyResearchClaim({ claim: 'x', evidence: Array(101).fill({}) }), /100/);
});

test('rejects non-finite evidence age limits instead of disabling stale-source checks', () => {
  assert.throws(() => verifyResearchClaim({
    claim: 'A claim',
    maxAgeDays: Number.NaN,
    asOf,
    evidence: [],
  }), /maxAgeDays must be a finite number/);
});

test('predictive assessment exposes direction and limits without invented probabilities', () => {
  const result = assessPredictiveScenario({
    horizonDays: 30,
    signals: [
      { label: 'Demand rising', direction: 'positive', strength: 0.8, observedAt: '2026-11-20', sourceUrls: ['https://a.example/report'] },
      { label: 'Costs rising', direction: 'negative', strength: 0.2, observedAt: '2026-11-21', sourceUrls: ['https://b.example/report'] },
      { label: 'Distribution improving', direction: 'positive', strength: 0.6, observedAt: '2026-11-22', sourceUrls: ['https://c.example/report'] },
      { label: 'Competitor activity', direction: 'neutral', strength: 0.2, observedAt: '2026-11-23', sourceUrls: ['https://d.example/report'] },
    ],
  }, asOf);
  assert.equal(result.direction, 'upside');
  assert.equal(result.confidence, 'moderate');
  assert.match(result.disclaimer, /not a verified outcome/);
  assert.equal('probability' in result, false);
});

test('insufficient current signals produce no directional forecast', () => {
  const result = assessPredictiveScenario({
    horizonDays: 7,
    signals: [
      { label: 'Only one signal', direction: 'positive', strength: 1, observedAt: '2026-11-20', sourceUrls: ['https://a.example'] },
    ],
  }, asOf);
  assert.equal(result.direction, 'insufficient');
  assert.equal(result.confidence, 'low');
});

test('rejects invalid forecast horizons', () => {
  assert.throws(() => assessPredictiveScenario({ horizonDays: 0, signals: [] }, asOf), /horizon/);
});

test('research coverage reports publisher diversity without pretending it verifies facts', () => {
  const report = summarizeResearchCoverage(
    ['https://a.example/market', 'https://www.b.example/report', 'https://a.example/market', 'https://fake.example/not-retrieved'],
    [
      { url: 'https://a.example/market', publishedDate: '2026-11-20' },
      { url: 'https://www.b.example/report', publishedDate: '2026-11-21' },
    ],
  );
  assert.equal(report.sourceCount, 2);
  assert.deepEqual(report.independentPublisherDomains, ['a.example', 'b.example']);
  assert.equal(report.status, 'multi_publisher_unverified');
  assert.match(report.warning, /not fact verification/);
});

test('coverage marks one publisher and missing evidence conservatively', () => {
  const one = summarizeResearchCoverage(
    ['https://a.example/one', 'https://a.example/two'],
    [
      { url: 'https://a.example/one', publishedDate: null },
      { url: 'https://a.example/two', publishedDate: null },
    ],
  );
  assert.equal(one.status, 'single_publisher');
  assert.equal(one.newestPublishedAt, null);
  const none = summarizeResearchCoverage([], []);
  assert.equal(none.status, 'no_sources');
});

test('does not count a parent domain and its subdomain as independent publishers', () => {
  const result = verifyResearchClaim({
    claim: 'A claim', asOf,
    evidence: [
      { sourceUrl: 'https://example.org/one', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1 },
      { sourceUrl: 'https://news.example.org/two', publishedAt: '2026-11-21', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    ],
  });
  assert.equal(result.assessment, 'insufficient');
  assert.equal(result.independentSourceCount, 1);
});

test('does not count exact syndicated copies with identical normalized content twice', () => {
  const result = verifyResearchClaim({
    claim: 'A claim', asOf,
    evidence: [
      { sourceUrl: 'https://publisher-one.example/story', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1, contentFingerprint: 'a'.repeat(64) },
      { sourceUrl: 'https://publisher-two.example/story', publishedAt: '2026-11-21', supportsClaim: true, contradictsClaim: false, relevance: 1, contentFingerprint: 'a'.repeat(64) },
    ],
  });
  assert.equal(result.assessment, 'insufficient');
  assert.equal(result.independentSourceCount, 1);
});

test('rejects malformed content fingerprints rather than trusting them', () => {
  const result = verifyResearchClaim({
    claim: 'A claim', asOf,
    evidence: [
      { sourceUrl: 'https://publisher-one.example/story', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1, contentFingerprint: 'not-a-sha256' },
      { sourceUrl: 'https://publisher-two.example/story', publishedAt: '2026-11-21', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    ],
  });
  assert.equal(result.assessment, 'insufficient');
  assert.equal(result.independentSourceCount, 1);
});

test('stale or irrelevant copies do not suppress a later current relevant source', () => {
  const result = verifyResearchClaim({
    claim: 'A claim', asOf,
    evidence: [
      { sourceUrl: 'https://example.org/old', publishedAt: '2020-01-01', supportsClaim: true, contradictsClaim: false, relevance: 1, contentFingerprint: 'b'.repeat(64) },
      { sourceUrl: 'https://news.example.org/current', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1, contentFingerprint: 'b'.repeat(64) },
      { sourceUrl: 'https://independent.example/report', publishedAt: '2026-11-21', supportsClaim: true, contradictsClaim: false, relevance: 1, contentFingerprint: 'c'.repeat(64) },
    ],
  });
  assert.equal(result.assessment, 'corroborated');
  assert.equal(result.independentSourceCount, 2);
  assert.equal(result.staleSourceCount, 1);
});

test('registry identity groups reviewed publisher aliases across unrelated hostnames', () => {
  const identity: ResearchPublisherIdentity = { publisherId: 'daily-journal', syndicationGroupId: null, registryVerified: true };
  const result = verifyResearchClaim({
    claim: 'A claim', asOf,
    evidence: [
      { sourceUrl: 'https://daily.example/story', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1, publisherIdentity: identity },
      { sourceUrl: 'https://daily-news.example/story', publishedAt: '2026-11-21', supportsClaim: true, contradictsClaim: false, relevance: 1, publisherIdentity: identity },
      { sourceUrl: 'https://independent.example/report', publishedAt: '2026-11-22', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    ],
  });
  assert.equal(result.assessment, 'corroborated');
  assert.equal(result.independentSourceCount, 2);
  assert.ok(result.reasons.some(reason => /server-owned publisher identity metadata/.test(reason)));
});

test('registry syndication families group separate publishers carrying shared wire content', () => {
  const result = verifyResearchClaim({
    claim: 'A claim', asOf,
    evidence: [
      { sourceUrl: 'https://wire-a.example/story', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1, publisherIdentity: { publisherId: 'wire-a', syndicationGroupId: 'wire-family', registryVerified: true } },
      { sourceUrl: 'https://wire-b.example/story', publishedAt: '2026-11-21', supportsClaim: true, contradictsClaim: false, relevance: 1, publisherIdentity: { publisherId: 'wire-b', syndicationGroupId: 'wire-family', registryVerified: true } },
    ],
  });
  assert.equal(result.assessment, 'insufficient');
  assert.equal(result.independentSourceCount, 1);
});

test('unregistered publisher hosts are not falsely labeled registry verified', () => {
  const result = verifyResearchClaim({
    claim: 'A claim', asOf,
    evidence: [
      { sourceUrl: 'https://unknown-a.example/story', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1 },
      { sourceUrl: 'https://unknown-b.example/story', publishedAt: '2026-11-21', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    ],
  });
  assert.equal(result.assessment, 'corroborated');
  assert.ok(!result.reasons.some(reason => /server-owned publisher identity metadata/.test(reason)));
});


test('predictive signals reject mixed valid and unsafe URLs, duplicates and oversized attribution lists', () => {
  const base = { label: 'Demand rising', direction: 'positive' as const, strength: 0.8, observedAt: '2026-11-20' };
  const mixedUnsafe = assessPredictiveScenario({
    horizonDays: 30,
    signals: [
      { ...base, sourceUrls: ['https://valid.example/report', 'javascript:alert(1)'] },
      { ...base, label: 'Another signal', sourceUrls: ['https://other.example/report'] },
    ],
  }, asOf);
  assert.equal(mixedUnsafe.direction, 'insufficient');
  assert.ok(mixedUnsafe.limitingFactors.some(reason => /invalid, duplicate, or unsafe/.test(reason)));

  const duplicate = assessPredictiveScenario({
    horizonDays: 30,
    signals: [
      { ...base, sourceUrls: ['https://valid.example/report', 'https://valid.example/report#copy'] },
      { ...base, label: 'Another signal', sourceUrls: ['https://other.example/report'] },
    ],
  }, asOf);
  assert.equal(duplicate.direction, 'insufficient');

  const tooMany = assessPredictiveScenario({
    horizonDays: 30,
    signals: [
      { ...base, sourceUrls: Array.from({ length: 11 }, (_, i) => `https://source-${i}.example/report`) },
      { ...base, label: 'Another signal', sourceUrls: ['https://other.example/report'] },
    ],
  }, asOf);
  assert.equal(tooMany.direction, 'insufficient');
});


test('research coverage groups a publisher parent host and its subdomains as one source family', () => {
  const report = summarizeResearchCoverage(
    ['https://example.org/report', 'https://news.example.org/story', 'https://independent.example.net/report'],
    [
      { url: 'https://example.org/report', publishedDate: '2026-11-20' },
      { url: 'https://news.example.org/story', publishedDate: '2026-11-21' },
      { url: 'https://independent.example.net/report', publishedDate: '2026-11-22' },
    ],
  );
  assert.equal(report.sourceCount, 3);
  assert.deepEqual(report.independentPublisherDomains, ['example.org', 'independent.example.net']);
  assert.equal(report.status, 'multi_publisher_unverified');
});

test('research coverage does not confuse unrelated hosts sharing a public suffix', () => {
  const report = summarizeResearchCoverage(
    ['https://publisher-one.co.uk/story', 'https://publisher-two.co.uk/story'],
    [
      { url: 'https://publisher-one.co.uk/story', publishedDate: null },
      { url: 'https://publisher-two.co.uk/story', publishedDate: null },
    ],
  );
  assert.deepEqual(report.independentPublisherDomains, ['publisher-one.co.uk', 'publisher-two.co.uk']);
});


test('predictive assessments do not count repeated parent and subdomain publishers as independent signals', () => {
  const result = assessPredictiveScenario({
    horizonDays: 30,
    signals: [
      { label: 'First publisher signal', direction: 'positive', strength: 0.8, observedAt: '2026-11-20', sourceUrls: ['https://example.com/market'] },
      { label: 'Same publisher subdomain', direction: 'positive', strength: 0.8, observedAt: '2026-11-21', sourceUrls: ['https://news.example.com/market'] },
      { label: 'Second publisher signal', direction: 'positive', strength: 0.8, observedAt: '2026-11-22', sourceUrls: ['https://independent.example/report'] },
      { label: 'Second publisher subdomain', direction: 'positive', strength: 0.8, observedAt: '2026-11-23', sourceUrls: ['https://data.independent.example/report'] },
    ],
  }, asOf);
  assert.equal(result.direction, 'upside');
  assert.equal(result.confidence, 'low');
  assert.equal(result.supportingSignals.length, 2);
  assert.ok(result.limitingFactors.filter(reason => /repeated an already-counted publisher family/.test(reason)).length === 2);
});


test('research coverage canonicalizes retrieved URLs and excludes future dates from its date range', () => {
  const report = summarizeResearchCoverage(
    [
      'https://a.example/report#section',
      'https://b.example/report',
      'https://a.example/report',
      'javascript:alert(1)',
      'https://not-retrieved.example/report',
    ],
    [
      { url: 'https://a.example/report', publishedDate: '2026-11-20T00:00:00.000Z' },
      { url: 'https://b.example/report#other-fragment', publishedDate: '2099-01-01T00:00:00.000Z' },
      { url: 'https://c.example/undated', publishedDate: null },
    ],
    new Date('2026-11-29T00:00:00.000Z'),
  );
  assert.equal(report.sourceCount, 2);
  assert.deepEqual(report.independentPublisherDomains, ['a.example', 'b.example']);
  assert.equal(report.newestPublishedAt, '2026-11-20T00:00:00.000Z');
  assert.equal(report.oldestPublishedAt, '2026-11-20T00:00:00.000Z');
  assert.equal(report.futureDatedSourceCount, 1);
  assert.equal(report.undatedSourceCount, 0);
});

test('research coverage counts undated and malformed publication dates without inventing dates', () => {
  const report = summarizeResearchCoverage(
    ['https://a.example/one', 'https://b.example/two'],
    [
      { url: 'https://a.example/one', publishedDate: null },
      { url: 'https://b.example/two', publishedDate: 'not-a-date' },
    ],
    new Date('2026-11-29T00:00:00.000Z'),
  );
  assert.equal(report.sourceCount, 2);
  assert.equal(report.undatedSourceCount, 2);
  assert.equal(report.futureDatedSourceCount, 0);
  assert.equal(report.newestPublishedAt, null);
  assert.equal(report.oldestPublishedAt, null);
});

test('research coverage rejects an invalid reference timestamp', () => {
  assert.throws(() => summarizeResearchCoverage([], [], new Date(Number.NaN)), /valid date/);
});


test('research coverage rejects oversized input collections before processing', () => {
  const tooManyUrls = Array.from({ length: 501 }, (_, i) => `https://source-${i}.example/report`);
  const tooManySources = tooManyUrls.map(url => ({ url, publishedDate: null }));
  assert.throws(() => summarizeResearchCoverage(tooManyUrls, []), /at most 500 records/);
  assert.throws(() => summarizeResearchCoverage([], tooManySources), /at most 500 records/);
});

test('research coverage excludes overlong URLs and publication-date values', () => {
  const longUrl = `https://long.example/${'x'.repeat(2_050)}`;
  const report = summarizeResearchCoverage(
    ['https://valid.example/report', longUrl],
    [
      { url: 'https://valid.example/report', publishedDate: 'x'.repeat(101) },
      { url: longUrl, publishedDate: '2026-11-20' },
    ],
    asOf,
  );
  assert.equal(report.sourceCount, 0);
  assert.equal(report.undatedSourceCount, 0);
  assert.equal(report.futureDatedSourceCount, 0);
});


test('research coverage treats conflicting dates for one canonical URL as undated', () => {
  const report = summarizeResearchCoverage(
    ['https://publisher.example/report#top'],
    [
      { url: 'https://publisher.example/report', publishedDate: '2026-11-20' },
      { url: 'https://publisher.example/report#copy', publishedDate: '2026-11-22' },
    ],
    asOf,
  );
  assert.equal(report.sourceCount, 1);
  assert.equal(report.undatedSourceCount, 1);
  assert.equal(report.futureDatedSourceCount, 0);
  assert.equal(report.newestPublishedAt, null);
  assert.equal(report.oldestPublishedAt, null);
});

test('research coverage keeps identical duplicate date metadata deterministic', () => {
  const report = summarizeResearchCoverage(
    ['https://publisher.example/report'],
    [
      { url: 'https://publisher.example/report', publishedDate: '2026-11-20' },
      { url: 'https://publisher.example/report#copy', publishedDate: '2026-11-20' },
    ],
    asOf,
  );
  assert.equal(report.sourceCount, 1);
  assert.equal(report.undatedSourceCount, 0);
  assert.equal(report.newestPublishedAt, '2026-11-20T00:00:00.000Z');
});

test('research coverage accepts strict ISO dates and timezone-qualified timestamps', () => {
  const report = summarizeResearchCoverage(
    ['https://date.example/day', 'https://time.example/instant'],
    [
      { url: 'https://date.example/day', publishedDate: '2026-11-20' },
      { url: 'https://time.example/instant', publishedDate: '2026-11-21T03:30:00+01:00' },
    ],
    asOf,
  );
  assert.equal(report.undatedSourceCount, 0);
  assert.equal(report.newestPublishedAt, '2026-11-21T02:30:00.000Z');
  assert.equal(report.oldestPublishedAt, '2026-11-20T00:00:00.000Z');
});

test('research coverage rejects rollover dates, invalid clock values and ambiguous date strings', () => {
  const values = [
    '2026-02-30',
    '2026-13-01',
    '2026-11-20T25:00:00Z',
    '2026-11-20T12:61:00Z',
    '2026-11-20T12:00:60Z',
    '2026-11-20T12:00:00',
    '11/20/2026',
    'November 20, 2026',
  ];
  const urls = values.map((_, index) => `https://invalid-${index}.example/story`);
  const report = summarizeResearchCoverage(
    urls,
    values.map((publishedDate, index) => ({ url: urls[index], publishedDate })),
    asOf,
  );
  assert.equal(report.sourceCount, values.length);
  assert.equal(report.undatedSourceCount, values.length);
  assert.equal(report.futureDatedSourceCount, 0);
  assert.equal(report.newestPublishedAt, null);
  assert.equal(report.oldestPublishedAt, null);
});

test('claim verification rejects ambiguous and impossible publication dates consistently', () => {
  const result = verifyResearchClaim({
    claim: 'A market claim',
    asOf,
    evidence: [
      { sourceUrl: 'https://one.example/report', publishedAt: '2026-11-20', supportsClaim: true, contradictsClaim: false, relevance: 1 },
      { sourceUrl: 'https://two.example/report', publishedAt: '11/21/2026', supportsClaim: true, contradictsClaim: false, relevance: 1 },
      { sourceUrl: 'https://three.example/report', publishedAt: '2026-02-30', supportsClaim: true, contradictsClaim: false, relevance: 1 },
    ],
  });
  assert.equal(result.assessment, 'insufficient');
  assert.equal(result.independentSourceCount, 1);
  assert.equal(result.staleSourceCount, 2);
});

test('predictive scenarios reject timezone-less and locale-dependent observation dates', () => {
  const result = assessPredictiveScenario({
    horizonDays: 30,
    signals: [
      { label: 'Ambiguous timestamp', direction: 'positive', strength: 0.9, observedAt: '2026-11-20T12:00:00', sourceUrls: ['https://one.example/report'] },
      { label: 'Locale date', direction: 'positive', strength: 0.9, observedAt: '11/21/2026', sourceUrls: ['https://two.example/report'] },
    ],
  }, asOf);
  assert.equal(result.direction, 'insufficient');
  assert.equal(result.supportingSignals.length, 0);
  assert.equal(result.limitingFactors.filter(reason => /stale or invalidly dated/.test(reason)).length, 2);
});
