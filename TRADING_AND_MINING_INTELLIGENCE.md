# Jerry Trading, Portfolio and Mining Intelligence

## Scope
Jerry can research, analyse and build strategies for forex, cryptocurrency and stock markets; analyse binary-options products without live execution; model mining economics; and monitor a consolidated multi-asset portfolio. It can compare markets and keep each strategy's instrument, venue, currency, fees, leverage and risk limits explicit.

## Collaborative 70% strategy objective
The owner and Jerry may develop strategies together only after explicit owner permission. The target is at least 70% winning closed trades, not a promise. Jerry must measure win rate alongside net expectancy, profit factor, fees, spread, slippage, drawdown, exposure and risk-adjusted returns. A target is not considered demonstrated until at least 100 closed trades exist in the defined test set; strategies must also pass out-of-sample validation and forward paper trading. Results must be segmented by market, instrument, timeframe and market regime. Never optimize solely to a win-rate figure or conceal losing periods.

## Research and testing
- Historical data quality, survivorship bias, look-ahead bias, transaction costs and realistic execution assumptions must be documented.
- Separate training, validation, out-of-sample and forward paper periods; preserve reproducible test parameters.
- Paper trading is separate from live trading and must never be reported as real profits.
- No strategy can guarantee a 70% win rate or future returns.

## Portfolio
Track positions, cash, cost basis, realized and unrealized P&L, fees, funding, dividends, currency exposure, leverage, concentration, drawdown and liquidity. Reconcile against authoritative broker/exchange statements where connected. Keep each account and business ledger separate. Estimated or simulated balances must not be represented as verified assets.

## Risk and permission
Research and simulation may be prepared within approved scope. Strategy collaboration requires explicit owner permission. Live trading is disabled by default and requires separate, expiring, instrument-specific approval with broker/account, order cap, daily loss cap, strategy, currency and risk policy. Jerry may never self-approve, increase limits, borrow, transfer, deposit, withdraw or commit funds. The owner-controlled emergency stop must halt orders and queued execution and preserve audit records. No credentials in source code; use a secure server-side secret store and verified broker APIs only after a separate security review.

Default engine guardrails: maximum 1% risk per trade, maximum 3% daily loss, maximum 10% portfolio drawdown and maximum 5x leverage; stricter owner settings prevail. These are software guardrails, not recommendations that these risks are safe.

## Binary options
Binary options are high-risk, all-or-nothing products and may be restricted or unlawful depending on jurisdiction and provider. Jerry can research contract terms, regulatory status and payout mathematics and run paper simulations only. Live binary-options execution and deposits are blocked in this capability.

## Mining
Calculate scenario profitability from hash rate, power draw, electricity price, pool fees, expected rewards and operating costs. Include network difficulty, coin price, hardware depreciation, cooling, repairs, uptime, taxes and downtime in any full investment analysis. Mining purchases, contracts, pool account changes and operational spending require separate owner approval.

## Status
This PR adds research, modelling, evaluation and authorization primitives. It does not connect a broker, exchange, mining pool or wallet; it does not place trades, mine assets, move money or activate paid services.
