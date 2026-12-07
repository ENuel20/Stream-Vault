---
layout: home

hero:
  name: Stream Vault
  text: Payments that unlock over time.
  tagline: Lock any Stellar token into a programmable stream. Recipients withdraw as funds vest — linearly, cliff-gated, cancellable, and fully on-chain.
  actions:
    - theme: brand
      text: Quickstart
      link: /getting-started
    - theme: alt
      text: Contract API
      link: /api
    - theme: alt
      text: GitHub
      link: https://github.com/cask-protocol/Stream-Vault

features:
  - icon: ⏳
    title: Linear vesting, optional cliff
    details: Funds unlock proportionally between start and end. A cliff gates the first withdrawal until a chosen timestamp.
  - icon: 🪙
    title: Any SAC token
    details: Native XLM, USDC, or any Stellar Asset Contract. No custom token adapter, no allowlist, no custody layer.
  - icon: 🔓
    title: Cancellable or locked
    details: Cancellable streams settle vested funds to the recipient and refund the rest to the sender. Locked streams cannot be clawed back.
  - icon: 📡
    title: Typed on-chain events
    details: init, created, withdraw, and cancel events are emitted for indexers, activity feeds, and accounting.
---

<div class="sv-home">

<div class="sv-section" style="margin-top: 40px;">
  <span class="sv-badge"><span class="dot"></span> Live on Stellar Testnet · Protocol 30</span>
  <div class="sv-chip-row">
    <span class="sv-chip">Soroban / Rust</span>
    <span class="sv-chip">soroban-sdk 30.0.0</span>
    <span class="sv-chip">6 passing tests</span>
    <span class="sv-chip">22,330-byte WASM</span>
    <span class="sv-chip">MIT licensed</span>
    <span class="sv-chip">A Cask Protocol project</span>
  </div>
</div>

<div class="sv-section">
  <div class="sv-eyebrow">What it is</div>
  <h2>A payment primitive, not a payroll app</h2>
  <p class="sv-lede">
    Stream Vault is a single Soroban contract that holds token deposits and releases them according to a
    schedule. It is deliberately small: four state-changing entry points, six views, no admin controls over
    user funds, and no upgrade hook. Build payroll, vesting, grants, or subscription-style payouts on top of it.
  </p>

  <div class="sv-stats">
    <div class="sv-stat"><span class="value">4</span><span class="label">State-changing calls</span></div>
    <div class="sv-stat"><span class="value">6</span><span class="label">Read-only views</span></div>
    <div class="sv-stat"><span class="value">0</span><span class="label">Admin fund controls</span></div>
    <div class="sv-stat"><span class="value">7</span><span class="label">Decimals (stroops)</span></div>
  </div>
</div>

<div class="sv-section">
  <div class="sv-eyebrow">Lifecycle</div>
  <h2>From deposit to withdrawal in three moves</h2>
  <p class="sv-lede">
    Streams are identified by a monotonically increasing <span class="sv-mono">u64</span> id. The contract is the
    custodian: it pulls the full deposit up front, then pays out only what has vested.
  </p>

  <div class="sv-steps">
    <div class="sv-step">
      <h3>Create and fund</h3>
      <p>The sender signs <span class="sv-mono">create_stream</span>. The contract transfers the full amount from the sender into its own balance and stores the schedule.</p>
    </div>
    <div class="sv-step">
      <h3>Vest over time</h3>
      <p>Nothing to call. Vesting is a pure function of ledger time, so any client can compute or query <span class="sv-mono">vested(id)</span> without a transaction.</p>
    </div>
    <div class="sv-step">
      <h3>Withdraw or cancel</h3>
      <p>The recipient signs <span class="sv-mono">withdraw</span> for accrued funds. The sender may sign <span class="sv-mono">cancel</span> on a cancellable stream to settle both legs atomically.</p>
    </div>
  </div>
</div>

<div class="sv-section">
  <div class="sv-eyebrow">Use cases</div>
  <h2>What developers build with it</h2>
  <div class="sv-grid cols-3">
    <div class="sv-card">
      <span class="sv-card-icon">💸</span>
      <h3>Payroll and salaries</h3>
      <p>Pay contributors per second instead of per month. They withdraw what they have earned and stop when the engagement ends.</p>
    </div>
    <div class="sv-card">
      <span class="sv-card-icon">📈</span>
      <h3>Token vesting</h3>
      <p>Lock team or investor allocations with a cliff, then release them linearly. Choose a locked stream when clawback must be impossible.</p>
    </div>
    <div class="sv-card">
      <span class="sv-card-icon">🎁</span>
      <h3>Grants and bounties</h3>
      <p>Fund a grant up front but let the recipient draw it down over the delivery window. Cancel milestones that never ship.</p>
    </div>
    <div class="sv-card">
      <span class="sv-card-icon">🏦</span>
      <h3>Anchor payouts</h3>
      <p>Stream USDC to a wallet or anchor-managed account on a schedule derived from off-chain settlement events.</p>
    </div>
    <div class="sv-card">
      <span class="sv-card-icon">🤝</span>
      <h3>Escrow replacements</h3>
      <p>Replace lump-sum escrow with continuous settlement. Both parties can verify the exact accrued amount at any ledger time.</p>
    </div>
    <div class="sv-card">
      <span class="sv-card-icon">🧪</span>
      <h3>Protocol incentives</h3>
      <p>Vest rewards over a season so recipients cannot dump the full allocation on day one. Read accrual directly from the contract.</p>
    </div>
  </div>
</div>

