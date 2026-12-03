import { createPool } from './index.ts';
import { getOrCreateUser } from './users.ts';
import type { JerryState } from '../lib/types.ts';
import {
  assertVerifiedProviderRevenueEvent,
  resolveProviderRevenueAttributionTargets,
} from '../lib/businessEventRevenueAttribution.ts';

function requiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) {
    throw new Error(`Invalid ${label}.`);
  }
  return value.trim();
}

function safeMinor(value: unknown, label: string): number {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(parsed) || (parsed as number) <= 0) {
    throw new Error(`Invalid ${label} minor-unit amount.`);
  }
  return parsed as number;
}

export interface ProviderRevenueAttributionResult {
  financialEventId: string;
  goalId: string | null;
  ventureId: string | null;
  usdRevenue: number;
  auditId: string | null;
  duplicate: boolean;
}

/**
 * Classifies an existing immutable, verified provider receipt against an
 * owner-workspace goal/venture. It never posts a journal, changes event facts,
 * moves funds, or authorizes an external action.
 */
export async function attributeVerifiedBusinessFinancialEventForUser(input: {
  uid: string;
  email: string;
  financialEventId: string;
  requestKey: string;
  goalId?: string | null;
  ventureId?: string | null;
}): Promise<ProviderRevenueAttributionResult> {
  const uid = requiredText(input.uid, 'owner UID', 256);
  const eventId = requiredText(input.financialEventId, 'financial event ID', 120);
  const requestKey = requiredText(input.requestKey, 'attribution request key', 120);
  const user = await getOrCreateUser(uid, input.email);
  const client = await createPool().connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [uid]);

    const workspaceResult = await client.query(
      'SELECT state_json FROM workspaces WHERE user_id=$1 FOR SHARE',
      [user.id],
    );
    const state = workspaceResult.rows[0]?.state_json as JerryState | undefined;
    if (!state || !Array.isArray(state.goals) || !Array.isArray(state.ventures)) {
      throw new Error('Owner workspace is unavailable or malformed.');
    }
    const targets = resolveProviderRevenueAttributionTargets({
      goalId: input.goalId,
      ventureId: input.ventureId,
      goals: state.goals,
      ventures: state.ventures,
    });

    const selected = await client.query(
      `SELECT id,event_type,status,amount_minor::text,currency,usd_amount_minor::text,
              verified_at,source,provider_reference,evidence_reference,evidence_sha256,metadata
         FROM jerry_business_financial_events
        WHERE user_id=$1 AND id=$2
        FOR SHARE`,
      [user.id, eventId],
    );
    const row = selected.rows[0];
    if (!row) throw new Error('Owner-scoped provider financial event was not found.');
    const event = {
      id: String(row.id),
      eventType: String(row.event_type),
      status: String(row.status),
      currency: String(row.currency),
      amountMinor: safeMinor(row.amount_minor, 'provider receipt'),
      usdAmountMinor: safeMinor(row.usd_amount_minor, 'verified USD valuation'),
      verifiedAt: row.verified_at ? new Date(row.verified_at).toISOString() : null,
      source: String(row.source),
      providerReference: String(row.provider_reference),
      evidenceReference: String(row.evidence_reference),
      evidenceSha256: String(row.evidence_sha256),
    };
    assertVerifiedProviderRevenueEvent(event);

    // USD receipts must retain their exact USD minor-unit value. NGN receipts
    // are eligible only when the immutable FX evidence points back to the
    // original pending Paystack settlement and matches its amount and digest.
    if (event.currency === 'USD' && event.usdAmountMinor !== event.amountMinor) {
      throw new Error('USD receipt valuation must equal the verified USD receipt amount.');
    }
    if (event.currency === 'NGN') {
      const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata as Record<string, unknown> : {};
      const fxEvidenceId = requiredText(metadata.fxValuationEvidenceId, 'FX evidence ID', 120);
      const sourceEventId = requiredText(metadata.sourceFinancialEventId, 'source receipt event ID', 120);
      const providerTransactionId = requiredText(String(metadata.providerTransactionId ?? ''), 'provider transaction ID', 40);
      if (!/^\d+$/.test(providerTransactionId)) throw new Error('Invalid Paystack provider transaction ID.');
      const fx = await client.query(
        `SELECT f.id,f.source_amount_minor::text,f.usd_amount_minor::text,
                f.provider_transaction_id::text,f.source_financial_event_id,
                source.status AS source_status,source.event_type AS source_event_type,
                source.currency AS source_currency,source.source AS source_provider
           FROM jerry_fx_valuation_evidence f
           JOIN jerry_business_financial_events source
             ON source.user_id=f.user_id AND source.id=f.source_financial_event_id
           JOIN jerry_payment_settlements settlement
             ON settlement.user_id=source.user_id
            AND settlement.provider='paystack'
            AND settlement.provider_transaction_id=f.provider_transaction_id
            AND settlement.provider_reference=source.provider_reference
            AND settlement.amount_minor=source.amount_minor
            AND settlement.currency=source.currency
          WHERE f.user_id=$1 AND f.id=$2 AND f.source_financial_event_id=$3
            AND f.provider_transaction_id::text=$4
            AND f.usd_amount_minor=$5
            AND source.status='pending' AND source.event_type='receipt'
            AND source.currency='NGN' AND source.source='paystack'
            AND f.source_amount_minor=source.amount_minor
          FOR SHARE OF f,source`,
        [user.id, fxEvidenceId, sourceEventId, providerTransactionId, event.usdAmountMinor],
      );
      if (!fx.rowCount || safeMinor(fx.rows[0].source_amount_minor, 'FX source') <= 0) {
        throw new Error('Paystack receipt is missing matching immutable FX valuation evidence.');
      }
    }

    const priorRequest = await client.query(
      `SELECT id::text,goal_id,venture_id
         FROM jerry_business_financial_event_attribution_audit
        WHERE user_id=$1 AND financial_event_id=$2 AND request_key=$3`,
      [user.id, eventId, requestKey],
    );
    if (priorRequest.rowCount) {
      const prior = priorRequest.rows[0];
      if ((prior.goal_id ?? null) !== targets.goalId || (prior.venture_id ?? null) !== targets.ventureId) {
        throw new Error('Attribution request key was already used for a different goal/venture mapping.');
      }
      await client.query('COMMIT');
      return {
        financialEventId: eventId,
        goalId: targets.goalId,
        ventureId: targets.ventureId,
        usdRevenue: event.usdAmountMinor / 100,
        auditId: String(prior.id),
        duplicate: true,
      };
    }

    const currentResult = await client.query(
      `SELECT id::text,goal_id,venture_id
         FROM jerry_business_financial_event_attribution_audit
        WHERE user_id=$1 AND financial_event_id=$2
        ORDER BY created_at DESC,id DESC LIMIT 1`,
      [user.id, eventId],
    );
    const current = currentResult.rows[0];
    if ((current?.goal_id ?? null) === targets.goalId &&
        (current?.venture_id ?? null) === targets.ventureId) {
      await client.query('COMMIT');
      return {
        financialEventId: eventId,
        goalId: targets.goalId,
        ventureId: targets.ventureId,
        usdRevenue: event.usdAmountMinor / 100,
        auditId: current ? String(current.id) : null,
        duplicate: true,
      };
    }

    const inserted = await client.query(
      `INSERT INTO jerry_business_financial_event_attribution_audit
        (user_id,financial_event_id,request_key,previous_goal_id,previous_venture_id,
         goal_id,venture_id,action)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id::text`,
      [user.id,eventId,requestKey,current?.goal_id ?? null,current?.venture_id ?? null,
        targets.goalId,targets.ventureId,current ? 'reassigned' : 'attributed'],
    );
    await client.query('COMMIT');
    return {
      financialEventId: eventId,
      goalId: targets.goalId,
      ventureId: targets.ventureId,
      usdRevenue: event.usdAmountMinor / 100,
      auditId: String(inserted.rows[0].id),
      duplicate: false,
    };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}

