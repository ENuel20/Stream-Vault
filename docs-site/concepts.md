# Core concepts

Everything the contract does follows from one idea: **a stream is a deposit plus a schedule**. This page
defines the data model, the vesting math, and the state transitions you need to reason about when building
on top of it.

## The stream

A stream is a persistent storage entry keyed by a `u64` id:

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

| Field | Meaning |
| --- | --- |
| `sender` | The account that funded the stream. Signs creation and cancellation. |
| `recipient` | The account that receives vested funds. Signs withdrawals. |
| `token` | SAC contract address of the streamed asset. |
| `deposit` | Total amount locked, in stroops. Fixed at creation. |
| `withdrawn` | Amount already paid to the recipient. Monotonically increases. |
| `start` | Unix seconds when vesting begins. Must be `>= now` at creation. |
| `cliff` | Unix seconds before which nothing can be withdrawn. `start <= cliff <= end`. |
| `end` | Unix seconds when the full deposit has vested. |
| `cancellable` | Whether the sender may cancel. Immutable after creation. |
| `cancelled` | Set once by `cancel`. Terminal state. |
| `created_at` | Ledger timestamp when the stream was created. |

There is no separate "status" enum. The state is derived from `cancelled`, the current ledger time, and
`withdrawn`.

## Vesting math

Vesting is linear between `start` and `end`, with a hard cliff gate:

```text
if now < cliff:            vested = 0
else if now >= end:        vested = deposit
else:                      vested = floor(deposit × (now − start) / (end − start))
```

The implementation lives in `vested_amount_for` in `contracts/stream_vault/src/lib.rs`:

```rust
if now < stream.cliff {
    return 0;
}
if now >= stream.end {
    return stream.deposit;
}
let elapsed = (now - stream.start) as i128;
let duration = (stream.end - stream.start) as i128;
stream.deposit * elapsed / duration
```

Key properties:

- **Accrual starts at `start`, not at `cliff`.** If `cliff > start`, the amount accrued between `start` and
  `cliff` becomes withdrawable all at once when the cliff is reached. This is the usual token-vesting
  semantic; set `cliff = start` if you want a pure lockout with no retroactive accrual.
- **Integer division floors.** Amounts are `i128` stroops; the last unit may remain locked until `end`.
- **`now >= end` returns the full deposit**, so the recipient can always withdraw the remainder after the
  schedule completes.
- **The value is clamped to `[0, deposit]`**, including in the overflow-safe checked path.

### Worked example

Deposit `1,000`, `start = 100`, `cliff = 150`, `end = 200`:

| Ledger time | Vested | Why |
| --- | --- | --- |
| 50 | 0 | Before start |
| 120 | 200 | Accruing, but below cliff → withdrawable is 0 |
| 149 | 490 | Still below cliff → withdrawable is 0 |
| 150 | 500 | Cliff reached; retroactive accrual unlocks |
| 175 | 750 | Halfway through the vesting window |
| 200 | 1,000 | Schedule complete |
| 999 | 1,000 | Capped at the deposit |

With `cliff = start = 100`, the table is unchanged except that withdrawals become possible at `t = 100`
(with `vested = 0`) and then track accrual. Choose `cliff = start` for a pure lockout with no one-time
unlock of retroactive accrual.

## Cancellation

Cancellation is opt-in per stream via the `cancellable` flag. When the sender calls `cancel`:

```text
vested            = vested_amount_for(stream, now)
recipient_payout  = vested − withdrawn
sender_refund     = deposit − vested
```

Then the contract:

1. Marks the stream `cancelled = true`.
2. Sets `withdrawn = vested`.
3. Transfers `recipient_payout` to the recipient (if non-zero).
4. Transfers `sender_refund` to the sender (if non-zero).
5. Emits a `cancel` event with both amounts.

Consequences:

| Situation | Result |
| --- | --- |
| Cancel before `cliff` | `vested = 0` → full deposit refunded to sender |
| Cancel mid-schedule | Accrued funds to recipient, remainder to sender |
| Cancel after `end` | Full deposit to recipient, nothing refunded |
| Cancel after a partial withdrawal | Only the newly accrued portion is paid to the recipient |
| Cancel a non-cancellable stream | Reverts with `NotCancellable` (9) |
| Cancel twice | Reverts with `StreamCancelled` (7) |

