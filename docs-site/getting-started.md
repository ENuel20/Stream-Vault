# Quickstart

Get from a clean checkout to a funded stream on Stellar testnet. There are three paths; pick the one that
matches what you are doing.

| Path | Time | Use it when |
| --- | --- | --- |
| [Use the live deployment](#try-the-live-testnet-deployment) | 2 min | You want to see streams working in the UI |
| [Run the stack locally](#run-the-stack-locally) | 10 min | You are changing the contract or frontend |
| [Create a stream from the CLI](#create-a-stream-from-the-cli) | 5 min | You are scripting or testing an integration |

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Rust | stable 1.96+ | `rustup target add wasm32v1-none` |
| Stellar CLI | 30.0.1+ | `stellar --version` |
| Node.js | 18+ (20 recommended) | npm ships with it |
| Freighter | latest | Browser extension, set to **Testnet** |
| Python | 3.11+ | Only for the optional readiness audit |

::: tip Check your toolchain
```bash
rustc --version && rustup target list --installed
stellar --version
node --version && npm --version
```
:::

## Try the live testnet deployment

The protocol-30 contract is live:

```text
CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK
```

1. Install [Freighter](https://www.freighter.app/) and switch it to **Testnet**.
2. Run the bundled frontend (below) or point your own client at the contract.
3. Fund a testnet account with Friendbot before creating a stream:

```bash
curl "https://friendbot.stellar.org?addr=$(stellar keys address deployer)"
```

Full deployment metadata, including transaction hashes and the smoke-test stream, is on the
[Deployment](/deployment) page.

## Run the stack locally

### 1. Clone and test the contract

```bash
git clone https://github.com/cask-protocol/Stream-Vault.git
cd Stream-Vault/contracts/stream_vault

cargo test --locked          # 6 tests: unit + interface
cargo clippy --all-targets -- -D warnings
stellar contract build
```

The optimized WASM is written to:

```text
contracts/stream_vault/target/wasm32v1-none/release/stream_vault.wasm
```

::: warning Keep the lockfile
The committed `Cargo.lock` pins the full `soroban-sdk` 30 dependency tree. Use `--locked` in CI and
reproducible builds; do not regenerate it casually.
:::

### 2. Start the frontend

```bash
cd ../../frontend
cp .env.example .env.local
```

Edit `.env.local`:

```ini
NEXT_PUBLIC_STELLAR_NETWORK=testnet
NEXT_PUBLIC_VAULT_CONTRACT_ID=CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK
```

Then:

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`, click **Connect Freighter**, and approve the connection. The reference UI can
create a stream, load one by id, and withdraw or cancel it.

::: tip NEXT_PUBLIC variables are build-time
Next.js inlines `NEXT_PUBLIC_*` values at build time. If you change the contract id while the dev server is
running, restart it. For production, set the variables before `npm run build`.
:::

### 3. Verify the wiring

- `Connect Freighter` returns your `G...` address.
- **Load** on stream `0` returns a JSON stream object from the testnet deployment.
- **Create** produces a transaction hash; the stream id increments from the current `stream_count`.

If a step fails, see [Troubleshooting](/troubleshooting).

## Create a stream from the CLI

These commands assume a funded identity named `deployer`. If you do not have one:

```bash
stellar keys generate deployer
stellar keys fund deployer --network testnet
```

### Resolve a token address

Streams accept any SAC token. For native XLM on testnet:

```bash
stellar contract id asset --asset native --network testnet
```

That returns a `C...` contract address. For issued assets, pass the asset in `CODE:ISSUER` form to the same
command.

### Create a 30-day cancellable stream

The contract rejects a `start` in the past, so give the transaction a small buffer.

```bash
export CONTRACT=CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK
export TOKEN=$(stellar contract id asset --asset native --network testnet)
SENDER=$(stellar keys address deployer)
RECIPIENT=<G... recipient>

NOW=$(date +%s)
START=$((NOW + 120))
END=$((START + 2592000))   # 30 days

stellar contract invoke \
  --id $CONTRACT \
  --source deployer \
  --network testnet \
  -- create_stream \
  --sender $SENDER \
  --recipient $RECIPIENT \
  --token $TOKEN \
  --amount 10000000 \
  --start $START \
  --cliff $START \
  --end $END \
  --cancellable true
```

`--amount 10000000` is 1 XLM in stroops (7 decimals). The call returns the new stream id as an integer.

### Read it back

```bash
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- get_stream --stream_id 0

stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- vested --stream_id 0

stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- withdrawable --stream_id 0
```

### Withdraw and cancel

`withdraw` must be signed by the recipient; `cancel` must be signed by the sender.

```bash
# Recipient withdraws everything currently vested
stellar contract invoke --id $CONTRACT --source recipient --network testnet \
  -- withdraw --stream_id 0

# Sender cancels a cancellable stream: accrued to recipient, rest refunded
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- cancel --stream_id 0
```

::: warning Auth is enforced by the contract
Passing `--source recipient` only changes who pays and signs. The contract calls
`recipient.require_auth()` for `withdraw` and `sender.require_auth()` for `cancel`, so using the wrong
identity fails at simulation.
:::

## Deploy your own instance

```bash
# From contracts/stream_vault
stellar contract deploy \
  --wasm target/wasm32v1-none/release/stream_vault.wasm \
  --source deployer \
  --network testnet
```

Save the returned `C...` id, then initialize **once**:

```bash
stellar contract invoke \
  --id <NEW_CONTRACT_ID> \
  --source deployer \
  --network testnet \
  -- initialize --admin $(stellar keys address deployer)
```

Re-running `initialize` fails with `AlreadyInitialized` (error 1). Set
`NEXT_PUBLIC_VAULT_CONTRACT_ID` to the new id and restart the frontend.

The complete mainnet checklist lives in [Deployment](/deployment#mainnet-checklist).

## Run the same checks as CI

```bash
./scripts/ci-local.sh              # contract, frontend, security, docs
./scripts/ci-local.sh contract     # one job only
```

## Next steps

- [Core concepts](/concepts) — vesting math, cliffs, cancellation semantics, units
- [Contract API](/api) — every method, error, and event
- [TypeScript integration](/integration) — build your own client
- [Recipes](/recipes) — payroll, grants, vesting schedules
