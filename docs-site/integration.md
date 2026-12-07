# TypeScript integration

This guide builds a small, dependency-light client for Stream Vault using `@stellar/stellar-sdk` and
`@stellar/freighter-api`. It mirrors the reference implementation in `frontend/lib/`, but the helpers are
framework-agnostic — use them in React, Vue, or a Node script.

## Install

```bash
npm install @stellar/stellar-sdk @stellar/freighter-api
```

Versions used by the reference client:

| Package | Version |
| --- | --- |
| `@stellar/stellar-sdk` | 17.5.0 |
| `@stellar/freighter-api` | 6.0.1 |

## Configuration

```ts
// config.ts
import * as StellarSdk from "@stellar/stellar-sdk";

export const TESTNET_RPC = "https://soroban-testnet.stellar.org";
export const PUBNET_RPC = "https://mainnet.sorobanrpc.com";
export const TESTNET_PASSPHRASE = StellarSdk.Networks.TESTNET;
export const PUBNET_PASSPHRASE = StellarSdk.Networks.PUBLIC;

export function getConfig() {
  const network = process.env.NEXT_PUBLIC_STELLAR_NETWORK || "testnet";
  const isPubnet = network === "pubnet";
  return {
    rpcUrl: isPubnet ? PUBNET_RPC : TESTNET_RPC,
    passphrase: isPubnet ? PUBNET_PASSPHRASE : TESTNET_PASSPHRASE,
    contractId:
      process.env.NEXT_PUBLIC_VAULT_CONTRACT_ID ||
      "CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK",
  };
}

export const server = () =>
  new StellarSdk.rpc.Server(getConfig().rpcUrl, { allowHttp: false });
```

For a non-Next.js app, replace `process.env.NEXT_PUBLIC_*` with your own environment handling. Never ship a
secret key in a browser bundle.

## ScVal helpers

Soroban arguments are XDR `ScVal` values. These helpers cover every parameter type the contract uses:

```ts
// scval.ts
import * as StellarSdk from "@stellar/stellar-sdk";

export const sc = {
  address: (v: string) =>
    new StellarSdk.Address(v).toScVal() as StellarSdk.xdr.ScVal,

  i128: (v: bigint | number | string) =>
    StellarSdk.nativeToScVal(BigInt(v), { type: "i128" }),

  u64: (v: bigint | number) =>
    StellarSdk.nativeToScVal(BigInt(v), { type: "u64" }),

  bool: (v: boolean) =>
    StellarSdk.nativeToScVal(v, { type: "bool" }),
};
```

::: warning Use BigInt for amounts
`i128` exceeds JavaScript's safe integer range. Build amounts as `bigint` (or strings that you convert with
`BigInt`) and never round-trip them through `Number`.
:::

## Reading without a wallet

Views do not need a signature or a funded account. Build a transaction, simulate it, and decode the return
value. A random, unfunded source account is sufficient because simulation does not validate sequence
numbers.

```ts
// read.ts
import * as StellarSdk from "@stellar/stellar-sdk";
import { getConfig, server } from "./config";

export async function readContract(
  method: string,
  args: StellarSdk.xdr.ScVal[] = []
): Promise<unknown> {
  const { contractId, passphrase } = getConfig();
  if (!contractId) throw new Error("Missing contract id");

  const srv = server();
  const source = StellarSdk.Keypair.random().publicKey();
  const account = new StellarSdk.Account(source, "0");
  const contract = new StellarSdk.Contract(contractId);

  const tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: passphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(30)
    .build();

  const sim = await srv.simulateTransaction(tx);
  if (StellarSdk.rpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }

  const result = (sim as StellarSdk.rpc.Api.SimulateTransactionSuccessResponse)
    .result?.retval;
  if (!result) throw new Error("Empty simulation result");
  return StellarSdk.scValToNative(result);
}
```

### Reading a stream

```ts
import { readContract } from "./read";
import { sc } from "./scval";

export interface StreamView {
  id: number;
  sender: string;
  recipient: string;
  token: string;
  deposit: string;
  withdrawn: string;
  start: number;
  cliff: number;
  end: number;
  cancellable: boolean;
  cancelled: boolean;
  created_at: number;
}

export async function getStream(id: number): Promise<StreamView> {
  const raw = (await readContract("get_stream", [sc.u64(id)])) as Record<
    string,
    unknown
  >;
  return {
    id,
    sender: String(raw.sender),
    recipient: String(raw.recipient),
    token: String(raw.token),
    deposit: String(raw.deposit),
    withdrawn: String(raw.withdrawn),
    start: Number(raw.start),
    cliff: Number(raw.cliff),
    end: Number(raw.end),
    cancellable: Boolean(raw.cancellable),
    cancelled: Boolean(raw.cancelled),
    created_at: Number(raw.created_at),
  };
}
```

