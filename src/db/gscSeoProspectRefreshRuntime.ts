import { lookup } from 'node:dns/promises';
import { randomUUID } from 'node:crypto';
import { createPool } from './index.ts';
import { PostgresGscProspectRepository } from './gscProspectRepository.ts';
import { PostgresGscSeoCrawlApprovalStore } from './gscSeoCrawlApprovalRepository.ts';
import { PostgresGscSeoProspectRefreshQueue, type GscSeoRefreshQueuePool } from './gscSeoProspectRefreshQueueRepository.ts';
import { createGscSeoEmergencyStopController } from './gscSeoEmergencyStopController.ts';
import { createGscSeoPinnedHttpsTransport } from '../lib/gscSeoPinnedHttpsTransport.ts';
import type { GscSeoProspectRefreshWorkerDependencies } from './gscSeoProspectRefreshWorker.ts';
import type { GscPostgresPool } from './gscCompetitorObservationRepository.ts';

type RuntimePool = GscPostgresPool & GscSeoRefreshQueuePool & {
  query<Row=Record<string,unknown>>(sql:string,values?:unknown[]):Promise<{rows:Row[]}>;
};

/**
 * Wires the durable worker to Jerry's existing PostgreSQL pool, exact-URL
 * approval ledger, shared STOP control, full-set DNS resolver and pinned HTTPS
 * transport. Owner identity and the existing prospect-email HMAC secret must
 * be supplied by the trusted worker runtime; neither is accepted from a task.
 */
export function createGscSeoProspectRefreshWorkerDependencies(input:{
  authenticatedOwnerUid:string;
  configuredOwnerUid:string;
  emailHmacSecret:string;
  workerId?:string;
  pool?:RuntimePool;
}):GscSeoProspectRefreshWorkerDependencies {
  if (!input.authenticatedOwnerUid?.trim() ||
      input.authenticatedOwnerUid!==input.configuredOwnerUid) {
    throw new Error('Refresh worker runtime identity must match the configured project owner.');
  }
  if (typeof input.emailHmacSecret!=='string' || Buffer.byteLength(input.emailHmacSecret,'utf8')<32) {
    throw new Error('The existing prospect email HMAC secret must contain at least 32 bytes.');
  }
  const pool=input.pool ?? createPool() as RuntimePool;
  const ownerUid=input.authenticatedOwnerUid;
  return {
    queue:new PostgresGscSeoProspectRefreshQueue(pool,ownerUid),
    repository:new PostgresGscProspectRepository(pool,ownerUid,input.emailHmacSecret),
    authenticatedOwnerUid:ownerUid,
    configuredOwnerUid:input.configuredOwnerUid,
    workerId:input.workerId?.trim() || `jerry-seo-prospect-refresh-${randomUUID()}`,
    approvalStore:new PostgresGscSeoCrawlApprovalStore(pool,ownerUid),
    emergencyStop:createGscSeoEmergencyStopController(),
    resolver:{
      async resolveAll(hostname:string) {
        const addresses=await lookup(hostname,{all:true,verbatim:true});
        return addresses.map(answer=>answer.address);
      }
    },
    transport:createGscSeoPinnedHttpsTransport()
  };
}
