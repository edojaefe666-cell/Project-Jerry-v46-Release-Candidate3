import { searchLiveResearch, type LiveResearchResult } from './liveResearch.ts';
import { hashTaskArtifact, signTaskExecutionEvidence, type TaskExecutionEvidence } from './taskExecutionEvidence.ts';
import type { AutonomousTask } from './types.ts';
import { auditResearchSources } from './researchSourceAudit.ts';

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
  const completedAt = new Date().toISOString();
  const audit = auditResearchSources(query, research.sources, completedAt);
  const output = renderResearchArtifact(input.task.title, research, audit);
  const artifactPayload = JSON.stringify({ schemaVersion: 1, sources: research.sources, audit, provenance: audit.provenance });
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

function renderResearchArtifact(title: string, research: LiveResearchResult, audit: ReturnType<typeof auditResearchSources>): string {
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
    '', '## Provenance assessment',\n    audit.provenance.summary,\n    ...audit.provenance.sources.map((source, index) => `- Source ${index + 1}: ${source.status}; SHA-256 ${source.contentSha256}; date ${source.publishedDateIso ?? 'unknown'}`),\n    `- Conflicting source groups: ${audit.provenance.conflicts.length}`,\n    '', '## Sources', '',
  ];
  for (const [index, source] of research.sources.entries()) {
    lines.push(`### ${index + 1}. ${source.title}`, `- URL: ${source.url}`,
      `- Published: ${source.publishedDate ?? 'Not provided'}`, '', source.content, '');
  }
  lines.push('## Verification required', '',
    ...audit.limitations.map((limitation) => `- ${limitation}`),
    '- Open and inspect primary sources before relying on any claim.',
    '- Check publication dates and whether the source directly supports each statement.',
    '- No financial transaction, outreach, account change, or external commitment was performed.');
  return lines.join('\n').slice(0, 32_000);
}
