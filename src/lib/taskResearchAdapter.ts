import { searchLiveResearch, type LiveResearchResult } from './liveResearch.ts';
import { hashTaskArtifact, signTaskExecutionEvidence, type TaskExecutionEvidence } from './taskExecutionEvidence.ts';
import type { AutonomousTask } from './types.ts';
import { auditResearchSources } from './researchSourceAudit.ts';
import { fetchPrimarySource, pinnedHttpsSourceTransport, type PrimarySourceDocument } from './primarySourceFetch.ts';
import { compareLeadWithPrimaryText, extractPrimaryText } from './primaryTextAssessment.ts';
import { assessClaimsAgainstSources, assessSourceIndependence, extractClaimCandidates } from './claimEvidenceAssessment.ts';
import { validateClaimEvidenceBindings } from './claimEvidenceIntegrity.ts';
import { validateResearchProvenance } from './researchProvenance.ts';

export const RESEARCH_ADAPTER_ID = 'jerry.research';
export const RESEARCH_ADAPTER_VERSION = 'v1';

export interface ResearchTaskExecutionInput {
  ownerUid: string;
  executionId: string;
  task: Pick<AutonomousTask, 'id' | 'title' | 'description' | 'category'>;
  startedAt: string;
  tavilyApiKey: string;
  evidenceSecret: string;
  signal?: AbortSignal;
  search?: typeof searchLiveResearch;
  fetchSource?: typeof fetchPrimarySource;
}

export interface ResearchTaskExecutionResult {
  deliverableOutput: string;
  artifactPayload: string;
  projectedRevenueUsd: number;
  evidence: TaskExecutionEvidence;
  sourceCount: number;
}

/** Restricted read-only research adapter. It performs web search only. */
export async function executeResearchTask(input: ResearchTaskExecutionInput): Promise<ResearchTaskExecutionResult> {
  if (input.task.category !== 'research') throw new Error('Research adapter accepts research tasks only.');
  if (!input.executionId || input.executionId.length > 160) throw new Error('A valid durable execution ID is required.');
  if (!input.ownerUid || input.ownerUid.length > 128) throw new Error('A valid owner identity is required.');
  const query = `${input.task.title.trim()} — ${input.task.description.trim()}`.slice(0, 500);
  if (!query.trim()) throw new Error('Research task must include a title and description.');
  const started = new Date(input.startedAt);
  if (!Number.isFinite(started.getTime())) throw new Error('A valid execution start timestamp is required.');
  const research = await (input.search ?? searchLiveResearch)({
    query, apiKey: input.tavilyApiKey, maxResults: 5, timeoutMs: 12_000, signal: input.signal,
  });
  if (input.signal?.aborted) throw new Error('Research task was cancelled before artifact creation.');
  if (research.sources.length === 0) throw new Error('Research provider returned no usable sources; task remains incomplete.');
  const primarySourceChecks = await fetchPrimarySources(research.sources, input.signal, input.fetchSource);
  const provenanceIntegrity = validateResearchProvenance(research.sources.slice(0, 2), primarySourceChecks);
  if (!provenanceIntegrity.valid) {
    throw new Error('Research provenance validation failed: ' + provenanceIntegrity.errors.slice(0, 8).join('; '));
  }
  if (input.signal?.aborted) throw new Error('Research task was cancelled during primary-source retrieval.');
  const completedAt = new Date().toISOString();
  const audit = auditResearchSources(query, research.sources, completedAt);
  const claimCandidates = extractClaimCandidates(research.sources.map((source) => ({ ...source, title: source.title, publishedDate: source.publishedDate })));
  const primaryDocuments = primarySourceChecks.flatMap((item) => item.status === 'retrieved' && item.finalUrl && item.excerpt
    ? [{ url: item.finalUrl, host: new URL(item.finalUrl).hostname.toLowerCase(), text: item.excerpt, title: item.extractedTitle, canonicalUrl: item.canonicalUrl, publishedDate: item.publishedDate, fetchedAt: item.fetchedAt }]
    : []);
  const claimAssessments = assessClaimsAgainstSources(claimCandidates, primaryDocuments);
  const claimEvidenceIntegrity = validateClaimEvidenceBindings(claimAssessments, primaryDocuments);
  if (!claimEvidenceIntegrity.valid) {
    throw new Error('Research claim-evidence integrity validation failed: ' + claimEvidenceIntegrity.errors.slice(0, 8).join('; '));
  }
  const sourceIndependence = assessSourceIndependence(primaryDocuments);
  const output = renderResearchArtifact(input.task.title, research, audit, primarySourceChecks, claimAssessments, sourceIndependence);
  const artifactPayload = JSON.stringify({ schemaVersion: 6, sources: research.sources, audit, provenance: audit.provenance, primarySourceChecks, claimAssessments, sourceIndependence });
  if (Buffer.byteLength(artifactPayload, 'utf8') > 64_000) throw new Error('Research evidence artifact exceeds the durable storage limit.');
  const evidence = signTaskExecutionEvidence({
    ownerUid: input.ownerUid,
    taskId: input.task.id,
    executionId: input.executionId,
    adapterId: RESEARCH_ADAPTER_ID,
    adapterVersion: RESEARCH_ADAPTER_VERSION,
    operationId: `tavily-${hashTaskArtifact(`${input.executionId}:${query}`).slice(0, 32)}`,
    artifactSha256: hashTaskArtifact(artifactPayload),
    outputSha256: hashTaskArtifact(output),
    startedAt: started.toISOString(),
    completedAt,
  }, input.evidenceSecret);
  return { deliverableOutput: output, artifactPayload, projectedRevenueUsd: 0, evidence, sourceCount: research.sources.length };
}

