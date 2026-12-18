import { createPool } from './index.ts';
import { reversePostedJournalEntry, getJournalAccountBalances } from './journal.ts';
import { ensureWalletTransactionJournaled } from './walletJournal.ts';
import { canUseLegacyWalletJournalFallback, getWalletJournalIdentity } from '../lib/walletJournalPolicy.ts';
import { calculateLegacyWalletSatoshis, mapLegacyWalletTransactionRows } from '../lib/financialReconciliationMath.ts';
import type { WalletTransaction } from '../lib/types.ts';
import { calculateVerifiedRealizedRevenue, type RealizedRevenueCandidate } from '../lib/realizedRevenuePolicy.ts';

export async function getAuthoritativeWalletBtcSatoshis(uid: string): Promise<bigint> {
  const balances = await getJournalAccountBalances(uid);
  const wallet = balances.find((row) => row.accountCode === 'asset:btc:wallet' && row.asset === 'BTC');
  return BigInt(wallet?.netDebitUnits ?? '0');
}

export function parseWalletJournalEntryKey(value: string): { transactionRef: string; event: 'confirmed' | 'reorg-reversal' } | null {
  const match = /^wallet-tx:(.+):(confirmed|reorg-reversal)(?::.+)?$/.exec(value);
  if (!match) return null;
  return { transactionRef: match[1], event: match[2] as 'confirmed' | 'reorg-reversal' };
}

export type WalletJournalEntryAuditRow = {
  id: string;
  idempotency_key: string;
  reversal_of: string | null;
  status: string;
};

export type WalletJournalEntryAudit = {
  confirmedEntriesByTransaction: Map<string, string[]>;
  reversedOriginalEntryIds: Set<string>;
  duplicateConfirmedGenerations: string[];
  unmatchedReversalEntries: string[];
  duplicateReversalTargets: string[];
};

export function auditWalletJournalEntries(rows: WalletJournalEntryAuditRow[]): WalletJournalEntryAudit {
  const byId = new Map(rows.map((row) => [String(row.id), row]));
  const confirmedEntriesByTransaction = new Map<string, string[]>();
  const generationCounts = new Map<string, number>();
  const reversedOriginalEntryIds = new Set<string>();
  const unmatchedReversalEntries: string[] = [];
  const reversalCountsByOriginal = new Map<string, number>();

  for (const row of rows) {
    if (row.status !== 'posted') continue;
    const parsed = parseWalletJournalEntryKey(row.idempotency_key);
    if (!parsed) continue;
    if (parsed.event === 'confirmed') {
      const entries = confirmedEntriesByTransaction.get(parsed.transactionRef) ?? [];
      entries.push(String(row.id));
      confirmedEntriesByTransaction.set(parsed.transactionRef, entries);
      const prefix = `wallet-tx:${parsed.transactionRef}:confirmed`;
      const generation = row.idempotency_key.slice(prefix.length) || ':legacy';
      const generationKey = `${parsed.transactionRef}${generation}`;
      generationCounts.set(generationKey, (generationCounts.get(generationKey) ?? 0) + 1);
      continue;
    }

    const originalId = row.reversal_of ? String(row.reversal_of) : '';
    const original = byId.get(originalId);
    const originalParsed = original && original.status === 'posted'
      ? parseWalletJournalEntryKey(original.idempotency_key)
      : null;
    if (!original || !originalParsed || originalParsed.event !== 'confirmed' ||
        originalParsed.transactionRef !== parsed.transactionRef) {
      unmatchedReversalEntries.push(String(row.id));
      continue;
    }
    const reversalPrefix = `wallet-tx:${parsed.transactionRef}:reorg-reversal`;
    const reversalGeneration = row.idempotency_key.slice(reversalPrefix.length);
    const originalPrefix = `wallet-tx:${parsed.transactionRef}:confirmed`;
    const originalGeneration = original.idempotency_key.slice(originalPrefix.length);
    // Legacy backfill keys bind directly to the original entry ID. Cycle-aware
    // reversals must match the exact cycle/block generation they reverse.
    const legacyEntryId = reversalGeneration.startsWith(':entry-')
      ? reversalGeneration.slice(':entry-'.length)
      : null;
    const matchesOriginal = reversalGeneration.startsWith(':cycle-')
      ? reversalGeneration === originalGeneration
      : legacyEntryId !== null
        ? legacyEntryId === originalId
        : reversalGeneration === '' && originalGeneration === '';
    if (!matchesOriginal) {
      unmatchedReversalEntries.push(String(row.id));
      continue;
    }
    reversedOriginalEntryIds.add(originalId);
    reversalCountsByOriginal.set(originalId, (reversalCountsByOriginal.get(originalId) ?? 0) + 1);
  }

  return {
    confirmedEntriesByTransaction,
    reversedOriginalEntryIds,
    duplicateConfirmedGenerations: [...generationCounts.entries()]
      .filter(([, count]) => count > 1)
      .map(([generation]) => generation),
    unmatchedReversalEntries,
    duplicateReversalTargets: [...reversalCountsByOriginal.entries()]
      .filter(([, count]) => count > 1)
      .map(([originalId]) => originalId),
  };
}

