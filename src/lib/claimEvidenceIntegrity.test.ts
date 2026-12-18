import test from 'node:test';
import assert from 'node:assert/strict';
import { validateClaimEvidenceBindings } from './claimEvidenceIntegrity.ts';
import type { ClaimEvidenceDocument, StructuredClaimAssessment } from './claimEvidenceAssessment.ts';

const documents: ClaimEvidenceDocument[] = [{
  url: 'https://primary.example/report', host: 'primary.example',
  text: 'Solar output increased by 12 percent during the reporting year.',
}];
const claim = {
  id: 'claim-1', text: 'Solar output increased by 12 percent during the reporting year.',
  originSourceUrl: 'https://summary.example/report', originSourceHost: 'summary.example',
};
function assessment(overrides: Record<string, unknown> = {}): StructuredClaimAssessment {
  const evidence = {
    claimId: claim.id, claimText: claim.text, sourceUrl: documents[0].url, sourceHost: 'primary.example',
    sourceTitle: null, canonicalUrl: null, sourcePublishedDate: null, sourceFetchedAt: null,
    claimAttribution: null, evidenceAttribution: null, claimReportingYears: [], evidenceReportingYears: [],
    status: 'text_overlap_only' as const, overlap: 1,
    passage: 'Solar output increased by 12 percent during the reporting year.',
    contextPassage: 'Solar output increased by 12 percent during the reporting year.',
    matchedTerms: [], missingTerms: [], reviewNotes: [],
  };
  return {
    schemaVersion: 3, claim, status: 'text_overlap_only', evidence: [evidence],
    caveat: 'Lexical review only.',
    ...overrides,
  } as StructuredClaimAssessment;
}

test('accepts claim evidence bound to the retrieved source and exact claim', () => {
  assert.deepEqual(validateClaimEvidenceBindings([assessment()], documents), { valid: true, errors: [] });
});

test('rejects substituted claim ID and claim text', () => {
  const item = assessment();
  item.evidence[0].claimId = 'claim-other';
  item.evidence[0].claimText = 'A different claim was inserted here.';
  const result = validateClaimEvidenceBindings([item], documents);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('claim ID mismatch')));
  assert.ok(result.errors.some((error) => error.includes('claim text mismatch')));
});

test('rejects unknown source URLs, forged passages and host substitution', () => {
  const unknown = assessment();
  unknown.evidence[0].sourceUrl = 'https://attacker.example/fake';
  const result = validateClaimEvidenceBindings([unknown], documents);
  assert.ok(result.errors.some((error) => error.includes('unknown primary-source URL')));

  const forged = assessment();
  forged.evidence[0].passage = 'This passage was never retrieved from the source.';
  forged.evidence[0].sourceHost = 'attacker.example';
  const forgedResult = validateClaimEvidenceBindings([forged], documents);
  assert.ok(forgedResult.errors.some((error) => error.includes('not present in retrieved source text')));
  assert.ok(forgedResult.errors.some((error) => error.includes('host mismatch')));
});

test('rejects duplicate claim IDs and missing source evidence records', () => {
  const first = assessment();
  const second = assessment();
  const duplicate = validateClaimEvidenceBindings([first, second], documents);
  assert.ok(duplicate.errors.some((error) => error.includes('duplicate claim ID')));

  const missing = assessment({ evidence: [] });
  const missingResult = validateClaimEvidenceBindings([missing], documents);
  assert.ok(missingResult.errors.some((error) => error.includes('Evidence count')));
  assert.ok(missingResult.errors.some((error) => error.includes('missing an evidence record')));
});

test('rejects invalid overlap values and duplicate retrieved source URLs', () => {
  const invalid = assessment();
  invalid.evidence[0].overlap = 1.5;
  const duplicateDocs = [...documents, { ...documents[0] }];
  const result = validateClaimEvidenceBindings([invalid], duplicateDocs);
  assert.ok(result.errors.some((error) => error.includes('overlap')));
  assert.ok(result.errors.some((error) => error.includes('Duplicate primary-source URL')));
});
