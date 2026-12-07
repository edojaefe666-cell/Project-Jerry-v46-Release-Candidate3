import test from 'node:test';
import assert from 'node:assert/strict';
import { compareLeadWithPrimaryText, extractPrimaryText } from './primaryTextAssessment.ts';

test('extracts visible text and metadata while excluding scripts, styles and embedded content', () => {
  const html = `<!doctype html><html><head><title>Solar &amp; Wind Report</title>
    <meta name="description" content="Renewable energy outlook">
    <link rel="canonical" href="/reports/solar"></head><body>
    <script>secretToken = "do-not-include"</script><style>.hidden{display:none}</style>
    <nav>Navigation junk</nav><main><h1>Solar generation</h1><p>Solar energy capacity increased in the latest annual report.</p>
    <iframe>embedded private text</iframe></main><footer>Footer junk</footer></body></html>`;
  const result = extractPrimaryText(html, 'https://example.org/page');
  assert.equal(result.title, 'Solar & Wind Report');
  assert.equal(result.description, 'Renewable energy outlook');
  assert.equal(result.canonicalUrl, 'https://example.org/reports/solar');
  assert.match(result.text, /Solar energy capacity increased/);
  assert.doesNotMatch(result.text, /secretToken|Navigation junk|Footer junk|embedded private text|hidden/);
});

test('decodes common and numeric entities and bounds extracted text', () => {
  const result = extractPrimaryText('<p>A &amp; B &#8212; C &#x1F680;</p>', 'https://example.org', 1000);
  assert.match(result.text, /A & B — C 🚀/);
  const bounded = extractPrimaryText('<p>' + 'research '.repeat(2000) + '</p>', 'https://example.org', 1000);
  assert.equal(bounded.text.length <= 1000, true);
  assert.equal(bounded.truncated, true);
});

test('rejects oversized HTML before extraction', () => {
  assert.throws(() => extractPrimaryText('x'.repeat(512_001), 'https://example.org'), /input limit/);
});

test('compares provider lead lexically without claiming factual verification', () => {
  const result = compareLeadWithPrimaryText(
    'Solar energy capacity increased during the annual renewable energy report.',
    'The annual report says solar energy capacity increased across renewable generation markets. The document describes investment, deployment, grid capacity and technology.',
  );
  assert.equal(result.status, 'text_overlap_only');
  assert.ok(result.overlap >= 0.35);
  assert.match(result.caveat, /not evidence of entailment or truth/);
});

test('marks absent lead terms and insufficient text conservatively', () => {
  const missing = compareLeadWithPrimaryText('Quantum fusion breakthrough confirmed', 'The report discusses local agricultural policy and soil management across rural communities.');
  assert.equal(missing.status, 'not_found_in_extracted_text');
  assert.ok(missing.missingTerms.includes('quantum'));
  assert.equal(compareLeadWithPrimaryText('solar energy', 'short').status, 'insufficient_text');
});
