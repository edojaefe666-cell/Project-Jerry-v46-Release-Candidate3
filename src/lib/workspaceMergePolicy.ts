import type { JerryState } from './types.ts';

/**
 * Merge legacy client workspace updates without allowing the client to author
 * execution-owned records. Task creation, status transitions, attempts,
 * checkpoints, deliverables and revenue fields are server-owned until a
 * dedicated task command validates and persists them.
 *
 * Workspace reset is the only caller allowed to replace the task collection;
 * it passes preserveTasks=false after its separate owner-approval gate.
 */
export function mergeClientWorkspaceState(
  authoritative: JerryState,
  incoming: JerryState,
  options: { preserveTasks?: boolean } = {},
): JerryState {
  const preserveTasks = options.preserveTasks !== false;
  return {
    ...incoming,
    tasks: preserveTasks ? authoritative.tasks : incoming.tasks,
    // Financial/security state is server-owned. Ordinary UI metadata may still
    // use generic workspace persistence, but cannot overwrite these fields.
    walletAssets: authoritative.walletAssets,
    externalWallets: authoritative.externalWallets,
    transactions: authoritative.transactions,
    profitReserveUsd: authoritative.profitReserveUsd,
    // Revenue, profit and business performance are ledger-derived/server-owned.
    // Legacy client workspace sync must not manufacture historical results.
    dailyProfitHistory: authoritative.dailyProfitHistory,
    dailySummaryReports: authoritative.dailySummaryReports,
    ventures: authoritative.ventures,
    salesReports: authoritative.salesReports,
    incomeStreams: authoritative.incomeStreams,
    dailyDiscoveries: authoritative.dailyDiscoveries,
    approvals: authoritative.approvals,
    selfUpgrades: authoritative.selfUpgrades,
    lastWalletSyncAt: authoritative.lastWalletSyncAt,
  };
}
