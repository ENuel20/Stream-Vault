# Architecture

Stream Vault is intentionally small: one Soroban contract, one reference client, and the standard Stellar
Asset Contract interface. This page explains how the pieces fit together and how state changes flow through
the system.

## System overview

```text
┌──────────────┐        create_stream (sender auth)        ┌─────────────────────┐
│   Sender     │ ────────────────────────────────────────▶ │                     │
│  (Freighter) │                                           │      StreamVault     │
└──────────────┘                                           │   (Soroban contract) │
                                                           │                     │
┌──────────────┐        withdraw (recipient auth)          │  • stream schedule   │
│  Recipient   │ ◀──────────────────────────────────────── │  • SAC custody       │
│  (Freighter) │                                           │  • auth + validation │
└──────────────┘                                           └──────────┬──────────┘
                                                                       │ transfer
                                                                       ▼
                                                           ┌─────────────────────┐
                                                           │  Stellar Asset      │
                                                           │  Contract (SAC)     │
                                                           │  XLM / USDC / ...   │
                                                           └─────────────────────┘
```

| Component | Location | Responsibility |
| --- | --- | --- |
| Contract | `contracts/stream_vault` | Custody, vesting math, authorization, validation, events |
| Reference client | `frontend/` | Wallet connection, transaction building, simulation, signing, submission |
| SDK helpers | `frontend/lib/` | Reusable TypeScript wrappers around the contract |
| Token | Stellar SAC | Moves balances; the vault never mints or burns |
| Docs | `docs-site/` | This site |
| Local CI | `scripts/ci-local.sh` | Mirrors the GitHub Actions matrix |

## Contract layout

```text
contracts/stream_vault/
├── Cargo.toml               soroban-sdk 30, cdylib + rlib, overflow checks on release
├── Cargo.lock               pinned dependency tree
├── src/lib.rs               contract, types, errors, events, unit tests
├── tests/interface_test.rs  black-box tests through the generated client
└── test_snapshots/          Soroban test snapshots (gitignored)
```

### Storage model

```rust
pub enum DataKey {
    Admin,
    Counter,
    Stream(u64),
}
```

| Key | Storage | Value | Written by |
| --- | --- | --- | --- |
| `Admin` | Instance | `Address` | `initialize` |
| `Counter` | Instance | `u64` — next stream id | `initialize`, `create_stream` |
| `Stream(id)` | Persistent | `Stream` struct | `create_stream`, `withdraw`, `cancel` |

Instance storage is loaded with the contract invocation, so `Admin` and `Counter` are cheap to read. Streams
are persistent because they are unbounded in number and should survive independently.

::: info Architecture note
`Counter` lives in instance storage in the implementation. Some older notes describe it as persistent;
the code and the table above are authoritative.
:::

### Entry points

| Function | Kind | Auth | State mutation |
| --- | --- | --- | --- |
| `initialize` | Transaction | `admin` | Sets `Admin`, `Counter = 0`, extends TTL |
| `create_stream` | Transaction | `sender` | Pulls tokens, writes `Stream(id)`, bumps `Counter` |
| `withdraw` | Transaction | `recipient` | Increases `withdrawn`, transfers to recipient |
| `cancel` | Transaction | `sender` | Sets `cancelled`, sets `withdrawn = vested`, transfers both legs |
| `admin` | View | — | Extends instance TTL |
| `stream_count` | View | — | Extends instance TTL |
| `get_stream` | View | — | Extends stream TTL |
| `vested` | View | — | Extends stream TTL |
| `withdrawable` | View | — | Extends stream TTL |
| `list_streams` | View | — | Extends instance TTL |

Validation happens before any transfer or state write. In `withdraw` and `cancel`, state is updated **before**
the token transfer (checks-effects-interactions), so a reentrant token cannot double-spend a stream.

## Transaction flows

### Create