export type ReorgedWalletGenerationInput = {
  txRef: string;
  journalCycleText?: string | null;
  verifiedBlockHeight?: number | string | null;
  verifiedBlockHash?: string | null;
};

export type ReorgedWalletGenerationAudit = {
  missingReversalTransactions: string[];
  ambiguousGenerationTransactions: string[];
};

/**
 * Resolve a reorg against the exact persisted confirmation generation.
 * A missing reversal is reported only when its original posting is identified;
 * older or otherwise non-matching postings are ambiguity, not proof of target.
 */
export function auditReorgedWalletTransactionGenerations(
  transactions: ReorgedWalletGenerationInput[],
  journalRows: WalletJournalEntryAuditRow[],
  audit: WalletJournalEntryAudit,
): ReorgedWalletGenerationAudit {
  const postedConfirmations = journalRows.filter((row) =>
    row.status === 'posted' && parseWalletJournalEntryKey(row.idempotency_key)?.event === 'confirmed',
  );
  const missingReversalTransactions: string[] = [];
  const ambiguousGenerationTransactions: string[] = [];

  for (const item of transactions) {
    const entries = postedConfirmations.filter((row) =>
      parseWalletJournalEntryKey(row.idempotency_key)?.transactionRef === item.txRef,
    );
    const cycleText = item.journalCycleText;
    const parsedCycle = cycleText == null || cycleText === '' ? 0 : Number(cycleText);
    const cycleValid = Number.isSafeInteger(parsedCycle) && parsedCycle >= 0;
    const blockHeight = item.verifiedBlockHeight == null ? undefined : Number(item.verifiedBlockHeight);
    const heightValid = blockHeight === undefined ||
      (Number.isSafeInteger(blockHeight) && blockHeight > 0);
    const blockHash = item.verifiedBlockHash?.trim() || undefined;

    if (!cycleValid || !heightValid) {
      if (entries.length) ambiguousGenerationTransactions.push(item.txRef);
      continue;
    }

    const generation = {
      id: item.txRef,
      status: 'reorged',
      journalCycle: parsedCycle,
      verifiedBlockHash: blockHash,
      verifiedBlockHeight: blockHeight,
    } as WalletTransaction;
    const exactKey = `wallet-tx:${item.txRef}:confirmed:${getWalletJournalIdentity(generation)}`;
    let candidates = entries.filter((row) => row.idempotency_key === exactKey);
    if (!candidates.length && canUseLegacyWalletJournalFallback(generation)) {
      candidates = entries.filter((row) => row.idempotency_key === `wallet-tx:${item.txRef}:confirmed`);
    }

    if (candidates.length > 1 || (!candidates.length && entries.length > 0)) {
      ambiguousGenerationTransactions.push(item.txRef);
      continue;
    }
    if (candidates.length === 1 && !audit.reversedOriginalEntryIds.has(String(candidates[0].id))) {
      const hasUnmatchedReversal = journalRows.some((row) =>
        row.status === 'posted' && row.reversal_of === String(candidates[0].id),
      );
      if (hasUnmatchedReversal) ambiguousGenerationTransactions.push(item.txRef);
      else missingReversalTransactions.push(item.txRef);
    }
  }

  return {
    missingReversalTransactions: [...new Set(missingReversalTransactions)],
    ambiguousGenerationTransactions: [...new Set(ambiguousGenerationTransactions)],
  };
}