interface PrimarySourceCheck {
  requestedUrl: string;
  status: 'retrieved' | 'failed';
  finalUrl?: string;
  fetchedAt?: string;
  publishedDate?: string;
  contentType?: string;
  bodySha256?: string;
  providerTitleSha256?: string;
  providerSummarySha256?: string;
  extractedTextSha256?: string;
  excerpt?: string;
  redirectChain?: string[];
  redirects?: number;
  extractedTitle?: string | null;
  canonicalUrl?: string | null;
  extractedWordCount?: number;
  extractionTruncated?: boolean;
  leadAssessment?: ReturnType<typeof compareLeadWithPrimaryText>;
  error?: string;
}

async function fetchPrimarySources(
  sources: LiveResearchResult['sources'], signal?: AbortSignal,
  fetchSource: typeof fetchPrimarySource = fetchPrimarySource,
): Promise<PrimarySourceCheck[]> {
  return Promise.all(sources.slice(0, 2).map(async (source): Promise<PrimarySourceCheck> => {
    try {
      const document: PrimarySourceDocument = await fetchSource({
        url: source.url, transport: pinnedHttpsSourceTransport, signal, timeoutMs: 6_000, maxBytes: 12_000, maxRedirects: 2,
      });
      const extracted = extractPrimaryText(document.body, document.finalUrl, 8_000);
      const leadAssessment = compareLeadWithPrimaryText(source.content, extracted.text);
      const excerpt = extracted.text.slice(0, 8_000);
      return { requestedUrl: source.url, status: 'retrieved', finalUrl: document.finalUrl,
        fetchedAt: document.fetchedAt, publishedDate: source.publishedDate ?? undefined, contentType: document.contentType,
        bodySha256: hashTaskArtifact(document.body), providerTitleSha256: hashTaskArtifact(source.title),
        providerSummarySha256: hashTaskArtifact(source.content), extractedTextSha256: hashTaskArtifact(excerpt),
        excerpt, redirects: document.redirects, redirectChain: document.redirectChain,
        extractedTitle: extracted.title, canonicalUrl: extracted.canonicalUrl,
        extractedWordCount: extracted.wordCount, extractionTruncated: extracted.truncated, leadAssessment };
    } catch (error) {
      if (signal?.aborted) throw error;
      return { requestedUrl: source.url, status: 'failed',
        error: (error instanceof Error ? error.message : 'Primary source retrieval failed.').slice(0, 240) };
    }
  }));
}
function quoteUntrustedExcerpt(value: string): string {
  return value.split('\n').map((line) => `> ${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/`/g, '&#96;')}`).join('\n');
}

function renderResearchArtifact(
  title: string, research: LiveResearchResult, audit: ReturnType<typeof auditResearchSources>,
  primarySourceChecks: PrimarySourceCheck[],
  claimAssessments: ReturnType<typeof assessClaimsAgainstSources>,
  sourceIndependence: ReturnType<typeof assessSourceIndependence>,
): string {
  const lines = [
    `# Research brief: ${title.trim()}`, '', `Query: ${research.query}`,
    `Collected: ${new Date().toISOString()}`, '',
    '> Evidence note: These are search-provider summaries and source references. They are leads for review, not independently verified facts or professional advice.',
    '', `## Source review: ${audit.overallStatus}`,
    `Distinct source hosts: ${audit.distinctHosts}`,
    '',
    ...audit.sources.flatMap((item, index) => [
      `- Source ${index + 1}: ${item.host} — ${item.status}; query overlap ${item.queryTermOverlap}; age days ${item.ageDays ?? 'unknown'}`,
      ...item.warnings.map((warning) => `  - Warning: ${warning}`),
    ]),
    '', '## Provenance assessment',
    audit.provenance.summary,
    ...audit.provenance.sources.map((source, index) => `- Source ${index + 1}: ${source.status}; SHA-256 ${source.contentSha256}; date ${source.publishedDateIso ?? 'unknown'}`),
    `- Conflicting source groups: ${audit.provenance.conflicts.length}`,
    '', '## Original source retrieval', '',
    'Original pages are retrieved through pinned HTTPS transport with DNS validation, redirect revalidation, timeouts and streaming byte limits. Extracted text is compared lexically with provider summaries; overlap is not entailment, and missing terms do not prove a claim false.',
    ...primarySourceChecks.flatMap((item, index) => item.status === 'retrieved'
      ? ['- Source ' + (index + 1) + ': retrieved; requested URL ' + item.requestedUrl + '; final URL ' + item.finalUrl + '; redirect chain ' + (item.redirectChain ?? []).join(' -> ') + '; redirects ' + item.redirects + '; content type ' + item.contentType + '; provider title SHA-256 ' + item.providerTitleSha256 + '; provider summary SHA-256 ' + item.providerSummarySha256 + '; raw-body SHA-256 ' + item.bodySha256 + '; extracted-text SHA-256 ' + item.extractedTextSha256 + '; extracted words ' + item.extractedWordCount, '- Lead-to-page lexical assessment: ' + item.leadAssessment?.status + '; overlap ' + item.leadAssessment?.overlap, '- Assessment caveat: ' + (item.leadAssessment?.caveat ?? 'No assessment available.'), item.excerpt ? quoteUntrustedExcerpt(item.excerpt) : '']
      : ['- Source ' + (index + 1) + ': retrieval failed; ' + (item.error ?? 'No details available.')]),
    '', '## Claim-level evidence review', '',
    'Claims below are extracted from provider summaries. Statuses are lexical triage, not semantic verification.',
    ...claimAssessments.flatMap((assessment, index) => [
      `### Claim ${index + 1}: ${assessment.status}`,
      `- Claim ID: ${assessment.claim.id}; origin: ${assessment.claim.originSourceHost}; provider publication date: ${assessment.claim.originPublishedDate ?? 'unknown'}; attribution cue: ${assessment.claim.attribution ?? 'not detected'}; reporting years: ${(assessment.claim.reportingYears ?? []).join(', ') || 'unknown'}`,
      quoteUntrustedExcerpt(assessment.claim.text),
      ...(assessment.claim.contextBefore ? ['- Provider-summary context before:', quoteUntrustedExcerpt(assessment.claim.contextBefore)] : []),
      ...(assessment.claim.contextAfter ? ['- Provider-summary context after:', quoteUntrustedExcerpt(assessment.claim.contextAfter)] : []),
      ...assessment.evidence.flatMap((item) => [
        `- Claim binding: ${item.claimId}; source: ${item.sourceTitle ?? item.sourceHost}; URL: ${item.canonicalUrl ?? item.sourceUrl}; status: ${item.status}; overlap: ${item.overlap}`,
        `  - Source publication date: ${item.sourcePublishedDate ?? 'unknown'}; fetched: ${item.sourceFetchedAt ?? 'unknown'}; attribution cue: ${item.evidenceAttribution ?? 'not detected'}; reporting years: ${item.evidenceReportingYears.join(', ') || 'unknown'}`,
        `  - Anchor passage: ${item.passage ? quoteUntrustedExcerpt(item.passage) : 'No passage extracted'}`,
        ...(item.contextPassage ? ['  - Adjacent source context:', quoteUntrustedExcerpt(item.contextPassage)] : []),
        ...item.reviewNotes.map((note) => '  - Review flag: ' + note),
      ]),
      `- Caveat: ${assessment.caveat}`,
    ]),
    '', '## Source independence',
    `- Status: ${sourceIndependence.status}; distinct hosts: ${sourceIndependence.distinctHostCount}`,
    `- Shared-domain groups: ${sourceIndependence.sharedHostGroups.length}; duplicate-content groups: ${sourceIndependence.duplicateContentGroups.length}`,
    `- Caveat: ${sourceIndependence.caveat}`,
    '', '## Sources', '',
  ];
  for (const [index, source] of research.sources.entries()) {
    lines.push(`### Source ${index + 1}`, quoteUntrustedExcerpt(source.title), `- URL: ${quoteUntrustedExcerpt(source.url)}`,
      `- Published: ${source.publishedDate ?? 'Not provided'}`, '', quoteUntrustedExcerpt(source.content), '');
  }
  lines.push('## Verification required', '',
    ...audit.limitations.map((limitation) => `- ${limitation}`),
    '- Inspect the extracted primary text and original page; lexical overlap does not establish support or truth.',
    '- Check publication dates and whether the source directly supports each statement.',
    '- No financial transaction, outreach, account change, or external commitment was performed.');
  return lines.join('\n').slice(0, 32_000);
}
