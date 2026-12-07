# Recipes

Concrete patterns built on the four transaction calls. Each recipe lists the parameters that matter, then
the calls. Amounts use stroops (`1 unit = 10^7`); timestamps use unix seconds.

## 1. Monthly payroll stream

**Goal:** a contributor is paid continuously for 30 days and can withdraw whenever they want.

| Parameter | Value |
| --- | --- |
| `amount` | monthly salary in stroops |
| `start` | now + 120 seconds |
| `cliff` | `start` |
| `end` | `start + 30 days` |
| `cancellable` | `true` |

```ts
const now = Math.floor(Date.now() / 1000);
const start = now + 120;

await createStream({
  sender: employer,
  recipient: contributor,
  token: usdcSac,
  amount: toStroops("2500").toString(), // 2,500 USDC
  startUnix: start,
  cliffUnix: start,
  endUnix: start + 30 * 86400,
  cancellable: true,
});
```

At any point the contributor's claimable balance is:

```text
withdrawable = deposit × (now − start) / (end − start) − withdrawn
```

When the month ends, the full deposit is claimable. If the contributor leaves early, the employer cancels and
only the accrued portion is paid out.

## 2. Token vesting with a cliff

**Goal:** a team allocation is locked for 12 months, then vests linearly over 24 months.

| Parameter | Value |
| --- | --- |
| `start` | now + 120 seconds |
| `cliff` | `start + 365 days` |
| `end` | `start + 3 years` |
| `cancellable` | `false` for a hard guarantee |

```ts
const start = Math.floor(Date.now() / 1000) + 120;
const DAY = 86400;

await createStream({
  sender: treasury,
  recipient: teamMember,
  token: projectTokenSac,
  amount: toStroops("100000").toString(),
  startUnix: start,
  cliffUnix: start + 365 * DAY,
  endUnix: start + 3 * 365 * DAY,
  cancellable: false,
});
```

With `cliff > start`, accrual still runs from `start`. At the one-year mark, roughly one third of the
allocation becomes withdrawable at once:

```text
vested at cliff = deposit × (cliff − start) / (end − start)
                = deposit × 365 / 1095
                ≈ 33.3% of the deposit
```

If you want **zero** accrual during the lockup, the contract cannot express that directly; it would require a
step function. The closest supported design is a shorter stream that starts at the cliff — see Recipe 3
below.

## 3. Delayed-start stream

**Goal:** nothing accrues until a future date, then it vests linearly.

The contract requires `start >= now` at creation but accepts any future `start`, so simply set `start` to the
unlock date and `cliff = start`:

```ts
const unlock = Math.floor(Date.now() / 1000) + 365 * 86400;

await createStream({
  sender: treasury,
  recipient: investor,
  token: projectTokenSac,
  amount: toStroops("50000").toString(),
  startUnix: unlock,
  cliffUnix: unlock,
  endUnix: unlock + 730 * 86400, // 2-year linear vest after the unlock
  cancellable: false,
});
```

The trade-off: funds are custodied by the contract immediately, even though nothing vests for a year.

## 4. Locked grant

**Goal:** a grant recipient is guaranteed the full schedule; the funder cannot claw it back.

Set `cancellable: false`. The sender has no cancellation path, and `cancel` fails with `NotCancellable` (9).

```ts
await createStream({
  sender: foundation,
  recipient: grantee,
  token: usdcSac,
  amount: toStroops("10000").toString(),
  startUnix: start,
  cliffUnix: start + 30 * 86400,
  endUnix: start + 180 * 86400,
  cancellable: false,
});
```

Use locked streams when the guarantee is part of the deal. Use cancellable streams for ongoing engagements.

## 5. Milestone escrow

**Goal:** release funds continuously during a project, but stop the stream if the work stalls.

1. Create a **cancellable** stream sized to the full engagement.
2. At each milestone review, either let it run or call `cancel`.
3. On cancellation, the recipient keeps everything accrued so far and the sender gets the rest back.

```ts
// At review time, only if the milestone failed:
await cancelStream(senderAddress, streamId);
```

This gives the recipient continuous compensation without a lump-sum escrow, and gives the sender an off-ramp
between milestones.

## 6. Team payroll run

**Goal:** create one stream per contributor from a CSV.

