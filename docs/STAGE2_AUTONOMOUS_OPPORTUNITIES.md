# Stage 2 — Autonomous sponsorship and free-airdrop operations

## Intended unattended work
Jerry may continuously discover public opportunities, preserve official source evidence, check published geography and eligibility criteria, monitor deadlines, classify scam/fee risk, rank opportunities, and prepare non-binding application drafts. Discovery and triage are read-only and may run on a scheduled worker once an owner-authorized scheduler and bounded provider budget are configured.

## Owner authorization boundaries
Jerry must not silently:
- accept sponsorship or grant terms that may create deliverables, exclusivity, repayment, tax, publicity, or legal obligations;
- submit applications containing owner identity, legal representations, bank details, or contractual commitments;
- connect a wallet, sign a message/transaction, claim a token, or pay a network fee;
- accept a paid "airdrop unlock", deposit, tax, activation, or verification fee.

A fresh owner approval must bind the exact opportunity, official URL, terms version/hash, recipient identity, amount/currency, wallet/network, token contract, transaction scope, and any fee cap. An approval for one action cannot authorize another.

## Automatic verification and balance posting
After an authorized operation occurs, server-side provider or chain adapters independently retrieve evidence. Sponsorship money is eligible for the cash ledger only after actual receipt, provider/bank settlement, matching amount/currency/account/reference, reconciliation, and journal posting. A grant award or pledge remains a receivable/projection until then.

Airdrop tokens are separate non-cash assets. They require the official campaign, eligible owner wallet, exact token contract/network, successful transaction, recipient transfer, canonical block and configured finality. Token valuation is informational and never converted into spendable USD/BTC. No seed phrase/private key is stored or requested.

## Current implementation boundary
This PR supplies deterministic autonomy and triage policy with tests. It does not create a live discovery scheduler, connect to sponsor websites, submit applications, sign claims, access a wallet, configure providers, or move money. Those require separately reviewed adapters, owner-controlled accounts, provider eligibility, explicit authorization and CI verification.
