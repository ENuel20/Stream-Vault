# Troubleshooting

Start with the exact error. Soroban surfaces contract failures as `Error(Contract, #N)`, and the number maps
directly to [`VaultError`](/api#errors).

## Quick triage

```text
Did simulation fail before signing?
├── Error(Contract, #N)  → contract rejected the call; see the table below
├── Error(Host, ...)     → token/runtime/auth problem; read the host error
└── Missing footprint / budget → rebuild and simulate; check SDK versions

Did submission fail?
├── status ERROR / TRY_AGAIN_LATER → RPC or fee issue; retry
├── status DUPLICATE              → already submitted; poll the hash
└── status PENDING but never lands → poll getTransaction; check network

Did the transaction land but the UI is wrong?
└── decode the return value / refetch views; check units and cancelled flag
```

## Contract errors

| Code | Error | Common cause | Fix |
| --- | --- | --- | --- |
| 1 | `AlreadyInitialized` | `initialize` called twice | Use the existing contract; do not reinitialize |
| 2 | `NotInitialized` | Call before `initialize` | Initialize once with the admin key |
| 3 | `Unauthorized` | `sender == recipient`, or the wrong account signed | Use distinct parties; sign as the sender/recipient |
| 4 | `InvalidAmount` | `amount <= 0` | Pass a positive stroop amount |
| 5 | `InvalidTime` | `start` in the past, `end <= start`, or cliff outside `[start, end]` | Use a future start with a buffer; order the timestamps |
| 6 | `StreamNotFound` | Wrong id, or the stream does not exist on this contract | Check `stream_count` and the contract id |
| 7 | `StreamCancelled` | Withdrawing or cancelling a cancelled stream | Treat it as settled |
| 8 | `NothingToWithdraw` | Before accrual, before the cliff, or already withdrawn | Wait; check `withdrawable` |
| 9 | `NotCancellable` | Cancelling a stream created with `cancellable = false` | Locked streams cannot be cancelled |

On the wire:

```text
Simulation failed: HostError: Error(Contract, #5)
```

Decode with:

```ts
const code = Number(message.match(/Error\(Contract,\s*#(\d+)\)/)?.[1]);
```

## `InvalidTime` (5)

The most common mistake. The contract checks:

```text
start >= ledger.timestamp()
end   >  start
start <= cliff <= end
```

- Add a buffer to `start` (60–120 seconds). A transaction can land before your machine's clock suggests.
- `cliff` must not be before `start`. Use `cliff = start` for a pure lockout.
- `cliff` must not be after `end`.
- If you are replaying a recorded transaction, its timestamps are probably in the past now.

## `NothingToWithdraw` (8)

Three cases:

1. `now < start` — nothing has accrued.
2. `now < cliff` — accrual may exist but is gated.
3. `vested == withdrawn` — already claimed.

Check the values:

```bash
stellar contract invoke --id $CONTRACT --network testnet -- get_stream --stream_id 0
stellar contract invoke --id $CONTRACT --network testnet -- vested --stream_id 0
stellar contract invoke --id $CONTRACT --network testnet -- withdrawable --stream_id 0
```

Remember that `vested` ignores cancels; use `withdrawable` for claimable funds.

## `Unauthorized` (3)

- For `create_stream`, `sender` and `recipient` must differ. The contract maps `sender == recipient` to
  `Unauthorized`.
- For `withdraw`, the connected/signing account must equal the stream's `recipient`.
- For `cancel`, the signing account must equal the stream's `sender`.
- Signing with the right key but a different `--source` account still fails; auth is tied to the address in
  the call, not the fee payer.

## Token transfer failures

These are host errors, not `VaultError` codes:

| Symptom | Cause | Fix |
| --- | --- | --- |
| `insufficient balance` | Sender lacks the token | Fund the sender |
| `trustline missing` / asset error | Issuer asset not set up for the wallet | Add the trustline / use a different asset |
| `invalid contract id` | Token address is an account (`G...`) or wrong network | Resolve the SAC address with `stellar contract id asset` |
| `transfer` fails only for one asset | Token paused/frozen or non-standard | Use a standard, unfrozen SAC |

The deposit is pulled at creation, so the sender must already hold the full amount. There is no allowance
step.

## Simulation failures

Common strings and what they mean:

| Message | Meaning |
| --- | --- |
| `Error(Contract, #N)` | Contract rejected the call; use the table above |
| `Error(Auth, InvalidAction)` | Wrong signer, missing auth entry, or a contract recipient without auth logic |
| `HostError: Error(WasmVm, InvalidAction)` | Usually a bad argument type (e.g., `u64` vs `i128`) |
| `missing footprint` | Transaction was built without simulation; simulate and assemble |
| `budget` / `instructions` | Resource fee too low; let simulation set it |
| `account not found` | Source account is unfunded on this network |

Do not sign a transaction that failed simulation. Fix the input and simulate again.

## Frontend

### "Missing NEXT_PUBLIC_VAULT_CONTRACT_ID"

`.env.local` is missing, empty, or the dev server was started before the variable was set. Restart:

```bash
# confirm the value
grep VAULT frontend/.env.local
npm run dev
```

### "Freighter wallet not detected"

- Install the extension and reload the page.
- Some browsers require the extension to be enabled in private windows.
- If using a non-Freighter wallet, adapt `lib/stellar.ts` to its API.

### Wallet connects but calls fail

- Check Freighter's network. Testnet app + mainnet wallet is the usual mismatch.
- Reconnect after switching networks; the address may be the same but the passphrase differs.
- Confirm the RPC URL matches the network passphrase in `lib/stellar.ts`.

### Transaction succeeds but the stream does not appear

The reference UI does not list streams. Load it by id, or page `list_streams` and fetch each id. Also verify
you are querying the same contract id the transaction targeted.

### "Simulation failed" but the inputs look valid

- `start` may be too close to now. Increase the buffer.
- The sender may not hold the token.
- The wallet may be on the wrong network.
- The stream may belong to another contract id.

## CLI and deployment

### `error: no such command` or unexpected flags

The CLI moves fast. This project targets `stellar-cli` 30.0.1. Check:

```bash
stellar --version
stellar contract invoke --help
```

`--id` is an alias for `--contract-id`; `--source` is an alias for `--source-account`.

### `wasm32v1-none` target missing

```bash
rustup target add wasm32v1-none
```

### Build fails with overflow-check or SDK errors

- Use the committed `Cargo.lock` (`cargo build --locked`).
- Confirm `soroban-sdk` 30.0.0 and Rust 1.96.
- The release profile requires `overflow-checks = true` for current Stellar CLI compatibility.

### Deploy succeeds but calls return `NotInitialized`

You deployed but did not initialize, or you initialized a different contract id. Run `initialize` once and
verify with `admin`.

### `initialize` fails with `AlreadyInitialized`

Correct behavior. The contract is already initialized. There is no re-init or admin transfer.

## Transaction lifecycle

### `TRY_AGAIN_LATER`

The network is congested or the fee is too low. Rebuild and resubmit with a higher resource fee. Do not reuse
a stale sequence number.

### `DUPLICATE`

You already submitted this exact transaction. Poll its hash with `getTransaction`.

### Pending forever

- Poll `getTransaction(hash)`; it may still be in a ledger.
- If it is `NOT_FOUND` after a reasonable window, it may have been dropped. Rebuild with a fresh sequence
  number.
- Check the RPC endpoint's health.

### Landed but reverted

`getTransaction` returns `FAILED` with a result XDR. Decode it; for contract errors this is where the numeric
code appears. The transaction still consumes its fee.

## RPC and network

| Symptom | Fix |
| --- | --- |
| 429 / rate limit | Use your own provider or back off |
| `startLedger` outside retention | Backfill from an indexer or a recent ledger |
| Events missing | Providers prune history; store a cursor and reconcile |
| Account sequence mismatch | Refetch the account before rebuilding |
| Works on testnet, fails on mainnet | Different passphrase, RPC, and funding; check all three |

## FAQ

**Can I cancel a locked stream?** No. `cancellable = false` is permanent, and `cancel` returns
`NotCancellable`.

**Can I top up or extend a stream?** No. Create a second stream instead.

**Can I withdraw part of the vested amount?** No. `withdraw` pays all accrued, unpaid funds.

**Can the recipient reject a stream?** There is no acceptance step. The stream exists and vests; the
recipient can simply never withdraw.

**Can the admin move funds?** No. The admin has no post-initialization powers.

**Can the contract be upgraded?** No in-place upgrade. Deploy a new contract and follow the
[migration guide](/deployment#upgrades-and-migration).

**Does the contract take a fee?** No. Only network fees and storage rent.

**What happens if the token freezes the vault?** Withdrawals and cancellations revert until the token recovers.
There is no alternate payout path.

**Why is `vested` non-zero after cancel?** Because it is a pure time calculation. Use `withdrawable` or check
`cancelled`.

**Why did my stream start before I expected?** Vesting starts at `start`, which you set. The cliff gates
withdrawals, not accrual.

Still stuck? Open an issue with the transaction hash, contract id, network, error text, and the exact call.
See [Contributing](/contributing#reporting-issues).
