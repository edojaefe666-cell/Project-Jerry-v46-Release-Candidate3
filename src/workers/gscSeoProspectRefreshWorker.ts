import { randomUUID } from 'node:crypto';
import {
  runNextGscSeoProspectRefresh,
  type GscSeoProspectRefreshWorkerDependencies
} from '../db/gscSeoProspectRefreshWorker.ts';

const DEFAULT_POLL_INTERVAL_MS=2_000;

/** The refresh worker is opt-in and dependency-injected; it cannot self-configure credentials or approvals. */
export async function runGscSeoProspectRefreshWorkerLoop(
  dependencies: GscSeoProspectRefreshWorkerDependencies,
  options: { once?: boolean; pollIntervalMs?: number; isEnabled?: () => boolean } = {}
): Promise<void> {
  const enabled=options.isEnabled?.() ?? process.env.JERRY_TASK_WORKER_ENABLED==='true';
  if (!enabled) {
    throw new Error('Prospect refresh worker is disabled. Set JERRY_TASK_WORKER_ENABLED=true only in an approved worker runtime.');
  }
  const poll=Math.max(250,Math.min(30_000,options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS));
  const workerId=dependencies.workerId || `jerry-seo-prospect-refresh-${randomUUID()}`;
  let stopping=false;
  const stop=()=>{stopping=true;};
  process.once('SIGINT',stop);
  process.once('SIGTERM',stop);
  const wait=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));
  try {
    do {
      try {
        const result=await runNextGscSeoProspectRefresh({...dependencies,workerId});
        if (options.once) return;
        if (result.status==='idle') await wait(poll);
      } catch(error) {
        process.stderr.write(`Jerry prospect refresh worker iteration failed: ${error instanceof Error?error.message:String(error)}\n`);
        if (options.once) throw error;
        await wait(poll);
      }
    } while(!stopping);
  } finally {
    process.removeListener('SIGINT',stop);
    process.removeListener('SIGTERM',stop);
  }
}
