import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeGscSeoHtml } from './gscSeoProspectEvidenceRefresh.ts';

test('extracts bounded readable page text without executing or retaining active content', () => {
  const summary = summarizeGscSeoHtml('<html><script>ignore secrets</script><style>.x{}</style><h1>Pricing</h1><p>Plans &amp; support for small teams.</p></html>');
  assert.match(summary, /Pricing/);
  assert.match(summary, /Plans & support for small teams/);
  assert.doesNotMatch(summary, /ignore secrets|\.x/);
});

test('decodes safe numeric entities and ignores invalid code points', () => {
  assert.equal(summarizeGscSeoHtml('<p>Plan &#36;20 &#x1F4B0; &#9999999;</p>'), 'Plan $20 💰');
});

test('rejects empty, script-only and oversized evidence bodies', () => {
  assert.throws(() => summarizeGscSeoHtml('<script>nothing useful</script>'));
  assert.throws(() => summarizeGscSeoHtml('short'));
  assert.throws(() => summarizeGscSeoHtml('x'.repeat(1_048_577)), /exceeds/);
});
