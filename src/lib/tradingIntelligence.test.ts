import test from 'node:test';
import assert from 'node:assert/strict';
import { assessBinaryOptions, authorizeLiveTrading, authorizeStrategyCollaboration, calculateMiningProfitability, createStrategy, evaluateStrategy, validateTradingRiskLimits } from './tradingIntelligence.ts';
const base={name:'Trend confirmation',markets:['forex','crypto'] as ('forex'|'crypto')[],thesis:'Trade confirmed trend continuation after volatility-adjusted pullback.',entryRules:['Trend filter positive','Pullback confirms'],exitRules:['Stop at invalidation','Exit at target or time stop'],riskPerTradePct:0.5};
const limits={maxRiskPerTradePct:0.5,maxDailyLossPct:2,maxPortfolioDrawdownPct:8,maxOpenPositions:3,maxLeverage:2,allowedMarkets:['forex','crypto','stocks'] as ('forex'|'crypto'|'stocks')[]};
test('strategy collaboration requires explicit owner permission',()=>{
 const strategy=createStrategy(base); assert.equal(strategy.collaborationAuthorized,false);
 assert.throws(()=>authorizeStrategyCollaboration(strategy,false),/Explicit owner permission/);
 assert.equal(authorizeStrategyCollaboration(strategy,true).collaborationAuthorized,true);
 assert.equal(strategy.targetWinRatePct,70);
});
test('70 percent target only passes with sufficient sample and costs included',()=>{
 const trades=Array.from({length:100},(_,i)=>({pnl:i<72?10:-30,fee:0.1,slippage:0.1}));
 const result=evaluateStrategy({trades,maxDrawdownPct:5,maxAllowedDrawdownPct:8});
 assert.equal(result.metrics.winRatePct,72); assert.equal(result.targetWinRateMet,true);
 assert.equal(result.profitableAfterCosts,false); assert.equal(result.eligibleForPaperTrading,false);
 const profitable=evaluateStrategy({trades:Array.from({length:100},(_,i)=>({pnl:i<75?20:-10,fee:0.1,slippage:0.1})),maxDrawdownPct:4,maxAllowedDrawdownPct:8});
 assert.equal(profitable.eligibleForPaperTrading,true);
});
test('small sample cannot claim a 70 percent target is demonstrated',()=>{
 const result=evaluateStrategy({trades:Array.from({length:20},()=>({pnl:5})),maxDrawdownPct:1,maxAllowedDrawdownPct:8});
 assert.equal(result.metrics.winRatePct,100); assert.equal(result.targetWinRateMet,false); assert.equal(result.sampleSufficient,false);
});
test('risk limits reject excessive leverage and drawdown limits',()=>{
 assert.throws(()=>validateTradingRiskLimits({...limits,maxLeverage:20}),/leverage/);
 assert.throws(()=>validateTradingRiskLimits({...limits,maxPortfolioDrawdownPct:15}),/drawdown/);
 assert.equal(validateTradingRiskLimits(limits).maxDailyLossPct,2);
});
test('live trades require scoped owner approval and exclude binary options',()=>{
 const approval={ownerApproved:false,market:'forex' as const,brokerOrExchange:'Example broker',accountReference:'account-1',maxOrderValue:100,currency:'USD',maxDailyLoss:20,expiresAt:'2099-01-01T00:00:00Z',strategyId:'strategy-1'};
 assert.throws(()=>authorizeLiveTrading(approval,limits),/Explicit owner approval/);
 assert.equal(authorizeLiveTrading({...approval,ownerApproved:true},limits).market,'forex');
 assert.throws(()=>authorizeLiveTrading({...approval,ownerApproved:true,market:'binary_options'}, {...limits,allowedMarkets:['binary_options']}),/binary-options execution is disabled/);
});
test('mining scenario accounts for electricity, pool fees and other costs',()=>{
 const result=calculateMiningProfitability({algorithm:'SHA-256',coinOrAsset:'BTC',hashRate:100,hashRateUnit:'TH/s',powerWatts:3000,electricityCostPerKwh:0.1,expectedDailyGrossRevenue:20,poolFeePct:2,otherDailyCosts:1,currency:'USD'});
 assert.equal(result.dailyElectricityCost,7.2); assert.equal(result.dailyPoolFee,0.4); assert.equal(result.dailyNetEstimate,11.4);
 assert.equal(result.profitableAtCurrentInputs,true);
});
test('binary options remain paper-only with explicit risk warnings',()=>{
 const result=assessBinaryOptions({instrument:'Up/down contract',jurisdiction:'Nigeria',provider:'Example',payoutRatio:0.8,regulatorVerified:false,termsReviewed:false});
 assert.equal(result.paperOnly,true); assert.equal(result.liveTradingBlocked,true); assert.ok(result.warnings.length>=5);
});
