# Introduction

Stream Vault is a **payment streaming primitive** on Stellar's Soroban runtime. A sender locks a token
deposit up front; the contract releases it to a recipient over time according to a linear schedule with an
optional cliff.

It is one small contract, not a platform. The value is in the guarantees: the schedule is enforced on-chain,
the contract cannot move funds outside the rules, and anyone can verify the accrued amount at any ledger.

## At a glance

| Property | Value |
| --- | --- |
| Chain | Stellar, Soroban smart contracts |
| Contract crate | `contracts/stream_vault` |
| SDK | `soroban-sdk` 30.0.0 |
| Token standard | Any Stellar Asset Contract (SAC) — XLM, USDC, issued assets |
| Vesting | Linear, optional cliff |
| Cancellation | Per-stream opt-in; vested to recipient, unvested refunded |
| Admin powers | Initialization only. No pause, upgrade, or rescue |
| Deployment | Testnet, protocol 30 — see [Deployment](/deployment) |
| Audit status | **Unaudited** — see [Security model](/security) |

## Why a stream primitive

Lump-sum payments force a trade-off: pay everything up front and trust the counterparty, or pay in arrears
and make the recipient wait. A stream splits the difference without custody risk:

- **For senders** — commit funds once, keep the schedule enforceable, and recover unvested funds if the
  engagement ends (when the stream is cancellable).
- **For recipients** — see exactly what has accrued, withdraw whenever they want, and stop depending on a
  manual payout run.
- **For integrators** — compose a single auditable contract into payroll, grants, vesting, or incentives
  instead of rebuilding escrow logic.

The contract supports the full lifecycle with four state-changing calls and a handful of views, so most
integration work is transaction building and event indexing rather than contract development.

## What it does

<div class="sv-grid cols-2">

<div class="sv-card">
<h3>Create funded streams</h3>
<p><span class="sv-mono">create_stream</span> pulls the full deposit from the sender via the token's SAC
interface and assigns a monotonic id. No allowance step, no partial funding.</p>
</div>

<div class="sv-card">
<h3>Vest linearly with a cliff</h3>
<p>Accrual is a pure function of ledger time. A cliff can delay the first withdrawal while accrual still
runs from the start timestamp.</p>
</div>

<div class="sv-card">
<h3>Withdraw accrued funds</h3>
<p>The recipient can call <span class="sv-mono">withdraw</span> at any time after the cliff. It pays the
difference between vested and already withdrawn.</p>
</div>

<div class="sv-card">
<h3>Cancel cancellable streams</h3>
<p>The sender can terminate a cancellable stream. The contract pays accrued funds to the recipient and
refunds the unvested remainder in the same transaction.</p>
</div>

<div class="sv-card">
<h3>Inspect without transactions</h3>
<p>Views return the full stream, vested amount, withdrawable amount, stream count, and paginated ids — all
readable through simulation.</p>
</div>

<div class="sv-card">
<h3>Emit typed events</h3>
<p>Lifecycle events use Soroban's <span class="sv-mono">#[contractevent]</span> structs with a stable
<span class="sv-mono">kind</span> topic for indexers.</p>
</div>

</div>

## What it deliberately does not do

Understanding the boundaries matters more than the feature list:

- **No admin control of funds.** The admin address is recorded at initialization and has no special call.
- **No upgrade or migration entry point.** A new contract version means a new address; existing streams stay
  on the old contract. See [Deployment → Upgrades](/deployment#upgrades-and-migration).
- **No pause or emergency stop.** Streams keep vesting and recipients can always withdraw.
- **No interest, yield, or rehypothecation.** Deposits sit idle in the contract.
- **No recipient approval step.** A sender can create a stream to any address. The recipient pays nothing
  and can simply ignore it.
- **No fee or protocol revenue.** The only costs are network fees and storage rent.
- **No fiat or off-chain settlement.** It moves Stellar tokens that already exist.

## Who it is for

| You are… | Start with |
| --- | --- |
| Evaluating the product | [Quickstart](/getting-started) |
| Integrating streams into an app | [TypeScript integration](/integration) |
| Auditing or reviewing the contract | [Architecture](/architecture) + [Security](/security) |
| Running payroll or grants | [Recipes](/recipes) |
| Operating a deployment | [Operations runbook](/operations) |
| Contributing code | [Testing](/testing) + [Contributing](/contributing) |

## Repository map

```text
Stream-Vault/
├── contracts/stream_vault/    Soroban contract, unit + interface tests
├── frontend/                  Next.js + Freighter reference client
├── docs-site/                 This documentation (VitePress)
├── deployments/testnet.json   Machine-readable deployment record
├── ARCHITECTURE.md            State layout and invariants
└── scripts/ci-local.sh        Run the CI matrix locally
```

## Status

The contract is deployed and exercised end-to-end on Stellar testnet (protocol 30), with unit and
black-box interface tests covering vesting, validation, cancellation settlement, and pagination. It has
**not** been independently audited. Treat the current deployment as evaluation software, and use the
[mainnet checklist](/deployment#mainnet-checklist) before committing real value.

Next: [Quickstart →](/getting-started)
