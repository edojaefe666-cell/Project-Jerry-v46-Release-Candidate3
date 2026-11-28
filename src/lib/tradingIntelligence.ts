/** Jerry's research-first multi-market trading and mining intelligence.
 * No broker, exchange, wallet or mining-pool execution is performed here.
 * Live financial actions require separate, scoped owner authorization.
 */
export type TradingMarket='forex'|'crypto'|'stocks'|'binary_options';
export type StrategyMode='research'|'backtest'|'paper'|'live';
export type PortfolioAssetClass=TradingMarket|'mining';
export type TradeSide='long'|'short'|'call'|'put';
export interface StrategySpec {
 id:string; name:string; markets:TradingMarket[]; thesis:string; entryRules:string[];
 exitRules:string[]; positionSizingRule:string; riskPerTradePct:number;
 targetWinRatePct:70; minClosedTrades:number; mode:StrategyMode;
 collaborationAuthorized:boolean; liveExecutionAuthorized:false;
}
export interface StrategyMetrics {
 closedTrades:number; wins:number; losses:number; grossProfit:number; grossLoss:number;
 fees:number; slippage:number; maxDrawdownPct:number; expectancy:number;
 profitFactor:number|null; winRatePct:number; netProfit:number;
}
export interface StrategyEvaluation {
 metrics:StrategyMetrics; sampleSufficient:boolean; targetWinRateMet:boolean;
 profitableAfterCosts:boolean; drawdownWithinLimit:boolean; eligibleForPaperTrading:boolean;
 warnings:string[];
}
export interface TradingRiskLimits {
 maxRiskPerTradePct:number; maxDailyLossPct:number; maxPortfolioDrawdownPct:number;
 maxOpenPositions:number; maxLeverage:number; allowedMarkets:TradingMarket[];
}
export interface LiveTradingApproval {
 ownerApproved:boolean; market:TradingMarket; brokerOrExchange:string;
 accountReference:string; maxOrderValue:number; currency:string;
 maxDailyLoss:number; expiresAt:string; strategyId:string;
}
export interface MiningProfitabilityInput {
 algorithm:string; coinOrAsset:string; hashRate:number; hashRateUnit:string;
 powerWatts:number; electricityCostPerKwh:number; expectedDailyGrossRevenue:number;
 poolFeePct:number; otherDailyCosts:number; currency:string;
}
export interface MiningProfitabilityReport {
 dailyElectricityCost:number; dailyPoolFee:number; dailyNetEstimate:number;
 monthlyNetEstimate:number; profitableAtCurrentInputs:boolean; assumptions:string[];
}
export interface TradingPortfolioSnapshot {
 id:string; name:string; currency:string;
 balancesByAsset:Record<string,number>; openExposure:number; realizedPnl:number;
 unrealizedPnl:number; fees:number; maxDrawdownPct:number; updatedAt:string;
}
export interface BinaryOptionsAssessment {
 instrument:string; jurisdiction:string; provider:string;
 regulatorVerified:boolean; termsReviewed:boolean; payoutRatio:number;
 lossPerStake:number; paperOnly:true; liveTradingBlocked:true; warnings:string[];
}
const validNumber=(n:number)=>Number.isFinite(n);
export function createStrategy(input:{name:string;markets:TradingMarket[];thesis:string;entryRules:string[];exitRules:string[];riskPerTradePct:number;minClosedTrades?:number}):StrategySpec {
 if(input.name.trim().length<3||input.thesis.trim().length<20||!input.entryRules.length||!input.exitRules.length) throw new Error('A complete strategy thesis and explicit entry/exit rules are required.');
 if(!input.markets.length||input.markets.some(m=>!['forex','crypto','stocks','binary_options'].includes(m))) throw new Error('Select at least one supported market.');
 if(!validNumber(input.riskPerTradePct)||input.riskPerTradePct<=0||input.riskPerTradePct>1) throw new Error('Risk per trade must be greater than 0 and no more than 1%.');
 return {id:'strategy-'+Math.random().toString(36).slice(2,11),name:input.name.trim(),markets:[...new Set(input.markets)],thesis:input.thesis.trim(),entryRules:[...input.entryRules],exitRules:[...input.exitRules],positionSizingRule:'Size positions from stop distance and approved risk budget; never increase risk to recover losses.',riskPerTradePct:input.riskPerTradePct,targetWinRatePct:70,minClosedTrades:input.minClosedTrades??100,mode:'research',collaborationAuthorized:false,liveExecutionAuthorized:false};
}
export function authorizeStrategyCollaboration(strategy:StrategySpec,ownerApproved:boolean):StrategySpec {
 if(ownerApproved!==true) throw new Error('Explicit owner permission is required to develop this strategy together.');
 return {...strategy,collaborationAuthorized:true};
}
export function evaluateStrategy(input:{trades:Array<{pnl:number;fee?:number;slippage?:number}>;maxDrawdownPct:number;maxAllowedDrawdownPct:number;minClosedTrades?:number}):StrategyEvaluation {
 const trades=input.trades;
 if(trades.some(t=>!validNumber(t.pnl)||!validNumber(t.fee??0)||!validNumber(t.slippage??0)||(t.fee??0)<0||(t.slippage??0)<0)) throw new Error('Trade results, fees and slippage must be valid finite numbers.');
 if(!validNumber(input.maxDrawdownPct)||input.maxDrawdownPct<0||!validNumber(input.maxAllowedDrawdownPct)||input.maxAllowedDrawdownPct<=0) throw new Error('Drawdown measurements and limits must be valid.');
 const wins=trades.filter(t=>t.pnl>0),losses=trades.filter(t=>t.pnl<0);
 const grossProfit=wins.reduce((s,t)=>s+t.pnl,0),grossLoss=Math.abs(losses.reduce((s,t)=>s+t.pnl,0));
 const fees=trades.reduce((s,t)=>s+(t.fee??0),0),slippage=trades.reduce((s,t)=>s+(t.slippage??0),0);
 const netProfit=grossProfit-grossLoss-fees-slippage;
 const winRatePct=trades.length?wins.length/trades.length*100:0;
 const expectancy=trades.length?netProfit/trades.length:0;
 const metrics={closedTrades:trades.length,wins:wins.length,losses:losses.length,grossProfit,grossLoss,fees,slippage,maxDrawdownPct:input.maxDrawdownPct,expectancy,profitFactor:grossLoss?grossProfit/grossLoss:(grossProfit>0?null:0),winRatePct,netProfit};
 const min=input.minClosedTrades??100,sampleSufficient=trades.length>=min,targetWinRateMet=sampleSufficient&&winRatePct>=70;
 const profitableAfterCosts=sampleSufficient&&netProfit>0,drawdownWithinLimit=input.maxDrawdownPct<=input.maxAllowedDrawdownPct;
 const warnings:string[]=[];
 if(!sampleSufficient) warnings.push('Insufficient closed trades for the minimum sample; do not treat the observed win rate as reliable.');
 if(!targetWinRateMet) warnings.push('The 70% target has not been demonstrated on the required sample. No future win rate is guaranteed.');
 if(!profitableAfterCosts) warnings.push('The strategy has not demonstrated positive net profit after fees and slippage.');
 if(!drawdownWithinLimit) warnings.push('Observed drawdown exceeds the configured risk limit.');
 warnings.push('Backtest results may be affected by overfitting, survivorship bias, data quality and changing market regimes; require out-of-sample and forward paper testing.');
 return {metrics,sampleSufficient,targetWinRateMet,profitableAfterCosts,drawdownWithinLimit,eligibleForPaperTrading:sampleSufficient&&targetWinRateMet&&profitableAfterCosts&&drawdownWithinLimit,warnings};
}
export function validateTradingRiskLimits(limits:TradingRiskLimits):TradingRiskLimits {
 if(!validNumber(limits.maxRiskPerTradePct)||limits.maxRiskPerTradePct<=0||limits.maxRiskPerTradePct>1) throw new Error('Risk per trade must be between 0 and 1%.');
 if(!validNumber(limits.maxDailyLossPct)||limits.maxDailyLossPct<=0||limits.maxDailyLossPct>3) throw new Error('Daily loss limit must be positive and no more than 3%.');
 if(!validNumber(limits.maxPortfolioDrawdownPct)||limits.maxPortfolioDrawdownPct<=0||limits.maxPortfolioDrawdownPct>10) throw new Error('Portfolio drawdown limit must be positive and no more than 10%.');
 if(!Number.isInteger(limits.maxOpenPositions)||limits.maxOpenPositions<1||!validNumber(limits.maxLeverage)||limits.maxLeverage<1||limits.maxLeverage>5||!limits.allowedMarkets.length) throw new Error('Position, leverage and allowed-market limits are invalid.');
 return {...limits,allowedMarkets:[...new Set(limits.allowedMarkets)]};
}
export function authorizeLiveTrading(approval:LiveTradingApproval,limits:TradingRiskLimits,now=new Date()):LiveTradingApproval {
 validateTradingRiskLimits(limits);
 if(approval.ownerApproved!==true) throw new Error('Explicit owner approval is required for live trading.');
 if(!limits.allowedMarkets.includes(approval.market)) throw new Error('This market is not included in the approved risk policy.');
 if(approval.market==='binary_options') throw new Error('Live binary-options execution is disabled. Jerry can research and paper-simulate only.');
 if(!approval.brokerOrExchange.trim()||!approval.accountReference.trim()||!approval.strategyId.trim()) throw new Error('A specific broker, account reference and strategy are required.');
 if(!validNumber(approval.maxOrderValue)||approval.maxOrderValue<=0||!validNumber(approval.maxDailyLoss)||approval.maxDailyLoss<=0||!approval.currency.trim()) throw new Error('Order and daily loss caps must be explicit and positive.');
 const expiry=Date.parse(approval.expiresAt);
 if(!Number.isFinite(expiry)||expiry<=now.getTime()) throw new Error('Live-trading approval must have a future expiry.');
 return {...approval};
}
export function calculateMiningProfitability(input:MiningProfitabilityInput):MiningProfitabilityReport {
 const vals=[input.hashRate,input.powerWatts,input.electricityCostPerKwh,input.expectedDailyGrossRevenue,input.poolFeePct,input.otherDailyCosts];
 if(vals.some(v=>!validNumber(v)||v<0)||input.poolFeePct>100||!input.currency.trim()||!input.algorithm.trim()||!input.coinOrAsset.trim()) throw new Error('Mining inputs must be valid, non-negative and include currency, asset and algorithm.');
 const dailyElectricityCost=input.powerWatts/1000*24*input.electricityCostPerKwh;
 const dailyPoolFee=input.expectedDailyGrossRevenue*input.poolFeePct/100;
 const dailyNetEstimate=input.expectedDailyGrossRevenue-dailyElectricityCost-dailyPoolFee-input.otherDailyCosts;
 return {dailyElectricityCost,dailyPoolFee,dailyNetEstimate,monthlyNetEstimate:dailyNetEstimate*30,profitableAtCurrentInputs:dailyNetEstimate>0,assumptions:['Revenue estimate depends on network difficulty, asset price, block rewards and pool luck.','Electricity price, uptime, cooling, hardware depreciation, repairs, taxes and downtime may change actual profit.','This is a scenario estimate, not verified income or a purchase recommendation.']};
}
export function assessBinaryOptions(input:{instrument:string;jurisdiction:string;provider:string;payoutRatio:number;regulatorVerified:boolean;termsReviewed:boolean}):BinaryOptionsAssessment {
 if(!input.instrument.trim()||!input.jurisdiction.trim()||!input.provider.trim()||!validNumber(input.payoutRatio)||input.payoutRatio<=0||input.payoutRatio>1) throw new Error('Instrument, jurisdiction, provider and payout ratio are required.');
 const warnings=['Binary options can have negative expected value and rapid total-stake losses.','Verify local legality, provider authorization, withdrawal terms and conflicts of interest independently.','Jerry will not execute live binary-options trades or deposit funds.'];
 if(!input.regulatorVerified) warnings.push('Provider regulatory authorization has not been verified.');
 if(!input.termsReviewed) warnings.push('Contract terms and payout mechanics have not been reviewed.');
 return {instrument:input.instrument,jurisdiction:input.jurisdiction,provider:input.provider,regulatorVerified:input.regulatorVerified,termsReviewed:input.termsReviewed,payoutRatio:input.payoutRatio,lossPerStake:1,paperOnly:true,liveTradingBlocked:true,warnings};
}