Keep amounts as decimal strings in UI state. Convert to display units only at the edge:

```ts
export function formatStroops(value: string, decimals = 7): string {
  const negative = value.startsWith("-");
  const digits = (negative ? value.slice(1) : value).padStart(decimals + 1, "0");
  const whole = digits.slice(0, -decimals);
  const frac = digits.slice(-decimals).replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

formatStroops("10000000"); // "1"
formatStroops("12345678"); // "1.2345678"
```

## Wallet connection

```ts
import {
  isConnected,
  requestAccess,
  getAddress,
} from "@stellar/freighter-api";

export async function connectWallet(): Promise<string> {
  const installed = await isConnected();
  if (!installed.isConnected) {
    throw new Error("Freighter is not installed");
  }

  const access = await requestAccess();
  if (access.error) throw new Error(access.error);

  const addr = await getAddress();
  if (addr.error) throw new Error(addr.error);
  return addr.address;
}
```

Freighter must be on the same network as your RPC endpoint. If the wallet is on mainnet and the app points
at testnet, simulation and signing will diverge — always surface the network in the UI.

## Building, simulating, signing, submitting

This is the complete write path. Simulation fills in the Soroban footprint, resource fees, and authorization
entries before the wallet signs.

```ts
import * as StellarSdk from "@stellar/stellar-sdk";
import { signTransaction } from "@stellar/freighter-api";
import { getConfig, server } from "./config";

export async function invokeContract(params: {
  sourcePublicKey: string;
  method: string;
  args: StellarSdk.xdr.ScVal[];
}): Promise<{ hash: string; returnValue?: StellarSdk.xdr.ScVal }> {
  const { contractId, passphrase } = getConfig();
  const srv = server();
  const account = await srv.getAccount(params.sourcePublicKey);
  const contract = new StellarSdk.Contract(contractId);

  // 1. Build
  let tx = new StellarSdk.TransactionBuilder(account, {
    fee: StellarSdk.BASE_FEE,
    networkPassphrase: passphrase,
  })
    .addOperation(contract.call(params.method, ...params.args))
    .setTimeout(300)
    .build();

  // 2. Simulate (footprint + auth + fees)
  const sim = await srv.simulateTransaction(tx);
  if (StellarSdk.rpc.Api.isSimulationError(sim)) {
    throw new Error(`Simulation failed: ${sim.error}`);
  }

  // 3. Assemble the simulated transaction
  const assembled = StellarSdk.rpc.assembleTransaction(
    tx,
    sim as StellarSdk.rpc.Api.SimulateTransactionSuccessResponse
  ).build();

  // 4. Sign with Freighter
  const signed = await signTransaction(assembled.toXDR(), {
    networkPassphrase: passphrase,
  });
  if (signed.error) throw new Error(signed.error);

  const signedTx = StellarSdk.TransactionBuilder.fromXDR(
    signed.signedTxXdr,
    passphrase
  ) as StellarSdk.Transaction;

  // 5. Submit
  const send = await srv.sendTransaction(signedTx);
  if (send.status !== "PENDING") {
    throw new Error(`Submit failed (${send.status}): ${JSON.stringify(send)}`);
  }

  // 6. Poll until the ledger closes
  const deadline = Date.now() + 60_000;
  for (;;) {
    await new Promise((r) => setTimeout(r, 1500));
    const status = await srv.getTransaction(send.hash);

    if (status.status === "SUCCESS") {
      return { hash: send.hash, returnValue: status.returnValue };
    }
    if (status.status === "FAILED") {
      throw new Error(`Transaction failed: ${send.hash}`);
    }
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${send.hash}`);
    }
  }
}
```

::: tip Why simulate first?
Simulation returns the ledger footprint and the resource fee. Skipping it produces transactions that fail
with missing footprint or under-budgeted fees. It also surfaces contract errors before the user signs, which
is a much better UX than a failed transaction.
:::

## Contract calls

### Create a stream

```ts
import { invokeContract } from "./invoke";
import { sc } from "./scval";