export type FinancialTruthReport = {
  legacyWalletSatoshis: string;
  journalWalletSatoshis: string;
  deltaSatoshis: string;
  eligibleHistoricalTransactions: number;
  journaledTransactions: number;
  unjournaledConfirmedTransactions: string[];
  unreversedReorgedTransactions: string[];
  ambiguousReorgGenerationTransactions: string[];
  duplicateConfirmedGenerations: string[];
  unmatchedReversalEntries: string[];
  duplicateReversalTargets: string[];
  ineligibleJournaledTransactions: string[];
  outboxUnprocessedEvents: number;
  orphanOutboxEvents: number;
  integrityClean: boolean;
  balanced: boolean;
};

/** Read realized business revenue from the normalized ledger, owner approval state and unreversed posted journal. */
export async function getVerifiedRealizedRevenueForUser(
  uid: string,
  referenceDateIso = new Date().toISOString(),
) {
  const pool = createPool();
  const result = await pool.query(
    `SELECT
       lt.tx_ref AS id,
       lt.timestamp,
       lt.tx_type AS type,
       lt.asset,
       lt.network,
       lt.amount,
       lt.status,
       lt.tx_hash AS tx_hash,
       COALESCE(lt.is_verified_on_chain, false) AS is_verified_on_chain,
       lt.confirmation_depth,
       lt.verified_block_height,
       lt.verified_block_hash,
       lt.usd_value,
       lt.usd_valuation_at,
       lt.usd_valuation_source,
       tx->>'settlementMode' AS settlement_mode,
       tx->>'approvalId' AS approval_id,
       approval->>'decision' AS approval_decision,
       (
         SELECT count(*)::integer
           FROM journal_entries je
          WHERE je.user_id = lt.user_id
            AND je.idempotency_key =
                'wallet-tx:' || lt.tx_ref || ':confirmed:cycle-' ||
                COALESCE(NULLIF(tx->>'journalCycle', ''), '0') ||
                ':block-' || lower(lt.verified_block_hash)
            AND je.status = 'posted'
            AND NOT EXISTS (
              SELECT 1 FROM journal_entries reversal
               WHERE reversal.user_id = je.user_id
                 AND reversal.reversal_of = je.id
                 AND reversal.status = 'posted'
            )
       ) AS active_journal_count,
       (
         SELECT count(*)::integer
           FROM journal_entries je
          WHERE je.user_id = lt.user_id
            AND je.idempotency_key =
                'wallet-tx:' || lt.tx_ref || ':confirmed:cycle-' ||
                COALESCE(NULLIF(tx->>'journalCycle', ''), '0') ||
                ':block-' || lower(lt.verified_block_hash)
            AND je.status = 'posted'
            AND NOT EXISTS (
              SELECT 1 FROM journal_entries reversal
               WHERE reversal.user_id = je.user_id
                 AND reversal.reversal_of = je.id
                 AND reversal.status = 'posted'
            )
            AND EXISTS (
              SELECT 1 FROM journal_lines line
              JOIN journal_accounts account
                ON account.user_id = line.user_id AND account.id = line.account_id
               WHERE line.user_id = je.user_id
                 AND line.journal_entry_id = je.id
                 AND line.asset = 'BTC'
                 AND account.account_code = 'income:btc:settlement'
                 AND line.credit_units = round(lt.amount::numeric * 100000000)
            )
            AND EXISTS (
              SELECT 1 FROM journal_lines line
              JOIN journal_accounts account
                ON account.user_id = line.user_id AND account.id = line.account_id
               WHERE line.user_id = je.user_id
                 AND line.journal_entry_id = je.id
                 AND line.asset = 'BTC'
                 AND account.account_code = 'asset:btc:wallet'
                 AND line.debit_units = round(lt.amount::numeric * 100000000)
            )
       ) AS valid_journal_count
       FROM ledger_transactions lt
       JOIN users u ON u.id = lt.user_id
       LEFT JOIN workspaces w ON w.user_id = lt.user_id
       JOIN LATERAL jsonb_array_elements(COALESCE(w.state_json->'transactions', '[]'::jsonb)) tx
         ON tx->>'id' = lt.tx_ref
       LEFT JOIN LATERAL jsonb_array_elements(COALESCE(w.state_json->'approvals', '[]'::jsonb)) approval
         ON approval->>'id' = tx->>'approvalId'
      WHERE u.uid = $1
        AND lt.tx_type = 'business_revenue'
        AND lt.asset = 'BTC'
        AND lt.network = 'Bitcoin Mainnet'`,
    [uid],
  );

  const candidates: RealizedRevenueCandidate[] = result.rows.map((row) => ({
    id: String(row.id),
    timestamp: String(row.timestamp ?? ''),
    type: String(row.type ?? ''),
    asset: String(row.asset ?? ''),
    network: String(row.network ?? ''),
    amount: Number(row.amount),
    status: String(row.status ?? ''),
    txHash: row.tx_hash == null ? null : String(row.tx_hash),
    isVerifiedOnChain: row.is_verified_on_chain === true,
    confirmationDepth: row.confirmation_depth == null ? null : Number(row.confirmation_depth),
    verifiedBlockHeight: row.verified_block_height == null ? null : Number(row.verified_block_height),
    verifiedBlockHash: row.verified_block_hash == null ? null : String(row.verified_block_hash),
    settlementMode: row.settlement_mode == null ? null : String(row.settlement_mode),
    approvalId: row.approval_id == null ? null : String(row.approval_id),
    approvalDecision: row.approval_decision == null ? null : String(row.approval_decision),
    usdValue: row.usd_value == null ? null : Number(row.usd_value),
    usdValuationAt: row.usd_valuation_at == null ? null : String(row.usd_valuation_at),
    usdValuationSource: row.usd_valuation_source == null ? null : String(row.usd_valuation_source),
    journalEvidenceValid: Number(row.active_journal_count) === 1 &&
      Number(row.valid_journal_count) === 1,
  }));

  return calculateVerifiedRealizedRevenue(candidates, referenceDateIso);
}

