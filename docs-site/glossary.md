# Glossary

Terms used throughout the docs.

## A–F

**Admin** — The address recorded by `initialize`. It has no privileged functions after initialization.

**Archival** — Soroban's process of evicting ledger entries whose TTL has expired. Archived entries keep
their data but cannot be read or written until restored.

**Assemble** — Combining a built transaction with a simulation result to attach the ledger footprint,
resource fee, and authorization entries before signing.

**Cliff** — A timestamp before which nothing can be withdrawn. Accrual still starts at `start`, so reaching
the cliff can unlock retroactive vesting.

**Contract id** — The `C...` address of a deployed contract. Streams belong to one contract instance.

**Cursor** — An opaque pagination token returned by event queries, used to resume without reprocessing.

**Deposit** — The total amount locked in a stream at creation, in stroops. Immutable.

**Event** — An on-chain record emitted by a call. Stream Vault emits `init`, `created`, `withdraw`, and
`cancel`.

## G–M

**Global id** — A stream's `u64` identifier, unique within a contract and allocated monotonically from `0`.

**Ledger** — A Stellar ledger, roughly every 5 seconds. `ledger.timestamp()` is the contract's clock.

**Liability** — The sum of `deposit − withdrawn` for active streams in a token. The contract's token balance
should cover it.

**Locked stream** — A stream created with `cancellable = false`. It cannot be cancelled by anyone.

## N–R

**Network passphrase** — The string that identifies a Stellar network in signatures. Testnet and mainnet use
different passphrases; a mismatch invalidates transactions.

**Recipient** — The address that receives vested funds and signs `withdraw`.

**RPC** — The Stellar RPC endpoint used to read state, simulate transactions, submit them, and query events.

## S–Z

**SAC (Stellar Asset Contract)** — The contract interface for a Stellar asset. Stream Vault moves balances
through SAC `transfer`.

**Sender** — The address that funds a stream and signs `create_stream` and, optionally, `cancel`.

**Sequence number** — A per-account counter that orders transactions. Reusing a stale number produces failed
or duplicate submissions.

**Simulation** — Executing a transaction against current ledger state without submitting it. Used to fill
footprints, estimate fees, and surface errors before signing.

**Stroop** — The smallest unit of a Stellar asset: `1 unit = 10^7` stroops. Amounts are `i128` stroops.

**Stream** — A deposit plus a vesting schedule, stored under a `u64` id.

**TTL (time to live)** — The number of ledgers a storage entry remains live. The contract extends TTL when it
touches an entry.

**Vested** — The amount unlocked by the schedule at a given ledger time, regardless of how much has been
withdrawn.

**Withdrawable** — `vested − withdrawn` for an active stream; `0` for a cancelled stream.

**Withdrawn** — The cumulative amount already paid to the recipient.

## Formula cheat sheet

```text
vested(t) =
  t < cliff        → 0
  t >= end         → deposit
  otherwise        → floor(deposit × (t − start) / (end − start))

withdrawable   = vested − withdrawn      (0 if cancelled)
owed on withdraw = vested − withdrawn    (must be > 0)

on cancel:
  recipient_payout = vested − withdrawn
  sender_refund    = deposit − vested
```

Next: [Contributing →](/contributing)
