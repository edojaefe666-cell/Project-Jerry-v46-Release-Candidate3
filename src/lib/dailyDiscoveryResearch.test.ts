import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyDiscoverySourceContext,
  selectDailyDiscoverySourceUrls,
  type DailyDiscoveryResearchSource,
} from './dailyDiscoveryResearch.ts';

const sources: DailyDiscoveryResearchSource[] = [
  { title: 'Customer demand report', url: 'https://example.com/demand', publishedDate: '2026-11-20', content: 'Customers report a recurring problem.' },
  { title: 'Pricing analysis', url: 'https://example.com/pricing', publishedDate: null, content: 'Comparable services publish their pricing.' },
  { title: 'Nigeria market note', url: 'https://example.com/nigeria', publishedDate: '2026-11-21', content: 'Local market context.' },
];

test('formats source title, exact URL, date and extract for model context', () => {
  const context = buildDailyDiscoverySourceContext(sources);
  assert.match(context, /\[SOURCE 1\] Customer demand report/);
  assert.match(context, /URL: https:\/\/example\.com\/demand/);
  assert.match(context, /Published: date not supplied/);
  assert.match(context, /Extract: Customers report a recurring problem\./);
});

test('accepts only exact retrieved source URLs and caps unique references at three', () => {
  assert.deepEqual(
    selectDailyDiscoverySourceUrls([
      'https://example.com/demand',
      'https://attacker.example/fake',
      'https://example.com/demand',
      'https://example.com/pricing',
      'https://example.com/nigeria',
    ], sources),
    ['https://example.com/demand', 'https://example.com/pricing', 'https://example.com/nigeria'],
  );
});

test('rejects non-array and malformed source URL claims', () => {
  assert.deepEqual(selectDailyDiscoverySourceUrls('https://example.com/demand', sources), []);
  assert.deepEqual(selectDailyDiscoverySourceUrls([null, 12, 'not-a-url'], sources), []);
});
