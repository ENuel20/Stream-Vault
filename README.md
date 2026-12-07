# Stellar Stream Vault

Real-time programmable payment streams on Soroban. Part of [Cask Protocol](https://github.com/cask-protocol).

Senders lock any Stellar Asset Contract (SAC) token (XLM, USDC, ...) into a stream; recipients withdraw vested funds linearly over time, gated by an optional cliff. Streams can be cancellable (vested → recipient, unvested → sender refund) or locked.

- Contract: `contracts/stream_vault` (Soroban / Rust)
- Frontend: `frontend/` (Next.js + `@stellar/stellar-sdk` + `@stellar/freighter-api`)
- Docs site: [cask-protocol.github.io/Stream-Vault](https://cask-protocol.github.io/Stream-Vault/) (source in `docs-site/`, deployed by the Deploy docs workflow)
- Architecture + security invariants: [ARCHITECTURE.md](./ARCHITECTURE.md)

## Documentation

The docs site is a full developer guide, not a README mirror:

- [Introduction](https://cask-protocol.github.io/Stream-Vault/introduction) — what it does and what it deliberately does not do
- [Quickstart](https://cask-protocol.github.io/Stream-Vault/getting-started) — CLI, frontend, and first stream
- [Core concepts](https://cask-protocol.github.io/Stream-Vault/concepts) — vesting math, cliffs, cancellation, units
- [Contract API](https://cask-protocol.github.io/Stream-Vault/api) — every method, error, and event
- [TypeScript integration](https://cask-protocol.github.io/Stream-Vault/integration) — build your own client
- [Security model](https://cask-protocol.github.io/Stream-Vault/security) — invariants, threat model, limitations
- [Deployment](https://cask-protocol.github.io/Stream-Vault/deployment) — testnet record and mainnet checklist

## Prerequisites

- Rust stable 1.96+ with the `wasm32v1-none` target (`rustup target add wasm32v1-none` if missing)
- [Stellar CLI](https://developers.stellar.org/docs/tools/cli/install-cli) v30.0.1+
- Node.js 18+
- [Freighter wallet](https://www.freighter.app/) (browser extension) for Testnet

## Build & test the contract

```bash
cd contracts/stream_vault
cargo test
stellar contract build
```

The optimized WASM lands in `target/wasm32v1-none/release/stream_vault.wasm`.

> The committed `Cargo.lock` pins the full `soroban-sdk` v30 dependency tree.
> Keep the lockfile when building (`cargo build --locked`, as CI does).

## Deploy to Stellar Testnet

```bash
# 1. Configure an identity (funded via friendbot on testnet)
stellar keys generate deployer
stellar keys fund deployer

# 2. Deploy
stellar contract deploy \
  --wasm target/wasm32v1-none/release/stream_vault.wasm \
  --source deployer \
  --network testnet

# 3. Initialize (one time) — save the returned contract id as C...
stellar contract invoke \
  --contract-id <CONTRACT_ID> \
  --source deployer \
  --network testnet \
  -- initialize --admin $(stellar keys address deployer)
```

Mainnet uses `--network mainnet` with a funded identity. See [ARCHITECTURE.md](./ARCHITECTURE.md) for state layout and invariants.

## Deployment (Testnet)

Live deployment (Dec 6, 2026, protocol 30). Full record: [deployments/testnet.json](./deployments/testnet.json).

| Item | Value |
|---|---|
| Contract ID | `CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK` |
| Network | testnet (`Test SDF Network ; September 2015`) |
| RPC | `https://soroban-testnet.stellar.org` |
| WASM hash | `f54051f3a4d5285fbbffafcbc44083764a6f5735ae447f732b4a112cbe11cdc6` (22,330 bytes) |
| Deployer / admin | `GCF6F4OUN3VE3B4KJYXJHVA6VR7PKQIV7PKDVRPZTDP44JHNI7QK5JYX` |
| Upload transaction hash | `f6821c7c60ce967da195f172f327c003585abcf7c1fcfbcc3cd801613e1d9e55` (ledger 6108384) |
| Deploy transaction hash | `c433ae627f5ffa377efbac3b0f119882bcafc1c582735c785059177bda2d16a2` (ledger 6108386) |
| Initialize transaction hash | `260acc3d743c61134b9782ad3e1a91318ee758fa9682be5d669e7530fe589acc` (ledger 6108388) |
| Test XLM SAC token | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| E2E smoke test | stream 0: created (ledger 6108393), withdrew 20000000 stroops (ledger 6108511) |
| Explorer | [contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK) |

## Quick CLI flows (testnet)

```bash
SENDER=$(stellar keys address deployer)
RECIPIENT=<G... recipient>
TOKEN=<C... SAC token, e.g. native XLM wrapper>
NOW=$(date +%s); START=$((NOW+120)); END=$((START+2592000))

# Create a 30-day cancellable stream
stellar contract invoke --contract-id <CONTRACT_ID> --source deployer --network testnet \
  -- create_stream --sender $SENDER --recipient $RECIPIENT --token $TOKEN \
  --amount 10000000 --start $START --cliff $START --end $END --cancellable true

# Views
stellar contract invoke --contract-id <CONTRACT_ID> --source deployer --network testnet \
  -- get_stream --stream_id 0
stellar contract invoke --contract-id <CONTRACT_ID> --source deployer --network testnet \
  -- withdrawable --stream_id 0
```

## Run the frontend

```bash
cd frontend
cp .env.example .env.local
# set NEXT_PUBLIC_VAULT_CONTRACT_ID=<C...> in .env.local
npm install
npm run dev
```

Open `http://localhost:3000`, connect Freighter (Testnet mode), then create / load / withdraw / cancel streams. All invocations are simulated before signing; failures surface with the simulation error.

## Usage

Typical stream lifecycle (Testnet):

1. Sender locks tokens: create a stream via the frontend or the
   `create_stream` CLI call above.
2. Recipient withdraws vested funds over time (`withdraw`); the UI shows the
   live vested and withdrawable amounts.
3. Sender optionally cancels a cancellable stream (`cancel`): vested funds
   settle to the recipient, the unvested remainder refunds to the sender.

All state-changing calls are simulated before signing; failures surface with
the simulation error. Full method reference: [docs/api.md](./docs/api.md).

## Environment Variables

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_STELLAR_NETWORK` | No | `testnet` (default) or `pubnet`. Selects RPC URL and passphrase. |
| `NEXT_PUBLIC_VAULT_CONTRACT_ID` | Yes | Deployed `StreamVault` contract id (`C...`). See the deployment table below. |

Copy `frontend/.env.example` to `frontend/.env.local` and fill in the
contract id. Never commit `.env.local` (it is gitignored).

## Contract API

| Method | Auth | Description |
|---|---|---|
| `initialize(admin)` | admin | One-time setup |
| `create_stream(sender, recipient, token, amount, start, cliff, end, cancellable)` | sender | Fund + open stream, returns id |
| `withdraw(stream_id)` | recipient | Pull vested funds, returns amount |
| `cancel(stream_id)` | sender | Settle vested → recipient, rest → refund |
| `get_stream(stream_id)` | — | Full stream struct |
| `vested(stream_id)` | — | Vested amount at current ledger time |
| `withdrawable(stream_id)` | — | `vested - withdrawn` (0 if cancelled) |
| `list_streams(offset, limit)` | — | Paginated ids (max 50) |

Amounts are `i128` in stroops (7 decimals). Times are unix seconds; `start < end`, `start <= cliff <= end`, `start >= now` enforced.

## Verification notes

- One-command verification: `cargo test` passes with 6 tests (4 unit: vesting math, init replay, time validation, full SAC lifecycle; 2 interface: cancel settlement, pagination).
- No admin backdoor: admin exists only to mark initialization; funds move only via stream rules + `require_auth`.
- Events emitted: `init`, `created`, `withdraw`, `cancel` for indexer support.

## Verified toolchain

| Check | Result |
|---|---|
| `cargo test` (contract) | 6/6 pass, zero warnings |
| `cargo clippy --all-targets` | clean |
| `cargo fmt --check` | clean |
| WASM release build (`stream_vault.wasm`, 22 KB) | OK |
| `npm run lint` + `tsc --noEmit` + `next build` (frontend) | OK |
| Testnet deploy + E2E stream lifecycle | OK (see deployment table) |

Pinned versions: `soroban-sdk` 30.0.0, `stellar-cli` 30.0.1,
`@stellar/stellar-sdk` 17.5.0, `@stellar/freighter-api` 6.0.1, `next` 14.2.35,
Rust 1.96, testnet protocol 30.
