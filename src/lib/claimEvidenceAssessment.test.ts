import test from 'node:test';
import assert from 'node:assert/strict';
import { assessClaimsAgainstSources, assessSourceIndependence, extractClaimCandidates } from './claimEvidenceAssessment.ts';

test('extracts bounded deduplicated factual sentence candidates from source snippets', () => {
  const claims = extractClaimCandidates([
    { url: 'https://alpha.example/report', content: 'Solar capacity increased by 12 percent during the reporting year. The report also describes investment in storage projects.' },
    { url: 'https://beta.example/news', content: 'Solar capacity increased by 12 percent during the reporting year.' },
  ]);
  assert.equal(claims.length, 2);
  assert.equal(claims[0].originSourceHost, 'alpha.example');
  assert.match(claims[0].id, /^claim-0-/);
});

test('assesses individual claims against matching passages without asserting truth', () => {
  const claims = extractClaimCandidates([{ url: 'https://alpha.example', content: 'Solar capacity increased by 12 percent during the reporting year.' }]);
  const results = assessClaimsAgainstSources(claims, [{
    url: 'https://primary.example/report', host: 'primary.example',
    text: 'Solar capacity increased by 12 percent during the reporting year. Wind capacity remained steady during this period.',
  }]);
  assert.equal(results[0].status, 'text_overlap_only');
  assert.match(results[0].evidence[0].passage ?? '', /12 percent/);
  assert.match(results[0].caveat, /do not establish entailment/);
});

test('flags numeric and polarity mismatches as potential conflicts for review', () => {
  const claims = extractClaimCandidates([{ url: 'https://alpha.example', content: 'Solar capacity increased by 12 percent during the reporting year.' }]);
  const numeric = assessClaimsAgainstSources(claims, [{
    url: 'https://primary.example/report', host: 'primary.example',
    text: 'Solar capacity increased by 18 percent during the reporting year.',
  }]);
  assert.equal(numeric[0].status, 'potential_conflict');
  const negativeClaims = extractClaimCandidates([{ url: 'https://alpha.example', content: 'Solar capacity did not increase by 12 percent during the reporting year.' }]);
  const polarity = assessClaimsAgainstSources(negativeClaims, [{
    url: 'https://primary.example/report', host: 'primary.example',
    text: 'Solar capacity increased by 12 percent during the reporting year.',
  }]);
  assert.equal(polarity[0].status, 'potential_conflict');
});

test('does not treat absence of a lexical match as proof a claim is false', () => {
  const claims = extractClaimCandidates([{ url: 'https://alpha.example', content: 'Quantum computing investment reached 5 billion dollars during the reporting year.' }]);
  const results = assessClaimsAgainstSources(claims, [{
    url: 'https://primary.example/report', host: 'primary.example',
    text: 'Agricultural productivity and regional soil management were the main subjects of this annual report.',
  }]);
  assert.equal(results[0].status, 'no_matching_passage');
  assert.match(results[0].caveat, /does not disprove/);
});

test('source independence remains unknown despite multiple hosts and flags shared domains or duplicate text', () => {
  const result = assessSourceIndependence([
    { url: 'https://news.example.com/a', text: 'The same syndicated report content appears across both news websites today.' },
    { url: 'https://www.example.com/b', text: 'The same syndicated report content appears across both news websites today.' },
    { url: 'https://independent.test/c', text: 'A separate report discusses unrelated regional economic and market developments.' },
  ]);
  assert.equal(result.status, 'unknown');
  assert.equal(result.distinctHostCount, 3);
  assert.equal(result.sharedHostGroups.length, 1);
  assert.equal(result.duplicateContentGroups.length, 1);
});

test('preserves adjacent sentence context around an extracted claim', () => {
  const claims = extractClaimCandidates([{ url: 'https://alpha.example', content: 'The report covers the national energy sector. It recorded 12 percent growth in solar capacity during 2025. The increase followed new grid connections.' }]);
  assert.match(claims[0].contextBefore ?? '', /national energy sector/);
  assert.match(claims[0].contextAfter ?? '', /new grid connections/);
  const result = assessClaimsAgainstSources(claims, [{ url: 'https://primary.example/report', host: 'primary.example',
    text: 'The report covers the national energy sector. It recorded 12 percent growth in solar capacity during 2025. The increase followed new grid connections.' }]);
  assert.match(result[0].evidence[0].contextPassage ?? '', /new grid connections/);
});