export async function reconcileFinancialTruth(uid: string): Promise<FinancialTruthReport> {
  const pool = createPool();
  const legacy = await pool.query(
    `SELECT lt.tx_ref, lt.tx_type, lt.amount, lt.fee, lt.status, lt.is_verified_on_chain,
            lt.verified_block_height, lt.verified_block_hash,
            tx.journal_cycle_text
       FROM ledger_transactions lt JOIN users u ON u.id = lt.user_id
       LEFT JOIN workspaces w ON w.user_id = lt.user_id
       LEFT JOIN LATERAL (
         SELECT tx->>'journalCycle' AS journal_cycle_text
           FROM jsonb_array_elements(CASE WHEN jsonb_typeof(w.state_json->'transactions') = 'array' THEN w.state_json->'transactions' ELSE '[]'::jsonb END) tx
          WHERE tx->>'id' = lt.tx_ref
          LIMIT 1
       ) tx ON true
      WHERE u.uid = $1 AND lt.asset = 'BTC' AND lt.network = 'Bitcoin Mainnet'
      ORDER BY lt.id`,
    [uid],
  );
  const journalBalances = await getJournalAccountBalances(uid);
  const walletJournal = journalBalances.find((row) => row.accountCode === 'asset:btc:wallet' && row.asset === 'BTC');
  const journalWalletSatoshis = BigInt(walletJournal?.netDebitUnits ?? '0');
  const legacyWalletSatoshis = BigInt(calculateLegacyWalletSatoshis(mapLegacyWalletTransactionRows(legacy.rows)));
  const deltaSatoshis = legacyWalletSatoshis - journalWalletSatoshis;

  const confirmedIds = new Set<string>();
  const reorgedTransactions: ReorgedWalletGenerationInput[] = [];
  for (const row of legacy.rows) {
    if (row.status === 'confirmed' && row.is_verified_on_chain) confirmedIds.add(row.tx_ref);
    if (row.status === 'reorged') {
      reorgedTransactions.push({
        txRef: String(row.tx_ref),
        journalCycleText: row.journal_cycle_text == null ? null : String(row.journal_cycle_text),
        verifiedBlockHeight: row.verified_block_height == null ? null : String(row.verified_block_height),
        verifiedBlockHash: row.verified_block_hash == null ? null : String(row.verified_block_hash),
      });
    }
  }
  const journaled = await pool.query(
    `SELECT je.id::text, je.idempotency_key, je.reversal_of::text, je.status
       FROM journal_entries je JOIN users u ON u.id = je.user_id
      WHERE u.uid = $1 AND je.idempotency_key LIKE 'wallet-tx:%'`,
    [uid],
  );
  const outbox = await pool.query(
    `SELECT
       count(*) FILTER (WHERE o.status <> 'processed')::text AS unprocessed_count,
       count(*) FILTER (WHERE NOT EXISTS (
         SELECT 1 FROM ledger_transactions lt
          WHERE lt.user_id = o.user_id AND lt.tx_ref = o.tx_ref
       ))::text AS orphan_count
       FROM wallet_journal_outbox o
       JOIN users u ON u.id = o.user_id
      WHERE u.uid = $1`,
    [uid],
  );
  const audit = auditWalletJournalEntries(journaled.rows as WalletJournalEntryAuditRow[]);
  const confirmedEntriesByTransaction = audit.confirmedEntriesByTransaction;
  const journaledIds = new Set(confirmedEntriesByTransaction.keys());
  const reorgAudit = auditReorgedWalletTransactionGenerations(
    reorgedTransactions,
    journaled.rows as WalletJournalEntryAuditRow[],
    audit,
  );
  const ineligibleJournaledTransactions = [...new Set(
    journaled.rows
      .filter((row) => row.status === 'posted')
      .map((row) => parseWalletJournalEntryKey(row.idempotency_key))
      .filter((parsed): parsed is NonNullable<typeof parsed> => parsed?.event === 'confirmed')
      .map((parsed) => parsed.transactionRef)
      .filter((txRef) => {
        const source = legacy.rows.find((row) => row.tx_ref === txRef);
        return !source || !(
          (source.status === 'confirmed' && source.is_verified_on_chain === true) ||
          source.status === 'reorged'
        );
      })
  )];

  return {
    legacyWalletSatoshis: legacyWalletSatoshis.toString(),
    journalWalletSatoshis: journalWalletSatoshis.toString(),
    deltaSatoshis: deltaSatoshis.toString(),
    eligibleHistoricalTransactions: confirmedIds.size,
    journaledTransactions: [...confirmedIds].filter((id) => journaledIds.has(id)).length,
    unjournaledConfirmedTransactions: [...confirmedIds].filter((id) => !journaledIds.has(id)),
    unreversedReorgedTransactions: reorgAudit.missingReversalTransactions,
    ambiguousReorgGenerationTransactions: reorgAudit.ambiguousGenerationTransactions,
    duplicateConfirmedGenerations: audit.duplicateConfirmedGenerations,
    unmatchedReversalEntries: audit.unmatchedReversalEntries,
    duplicateReversalTargets: audit.duplicateReversalTargets,
    ineligibleJournaledTransactions,
    outboxUnprocessedEvents: Number(outbox.rows[0]?.unprocessed_count ?? 0),
    orphanOutboxEvents: Number(outbox.rows[0]?.orphan_count ?? 0),
    integrityClean: deltaSatoshis === 0n &&
      Number(outbox.rows[0]?.unprocessed_count ?? 0) === 0 &&
      Number(outbox.rows[0]?.orphan_count ?? 0) === 0 &&
      audit.duplicateConfirmedGenerations.length === 0 &&
      audit.unmatchedReversalEntries.length === 0 &&
      audit.duplicateReversalTargets.length === 0 &&
      ineligibleJournaledTransactions.length === 0 &&
      reorgAudit.missingReversalTransactions.length === 0 &&
      reorgAudit.ambiguousGenerationTransactions.length === 0 &&
      [...confirmedIds].every((id) => journaledIds.has(id)),
    balanced: deltaSatoshis === 0n,
  };
}

