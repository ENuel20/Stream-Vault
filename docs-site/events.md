# Events & indexing

Every state transition emits a typed Soroban event. Events are the cheapest way to build activity feeds,
accounting exports, and notifications without polling every stream.

## Event model

The contract uses `#[contractevent]` structs from `soroban-sdk` 30. Each event has:

- One **topic**: the `kind` symbol (`init`, `created`, `withdraw`, `cancel`).
- A **data payload**: the remaining fields, encoded as a map keyed by field name.

| Event | Topic | Data fields |
| --- | --- | --- |
| Initialized | `init` | `admin: Address` |
| Stream created | `created` | `stream_id: u64`, `sender: Address`, `recipient: Address`, `token: Address`, `amount: i128` |
| Withdrawal | `withdraw` | `stream_id: u64`, `recipient: Address`, `amount: i128` |
| Cancellation | `cancel` | `stream_id: u64`, `sender: Address`, `recipient_payout: i128`, `sender_refund: i128` |

Events are emitted only after the state change and transfers succeed. A reverted transaction emits nothing.

## What each event tells you

| Question | Event |
| --- | --- |
| When was the contract initialized and by which admin? | `init` |
| Which streams exist, for whom, and with what deposit? | `created` |
| How much has a recipient actually claimed? | `withdraw` |
| Was a stream terminated, and how was it settled? | `cancel` |

There is no event for "vesting progressed" — that is a continuous function of ledger time, not a state
change. Compute it from the stream data.

## Topic encoding

Topics are XDR `ScVal` values encoded as base64 for the RPC API. To build a filter for `created`:

```ts
import { xdr } from "@stellar/stellar-sdk";

const createdTopic = xdr.ScVal.scvSymbol("created").toXDR("base64");
console.log(createdTopic); // base64 XDR symbol
```

The same value can be passed to the CLI:

```bash
stellar events \
  --id $CONTRACT \
  --topic "$(node -e 'console.log(require("@stellar/stellar-sdk").xdr.ScVal.scvSymbol("created").toXDR("base64"))')" \
  --start-ledger <LEDGER> \
  --output pretty
```

::: info Use a recent start ledger
RPC providers only retain events for a limited window (it varies by provider and network). For historical
backfill, use an archival indexer or replay from a ledger archive. Testnet history is not permanent.
:::

## Polling with TypeScript

```ts
import * as StellarSdk from "@stellar/stellar-sdk";

const server = new StellarSdk.rpc.Server(
  "https://soroban-testnet.stellar.org"
);
const contractId =
  "CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK";

interface DecodedEvent {
  kind: string;
  ledger: number;
  txHash: string;
  data: Record<string, unknown>;
}

async function fetchEvents(
  startLedger: number,
  cursor?: string
): Promise<{ events: DecodedEvent[]; cursor?: string }> {
  // Fetch all events for the contract, then filter by kind client-side.
  // Topic-filter semantics vary across RPC providers; this is portable.
  const res = await server.getEvents({
    // Use a cursor when resuming; startLedger when starting fresh.
    ...(cursor ? { cursor } : { startLedger }),
    limit: 100,
    filters: [
      {
        type: "contract",
        contractIds: [contractId],
      },
    ],
  });

  const events = res.events.map((event) => {
    const topic = StellarSdk.xdr.ScVal.fromXDR(event.topic[0], "base64");
    const kind = StellarSdk.scValToNative(topic) as string;
    const data = StellarSdk.scValToNative(
      StellarSdk.xdr.ScVal.fromXDR(event.value, "base64")
    ) as Record<string, unknown>;

    return {
      kind,
      ledger: event.ledger,
      txHash: event.txHash,
      data,
    };
  });

  return { events, cursor: res.cursor };
}
```

### Continuous poller

```ts
let cursor: string | undefined;
let startLedger = (await server.getLatestLedger()).sequence - 10;

async function poll() {
  const { events, cursor: next } = await fetchEvents(startLedger, cursor);
  cursor = next;

  for (const event of events) {
    switch (event.kind) {
      case "created":
        console.log(
          `stream ${event.data.stream_id} created for ${event.data.recipient}`
        );
        break;
      case "withdraw":
        console.log(
          `stream ${event.data.stream_id} paid ${event.data.amount}`
        );
        break;
      case "cancel":
        console.log(
          `stream ${event.data.stream_id} cancelled: ` +
            `${event.data.recipient_payout} vested / ` +
            `${event.data.sender_refund} refunded`
        );
        break;
      case "init":
        console.log(`contract initialized by ${event.data.admin}`);
        break;
    }
  }

  // A cursor lets you resume after events; only advance startLedger
  // when you are not using a cursor.
  setTimeout(poll, 5000);
}

poll();
```

Store the cursor (and dedupe by `txHash + topic + ledger`) so a restart does not double-process events.

## Suggested indexer schema

```sql
CREATE TABLE streams (
  id              BIGINT PRIMARY KEY,
  sender          TEXT NOT NULL,
  recipient       TEXT NOT NULL,
  token           TEXT NOT NULL,
  deposit         NUMERIC NOT NULL,
  withdrawn       NUMERIC NOT NULL DEFAULT 0,
  start           BIGINT NOT NULL,
  cliff           BIGINT NOT NULL,
  end             BIGINT NOT NULL,
  cancellable     BOOLEAN NOT NULL,
  cancelled       BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      BIGINT NOT NULL
);

CREATE TABLE events (
  id              BIGSERIAL PRIMARY KEY,
  ledger          BIGINT NOT NULL,
  tx_hash         TEXT NOT NULL,
  kind            TEXT NOT NULL,
  stream_id       BIGINT,
  payload         JSONB NOT NULL,
  UNIQUE (tx_hash, kind, stream_id)
);
```

Projection rules:

| Event | Update |
| --- | --- |
| `created` | Insert stream with `deposit = amount`, `withdrawn = 0` |
| `withdraw` | `withdrawn += amount` |
| `cancel` | `cancelled = true`, `withdrawn += recipient_payout` |

`cancel` sets `withdrawn = vested` on-chain, so the event's `recipient_payout` is exactly the increment you
should add to your local `withdrawn`.

## Reconciliation

Events are an optimization, not the source of truth. Periodically reconcile against contract views:

```ts
const count = await getStreamCount();
for (let id = 0; id < count; id++) {
  const onChain = await getStream(id);
  // compare with your database row; repair drift
}
```

If a stream entry was archived, reads fail until it is restored. Treat reconciliation failures as a signal to
check [storage and TTL](/operations#storage-and-ttl).

## Event limits

- A transaction can emit a bounded number of events and bytes. Stream Vault emits one event per state change,
  so this is not a concern for normal use.
- Event retention depends on the RPC provider. Do not assume you can backfill arbitrarily far.
- `init` is emitted once; if you index from a later ledger, seed the contract metadata from
  `deployments/testnet.json` or `admin()`.

Next: [Deployment →](/deployment)
