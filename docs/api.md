# StreamVault API Reference

Soroban contract API for `contracts/stream_vault` on Stellar Testnet.
Units: amounts are `i128` stroops (7 decimals); times are unix seconds.

Deployed contract details live in the README deployment table and
`deployments/testnet.json`.

## Transactions

### `initialize(admin: Address)`

One-time setup. Sets the admin and zeroes the stream counter. Fails with
`AlreadyInitialized` on replay. Requires the admin's signature.

### `create_stream(sender, recipient, token, amount, start, cliff, end, cancellable) -> u64`

Pulls `amount` of the Stellar Asset Contract `token` from `sender` into the
vault and returns the new stream id (monotonic from 0). Requires the sender's
signature. Rejects: `amount <= 0` (`InvalidAmount`), `sender == recipient`
(`Unauthorized`), `end <= start`, `cliff` outside `[start, end]`, or
`start` in the past (`InvalidTime`). Emits a `created` event.

### `withdraw(stream_id: u64) -> i128`

Recipient pulls all vested, un-withdrawn funds. Requires the recipient's
signature. Rejects cancelled streams (`StreamCancelled`) and zero payouts
(`NothingToWithdraw`). Emits a `withdraw` event.

### `cancel(stream_id: u64) -> CancelResult`

Sender settles a cancellable stream: vested funds go to the recipient, the
unvested remainder refunds to the sender. Requires the sender's signature.
Rejects locked streams (`NotCancellable`) and replays (`StreamCancelled`).
Emits a `cancel` event.

`CancelResult { recipient_payout: i128, sender_refund: i128 }`.

## Views

| Method | Returns | Notes |
| ------ | ------- | ----- |
| `admin()` | `Address` | Set once by `initialize`. |
| `stream_count()` | `u64` | Total streams created. |
| `get_stream(stream_id)` | `Stream` | Full struct; `StreamNotFound` if missing. |
| `vested(stream_id)` | `i128` | Vested amount at the current ledger time. |
| `withdrawable(stream_id)` | `i128` | `vested - withdrawn`; `0` if cancelled. |
| `list_streams(offset, limit)` | `Vec<u64>` | Paginated ids; `limit` capped at 50. |

## Vesting math

- `t < cliff` → `0`
- `t >= end` → `deposit`
- else → `deposit * (t - start) / (end - start)` (checked arithmetic)

## Errors

`AlreadyInitialized (1)`, `NotInitialized (2)`, `Unauthorized (3)`,
`InvalidAmount (4)`, `InvalidTime (5)`, `StreamNotFound (6)`,
`StreamCancelled (7)`, `NothingToWithdraw (8)`, `NotCancellable (9)`.

## Events

Typed `#[contractevent]` structs, each with a constant `kind` topic:

| Topic | Struct | Data fields |
| ----- | ------ | ----------- |
| `init` | `InitEvent` | `admin` |
| `created` | `CreatedEvent` | `stream_id`, `sender`, `recipient`, `token`, `amount` |
| `withdraw` | `WithdrawEvent` | `stream_id`, `recipient`, `amount` |
| `cancel` | `CancelEvent` | `stream_id`, `sender`, `recipient_payout`, `sender_refund` |

Intended for indexer support.