export interface VerifiedProviderRevenueAttributionRow {
  financialEventId: string;
  provider: string;
  currency: string;
  sourceAmountMinor: number;
  grossUsdRevenue: number;
  reversedUsdRevenue: number;
  usdRevenue: number;
  verifiedAt: string;
  evidenceReference: string;
  goalId: string | null;
  ventureId: string | null;
  auditId: string | null;
}

/** Lists verified provider receipts and their latest owner attribution. Unassigned receipts remain visible for owner classification. */
export async function listVerifiedProviderRevenueEventsForUser(input: {
  uid: string;
  email: string;
}): Promise<VerifiedProviderRevenueAttributionRow[]> {
  const user = await getOrCreateUser(input.uid, input.email);
  const client = await createPool().connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result = await client.query(
      `SELECT event.id::text AS financial_event_id,event.source,event.currency,
              event.amount_minor::text,event.usd_amount_minor::text,event.verified_at,
              event.evidence_reference,latest.goal_id,latest.venture_id,latest.id::text AS audit_id,\n              COALESCE(reversals.reversed_minor,'0') AS reversed_minor,
              CASE WHEN event.currency='USD' THEN true
                   WHEN event.currency='NGN' AND event.source='paystack'
                     AND fx.id IS NOT NULL AND source_event.id IS NOT NULL
                     AND settlement.id IS NOT NULL
                     AND fx.source_amount_minor=source_event.amount_minor
                     AND fx.usd_amount_minor=event.usd_amount_minor
                     AND settlement.amount_minor=source_event.amount_minor
                     AND settlement.currency='NGN'
                     AND settlement.provider_transaction_id=fx.provider_transaction_id
                   THEN true ELSE false END AS fx_valid
         FROM jerry_business_financial_events event
         LEFT JOIN LATERAL (
           SELECT audit.id,audit.goal_id,audit.venture_id
             FROM jerry_business_financial_event_attribution_audit audit
            WHERE audit.user_id=event.user_id AND audit.financial_event_id=event.id
            ORDER BY audit.created_at DESC,audit.id DESC LIMIT 1
         ) latest ON true
         LEFT JOIN LATERAL (\n           SELECT COALESCE(SUM(link.amount_minor),0)::text AS reversed_minor\n             FROM jerry_business_financial_event_reversals link\n            WHERE link.user_id=event.user_id AND link.receipt_event_id=event.id\n              AND link.provider=event.source AND link.currency='USD'\n         ) reversals ON true\n         LEFT JOIN jerry_fx_valuation_evidence fx
           ON event.currency='NGN'
          AND fx.user_id=event.user_id
          AND fx.id=event.metadata->>'fxValuationEvidenceId'
          AND fx.source_financial_event_id=event.metadata->>'sourceFinancialEventId'
          AND fx.provider_transaction_id::text=event.metadata->>'providerTransactionId'
         LEFT JOIN jerry_business_financial_events source_event
           ON source_event.user_id=fx.user_id AND source_event.id=fx.source_financial_event_id
          AND source_event.status='pending' AND source_event.event_type='receipt'
          AND source_event.source='paystack' AND source_event.currency='NGN'
         LEFT JOIN jerry_payment_settlements settlement
           ON settlement.user_id=source_event.user_id
          AND settlement.provider='paystack'
          AND settlement.provider_transaction_id=fx.provider_transaction_id
          AND settlement.provider_reference=source_event.provider_reference
         WHERE event.user_id=$1 AND event.event_type='receipt' AND event.status='verified'
           AND event.source IN ('paystack','flutterwave','stripe','paypal')
           AND event.usd_amount_minor IS NOT NULL AND event.usd_amount_minor>0
           AND (
             (event.currency='USD' AND event.usd_amount_minor=event.amount_minor)
             OR (event.currency='NGN' AND event.source='paystack'
                 AND fx.id IS NOT NULL AND source_event.id IS NOT NULL
                 AND settlement.id IS NOT NULL
                 AND fx.source_amount_minor=source_event.amount_minor
                 AND fx.usd_amount_minor=event.usd_amount_minor
                 AND settlement.amount_minor=source_event.amount_minor
                 AND settlement.currency='NGN')
           )
         ORDER BY event.verified_at DESC,event.id DESC`,
      [user.id],
    );
    const rows = result.rows.map(row => {\n      const grossMinor = BigInt(safeMinor(row.usd_amount_minor, 'verified USD valuation'));\n      const reversedMinor = BigInt(String(row.reversed_minor ?? '0'));\n      if (reversedMinor < 0n || reversedMinor > grossMinor) {\n        throw new Error('Verified provider reversals exceed the original receipt.');\n      }\n      return ({\n      financialEventId: String(row.financial_event_id),
      provider: String(row.source),
      currency: String(row.currency),
      sourceAmountMinor: safeMinor(row.amount_minor, 'provider receipt'),
      grossUsdRevenue: Number(grossMinor) / 100,\n      reversedUsdRevenue: Number(reversedMinor) / 100,\n      usdRevenue: Number(grossMinor - reversedMinor) / 100,
      verifiedAt: new Date(row.verified_at).toISOString(),
      evidenceReference: String(row.evidence_reference),
      goalId: row.goal_id == null ? null : String(row.goal_id),
      ventureId: row.venture_id == null ? null : String(row.venture_id),
      auditId: row.audit_id == null ? null : String(row.audit_id),\n    });\n    });
    await client.query('COMMIT');
    return rows;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    client.release();
  }
}