test('does not compare unrelated units or plain year numbers as measurements', () => {
  const claims = extractClaimCandidates([{ url: 'https://alpha.example', content: 'Solar generation reached 12 percent in 2025 during the annual reporting period.' }]);
  const result = assessClaimsAgainstSources(claims, [{ url: 'https://primary.example/report', host: 'primary.example',
    text: 'Solar generation reached 18 megawatts in 2025 during the annual reporting period.' }]);
  assert.notEqual(result[0].status, 'potential_conflict');
});

test('flags a comparable reporting year mismatch but preserves attribution as a review note', () => {
  const claims = extractClaimCandidates([{ url: 'https://alpha.example', content: 'According to the regulator, solar output increased by 12 percent in 2025.' }]);
  const result = assessClaimsAgainstSources(claims, [{ url: 'https://primary.example/report', host: 'primary.example',
    text: 'The regulator alleged that solar output increased by 12 percent in 2024.' }]);
  assert.equal(result[0].status, 'text_overlap_only');
  assert.ok(result[0].evidence[0].reviewNotes.some((note) => note.includes('Date or reporting-period year differs')));
  assert.ok(result[0].evidence[0].reviewNotes.some((note) => note.includes('Attribution wording differs')));
});

test('binds evidence to exact claim text and carries publisher, date and attribution metadata', () => {
  const claims = extractClaimCandidates([{
    url: 'https://alpha.example/report', title: 'Energy Authority Report', publishedDate: '2026-03-01',
    content: 'According to the Energy Authority, solar output increased by 12 percent in 2025 during the reporting period.',
  }]);
  const result = assessClaimsAgainstSources(claims, [{
    url: 'https://primary.example/page', host: 'primary.example', title: 'Official Energy Findings',
    canonicalUrl: 'https://primary.example/canonical', publishedDate: '2026-02-20', fetchedAt: '2026-12-06T08:00:00.000Z',
    text: 'According to the Energy Authority, solar output increased by 12 percent in 2025 during the reporting period.',
  }]);
  const evidence = result[0].evidence[0];
  assert.equal(result[0].schemaVersion, 3);
  assert.equal(evidence.claimId, claims[0].id);
  assert.equal(evidence.claimText, claims[0].text);
  assert.equal(evidence.sourceTitle, 'Official Energy Findings');
  assert.equal(evidence.canonicalUrl, 'https://primary.example/canonical');
  assert.equal(evidence.sourcePublishedDate, '2026-02-20');
  assert.equal(evidence.sourceFetchedAt, '2026-12-06T08:00:00.000Z');
  assert.match(evidence.claimAttribution ?? '', /Energy Authority/);
  assert.deepEqual(evidence.claimReportingYears, ['2025']);
});

test('does not let adjacent context inflate exact-claim lexical overlap', () => {
  const claims = extractClaimCandidates([{
    url: 'https://alpha.example', content: 'Renewable energy is important for the national economy. Solar capacity rose substantially during the reporting period. The programme was funded by regional authorities.',
  }]);
  const result = assessClaimsAgainstSources(claims, [{
    url: 'https://primary.example', host: 'primary.example',
    text: 'Renewable energy is important for the national economy. The programme was funded by regional authorities, but the solar figures are not included.',
  }]);
  assert.equal(result[0].evidence[0].overlap, 0);
  assert.equal(result[0].status, 'no_matching_passage');
});

test('flags one-sided allegation language when the matching source passage is unqualified', () => {
  const claims = extractClaimCandidates([{
    url: 'https://summary.example/report',
    content: 'The report alleged that solar output increased by 12 percent during 2025.',
  }]);
  const result = assessClaimsAgainstSources(claims, [{
    url: 'https://primary.example/report', host: 'primary.example',
    text: 'Solar output increased by 12 percent during 2025.',
  }]);
  assert.ok(result[0].evidence[0].reviewNotes.some((note) => note.includes('allegation/claim language')));
  assert.equal(result[0].status, 'text_overlap_only');
});