After cancellation:

- `withdraw` reverts with `StreamCancelled`.
- `withdrawable` returns `0`.
- `vested` **still returns the schedule amount** for the cancellation timestamp, because it is a pure
  time calculation. Do not use `vested` alone to decide whether funds remain available; use `withdrawable`
  or check `cancelled`.
- `get_stream` shows `cancelled = true` and `withdrawn = vested` at cancellation time.

## Units and time

| Concept | Type | Unit |
| --- | --- | --- |
| Amounts | `i128` | Stroops — 7 decimal places. `1 XLM = 10,000,000`; `1 USDC = 10,000,000` |
| Timestamps | `u64` | Unix seconds |
| Stream id | `u64` | Starts at `0`, increments by one |
| Ledger time | `u64` | `env.ledger().timestamp()`, set by the network |

Stellar assets use 7 decimals by convention, so the same stroop scaling applies to XLM and USDC. When
displaying values, divide by `10^7`. When accepting user input, parse to an integer before building the
transaction — never pass a float.

::: warning Time is ledger time
`start` is validated against the ledger timestamp during simulation/execution, not against the wall clock of
the machine that built the transaction. Give future starts a small buffer (the examples use 60–120 seconds)
or the transaction can fail with `InvalidTime` if it lands early.
:::

## Ids and enumeration

Ids are allocated by a counter stored in instance storage:

```text
stream_count = N  →  ids 0 … N−1 exist
create_stream     →  id = N, then counter becomes N + 1
```

- Ids are never reused, even after cancellation.
- `stream_count()` returns the total ever created.
- `list_streams(offset, limit)` returns up to `limit` ids (`limit` is capped at 50) starting at `offset`.
  It returns ids only; call `get_stream(id)` for each entry.
- An `offset` beyond the counter returns an empty vector, not an error.

To enumerate every stream, page from `offset = 0` until a page is shorter than the requested limit.

## State machine

```text
                    create_stream
                          │
                          ▼
                   ┌─────────────┐
                   │   Active    │
                   │ cancelled=F │
                   └──────┬──────┘
                          │
         withdraw (any)   │   cancel (cancellable only)
         updates          │
         withdrawn        ▼
                   ┌─────────────┐
                   │  Cancelled  │
                   │ cancelled=T │
                   └─────────────┘
```

"Fully vested" is not a stored state. It is simply `now >= end`. A stream can be fully vested but not
withdrawn, and it remains cancellable until the sender cancels it (in which case the full deposit goes to
the recipient).

## Token behavior

The contract treats the token as a standard SAC:

- On creation it calls `transfer(sender → contract, amount)`.
- On withdrawal and cancellation it calls `transfer(contract → party, amount)`.
- It assumes the transferred amount equals the requested amount. Fee-on-transfer, rebasing, or malicious
  tokens can break the accounting; only use assets you trust.
- The sender must hold the token balance before creating the stream.
- `sender == recipient` is rejected with `Unauthorized` (3), since a self-stream has no economic meaning.

The recipient can be any `Address`, including a contract. If the recipient is a contract, that contract
must be able to authorize the `withdraw` call.

## Storage lifetime (TTL)

Soroban entries have a time-to-live. Stream Vault extends TTL whenever an entry is touched:

- Instance storage (`Admin`, `Counter`) is extended by `extend_instance`.
- Each stream entry is extended on `save_stream`, `get_stream`, `vested`, and `withdrawable`.

The constants are passed directly to `extend_ttl` and are measured in **ledgers**, not seconds:

```rust
const INSTANCE_TTL: u32 = 30 * 24 * 60 * 60; // 2,592,000 ledgers
const PERSISTENT_TTL: u32 = 30 * 24 * 60 * 60;
```

At a ~5-second ledger close time, that is roughly 150 days. The source comment describes it as "~30 days";
trust the ledger arithmetic, not the comment. Entries not touched for longer than the window can be
archived and must be restored before they are read or written again. See
[Operations → Storage and TTL](/operations#storage-and-ttl).

Next: [Architecture →](/architecture)
