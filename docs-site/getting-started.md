# Getting started

## Prerequisites

- Rust stable 1.96+ with the `wasm32v1-none` target (`rustup target add wasm32v1-none` if missing)
- [Stellar CLI](https://developers.stellar.org/docs/tools/cli/install-cli) v30.0.1+
- Node.js 18+
- [Freighter wallet](https://www.freighter.app/) (browser extension) for Testnet

## Build and test the contract

```bash
cd contracts/stream_vault
cargo test
stellar contract build
```

The optimized WASM lands in `target/wasm32v1-none/release/stream_vault.wasm`.

> The committed `Cargo.lock` pins the full `soroban-sdk` v30 dependency tree.
> Keep the lockfile when building (`cargo build --locked`, as CI does).

## Run the frontend

```bash
cd frontend
cp .env.example .env.local
# set NEXT_PUBLIC_VAULT_CONTRACT_ID=<C...> in .env.local
npm install
npm run dev
```

Open `http://localhost:3000`, connect Freighter (Testnet mode), then create /
load / withdraw / cancel streams. All invocations are simulated before
signing; failures surface with the simulation error.

## Your first stream (CLI)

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

## Next steps

- [Architecture](/architecture) — system design and security invariants
- [Contract API](/api) — full method reference
- [Deployment](/deployment) — the live testnet deployment
