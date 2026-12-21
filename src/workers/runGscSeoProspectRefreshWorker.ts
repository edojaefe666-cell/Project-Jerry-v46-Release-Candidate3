import { createGscSeoProspectRefreshWorkerDependencies } from '../db/gscSeoProspectRefreshRuntime.ts';
import { runGscSeoProspectRefreshWorkerLoop } from './gscSeoProspectRefreshWorker.ts';

/** Explicit executable adapter. It requires a trusted runtime identity and remains opt-in. */
export async function startGscSeoProspectRefreshWorker(once = false): Promise<void> {
  if (process.env.JERRY_TASK_WORKER_ENABLED !== 'true') {
    throw new Error('Jerry task workers are disabled; set JERRY_TASK_WORKER_ENABLED=true only in an approved worker deployment.');
  }
  const configuredOwnerUid = process.env.JERRY_OWNER_UID?.trim() ?? '';
  const authenticatedOwnerUid = process.env.JERRY_WORKER_AUTHENTICATED_OWNER_UID?.trim() ?? '';
  const emailHmacSecret = process.env.JERRY_GSC_CUSTOMER_EMAIL_HMAC_SECRET ?? '';
  if (!configuredOwnerUid || !authenticatedOwnerUid) {
    throw new Error('Trusted JERRY_OWNER_UID and JERRY_WORKER_AUTHENTICATED_OWNER_UID runtime identities are required.');
  }
  const dependencies = createGscSeoProspectRefreshWorkerDependencies({
    authenticatedOwnerUid,
    configuredOwnerUid,
    emailHmacSecret,
  });
  await runGscSeoProspectRefreshWorkerLoop(dependencies, { once });
}

if (process.argv[1]?.includes('runGscSeoProspectRefreshWorker')) {
  void startGscSeoProspectRefreshWorker(process.argv.includes('--once')).catch(error => {
    process.stderr.write(`Jerry prospect refresh worker stopped: ${error instanceof Error ? error.message : String(error)}\\n`);
    process.exitCode = 1;
  });
}
