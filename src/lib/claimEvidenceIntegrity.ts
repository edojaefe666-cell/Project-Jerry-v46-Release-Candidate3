import type { ClaimEvidenceDocument, StructuredClaimAssessment } from './claimEvidenceAssessment.ts';

export interface ClaimEvidenceIntegrityResult {
  valid: boolean;
  errors: string[];
}

function normalizedText(value: string): string {
  return value.replace(/\\s+/g, ' ').trim();
}

/**
 * Checks structural bindings before an evidence artifact is signed.
 * This detects accidental/malicious record substitution, not source authenticity or truth.
 */
export function validateClaimEvidenceBindings(
  assessments: readonly StructuredClaimAssessment[],
  documents: readonly ClaimEvidenceDocument[],
): ClaimEvidenceIntegrityResult {
  const errors: string[] = [];
  const claims = new Set<string>();
  const documentByUrl = new Map<string, ClaimEvidenceDocument>();

  for (const document of documents) {
    if (documentByUrl.has(document.url)) errors.push('Duplicate primary-source URL: ' + document.url);
    else documentByUrl.set(document.url, document);
  }

  for (const assessment of assessments) {
    const claim = assessment.claim;
    if (!claim.id || claims.has(claim.id)) errors.push('Missing or duplicate claim ID: ' + (claim.id || '<empty>'));
    claims.add(claim.id);
    if (typeof claim.text !== 'string' || !claim.text.trim()) errors.push('Claim has empty text: ' + claim.id);
    if (assessment.evidence.length !== documents.length) {
      errors.push('Evidence count does not match retrieved source count for claim: ' + claim.id);
    }

    const seenSources = new Set<string>();
    for (const item of assessment.evidence) {
      if (item.claimId !== claim.id) errors.push('Evidence claim ID mismatch for claim: ' + claim.id);
      if (item.claimText !== claim.text) errors.push('Evidence claim text mismatch for claim: ' + claim.id);
      if (seenSources.has(item.sourceUrl)) errors.push('Duplicate evidence source for claim: ' + claim.id);
      seenSources.add(item.sourceUrl);

      const document = documentByUrl.get(item.sourceUrl);
      if (!document) {
        errors.push('Evidence references an unknown primary-source URL: ' + item.sourceUrl);
        continue;
      }
      let expectedHost = '';
      try { expectedHost = new URL(document.url).hostname.toLowerCase().replace(/^www\\./, ''); }
      catch { errors.push('Retrieved document has an invalid URL: ' + document.url); }
      const recordedHost = item.sourceHost.toLowerCase().replace(/^www\\./, '');
      if (expectedHost && recordedHost !== expectedHost) errors.push('Evidence source host mismatch: ' + item.sourceUrl);

      const sourceText = normalizedText(document.text);
      if (item.passage && !sourceText.includes(normalizedText(item.passage))) {
        errors.push('Evidence anchor passage is not present in retrieved source text: ' + item.sourceUrl);
      }
      if (item.contextPassage && !sourceText.includes(normalizedText(item.contextPassage))) {
        errors.push('Evidence context passage is not present in retrieved source text: ' + item.sourceUrl);
      }
      if (!Number.isFinite(item.overlap) || item.overlap < 0 || item.overlap > 1) {
        errors.push('Evidence overlap is outside the valid range for claim: ' + claim.id);
      }
    }

    for (const url of documentByUrl.keys()) {
      if (!seenSources.has(url)) errors.push('Claim is missing an evidence record for retrieved source: ' + url);
    }
  }

  return { valid: errors.length === 0, errors };
}
