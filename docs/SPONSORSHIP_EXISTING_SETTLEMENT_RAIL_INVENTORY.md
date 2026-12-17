# S4.78 — Existing Settlement Rail Capability Inventory

## Review target and method

- Reviewed branch: `sponsorship/s4-77-source-reference-design-review-20261217`
- Reviewed source: `server.ts`, `src/lib/bitcoinSettlement.ts`, `src/lib/settlementFinalityPolicy.ts`, `src/lib/settlementApproval.ts`, `src/lib/walletJournalPolicy.ts`
- Reviewed prior architecture notes: `PHASE2.32_BITCOIN_FINALITY_REORG_SAFETY.md`, `PHASE2.46_WALLET_TO_JOURNAL_INTEGRATION.md`
- Review type: source inspection only. No provider account, credential, production service, database, or funds were accessed.

## Capability inventory

### Incoming Bitcoin Mainnet

The existing `/api/wallet` incoming settlement workflow is explicitly BTC/Bitcoin Mainnet-only:
- Requires a 64-character transaction hash, positive BTC amount representable exactly in satoshis, and a configured Bitcoin Mainnet receiving address.
- Retrieves transaction details, transaction status, and chain tip height from Blockstream public API endpoints.
- Validates transaction identity and that outputs to configured workspace receiving addresses equal the submitted satoshi amount.
- Requires a confirmed block and at least six confirmations; captures block height/hash for later finality checks.
- Stores the transaction as `pending_approval`; approval is a separate owner-controlled step.
- Reconciliation rechecks Bitcoin status and handles loss of finality/reorganisation through the existing wallet/journal reversal path.

This is a public-chain verification integration for a particular crypto network. It is not a fiat bank settlement integration and does not prove a bank account credit.

### BTC/USD reference valuation

The incoming settlement path optionally retrieves Coinbase's BTC/USD spot price. The source explicitly treats this as a separate reference valuation, not proof of receipt. If the quote is unavailable or malformed, the BTC settlement evidence may remain available while USD valuation is omitted.

A spot quote does not establish an exchange fill, fiat receipt, bank beneficiary, net proceeds, fees, or settlement finality in a bank account. It must not be used as a fiat settlement attestation.

### Outgoing Bitcoin

Existing architecture notes state that Jerry does not sign or broadcast Bitcoin transactions; outgoing transfers remain queued pending an independently verified broadcast path. The existing outgoing approval/queue path is not evidence of a completed transfer or a sponsorship settlement rail.

### Journal integration

The wallet journal policy admits only BTC/Bitcoin Mainnet wallet events. Confirmed, independently verified events can be journaled; reorgs are handled by immutable reversal. Historical architecture notes identify a former separate-transaction wallet/journal consistency window. S4.72–S4.74 address the journal-side STOP transaction boundary and caller-owned transaction API, but do not themselves create a verified sponsorship settlement event.

## Capability matrix

| Rail/capability | Evidence in inspected source | Sponsorship settlement eligibility |
|---|---|---|
| Bitcoin Mainnet incoming | Blockstream transaction details/status/tip, configured address output validation, six confirmations, block identity, reorg reconciliation | Not automatically eligible; would need explicit source-to-submission, accounting, and approval binding |
| Coinbase BTC/USD spot quote | Spot price reference only | Not eligible as receipt proof |
| Fiat bank transfer | No authoritative bank statement/API/webhook verification contract established by this inspection | Not eligible |
| Card processor / payment gateway | No provider settlement attestation contract established by this inspection | Not eligible |
| Outgoing Bitcoin broadcast | Existing notes say signing/broadcast is not implemented | Not eligible |
| Pending/pledged sponsorship | Owner-recorded offer or approved commitment, not received funds | Never settled cash or realized revenue |

This is a bounded inventory of the inspected source, not a claim that no unrelated integration exists anywhere outside the reviewed paths. No fiat adapter was found in the sponsorship/settlement source reviewed for this stage.

## Requirements before reusing Bitcoin for sponsorship

Even though Bitcoin Mainnet is supported for wallet revenue, that does not automatically authorize its reuse for sponsorship settlement. A sponsorship-specific verifier must additionally bind:
- the exact sponsorship submission and approved terms;
- the expected receiving address and owner;
- provider transaction ID and output identity;
- exact gross received satoshis and any accounting treatment for fees;
- immutable evidence digest and verifier version;
- one-time consumption of the source identity;
- same-transaction journal source reference, lifecycle transition and audit;
- later reorg reversal/dispute handling without rewriting the original source.

A Bitcoin payment that is not clearly attributable to the specific sponsorship submission must not be credited to that sponsorship merely because it reached a workspace wallet address.

## Disposition

The inspected source establishes a narrow incoming Bitcoin Mainnet verification path and an optional Coinbase reference-price lookup. It does not establish a bank-transfer, fiat, card, or generic sponsorship settlement adapter.

Do not:
- treat Coinbase spot pricing as proof of settlement;
- treat an uploaded receipt, remittance advice, screenshot, or owner-entered reference as authoritative funds receipt;
- mark a sponsorship settled or post a sponsorship journal credit using the generic wallet path without an exact submission/source/accounting binding;
- count pending or pledged sponsorships as cash, realized revenue, wallet balance, or spending capacity;
- contact sponsors, move funds, deploy, or change production data as part of this inventory.

## Next gate

Before any settlement implementation, the owner/accounting policy must define the supported sponsorship instrument and revenue classification. Then an independently verified rail contract must define authoritative source, beneficiary, amount, currency/asset, finality, fees, replay protection, and reversal events. Only after those are defined should a separate implementation proposal and disposable-PostgreSQL test plan be reviewed.
