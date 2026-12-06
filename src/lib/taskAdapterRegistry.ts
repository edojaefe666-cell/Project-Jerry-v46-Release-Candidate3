import type { AutonomousTask } from './types.ts';
import { executeResearchTask, RESEARCH_ADAPTER_ID, type ResearchTaskExecutionResult } from './taskResearchAdapter.ts';

export interface TaskAdapterRuntimeConfig {
  tavilyApiKey?: string;
  evidenceSecret?: string;
  enabledAdapterIds?: string;
}

export interface TaskAdapterExecutionContext {
  ownerUid: string;
  executionId: string;
  task: Pick<AutonomousTask, 'id' | 'title' | 'description' | 'category'>;
  startedAt: string;
  signal?: AbortSignal;
}

export type TaskAdapterExecutionResult = ResearchTaskExecutionResult;

/** Registry is allowlist-only. No financial, outreach, account, or deployment adapter is implemented here. */
export async function runRegisteredTaskAdapter(
  context: TaskAdapterExecutionContext,
  config: TaskAdapterRuntimeConfig,
): Promise<TaskAdapterExecutionResult> {
  const enabled = (config.enabledAdapterIds ?? '').split(',').map((id) => id.trim()).filter(Boolean);
  if (!enabled.includes(RESEARCH_ADAPTER_ID)) throw new Error('Research adapter is not explicitly enabled by server configuration.');
  if (!config.tavilyApiKey) throw new Error('Research provider API key is not configured.');
  if (!config.evidenceSecret || config.evidenceSecret.length < 32) throw new Error('Task evidence signing secret is not configured securely.');
  if (context.task.category !== 'research') throw new Error('No registered adapter supports this task category.');
  return executeResearchTask({
    ...context,
    tavilyApiKey: config.tavilyApiKey,
    evidenceSecret: config.evidenceSecret,
  });
}
