import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateGscDailyNetProfit, type GscProfitEvidenceEntry } from './gscNetProfitTarget.ts';
const window = { dayStart:'2026-12-20T00:00:00.000Z', dayEnd:'2026-12-21T00:00:00.000Z' };
const coverage = { settledReceipts:true, refundsAndChargebacks:true, providerFees:true, directDeliveryCosts:true, acquisitionCosts:true, operatingCosts:true, taxAndRequiredReserves:true };
function entry(id:string,kind:GscProfitEvidenceEntry['kind'],amount:string,extra:Partial<GscProfitEvidenceEntry>={}):GscProfitEvidenceEntry {
 return { id,kind,amountMinorUnits:amount,currency:'USD',occurredAt:'2026-12-20T12:00:00.000Z',
 settlementReference:'settlement-'+id,reconciliationReference:'recon-'+id,journalEntryReference:'journal-'+id,
 ...(kind==='settled_customer_receipt'?{revenueRecognized:true}:{}),...extra };
}
const evaluate=(entries:GscProfitEvidenceEntry[],overrides:Record<string,unknown>={}) =>
 evaluateGscDailyNetProfit({...window,currency:'USD',targetMinorUnits:'10000',entries,coverage,...overrides} as Parameters<typeof evaluateGscDailyNetProfit>[0]);
test('target met only from settled, reconciled, recognized receipts net of all costs',()=>{
 const r=evaluate([entry('sale-1','settled_customer_receipt','15000'),entry('refund-1','refund','500'),entry('fee-1','provider_fee','300'),entry('delivery-1','direct_delivery_cost','1000'),entry('acq-1','acquisition_cost','500'),entry('ops-1','operating_cost','500'),entry('tax-1','tax_reserve','1000')]);
 assert.equal(r.status,'TARGET_MET'); assert.equal(r.netProfitMinorUnits,'12200'); assert.equal(r.postReserveCashMinorUnits,'11200'); assert.equal(r.shortfallMinorUnits,'0');
});
test('incomplete cost coverage returns NOT_PROVEN, never zero-cost profit',()=>{
 const r=evaluate([entry('sale-1','settled_customer_receipt','25000')],{coverage:{...coverage,operatingCosts:false}});
 assert.equal(r.status,'NOT_PROVEN'); assert.equal(r.netProfitMinorUnits,null);
 assert.ok(r.blockers.includes('cost_or_receipt_coverage_incomplete:operatingCosts'));
});
test('deferred or unrecognized receipts cannot count as earned revenue',()=>{
 const r=evaluate([entry('sale-1','settled_customer_receipt','25000',{revenueRecognized:false})]);
 assert.equal(r.status,'NOT_PROVEN'); assert.ok(r.blockers.includes('receipt_not_recognized_as_earned_revenue'));
});
test('mixed currencies are not silently netted or converted',()=>{
 const r=evaluate([entry('sale-1','settled_customer_receipt','25000'),entry('sale-2','settled_customer_receipt','5000',{currency:'NGN'})]);
 assert.equal(r.status,'NOT_PROVEN'); assert.ok(r.blockers.includes('mixed_currency_requires_separate_reporting'));
});
test('duplicate evidence references are rejected',()=>{
 const a=entry('sale-1','settled_customer_receipt','25000');
 const b=entry('sale-2','settled_customer_receipt','25000',{settlementReference:a.settlementReference});
 const r=evaluate([a,b]); assert.equal(r.status,'NOT_PROVEN'); assert.ok(r.blockers.includes('duplicate_financial_evidence_reference'));
});
test('negative net result is reported as a loss',()=>{
 const r=evaluate([entry('sale-1','settled_customer_receipt','1000'),entry('cost-1','operating_cost','2000')]);
 assert.equal(r.status,'LOSS'); assert.equal(r.netProfitMinorUnits,'-1000');
});
test('only entries inside the UTC day window are counted',()=>{
 const r=evaluate([entry('sale-before','settled_customer_receipt','10000',{occurredAt:'2026-12-19T23:59:59.000Z'}),entry('sale-in','settled_customer_receipt','5000')]);
 assert.equal(r.status,'BELOW_TARGET'); assert.equal(r.netProfitMinorUnits,'5000');
});