/** Backfill only independently verified confirmed transactions; reruns are idempotent. */
export async function backfillHistoricalWalletJournal(uid: string): Promise<{ posted: number; replayed: number; reversed: number; skipped: number }> {
  const pool = createPool();
  const result = await pool.query(
    `SELECT lt.tx_ref, lt.timestamp, lt.tx_type, lt.asset, lt.network, lt.amount, lt.fee,
            lt.counterparty, lt.status, lt.note, lt.tx_hash, lt.is_verified_on_chain,
            lt.confirmation_depth, lt.verified_block_height, lt.verified_block_hash,
            COALESCE(NULLIF(tx->>'journalCycle', '')::integer, 0) AS journal_cycle
       FROM ledger_transactions lt JOIN users u ON u.id = lt.user_id
       JOIN workspaces w ON w.user_id = lt.user_id
       LEFT LEFT JOIN LATERAL jsonb_array_elements(COALESCE(w.state_json->'transactions', '[]'::jsonb)) tx
         ON tx->>'id' = lt.tx_ref
      WHERE u.uid = $1 AND lt.asset = 'BTC' AND lt.network = 'Bitcoin Mainnet'
      ORDER BY lt.id`,
    [uid],
  );
  let posted = 0; let replayed = 0; let reversed = 0; let skipped = 0;
  for (const row of result.rows) {
    if (row.status === 'reorged') {
      const generation = {
        id: String(row.tx_ref),
        timestamp: row.timestamp,
        type: row.tx_type,
        asset: 'BTC' as const,
        network: 'Bitcoin Mainnet',
        amount: row.amount,
        fee: row.fee,
        counterparty: row.counterparty,
        status: 'reorged' as const,
        note: row.note,
        isVerifiedOnChain: false,
        journalCycle: Number(row.journal_cycle ?? 0),
        verifiedBlockHeight: row.verified_block_height ?? undefined,
        verifiedBlockHash: row.verified_block_hash ?? undefined,
      } satisfies WalletTransaction;
      const identity = getWalletJournalIdentity(generation);
      const exactGenerationKey = `wallet-tx:${row.tx_ref}:confirmed:${identity}`;
      const legacyOnly = canUseLegacyWalletJournalFallback(generation);
      const originals = await pool.query(
        `SELECT je.id::text
           FROM journal_entries je JOIN users u ON u.id = je.user_id
          WHERE u.uid = $1 AND je.status = 'posted'
            AND (je.idempotency_key = $2 OR ($3::boolean AND je.idempotency_key = $4))
          ORDER BY je.id`,
        [uid, exactGenerationKey, legacyOnly, `wallet-tx:${row.tx_ref}:confirmed`],
      );
      // Never reverse every generation for a transaction reference. If the
      // reorg snapshot lacks generation evidence, only an exact legacy key
      // may be reversed; otherwise fail closed and leave it for review.
      if (!originals.rowCount) { skipped++; continue; }
      for (const original of originals.rows as Array<{ id: string }>) {
        const reversal = await reversePostedJournalEntry({
          uid,
          originalEntryId: original.id,
          idempotencyKey: `wallet-tx:${row.tx_ref}:reorg-reversal:entry-${original.id}`,
          description: `Historical reversal of reorged wallet transaction ${row.tx_ref}`,
        });
        if (reversal.replayed) replayed++; else reversed++;
      }
      continue;
    }
    if (row.status !== 'confirmed' || !row.is_verified_on_chain) { skipped++; continue; }
    const tx: WalletTransaction = {
      id: row.tx_ref,
      timestamp: row.timestamp,
      type: row.tx_type,
      asset: 'BTC',
      network: row.network,
      amount: row.amount,
      fee: row.fee,
      counterparty: row.counterparty,
      status: row.status,
      note: row.note,
      txHash: row.tx_hash ?? undefined,
      isVerifiedOnChain: row.is_verified_on_chain,
      confirmationDepth: row.confirmation_depth ?? undefined,
      verifiedBlockHeight: row.verified_block_height ?? undefined,
      verifiedBlockHash: row.verified_block_hash ?? undefined,
      journalCycle: Number(row.journal_cycle ?? 0),
    };
    // Reuse the live event journaler so historical repair shares the exact
    // generation identity and legacy-key compatibility rules with the outbox.
    // This prevents a backfill from creating a second credit beside a live event.
    const result = await ensureWalletTransactionJournaled(uid, tx);
    if (result.action === 'posted') posted++;
    else if (result.action === 'already-posted') replayed++;
    else skipped++;
  }
  return { posted, replayed, reversed, skipped };
}
