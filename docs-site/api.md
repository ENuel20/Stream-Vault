# Contract API reference

Complete reference for the `StreamVault` contract deployed from `contracts/stream_vault`. All methods are
public and callable through Soroban.

- **Amounts:** `i128` stroops (7 decimals). `1 XLM = 10_000_000`.
- **Times:** `u64` unix seconds.
- **Stream ids:** `u64`, allocated from `0`.
- **Auth:** enforced with `require_auth` inside the contract, not by the caller.
- **Failure mode:** contract-level failures return a typed `VaultError`; token/runtime failures revert with a
  host error.

## Method index

| Method | Type | Auth | Returns |
| --- | --- | --- | --- |
| [`initialize`](#initialize) | Transaction | `admin` | `()` |
| [`create_stream`](#create-stream) | Transaction | `sender` | `u64` id |
| [`withdraw`](#withdraw) | Transaction | `recipient` | `i128` paid |
| [`cancel`](#cancel) | Transaction | `sender` | `CancelResult` |
| [`admin`](#admin) | View | — | `Address` |
| [`stream_count`](#stream-count) | View | — | `u64` |
| [`get_stream`](#get-stream) | View | — | `Stream` |
| [`vested`](#vested) | View | — | `i128` |
| [`withdrawable`](#withdrawable) | View | — | `i128` |
| [`list_streams`](#list-streams) | View | — | `Vec<u64>` |

## Transactions

### `initialize`

```rust
pub fn initialize(env: Env, admin: Address) -> Result<(), VaultError>
```

One-time setup. Records the admin address and sets the stream counter to `0`. Requires the admin's
signature.

| Parameter | Type | Description |
| --- | --- | --- |
| `admin` | `Address` | Address recorded as admin. It has no fund-moving powers. |

**Returns:** nothing.

**Errors:**

| Code | Error | When |
| --- | --- | --- |
| 1 | `AlreadyInitialized` | `Admin` is already present in instance storage |

**Emits:** `init` with `{ kind: "init", admin }`.

```bash
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- initialize --admin $(stellar keys address deployer)
```

::: danger Initialize exactly once
There is no re-initialization or admin transfer. Calling it again fails and leaves the existing state
untouched. Verify the contract id before signing.
:::

### `create_stream`

```rust
pub fn create_stream(
    env: Env,
    sender: Address,
    recipient: Address,
    token: Address,
    amount: i128,
    start: u64,
    cliff: u64,
    end: u64,
    cancellable: bool,
) -> Result<u64, VaultError>
```

Pulls `amount` of `token` from `sender` into the vault and stores a new stream. Returns the allocated stream
id.

| Parameter | Type | Description |
| --- | --- | --- |
| `sender` | `Address` | Funder and owner of cancellation rights. Must sign. |
| `recipient` | `Address` | Beneficiary. Must differ from `sender`. |
| `token` | `Address` | SAC contract id (`C...`) of the streamed asset. |
| `amount` | `i128` | Deposit in stroops. Must be `> 0`. |
| `start` | `u64` | Vesting start, unix seconds. Must be `>= ledger timestamp`. |
| `cliff` | `u64` | First withdrawable timestamp. Must satisfy `start <= cliff <= end`. |
| `end` | `u64` | Vesting end, unix seconds. Must satisfy `end > start`. |
| `cancellable` | `bool` | `true` if the sender may cancel later. |

**Returns:** the new stream id (`u64`), starting at `0`.

**Validation order:**

1. Contract is initialized.
2. `sender` authorizes the call.
3. `amount > 0`.
4. `sender != recipient`.
5. `end > start`.
6. `start <= cliff <= end`.
7. `start >= ledger.timestamp()`.

Only after validation does the contract transfer the deposit and write state.

**Errors:**

| Code | Error | When |
| --- | --- | --- |
| 2 | `NotInitialized` | `initialize` has not run |
| 3 | `Unauthorized` | `sender == recipient` |
| 4 | `InvalidAmount` | `amount <= 0` |
| 5 | `InvalidTime` | `end <= start`, cliff outside `[start, end]`, or `start` in the past |

**Token failures:** if the SAC transfer fails — insufficient balance, missing authorization, invalid token
address — the invocation reverts with a host error and no stream is created.

**Emits:** `created` with `{ kind, stream_id, sender, recipient, token, amount }`.

```bash
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- create_stream \
  --sender $(stellar keys address deployer) \
  --recipient $RECIPIENT \
  --token $TOKEN \
  --amount 10000000 \
  --start $START --cliff $START --end $END \
  --cancellable true
```

::: tip Idempotency
There is no client-supplied id, so retrying a transaction that actually landed creates a second stream.
Check the transaction hash before resubmitting. Soroban rejects duplicate transaction hashes, but a
rebuilt transaction has a different hash.
:::

### `withdraw`

```rust
pub fn withdraw(env: Env, stream_id: u64) -> Result<i128, VaultError>
```

Pays the recipient all currently vested, not-yet-withdrawn funds. Requires the recipient's signature.

| Parameter | Type | Description |
| --- | --- | --- |
| `stream_id` | `u64` | Stream to withdraw from |

**Returns:** the amount transferred, in stroops.

**Behavior:**

```text
vested = vested_amount_for(stream, now)
owed   = vested − withdrawn
```

If `owed <= 0`, the call fails with `NothingToWithdraw`. Otherwise the contract updates `withdrawn` **before**
transferring `owed` to the recipient.

**Errors:**

| Code | Error | When |
| --- | --- | --- |
| 2 | `NotInitialized` | Contract not initialized |
| 6 | `StreamNotFound` | No stream with this id |
| 7 | `StreamCancelled` | Stream was cancelled |
| 8 | `NothingToWithdraw` | Before cliff, before any accrual, or already fully withdrawn |

**Emits:** `withdraw` with `{ kind, stream_id, recipient, amount }`.

```bash
stellar contract invoke --id $CONTRACT --source recipient --network testnet \
  -- withdraw --stream_id 0
```

::: info No partial withdrawals
Every successful call withdraws the full accrued amount. There is no amount parameter. Integrators that
want periodic payouts must decide when to call; the contract does not schedule transactions.
:::

### `cancel`

```rust
pub fn cancel(env: Env, stream_id: u64) -> Result<CancelResult, VaultError>
```

Terminates a cancellable stream. The recipient receives accrued but unpaid funds; the sender receives the
unvested remainder. Requires the sender's signature.

| Parameter | Type | Description |
| --- | --- | --- |
| `stream_id` | `u64` | Stream to cancel |

**Returns:**

```rust
pub struct CancelResult {
    pub recipient_payout: i128,
    pub sender_refund: i128,
}
```

**Settlement:**

```text
vested            = vested_amount_for(stream, now)
recipient_payout  = vested − withdrawn
sender_refund     = deposit − vested
```

Both transfers occur in the same invocation. If either fails, the cancellation reverts and the stream stays
active.

**Errors:**

| Code | Error | When |
| --- | --- | --- |
| 2 | `NotInitialized` | Contract not initialized |
| 6 | `StreamNotFound` | No stream with this id |
| 7 | `StreamCancelled` | Already cancelled |
| 9 | `NotCancellable` | Stream was created with `cancellable = false` |

**Emits:** `cancel` with `{ kind, stream_id, sender, recipient_payout, sender_refund }`.

```bash
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- cancel --stream_id 0
```

::: warning Only the sender can cancel
The recipient cannot cancel or force an early settlement. If a stream is not cancellable, it cannot be
terminated by anyone before `end`.
:::

## Views

Views are read-only. They can be called through simulation without a signature and without paying a fee.

### `admin`

```rust
pub fn admin(env: Env) -> Result<Address, VaultError>
```

Returns the admin recorded at initialization.

**Errors:** `NotInitialized` (2).

```bash
stellar contract invoke --id $CONTRACT --source deployer --network testnet -- admin
```

### `stream_count`

```rust
pub fn stream_count(env: Env) -> Result<u64, VaultError>
```

Returns the total number of streams ever created. Because ids are monotonic, valid ids are
`0 .. stream_count − 1`.

**Errors:** `NotInitialized` (2).

### `get_stream`

```rust
pub fn get_stream(env: Env, stream_id: u64) -> Result<Stream, VaultError>
```

Returns the full stream struct and extends its TTL.

**Errors:** `NotInitialized` (2), `StreamNotFound` (6).

**Returns:**

```rust
pub struct Stream {
    pub sender: Address,
    pub recipient: Address,
    pub token: Address,
    pub deposit: i128,
    pub withdrawn: i128,
    pub start: u64,
    pub cliff: u64,
    pub end: u64,
    pub cancellable: bool,
    pub cancelled: bool,
    pub created_at: u64,
}
```

```bash
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- get_stream --stream_id 0
```

### `vested`

```rust
pub fn vested(env: Env, stream_id: u64) -> Result<i128, VaultError>
```

Returns the amount vested **at the current ledger timestamp**, independent of how much has been withdrawn.

**Errors:** `NotInitialized` (2), `StreamNotFound` (6).

::: warning Cancelled streams
`vested` does not check `cancelled`; it keeps returning the schedule value at the current time. For the
amount actually available to withdraw, use [`withdrawable`](#withdrawable) or check the `cancelled` flag.
:::

### `withdrawable`

```rust
pub fn withdrawable(env: Env, stream_id: u64) -> Result<i128, VaultError>
```

Returns `vested − withdrawn`, or `0` if the stream is cancelled.

**Errors:** `NotInitialized` (2), `StreamNotFound` (6).

This is the value to show in a "claimable now" UI. It is always `>= 0` for active streams.

### `list_streams`

```rust
pub fn list_streams(env: Env, offset: u64, limit: u64) -> Result<Vec<u64>, VaultError>
```

Returns up to `min(limit, 50)` stream ids starting at `offset`.

| Parameter | Type | Description |
| --- | --- | --- |
| `offset` | `u64` | First id to include |
| `limit` | `u64` | Maximum ids to return; capped at `50` |

**Returns:** a vector of ids, not stream data.

**Errors:** `NotInitialized` (2). An offset past the counter returns an empty vector.

```bash
stellar contract invoke --id $CONTRACT --source deployer --network testnet \
  -- list_streams --offset 0 --limit 20
```

To enumerate everything:

```ts
const ids: number[] = [];
for (let offset = 0; ; offset += 50) {
  const page = await listStreams(offset, 50);
  if (page.length === 0) break;
  ids.push(...page);
  if (page.length < 50) break;
}
```

## Errors

```rust
#[contracterror]
#[repr(u32)]
pub enum VaultError {
    AlreadyInitialized = 1,
    NotInitialized = 2,
    Unauthorized = 3,
    InvalidAmount = 4,
    InvalidTime = 5,
    StreamNotFound = 6,
    StreamCancelled = 7,
    NothingToWithdraw = 8,
    NotCancellable = 9,
}
```

| Code | Name | Typical cause | Fix |
| --- | --- | --- | --- |
| 1 | `AlreadyInitialized` | `initialize` called twice | Use the existing instance |
| 2 | `NotInitialized` | Calling before `initialize` | Initialize the contract |
| 3 | `Unauthorized` | `sender == recipient`; or missing auth | Use distinct parties; sign as the required address |
| 4 | `InvalidAmount` | `amount <= 0` | Pass a positive stroop amount |
| 5 | `InvalidTime` | Bad ordering or start in the past | Ensure `start >= now`, `start < end`, `start <= cliff <= end` |
| 6 | `StreamNotFound` | Unknown id | Check the id against `stream_count` |
| 7 | `StreamCancelled` | Acting on a cancelled stream | Treat the stream as settled |
| 8 | `NothingToWithdraw` | Nothing accrued, cliff not reached, or already withdrawn | Retry after more time vests |
| 9 | `NotCancellable` | Cancelling a locked stream | Only cancellable streams can be cancelled |

On the wire, contract errors surface as `Error(Contract, #N)` in simulation and transaction results. See
[Troubleshooting](/troubleshooting#contract-errors) for decoding examples.

## Events

Each event is a `#[contractevent]` struct with a `kind` topic. See [Events & indexing](/events) for payload
details and a polling example.

| Topic (`kind`) | Struct | Data fields |
| --- | --- | --- |
| `init` | `InitEvent` | `admin` |
| `created` | `CreatedEvent` | `stream_id`, `sender`, `recipient`, `token`, `amount` |
| `withdraw` | `WithdrawEvent` | `stream_id`, `recipient`, `amount` |
| `cancel` | `CancelEvent` | `stream_id`, `sender`, `recipient_payout`, `sender_refund` |

## Authorization matrix

| Caller | `initialize` | `create_stream` | `withdraw` | `cancel` |
| --- | --- | --- | --- | --- |
| Admin | ✅ sets admin | — | — | — |
| Sender | — | ✅ | — | ✅ (if cancellable) |
| Recipient | — | — | ✅ | — |
| Anyone | — | — | — | — |

Auth is checked with `Address::require_auth`, so a transaction signed by the wrong account fails even if
that account pays the fee.

## Invoking from the CLI

Current Stellar CLI syntax:

```bash
stellar contract invoke \
  --contract-id <C...> \
  --source <identity-or-key> \
  --network testnet \
  -- <method> [--arg value ...]
```

`--id` is an alias for `--contract-id`, and `--source` is an alias for `--source-account`. Arguments are
passed after `--` using the Rust parameter names in kebab-case (`--stream_id`, `--recipient`, …).

For client-side transaction construction, see [TypeScript integration](/integration).

Next: [TypeScript integration →](/integration)