export async function createStream(params: {
  sender: string;
  recipient: string;
  token: string;
  amount: string;        // stroops
  startUnix: number;
  cliffUnix: number;
  endUnix: number;
  cancellable: boolean;
}): Promise<string> {
  const { hash } = await invokeContract({
    sourcePublicKey: params.sender,
    method: "create_stream",
    args: [
      sc.address(params.sender),
      sc.address(params.recipient),
      sc.address(params.token),
      sc.i128(params.amount),
      sc.u64(params.startUnix),
      sc.u64(params.cliffUnix),
      sc.u64(params.endUnix),
      sc.bool(params.cancellable),
    ],
  });
  return hash;
}
```

Start times must be in the future relative to the ledger. A 60–120 second buffer avoids `InvalidTime` when
the transaction lands earlier than expected.

### Withdraw

```ts
export async function withdrawStream(caller: string, streamId: number) {
  const { hash } = await invokeContract({
    sourcePublicKey: caller,
    method: "withdraw",
    args: [sc.u64(streamId)],
  });
  return hash;
}
```

`caller` must be the stream's recipient.

### Cancel

```ts
export async function cancelStream(caller: string, streamId: number) {
  const { hash } = await invokeContract({
    sourcePublicKey: caller,
    method: "cancel",
    args: [sc.u64(streamId)],
  });
  return hash;
}
```

`caller` must be the stream's sender, and the stream must be cancellable.

### Views

```ts
export async function getStreamCount(): Promise<number> {
  return Number(await readContract("stream_count"));
}

export async function getVested(id: number): Promise<string> {
  return String(await readContract("vested", [sc.u64(id)]));
}

export async function getWithdrawable(id: number): Promise<string> {
  return String(await readContract("withdrawable", [sc.u64(id)]));
}

export async function getAdmin(): Promise<string> {
  return String(await readContract("admin"));
}

export async function listStreams(
  offset: number,
  limit = 50
): Promise<number[]> {
  const ids = (await readContract("list_streams", [
    sc.u64(offset),
    sc.u64(limit),
  ])) as unknown[];
  return ids.map((id) => Number(id));
}
```

## Amount parsing

Accept human input in whole units and convert once:

```ts
export function toStroops(value: string, decimals = 7): bigint {
  const trimmed = value.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new Error("Invalid amount");
  }
  const [whole, frac = ""] = trimmed.split(".");
  if (frac.length > decimals) {
    throw new Error(`At most ${decimals} decimal places`);
  }
  return BigInt(whole) * 10n ** BigInt(decimals) +
    BigInt(frac.padEnd(decimals, "0"));
}

toStroops("1");        // 10000000n
toStroops("1.5");      // 15000000n
toStroops("0.0000001"); // 1n
```

## Error handling

Every write path has three failure surfaces:

| Stage | What it looks like | Handling |
| --- | --- | --- |
| Simulation | `Simulation failed: Error(Contract, #5)` | Decode the contract error; do not ask the wallet to sign |
| Submission | `send.status` is `ERROR`, `DUPLICATE`, or `TRY_AGAIN_LATER` | Retry with the same transaction or surface the RPC error |
| Confirmation | `getTransaction` returns `FAILED` | Show the hash and the failure reason |

Contract errors are numeric. Map them to friendly messages:

```ts
export const VAULT_ERRORS: Record<number, string> = {
  1: "Contract is already initialized",
  2: "Contract is not initialized",
  3: "Unauthorized: wrong signer or sender equals recipient",
  4: "Amount must be greater than zero",
  5: "Invalid schedule: check start, cliff, and end",
  6: "Stream not found",
  7: "Stream has been cancelled",
  8: "Nothing to withdraw yet",
  9: "This stream is not cancellable",
};

export function explainError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const match = message.match(/Error\(Contract,\s*#(\d+)\)/);
  if (match) {
    const code = Number(match[1]);
    return VAULT_ERRORS[code] ?? `Contract error #${code}`;
  }
  return message;
}
```

For a full symptom → cause → fix table, see [Troubleshooting](/troubleshooting).

## Node/server-side signing

For scripts and backends, sign locally with a keypair instead of Freighter. Keep the secret in a secret
manager, never in source or client bundles.

```ts
import * as StellarSdk from "@stellar/stellar-sdk";

const keypair = StellarSdk.Keypair.fromSecret(process.env.STELLAR_SECRET!);
const account = await server().getAccount(keypair.publicKey());

const tx = new StellarSdk.TransactionBuilder(account, {
  fee: StellarSdk.BASE_FEE,
  networkPassphrase: getConfig().passphrase,
})
  .addOperation(
    new StellarSdk.Contract(getConfig().contractId).call(
      "withdraw",
      sc.u64(0)
    )
  )
  .setTimeout(300)
  .build();

const sim = await server().simulateTransaction(tx);
if (StellarSdk.rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
const assembled = StellarSdk.rpc.assembleTransaction(
  tx,
  sim as StellarSdk.rpc.Api.SimulateTransactionSuccessResponse
).build();
assembled.sign(keypair);
const result = await server().sendTransaction(assembled);
```

## Next steps

- [Frontend app](/frontend) — the reference Next.js UI and its file map
- [Events & indexing](/events) — react to `created`, `withdraw`, and `cancel`
- [Recipes](/recipes) — payroll, vesting, and batch patterns
- [Troubleshooting](/troubleshooting) — decode failures quickly