The CLI loop is in the [CLI cookbook](/cli#batch-payroll-script). In TypeScript:

```ts
interface PayrollRow {
  recipient: string;
  amount: string; // stroops
}

async function runPayroll(rows: PayrollRow[], sender: string, token: string) {
  const start = Math.floor(Date.now() / 1000) + 120;
  const end = start + 30 * 86400;

  for (const row of rows) {
    const hash = await createStream({
      sender,
      recipient: row.recipient,
      token,
      amount: row.amount,
      startUnix: start,
      cliffUnix: start,
      endUnix: end,
      cancellable: true,
    });
    console.log(`${row.recipient} → stream tx ${hash}`);
  }
}
```

Transactions are sequential because each one consumes the account sequence number. For large teams, submit
with a managed sequence number (or a queue) rather than firing all requests at once.

## 7. Auto-claim bot

**Goal:** a recipient withdraws on a schedule instead of clicking a button.

```ts
import { getWithdrawable, withdrawStream } from "./streams";
import { explainError } from "./errors";

const STREAM_ID = 0;
const INTERVAL_MS = 6 * 60 * 60 * 1000; // every 6 hours

async function claim() {
  const amount = BigInt(await getWithdrawable(STREAM_ID));
  if (amount === 0n) return;

  try {
    const hash = await withdrawStream(recipient, STREAM_ID);
    console.log(`Claimed ${amount} stroops: ${hash}`);
  } catch (error) {
    const message = explainError(error);
    if (message.includes("Nothing to withdraw")) return; // lost a race; fine
    console.error(message);
  }
}

setInterval(claim, INTERVAL_MS);
```

Keep the signing key in a secret manager, not in the repository or the browser. The bot only needs the
recipient's key, and it can never withdraw more than the accrued amount.

## 8. Off-chain accrual calculation

**Goal:** show a live counter without an RPC call per second.

Mirror the contract's integer math with `bigint`:

```ts
interface StreamLike {
  deposit: bigint;
  withdrawn: bigint;
  start: number;
  cliff: number;
  end: number;
  cancelled: boolean;
}

export function vestedAt(stream: StreamLike, now: number): bigint {
  if (stream.cancelled) return stream.withdrawn;
  if (now < stream.cliff) return 0n;
  if (now >= stream.end) return stream.deposit;

  const elapsed = BigInt(now - stream.start);
  const duration = BigInt(stream.end - stream.start);
  const vested = (stream.deposit * elapsed) / duration;
  return vested > stream.deposit ? stream.deposit : vested;
}

export function claimableAt(stream: StreamLike, now: number): bigint {
  if (stream.cancelled) return 0n;
  return vestedAt(stream, now) - stream.withdrawn;
}
```

Refresh the authoritative values with `getStream(id)` periodically. Local math is useful for per-second
animation; the contract is the source of truth at withdrawal time.

::: warning Do not use `vested` for cancels
`vested(id)` ignores the `cancelled` flag. If you mirror contract semantics, use `withdrawable(id)` or check
`cancelled` before showing a claimable amount.
:::

## 9. Stream to a contract recipient

**Goal:** stream funds into a treasury or escrow contract.

Pass the contract's address (`C...`) as `recipient`. Withdrawals then require that contract to authorize the
call. A plain contract cannot sign a transaction, so the recipient contract must expose a method that calls
Stream Vault's `withdraw` (a cross-contract call) or otherwise provides the required authorization.

If you do not control the recipient contract, use an account address instead.

## 10. Stream USDC instead of XLM

**Goal:** avoid price exposure by streaming a stablecoin.

Resolve the USDC SAC for the network, then use it wherever `TOKEN` appears:

```bash
TOKEN=$(stellar contract id asset \
  --asset "USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" \
  --network testnet)
```

USDC also uses 7 decimals on Stellar, so stroop conversion is identical. The sender must hold the USDC
balance before creating the stream.

## 11. Recurring payments

Streams are one-shot. There is no renewal, top-up, or schedule editing. To approximate recurring payouts:

- Create a new stream before the previous one ends, or
- Let recipients claim each stream and create the next one on a cron.

There is no way to modify a stream after creation, so budget changes require cancelling and creating a
replacement. See [Why streams are immutable](/concepts#the-stream).

Next: [Events & indexing →](/events)
