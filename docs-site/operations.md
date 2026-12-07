# Operations runbook

Stream Vault has no servers to babysit, but a deployment still needs monitoring, reconciliation, and an
incident plan. This page is written for whoever operates the contract, the frontend, or an indexer.

## Roles and keys

| Role | Can do | Cannot do |
| --- | --- | --- |
| Deployer | Upload WASM, deploy, initialize | Change the contract after deployment |
| Admin | Nothing after `initialize` | Pause, upgrade, move funds, change fees |
| Sender | Create; cancel cancellable streams | Withdraw on behalf of the recipient |
| Recipient | Withdraw accrued funds | Cancel or extend a stream |
| Indexer | Read events and views | Mutate state |

There is no privileged operations key. The highest-impact secret is the **sender** key, because it controls
funding and cancellation. The **recipient** key controls withdrawals. The **admin** key only matters during
initialization.

## Health checks

Run these on a schedule. They are read-only and cheap.

### 1. Contract responds

```bash
stellar contract invoke --id $CONTRACT --source ops --network testnet -- stream_count
```

A failure here indicates an RPC problem, a wrong contract id, or an archived instance.

### 2. Hash matches the release

```bash
stellar contract info hash --id $CONTRACT --network testnet
```

Alert if the hash changes unexpectedly. Contracts are immutable, so a mismatch means you are querying a
different contract or a migration happened.

### 3. Solvency per token

The contract should always hold at least the sum of unwithdrawn deposits for active streams:

```text
liability(token) = Σ (deposit − withdrawn) for active streams in token
balance(token)   = SAC balance of the contract address
require balance(token) >= liability(token)
```

Read the balance through the token contract:

```bash
stellar contract invoke --id $TOKEN --source ops --network testnet \
  -- balance --id $CONTRACT
```

Compute liabilities by paging `list_streams` and reading each `get_stream`. This is O(n) and belongs in an
indexer, not a request path.

### 4. Event ingestion lag

Track the difference between the latest ledger and the last indexed ledger. Alert when lag exceeds your SLA
(for example, 2 minutes). During RPC incidents, backfill from the last cursor once service recovers.

### 5. Error rates

Log and classify failures:

| Class | Examples | Action |
| --- | --- | --- |
| Client input | `InvalidTime`, `InvalidAmount` | Fix the form; not an incident |
| Auth | `Unauthorized` | Wrong wallet or network |
| Expected state | `NothingToWithdraw`, `StreamCancelled` | Usually benign |
| Infrastructure | RPC 5xx, timeouts | Failover / retry |
| Token | transfer failed | Investigate the asset and balances |

Alert on infrastructure and token classes, not on expected user errors.

## Metrics to dashboard

| Metric | Definition | Why |
| --- | --- | --- |
| Streams created | Count of `created` events | Growth |
| Active liabilities | Sum of unwithdrawn deposits per token | Solvency |
| Withdrawn volume | Sum of `withdraw` amounts | Payout flow |
| Cancellation rate | `cancel` / `created` | Product signal |
| Unique senders/recipients | Distinct addresses | Adoption |
| Indexer lag | Latest ledger − indexed ledger | Freshness |
| RPC error rate / latency | Per endpoint | Reliability |
| Archived stream count | Failed reads with missing entries | TTL hygiene |

## Storage and TTL

Stream entries and instance data have a time-to-live. The contract refreshes TTL on access, but a stream that
is never touched can be archived.

- Instance (`Admin`, `Counter`) is extended on most calls.
- Each stream is extended on `get_stream`, `vested`, `withdrawable`, `withdraw`, and `cancel`.
- The constants are ledgers: `2,592,000` (roughly 150 days at 5-second closes).

If an entry is archived, reads and writes that need it fail until it is restored:

```bash
# Restore the contract instance
stellar contract restore \
  --id $CONTRACT \
  --source ops \
  --network testnet
# Persistent stream entries may need their ledger keys supplied with --key/--key-xdr.

# Or extend TTL proactively
stellar contract extend \
  --id $CONTRACT \
  --ledgers-to-extend 2592000 \
  --source ops \
  --network testnet
```

Restoration costs fees and may require the full ledger key set. Budget for it, or proactively extend TTL for
high-value streams. Do not rely on the comment in the source that says "~30 days" — the value is in ledgers.

## Reconciliation job

Once per hour (or after any incident):

1. Fetch all events since the last cursor.
2. Apply `created`, `withdraw`, and `cancel` to the local projection.
3. Sample-check a bounded number of streams against `get_stream`.
4. Recompute liabilities per token and compare with token balances.
5. Record the cursor and the latest checked ledger.

If reconciliation cannot read a stream, check TTL/archival before assuming data loss.

## Incident playbooks

### RPC outage or inconsistency

- Switch the frontend/indexer to a secondary RPC endpoint.
- Do not resubmit transactions blindly; check the hash first.
- Replay events from the stored cursor when the provider recovers.
- If providers disagree on the latest ledger, wait for finality before acting.

### Transaction stuck or unknown

1. Take the transaction hash.
2. Query `getTransaction(hash)` until it returns `SUCCESS`, `FAILED`, or `NOT_FOUND`.
3. If `NOT_FOUND` after a reasonable window, the transaction may have been dropped; rebuild with a fresh
   sequence number.
4. Never assume failure and retry a create call without checking — a retry can create a second stream.

### Stream entry archived

- `get_stream`/`withdraw` fail with a missing entry or restore error.
- Run `stellar contract restore` for the contract (and keys, if required).
- After restoration, re-run reads before retrying writes.

### Compromised sender key

- If streams are cancellable, cancel them to stop further vesting and recover the unvested balance.
- If streams are locked, nothing can stop them; the recipient keeps withdrawing on schedule.
- Rotate the key for future streams. The contract has no admin override.

### Compromised recipient key

- The attacker can withdraw accrued funds, but cannot withdraw more than vested.
- There is no on-chain way to change a stream's recipient. Cancel (if allowed) and create a new stream to a
  safe address.

### Wrong network in the frontend

- Testnet/mainnet mismatch surfaces as simulation or signature failures.
- Fix `NEXT_PUBLIC_STELLAR_NETWORK`, rebuild, and reconnect the wallet on the matching network.

### Token incident

- If the streamed SAC is frozen, paused, or misbehaves, transfers fail and withdrawals revert.
- There is no alternative payout path; the stream remains recorded but unpayable until the token recovers.
- Prefer well-understood assets for production streams.

## Change management

Because the contract is immutable:

1. Treat every deployment as a new version with its own `deployments/<network>.json`.
2. Keep the frontend's contract id in configuration, not code.
3. Announce migrations before cancelling or recreating streams.
4. Keep old deployments monitored until their streams are fully settled.
5. Archive the previous docs/ABI alongside the old contract id.

## Backup and retention

- Back up the indexer database and event cursor.
- Keep deployment JSON and WASM artifacts for every version.
- Keep the Git tag/commit that produced each WASM.
- Event history on public RPC is not permanent; export anything you need for accounting.

## Security hygiene

- Keep sender and recipient secrets in a secret manager; never in the repo or frontend.
- Use hardware wallets or multisigs for treasury senders.
- Verify contract ids and hashes out-of-band before signing large deposits.
- Restrict who can deploy the frontend and change `NEXT_PUBLIC_VAULT_CONTRACT_ID`.
- Run `./scripts/ci-local.sh` before shipping contract or frontend changes.

Next: [Security model →](/security)
