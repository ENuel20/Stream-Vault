# CLI cookbook

Copy-paste recipes for the Stellar CLI. All examples target testnet and use a funded identity named
`deployer`; replace the contract id with your own deployment if you are not using the live testnet instance.

## Setup

```bash
# Install the CLI (one option)
cargo install --locked stellar-cli --version 30.0.1

# Create and fund an identity
stellar keys generate deployer
stellar keys fund deployer --network testnet
stellar keys address deployer

# Inspect configured identities
stellar keys ls
```

Set these for the rest of the session:

```bash
export CONTRACT=CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK
export SENDER=$(stellar keys address deployer)
export TOKEN=$(stellar contract id asset --asset native --network testnet)
```

## Build and deploy

```bash
cd contracts/stream_vault
cargo test --locked
stellar contract build

stellar contract deploy \
  --wasm target/wasm32v1-none/release/stream_vault.wasm \
  --source deployer \
  --network testnet
```

The deploy command prints a contract id. Initialize it once:

```bash
stellar contract invoke \
  --id <NEW_CONTRACT_ID> \
  --source deployer \
  --network testnet \
  -- initialize --admin $SENDER
```

::: tip Verify initialization
```bash
stellar contract invoke --id <NEW_CONTRACT_ID> --source deployer --network testnet -- admin
stellar contract invoke --id <NEW_CONTRACT_ID> --source deployer --network testnet -- stream_count
```
Both should return successfully. `stream_count` starts at `0`.
:::

## Resolve a token address

The contract streams SAC tokens, so every asset needs its contract id:

```bash
# Native XLM
stellar contract id asset --asset native --network testnet

# Issued asset
stellar contract id asset --asset "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" --network testnet
```

On testnet, the well-known XLM SAC is
`CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`.

## Create a stream

The contract requires `start >= ledger time`, so always add a buffer.

```bash
export RECIPIENT=<G... recipient>

NOW=$(date +%s)
START=$((NOW + 120))
CLIFF=$START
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
  --cliff $CLIFF \
  --end $END \
  --cancellable true
```

Variations:

```bash
# Three-month lockup, then 9 months of linear vesting (1-year total)
START=$((NOW + 120)); CLIFF=$((START + 7776000)); END=$((START + 31536000))

# Non-cancellable (locked) stream
#   ... --cancellable false

# Start in a week
START=$((NOW + 604800)); CLIFF=$START; END=$((START + 2592000))
```

`--amount` is in stroops. Use `python3 -c 'print(int(1.5 * 10**7))'` or similar to convert units without
floating-point drift in shell arithmetic.

## Read streams

```bash
# Full struct
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- get_stream --stream_id 0

# Accrual
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- vested --stream_id 0

# Claimable now
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- withdrawable --stream_id 0

# Totals and pagination
stellar contract invoke --id $CONTRACT --source deployer --network testnet -- stream_count
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- list_streams --offset 0 --limit 20
```

Output amounts are integers in stroops. Divide by `10^7` for display.

## Withdraw

The recipient must sign. If the recipient is a different identity:

```bash
stellar keys generate recipient
stellar keys fund recipient --network testnet
export RECIPIENT=$(stellar keys address recipient)

stellar contract invoke \
  --id $CONTRACT \
  --source recipient \
  --network testnet \
  -- withdraw --stream_id 0
```

The return value is the amount paid. Before the cliff, or after a full withdrawal, the call fails with
`Error(Contract, #8)` (`NothingToWithdraw`).

## Cancel

The sender must sign, and the stream must be cancellable:

```bash
stellar contract invoke \
  --id $CONTRACT \
  --source deployer \
  --network testnet \
  -- cancel --stream_id 0
```

The result contains both legs:

```json
{
  "recipient_payout": 3000000,
  "sender_refund": 7000000
}
```

## Enumerate every stream

`list_streams` returns ids only and caps the page size at 50:

```bash
OFFSET=0
LIMIT=50
while :; do
  PAGE=$(stellar contract invoke --id $CONTRACT --source deployer --network testnet \
    -- list_streams --offset $OFFSET --limit $LIMIT)
  [ "$PAGE" = "[]" ] && break
  echo "$PAGE"
  OFFSET=$((OFFSET + LIMIT))
done
```

For JSON output that is easier to script, check the CLI's `--output` options for `contract invoke`, or call the
RPC directly with `curl`.

## Watch events

```bash
stellar events \
  --id $CONTRACT \
  --start-ledger <LEDGER> \
  --count 20 \
  --output pretty
```

Filter by topic (base64-encoded XDR symbol). For example, to watch `created` events, get the topic value from
the [Events & indexing](/events#topic-encoding) page and pass it with `--topic`.

## Batch payroll script

Each `create_stream` needs the sender's authorization. A single `--source deployer` can create many streams
to different recipients in a loop:

```bash
#!/usr/bin/env bash
set -euo pipefail

CONTRACT=CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK
TOKEN=$(stellar contract id asset --asset native --network testnet)
SENDER=$(stellar keys address deployer)

NOW=$(date +%s)
START=$((NOW + 120))

while IFS=, read -r recipient amount; do
  [ -z "$recipient" ] && continue
  END=$((START + 2592000))
  echo "Streaming $amount stroops to $recipient"
  stellar contract invoke \
    --id $CONTRACT --source deployer --network testnet \
    -- create_stream \
    --sender $SENDER \
    --recipient "$recipient" \
    --token $TOKEN \
    --amount "$amount" \
    --start $START --cliff $START --end $END \
    --cancellable true
done < payroll.csv
```

```csv
GAAA...,10000000
GBBB...,25000000
```

::: warning Sequential transactions
Each invocation submits and waits for a transaction. For large batches, build and submit in parallel with
distinct sequence numbers, or use the TypeScript SDK directly. Do not reuse a stale sequence number.
:::

## Useful checks

```bash
# Confirm the deployed WASM matches the record
stellar contract info --id $CONTRACT --network testnet

# Check the contract's token balance for a given SAC
stellar contract invoke --id $TOKEN --source deployer --network testnet \
  -- balance --id $CONTRACT

# Check an account balance
stellar contract invoke --id $TOKEN --source deployer --network testnet \
  -- balance --id $SENDER
```

Next: [Recipes →](/recipes)