```text
client                         contract                        token (SAC)
  │                               │                                │
  │ create_stream(args)           │                                │
  ├──────────────────────────────▶│ require_initialized            │
  │                               │ sender.require_auth            │
  │                               │ validate amount/time/parties   │
  │                               │ transfer(sender → vault)       │
  │                               ├───────────────────────────────▶│
  │                               │ counter → id, counter += 1     │
  │                               │ save Stream(id)                │
  │                               │ emit "created"                 │
  │◀──────────────────────────────┤ return id                      │
```

If the token transfer fails (insufficient balance, missing authorization, non-existent SAC), the whole
invocation reverts — no stream is stored.

### Withdraw

```text
client                         contract                        token (SAC)
  │                               │                                │
  │ withdraw(id)                  │                                │
  ├──────────────────────────────▶│ load stream                    │
  │                               │ reject if cancelled            │
  │                               │ recipient.require_auth         │
  │                               │ vested = f(now); owed = vested − withdrawn
  │                               │ reject if owed <= 0            │
  │                               │ withdrawn += owed (save)       │
  │                               │ transfer(vault → recipient)    │
  │                               ├───────────────────────────────▶│
  │                               │ emit "withdraw"                │
  │◀──────────────────────────────┤ return owed                    │
```

### Cancel

```text
client                         contract                        token (SAC)
  │                               │                                │
  │ cancel(id)                    │                                │
  ├──────────────────────────────▶│ load stream                    │
  │                               │ reject if cancelled/locked     │
  │                               │ sender.require_auth            │
  │                               │ compute vested + leg amounts   │
  │                               │ cancelled = true, withdrawn = vested
  │                               │ transfer(vault → recipient)    │
  │                               │ transfer(vault → sender)       │
  │                               │ emit "cancel"                  │
  │◀──────────────────────────────┤ return CancelResult            │
```

Both transfers occur in the same invocation, so the settlement is atomic: either both legs succeed or the
cancellation reverts and the stream remains active.

## Vesting implementation

The math is isolated in a pure function, which makes it directly unit-testable:

```rust
pub fn vested_amount_for(stream: &Stream, now: u64) -> i128
```

It uses checked multiplication and division and clamps the result to `[0, deposit]`. The contract enforces
`end > start` at creation, so the division is never by zero.

See [Core concepts → Vesting math](/concepts#vesting-math) for the formula and worked examples.

## Errors and events

Errors are a typed `#[contracterror]` enum with stable numeric codes (`1`–`9`). Events are
`#[contractevent]` structs with a `kind` topic and typed data payloads. Both are documented in the
[Contract API](/api#errors) and [Events & indexing](/events).

## Trust boundaries

What you have to trust, and what you do not:

| You trust… | Because |
| --- | --- |
| The Soroban runtime and Stellar consensus | Enforce auth, ledger time, and token transfers |
| The deployed WASM matches this source | Verify the WASM hash against `deployments/testnet.json` |
| The token contract behaves like a standard SAC | Fee-on-transfer or rebasing tokens break accounting |
| Ledger time is approximately wall-clock time | Stellar validators set timestamps; drift is small but nonzero |

You do **not** have to trust:

- The admin (no fund-moving functions exist).
- A backend or relayer (any client can build and submit calls).
- The frontend (it is a convenience wrapper; the contract enforces all rules).

## Design decisions

| Decision | Why | Trade-off |
| --- | --- | --- |
| Full deposit pulled at creation | Guarantees the stream is funded | Sender capital is locked up front |
| Linear vesting only | Simple, auditable, predictable | No step functions or custom curves |
| Per-stream `cancellable` flag | Caller chooses the guarantee level | Immutable once created |
| Monotonic counter + paginated ids | No linked lists or unbounded iteration | Enumerating all streams is client-side paging |
| No admin functions | Eliminates the largest custody risk | No pause, rescue, or in-place upgrade |
| Contract holds SAC balances directly | No external escrow or wrapper | Contract address is the custodian |
| Typed events | Stable decoding for indexers | Slightly larger WASM |

Next: [Contract API →](/api)
