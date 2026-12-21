import { validateGscSeoCrawlTarget } from './gscSeoAuditEngine.ts';
import { type GscSeoDnsResolver } from './gscSeoDnsPolicy.ts';
import {
  crawlGscSeoPage,
  type GscSeoCrawlerOptions,
  type GscSeoCrawlResult,
  type GscSeoPinnedHttpsTransport
} from './gscSeoCrawler.ts';

export interface GscSeoCrawlApprovalClaim {
  approvalId: string;
  ownerUid: string;
  canonicalUrl: string;
  now: number;
}

/**
 * Must be backed by durable storage and perform a single atomic conditional
 * consume: owner + approval + exact URL + approved status + expiry + remaining
 * request quota must all match in one transaction. A read-then-write is unsafe.
 */
export interface GscSeoCrawlApprovalStore {
  consumeApprovedRequest(claim: GscSeoCrawlApprovalClaim): Promise<boolean>;
}

/**
 * The stop controller must be independent of the AI process and network being
 * stopped; a flag stored only in the same cloud process/database is insufficient.
 * acquire() atomically reports current state and subscribes to future stop activation;
 * its signal must abort active HTTPS requests immediately.
 */
export interface GscSeoEmergencyStopController {
  acquire(ownerUid: string): Promise<{
    engaged: boolean;
    signal: AbortSignal;
    release?: () => Promise<void>;
  }>;
}

export interface GscSeoCrawlAuthorizationDependencies {
  authenticatedOwnerUid: string;
  configuredOwnerUid: string;
  approvalId: string;
  approvalStore: GscSeoCrawlApprovalStore;
  emergencyStop: GscSeoEmergencyStopController;
  now?: () => number;
}

export interface GscSeoAuthorizedCrawlInput extends GscSeoCrawlAuthorizationDependencies {
  url: string;
  resolver: GscSeoDnsResolver;
  transport: GscSeoPinnedHttpsTransport;
  options?: GscSeoCrawlerOptions;
}

function requireOwnerIdentity(authenticatedOwnerUid: string, configuredOwnerUid: string): string {
  if (typeof configuredOwnerUid !== 'string' || !configuredOwnerUid.trim() ||
      typeof authenticatedOwnerUid !== 'string' || !authenticatedOwnerUid.trim() ||
      authenticatedOwnerUid !== configuredOwnerUid) {
    throw new Error('SEO crawl is restricted to the configured project owner.');
  }
  return configuredOwnerUid;
}

/**
 * Performs a single owner-authorized read-only crawl. Every invocation consumes
 * one exact-URL approval quota atomically. Emergency-stop acquisition occurs
 * before quota consumption; its AbortSignal is passed to the transport and
 * remains active across redirects.
 */
export async function crawlGscSeoPageWithOwnerAuthorization(
  input: GscSeoAuthorizedCrawlInput
): Promise<GscSeoCrawlResult> {
  const ownerUid = requireOwnerIdentity(input.authenticatedOwnerUid, input.configuredOwnerUid);
  if (!input.approvalId?.trim() || !input.approvalStore || !input.emergencyStop) {
    throw new Error('A scoped owner approval and emergency-stop controller are required.');
  }

  const stopLease = await input.emergencyStop.acquire(ownerUid);
  try {
    if (!stopLease || stopLease.engaged || !stopLease.signal ||
        typeof stopLease.signal.aborted !== 'boolean') {
      throw new Error('Jerry emergency stop is active or unavailable; SEO crawl denied.');
    }
    if (stopLease.signal.aborted) {
      throw new Error('Jerry emergency stop was activated; SEO crawl denied.');
    }

    const target = validateGscSeoCrawlTarget(input.url);
    const now = input.now?.() ?? Date.now();
    if (!Number.isSafeInteger(now) || now < 0) {
      throw new Error('A valid authorization timestamp is required.');
    }

    const consumed = await input.approvalStore.consumeApprovedRequest({
      approvalId: input.approvalId,
      ownerUid,
      canonicalUrl: target.href,
      now
    });
    if (consumed !== true) {
      throw new Error('No active, unexpired owner approval matches this exact URL or its request quota is exhausted.');
    }
    if (stopLease.signal.aborted) {
      throw new Error('Jerry emergency stop was activated before the crawl began.');
    }

    const result = await crawlGscSeoPage(input.url, input.resolver, input.transport, {
      ...input.options,
      signal: stopLease.signal
    });
    if (stopLease.signal.aborted) throw new Error('Jerry emergency stop was activated before evidence persistence.');
    return result;
  } finally {
    await stopLease?.release?.();
  }
}
