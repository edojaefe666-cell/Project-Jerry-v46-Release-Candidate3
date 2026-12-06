import test from 'node:test';
import assert from 'node:assert/strict';
import { auditResearchSources } from './researchSourceAudit.ts';

const sources = [
  { title: 'Solar energy market outlook', url: 'https://energy.example/report', publishedDate: '2026-11-01T00:00:00.000Z', content: 'Solar energy market outlook and renewable capacity forecast.' },
  { title: 'Renewable energy investment', url: 'https://finance.example/renewables', publishedDate: '2026-10-01T00:00:00.000Z', content: 'Renewable energy investment and solar market growth.' },
];

test('source audit records metadata and labels distinct-host results as leads, not verified facts', () => {
  const audit = auditResearchSources('solar energy market', sources, '2026-12-01T00:00:00.000Z');
  assert.equal(audit.overallStatus, 'corroborated_leads');
  assert.equal(audit.distinctHosts, 2);
  assert.equal(audit.sources.every((item) => item.status === 'corroborated_lead'), true);
  assert.match(audit.limitations.join(' '), /not verified facts/);
});

test('single host, duplicate snippets and old/missing dates remain warning-bearing leads', () => {
  const result = auditResearchSources('solar energy market', [
    sources[0],
    { ...sources[0], url: 'https://www.energy.example/another', publishedDate: null },
  ], '2026-12-01T00:00:00.000Z');
  assert.equal(result.overallStatus, 'lead_only');
  assert.equal(result.distinctHosts, 1);
  assert.equal(result.sources[1].duplicateContent, true);
  assert.ok(result.sources[1].warnings.some((warning) => warning.includes('Publication date')));
});

test('rejects unsafe URLs and invalid audit timestamp', () => {
  assert.throws(() => auditResearchSources('q', [{ ...sources[0], url: 'javascript:alert(1)' }]));
  assert.throws(() => auditResearchSources('q', sources, 'not-a-date'));
});

test('same canonical URL with different source content is marked as conflicting evidence', () => {
  const result = auditResearchSources('solar energy market', [
    { ...sources[0], content: 'Solar energy forecast is increasing.' },
    { ...sources[0], url: 'https://energy.example/report#section', content: 'Solar energy forecast is decreasing.' },
  ], '2026-12-01T00:00:00.000Z');
  assert.equal(result.overallStatus, 'conflicting_evidence');
  assert.equal(result.provenance.conflicts.length, 1);
  assert.equal(result.provenance.sources.every((item) => item.status === 'conflicting_evidence'), true);
});

test('source audit rejects HTTP, localhost and literal IP source URLs', () => {
  for (const url of ['http://energy.example/report', 'https://localhost/report', 'https://127.0.0.1/report']) {
    assert.throws(() => auditResearchSources('solar energy market', [{ ...sources[0], url }]));
  }
});

test('unparseable publication dates remain unknown rather than producing NaN ages', () => {
  const result = auditResearchSources('solar energy market', [
    { ...sources[0], publishedDate: 'not-a-date' },
  ], '2026-12-01T00:00:00.000Z');
  assert.equal(result.sources[0].ageDays, null);
  assert.ok(result.sources[0].warnings.some((warning) => warning.includes('Publication date')));
  assert.ok(result.provenance.sources[0].issues.includes('unparseable_publication_date'));
});
