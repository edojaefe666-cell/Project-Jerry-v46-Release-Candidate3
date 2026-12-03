import test from 'node:test';
import assert from 'node:assert/strict';
import { researchSeoKeywords } from './seoKeywordResearch.ts';
import { validateSeoKeywordResearch } from './seoKeywordResearchRequest.ts';

test('groups duplicate seeds and classifies common search intent modifiers', () => {
  const result = researchSeoKeywords({ seedKeywords: ['best project management software', 'project management software reviews', 'how to manage projects', 'buy project management software', 'best project management software'] });
  assert.equal(result.evidence.seedCount, 4);
  assert.ok(result.clusters.some(item => item.intent === 'commercial'));
  assert.ok(result.clusters.some(item => item.intent === 'informational'));
  assert.ok(result.clusters.some(item => item.intent === 'transactional'));
  const genericWebsite = researchSeoKeywords({ seedKeywords: ['website design Lagos'] });
  assert.equal(genericWebsite.clusters[0].intent, 'mixed');
  assert.ok(result.briefs.every(item => item.validationChecklist.length >= 4));
});

test('does not claim search volume or independently verified competitor evidence', () => {
  const result = researchSeoKeywords({ seedKeywords: ['website design Lagos'], competitorEvidence: [{ competitor: 'Example', observedTopics: ['web design pricing'] }] });
  assert.equal(result.evidence.competitorCount, 1);
  assert.ok(result.limitations.some(item => item.includes('No Google/Bing query')));
  assert.ok(result.briefs[0].limitations.some(item => item.includes('user-supplied')));
});

test('rejects excessive and malformed input', () => {
  assert.equal(validateSeoKeywordResearch({ seedKeywords: [] }).ok, false);
  assert.equal(validateSeoKeywordResearch({ seedKeywords: ['valid phrase'], unknown: true }).ok, false);
  assert.equal(validateSeoKeywordResearch({ seedKeywords: ['valid phrase'], competitorEvidence: [{ competitor: 'X', observedTopics: Array(21).fill('topic') }] }).ok, false);
  assert.equal(validateSeoKeywordResearch({ seedKeywords: ['valid phrase'], audience: 'x'.repeat(161) }).ok, false);
  assert.equal(validateSeoKeywordResearch({ seedKeywords: ['valid phrase'], market: 'Nigeria' }).ok, true);
});