<div class="sv-section">
  <div class="sv-eyebrow">Quickstart</div>
  <h2>Create a stream in under a minute</h2>
  <p class="sv-lede">
    The same call is available from the CLI, the TypeScript helpers, and the bundled Next.js app. Amounts are
    <span class="sv-mono">i128</span> stroops; timestamps are unix seconds.
  </p>

::: code-group

```bash [Stellar CLI]
# 30-day cancellable stream, starting in 2 minutes
NOW=$(date +%s); START=$((NOW+120)); END=$((START+2592000))

stellar contract invoke \
  --id CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK \
  --source deployer --network testnet \
  -- create_stream \
  --sender $(stellar keys address deployer) \
  --recipient G... \
  --token CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC \
  --amount 10000000 \
  --start $START --cliff $START --end $END \
  --cancellable true
```

```ts [TypeScript]
import { createStream } from "./lib/streams";

const hash = await createStream({
  sender: wallet,
  recipient: "G...",
  token: "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
  amount: "10000000", // 1 XLM in stroops
  startUnix: Math.floor(Date.now() / 1000) + 120,
  cliffUnix: Math.floor(Date.now() / 1000) + 120,
  endUnix: Math.floor(Date.now() / 1000) + 30 * 86400,
  cancellable: true,
});
```

```rust [Rust / tests]
let id = vault.create_stream(
    &sender, &recipient, &token,
    &10_000_000i128,
    &start, &start, &end,
    &true,
);
```

:::

<a class="sv-button primary" href="./getting-started">Full quickstart →</a>
</div>

<div class="sv-section">
  <div class="sv-eyebrow">Documentation map</div>
  <h2>Everything you need to ship</h2>
  <p class="sv-lede">
    Start with the concepts, then use the reference while you integrate. Every page is written against the
    deployed testnet contract and the current source.
  </p>

  <div class="sv-grid cols-3">
    <a class="sv-card" href="./introduction">
      <span class="sv-card-icon">🧭</span>
      <h3>Introduction</h3>
      <p>What the contract does, what it deliberately does not do, and who it is for.</p>
      <span class="sv-arrow">Read →</span>
    </a>
    <a class="sv-card" href="./concepts">
      <span class="sv-card-icon">⏱️</span>
      <h3>Core concepts</h3>
      <p>Vesting math, cliffs, cancellability, units, ids, and the stream state machine.</p>
      <span class="sv-arrow">Learn →</span>
    </a>
    <a class="sv-card" href="./api">
      <span class="sv-card-icon">📘</span>
      <h3>Contract API</h3>
      <p>Every entry point and view with auth, parameters, returns, errors, and examples.</p>
      <span class="sv-arrow">Reference →</span>
    </a>
    <a class="sv-card" href="./integration">
      <span class="sv-card-icon">🧩</span>
      <h3>TypeScript integration</h3>
      <p>Simulate, assemble, sign with Freighter, submit, and decode — copy-paste ready.</p>
      <span class="sv-arrow">Integrate →</span>
    </a>
    <a class="sv-card" href="./security">
      <span class="sv-card-icon">🛡️</span>
      <h3>Security model</h3>
      <p>Invariants, threat model, trust assumptions, and the known limitations you must design around.</p>
      <span class="sv-arrow">Review →</span>
    </a>
    <a class="sv-card" href="./deployment">
      <span class="sv-card-icon">🚀</span>
      <h3>Deployment</h3>
      <p>Testnet record, mainnet checklist, environment wiring, and the upgrade strategy.</p>
      <span class="sv-arrow">Deploy →</span>
    </a>
  </div>
</div>

<div class="sv-section">
  <div class="sv-eyebrow">Under the hood</div>
  <h2>Small surface, explicit trust boundaries</h2>

  <div class="sv-flow">
    <div class="sv-flow-node">
      <strong>Sender</strong>
      <span>signs create / cancel</span>
    </div>
    <div class="sv-flow-arrow">→</div>
    <div class="sv-flow-node">
      <strong>StreamVault</strong>
      <span>holds SAC deposit, enforces schedule</span>
    </div>
    <div class="sv-flow-arrow">→</div>
    <div class="sv-flow-node">
      <strong>Recipient</strong>
      <span>signs withdraw for vested funds</span>
    </div>
  </div>

  <div class="sv-grid cols-2" style="margin-top: 16px;">
    <div class="sv-card">
      <h3>No admin backdoor</h3>
      <p>The admin is set once at initialization and has no withdrawal, pause, or upgrade function. User funds move only through stream rules and <span class="sv-mono">require_auth</span>.</p>
    </div>
    <div class="sv-card">
      <h3>Deterministic accounting</h3>
      <p>For every stream, <span class="sv-mono">withdrawn ≤ vested ≤ deposit</span> holds. Cancellation settles the recipient and sender legs in one transaction.</p>
    </div>
  </div>
</div>

<div class="sv-callout">
  <strong>Testnet software.</strong> Stream Vault has not been audited. The current deployment is a protocol-30
  testnet contract intended for integration and evaluation. Read the <a href="./security">security model</a>
  and <a href="./deployment">mainnet checklist</a> before handling real value.
</div>

<div class="sv-cta">
  <div>
    <h2>Build your first stream</h2>
    <p>Clone the repo, run the contract tests, and point the frontend at your own deployment.</p>
  </div>
  <div class="sv-cta-actions">
    <a class="sv-button primary" href="./getting-started">Quickstart</a>
    <a class="sv-button ghost" href="https://github.com/cask-protocol/Stream-Vault">View source</a>
  </div>
</div>

</div>
