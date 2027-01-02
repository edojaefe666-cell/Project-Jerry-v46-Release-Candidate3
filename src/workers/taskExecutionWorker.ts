import { randomUUID } from 'node:crypto';
import {
  runNextWorkspaceAuditTask,
  runNextIncomeOpportunityReviewTask,
  runNextBrainAnalysisTask,
} from '../db/autonomousTaskWorkerStore.ts';
import { createDurableTaskWorkerScheduler } from './durableTaskWorkerScheduler.ts';

const POLL_INTERVAL_MS = 2_000;
const workerId = `jerry-durable-task-${randomUUID()}`;
const runNextScheduledTask = createDurableTaskWorkerScheduler([
  () => runNextWorkspaceAuditTask(workerId),
  () => runNextIncomeOpportunityReviewTask(workerId),
  () => runNextBrainAnalysisTask(workerId),
]);
let stopping = false;

const stop = () => { stopping = true; };
process.once('SIGINT',stop);
process.once('SIGTERM',stop);

function wait(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve,ms));
}

export async function runTaskWorkerLoop(options: {
  once?: boolean;
  pollIntervalMs?: number;
} = {}): Promise<void> {
  if (process.env.JERRY_TASK_WORKER_ENABLED !== 'true') {
    throw new Error('Task worker is disabled. Set JERRY_TASK_WORKER_ENABLED=true only in an approved worker runtime.');
  }
  const poll = Math.max(250,Math.min(30_000,options.pollIntervalMs ?? POLL_INTERVAL_MS));
  do {
    try {
      const worked = await runNextScheduledTask();
      if (options.once) return;
      if (!worked) await wait(poll);
    } catch (error) {
      // The durable lease expires and permits safe recovery after a worker crash.
      // Never fabricate completion or bypass the retry/reconciliation path.
      process.stderr.write(`Jerry task worker iteration failed: ${error instanceof Error ? error.message : String(error)}\n`);
      if (options.once) throw error;
      await wait(poll);
    }
  } while (!stopping);
}

if (process.argv[1]?.includes('taskExecutionWorker')) {
  void runTaskWorkerLoop({ once: process.argv.includes('--once') })
    .catch(error => {
      process.stderr.write(`Jerry task worker stopped: ${error instanceof Error ? error.message : String(error)}\n`);
      process.exitCode = 1;
    });
}
