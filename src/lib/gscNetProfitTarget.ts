export type GscProfitEvidenceKind =
  | 'settled_customer_receipt' | 'refund' | 'chargeback' | 'provider_fee'
  | 'direct_delivery_cost' | 'acquisition_cost' | 'operating_cost' | 'tax_reserve';
export interface GscProfitEvidenceEntry {
  id: string; kind: GscProfitEvidenceKind; amountMinorUnits: string; currency: string;
  occurredAt: string; settlementReference: string; reconciliationReference: string;
  journalEntryReference: string; revenueRecognized?: boolean;
}
export interface GscProfitEvidenceCoverage {
  settledReceipts: boolean; refundsAndChargebacks: boolean; providerFees: boolean;
  directDeliveryCosts: boolean; acquisitionCosts: boolean; operatingCosts: boolean;
  taxAndRequiredReserves: boolean;
}
export interface GscDailyNetProfitInput {
  dayStart: string; dayEnd: string; currency: string; targetMinorUnits: string;
  entries: GscProfitEvidenceEntry[]; coverage: GscProfitEvidenceCoverage;
}
export interface GscDailyNetProfitResult {
  status: 'NOT_PROVEN' | 'TARGET_MET' | 'BELOW_TARGET' | 'LOSS';
  currency: string; targetMinorUnits: string; netProfitMinorUnits: string | null; postReserveCashMinorUnits: string | null;
  shortfallMinorUnits: string | null; includedEntryCount: number;
  blockers: string[]; evidenceIds: string[];
}
const KINDS: readonly GscProfitEvidenceKind[] = [
  'settled_customer_receipt','refund','chargeback','provider_fee','direct_delivery_cost',
  'acquisition_cost','operating_cost','tax_reserve',
];
function validUnits(value: unknown): value is string {
  return typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value);
}
function validTimestamp(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value));
}
/**
 * Evidence-completeness gate for the existing GSC/financial engine.
 * This function does not fetch, authenticate or persist evidence: only trusted
 * server code may pass entries read from reconciled provider and journal records.
 * It never converts currencies and never treats deferred sponsorship receipts,
 * checkout attempts, forecasts or client-supplied verification flags as earnings.
 */
export function evaluateGscDailyNetProfit(input: GscDailyNetProfitInput): GscDailyNetProfitResult {
  const blockers: string[] = [];
  if (!input || !/^[A-Z]{3}$/.test(input.currency) || !validUnits(input.targetMinorUnits) ||
      BigInt(input.targetMinorUnits) <= 0n) throw new Error('A valid ISO currency and positive integer target are required.');
  if (!validTimestamp(input.dayStart) || !validTimestamp(input.dayEnd) ||
      Date.parse(input.dayStart) >= Date.parse(input.dayEnd)) throw new Error('A valid increasing UTC reporting window is required.');
  const coverageKeys: (keyof GscProfitEvidenceCoverage)[] = [
    'settledReceipts','refundsAndChargebacks','providerFees','directDeliveryCosts',
    'acquisitionCosts','operatingCosts','taxAndRequiredReserves',
  ];
  for (const key of coverageKeys) if (input.coverage?.[key] !== true) blockers.push('cost_or_receipt_coverage_incomplete:' + key);
  const seenIds = new Set<string>();
  const seenRefs = new Set<string>();
  let net = 0n;
  let reserves = 0n;
  let includedEntryCount = 0;
  const evidenceIds: string[] = [];
  for (const entry of input.entries ?? []) {
    if (!entry || typeof entry.id !== 'string' || !entry.id.trim() || !KINDS.includes(entry.kind) ||
        !validUnits(entry.amountMinorUnits) || !/^[A-Z]{3}$/.test(entry.currency) ||
        !validTimestamp(entry.occurredAt) || !entry.settlementReference?.trim() ||
        !entry.reconciliationReference?.trim() || !entry.journalEntryReference?.trim()) {
      blockers.push('invalid_or_unverified_financial_entry'); continue;
    }
    if (seenIds.has(entry.id) || seenRefs.has(entry.settlementReference)) {
      blockers.push('duplicate_financial_evidence_reference'); continue;
    }
    seenIds.add(entry.id); seenRefs.add(entry.settlementReference);
    const occurred = Date.parse(entry.occurredAt);
    if (occurred < Date.parse(input.dayStart) || occurred >= Date.parse(input.dayEnd)) continue;
    if (entry.currency !== input.currency) { blockers.push('mixed_currency_requires_separate_reporting'); continue; }
    if (entry.kind === 'settled_customer_receipt' && entry.revenueRecognized !== true) {
      blockers.push('receipt_not_recognized_as_earned_revenue'); continue;
    }
    const amount = BigInt(entry.amountMinorUnits);
    if (entry.kind === 'settled_customer_receipt') net += amount;
    else if (entry.kind === 'tax_reserve') reserves += amount;
    else net -= amount;
    includedEntryCount += 1; evidenceIds.push(entry.id);
  }
  const uniqueBlockers = [...new Set(blockers)];
  if (uniqueBlockers.length) return {
    status:'NOT_PROVEN', currency:input.currency, targetMinorUnits:input.targetMinorUnits,
    netProfitMinorUnits:null, postReserveCashMinorUnits:null, shortfallMinorUnits:null, includedEntryCount,
    blockers:uniqueBlockers, evidenceIds,
  };
  const target = BigInt(input.targetMinorUnits);
  const status = net < 0n ? 'LOSS' : net >= target ? 'TARGET_MET' : 'BELOW_TARGET';
  return {
    status, currency:input.currency, targetMinorUnits:input.targetMinorUnits,
    netProfitMinorUnits:net.toString(), postReserveCashMinorUnits:(net-reserves).toString(), shortfallMinorUnits:net >= target ? '0' : (target-net).toString(),
    includedEntryCount, blockers:[], evidenceIds,
  };
}
