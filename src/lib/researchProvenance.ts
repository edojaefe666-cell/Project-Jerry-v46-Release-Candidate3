import { createHash } from 'node:crypto';
import type { ResearchSource } from './liveResearch.ts';

export interface ResearchProvenanceRecord {
  requestedUrl: string;
  status: 'retrieved' | 'failed';
  finalUrl?: string;
  fetchedAt?: string;
  contentType?: string;
  bodySha256?: string;
  providerTitleSha256?: string;
  providerSummarySha256?: string;
  extractedTextSha256?: string;
  excerpt?: string;
  redirects?: number;
  redirectChain?: string[];
}

export interface ResearchProvenanceResult {
  valid: boolean;
  errors: string[];
}

const SHA256 = /^[a-f0-9]{64}$/;

function digest(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function validHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash;
  } catch {
    return false;
  }
}

/** Verifies the internal chain from provider record through fetched bytes and extracted text. */
export function validateResearchProvenance(
  sources: readonly ResearchSource[],
  records: readonly ResearchProvenanceRecord[],
): ResearchProvenanceResult {
  const errors: string[] = [];
  const sourceByUrl = new Map<string, ResearchSource>();
  for (const source of sources) {
    if (sourceByUrl.has(source.url)) errors.push('Duplicate provider source URL: ' + source.url);
    else sourceByUrl.set(source.url, source);
  }
  const seenRecords = new Set<string>();
  if (records.length !== sources.length) errors.push('Provenance record count does not match provider source count.');

  for (const record of records) {
    if (seenRecords.has(record.requestedUrl)) errors.push('Duplicate provenance record: ' + record.requestedUrl);
    seenRecords.add(record.requestedUrl);
    const source = sourceByUrl.get(record.requestedUrl);
    if (!source) {
      errors.push('Provenance record does not match a provider source URL: ' + record.requestedUrl);
      continue;
    }
    if (record.status === 'failed') {
      if (record.finalUrl || record.redirectChain?.length || record.bodySha256 || record.extractedTextSha256) {
        errors.push('Failed retrieval contains partial success provenance: ' + record.requestedUrl);
      }
      continue;
    }
    if (!record.finalUrl || !validHttpsUrl(record.finalUrl)) {
      errors.push('Retrieved source has an invalid final HTTPS URL: ' + record.requestedUrl);
      continue;
    }
    const chain = record.redirectChain ?? [];
    if (!chain.length || chain[0] !== record.requestedUrl || chain[chain.length - 1] !== record.finalUrl) {
      errors.push('Redirect chain does not connect requested and final URLs: ' + record.requestedUrl);
    }
    if (chain.some((url) => !validHttpsUrl(url))) errors.push('Redirect chain contains a non-HTTPS or invalid URL: ' + record.requestedUrl);
    if (new Set(chain).size !== chain.length) errors.push('Redirect chain contains a repeated URL: ' + record.requestedUrl);
    if (!Number.isInteger(record.redirects) || record.redirects !== chain.length - 1 || record.redirects < 0 || record.redirects > 2) {
      errors.push('Redirect count does not match the recorded redirect chain: ' + record.requestedUrl);
    }
    if (!record.fetchedAt || !Number.isFinite(Date.parse(record.fetchedAt))) errors.push('Retrieved source has an invalid fetch timestamp: ' + record.requestedUrl);
    if (!['text/html', 'text/plain', 'application/xhtml+xml'].includes(record.contentType ?? '')) errors.push('Retrieved source has an unsupported content type: ' + record.requestedUrl);
    if (!SHA256.test(record.bodySha256 ?? '')) errors.push('Retrieved source has an invalid raw-body digest: ' + record.requestedUrl);
    if (!SHA256.test(record.providerTitleSha256 ?? '') || record.providerTitleSha256 !== digest(source.title)) {
      errors.push('Provider title fingerprint mismatch: ' + record.requestedUrl);
    }
    if (!SHA256.test(record.providerSummarySha256 ?? '') || record.providerSummarySha256 !== digest(source.content)) {
      errors.push('Provider summary fingerprint mismatch: ' + record.requestedUrl);
    }
    if (typeof record.excerpt !== 'string' || !record.excerpt.length || record.excerpt.length > 8_000 ||
        !SHA256.test(record.extractedTextSha256 ?? '') || record.extractedTextSha256 !== digest(record.excerpt)) {
      errors.push('Extracted-text fingerprint mismatch: ' + record.requestedUrl);
    }
  }
  for (const url of sourceByUrl.keys()) {
    if (!seenRecords.has(url)) errors.push('Provider source is missing a provenance record: ' + url);
  }
  return { valid: errors.length === 0, errors };
}
