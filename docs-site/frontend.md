# Frontend app

The repository ships a small Next.js app in `frontend/` that exercises every contract call with a real
wallet. It is a **reference client**, not a production payroll dashboard: use it to verify your deployment and
as a starting point for your own UI.

## What it does

| Action | Contract call | Signer |
| --- | --- | --- |
| Connect wallet | — | Freighter |
| Create stream | `create_stream` | Sender |
| Load stream | `get_stream` (simulation) | None |
| Withdraw | `withdraw` | Recipient |
| Cancel | `cancel` | Sender |

The create form defaults to:

- amount `10000000` stroops (1 XLM)
- duration `30` days
- `start = now + 60` seconds
- `cliff = start`
- `cancellable = true`

## Run it

```bash
cd frontend
cp .env.example .env.local
```

```ini
NEXT_PUBLIC_STELLAR_NETWORK=testnet
NEXT_PUBLIC_VAULT_CONTRACT_ID=CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK
```

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`, switch Freighter to Testnet, and connect. To build for production:

```bash
npm run build
npm start
```

::: tip Environment values are inlined at build time
`NEXT_PUBLIC_*` variables are compiled into the client bundle. Changing `.env.local` requires restarting the
dev server, and a production image must be rebuilt when the contract id changes.
:::

## Environment variables

| Variable | Required | Values | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_STELLAR_NETWORK` | No | `testnet` (default) or `pubnet` | Selects RPC URL and network passphrase |
| `NEXT_PUBLIC_VAULT_CONTRACT_ID` | Yes | `C...` | StreamVault contract id |

The RPC endpoints are defined in `frontend/lib/stellar.ts`:

| Network | RPC |
| --- | --- |
| testnet | `https://soroban-testnet.stellar.org` |
| pubnet | `https://mainnet.sorobanrpc.com` |

## File map

```text
frontend/
├── app/
│   ├── layout.tsx           root layout and metadata
│   └── page.tsx             single-page UI: connect, create, manage
├── lib/
│   ├── stellar.ts           network config, Freighter connect, tx pipeline, ScVal helpers
│   └── streams.ts           typed contract wrappers + stream decoding
├── next.config.js           webpack fallbacks for browser builds
├── tsconfig.json            strict TypeScript, `@/*` path alias
├── .env.example             documented environment template
└── package.json             Next 14, stellar-sdk 17, freighter-api 6
```

### `lib/stellar.ts`

- Resolves network config from environment variables.
- `connectWallet()` checks `isConnected`, requests access, and returns the address.
- `invokeContract()` builds, simulates, assembles, signs with Freighter, submits, and polls for up to 60
  seconds.
- `sc` helpers convert addresses, `i128`, `u64`, and `bool` to `ScVal`.

### `lib/streams.ts`

- `getStream(id)` simulates `get_stream` with a random unfunded source account and decodes the struct.
- `createStream`, `withdrawStream`, and `cancelStream` wrap `invokeContract` with typed arguments.
- `StreamView` is the UI-facing shape: amounts are decimal strings, times are numbers.

### `app/page.tsx`

A client component with local state for wallet, form fields, the loaded stream, and the status line. Errors are
shown verbatim, including simulation errors, so you can debug quickly.

## Flow in detail

### Connect

```ts
const addr = await connectWallet();
setWallet(addr);
```

Freighter returns the active account. The app does not subscribe to account or network changes — clicking
**Reconnect** refreshes the address.

### Create

```ts
const now = Math.floor(Date.now() / 1000);
const start = now + 60;
const end = start + Number(days) * 86400;

await createStream({
  sender: wallet,
  recipient,
  token,
  amount,
  startUnix: start,
  cliffUnix: start,
  endUnix: end,
  cancellable: true,
});
```

The token field expects a **SAC contract address** (`C...`), not a classic asset code. Resolve it first:

```bash
stellar contract id asset --asset native --network testnet
```

### Load

Reads use simulation only. No signature is required, so a user can inspect any stream id without connecting
a wallet.

### Withdraw / cancel

Both call `invokeContract` with the connected wallet as the source. The contract enforces that the connected
address is the recipient (`withdraw`) or the sender (`cancel`); using the wrong wallet fails at simulation with
`Unauthorized`.

## Extending the reference UI

The current page is intentionally minimal. Common next steps:

| Feature | How |
| --- | --- |
| Stream browser | Page through `list_streams(offset, 50)` and call `getStream(id)` for each page |
| Live claimable amount | Poll `withdrawable(id)` every few seconds, or compute it locally from the stream schedule |
| Token picker | Resolve SAC addresses with `stellar contract id asset` or an issuer registry |
| Balance display | Query the SAC `balance` method for the wallet and for the vault |
| Error messages | Reuse the `VAULT_ERRORS` map from [TypeScript integration](/integration#error-handling) |
| Transaction feed | Index `created`, `withdraw`, and `cancel` events — see [Events](/events) |
| Wallet state | Subscribe to Freighter account/network changes and reconnect automatically |
| Amount input in units | Parse with `toStroops` and store only integer stroops |

If you add pages, prefer server-side reads for public data and keep signing in a client component. Never put a
secret key in the frontend.

## Quality checks

```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```

These are the same checks run by `./scripts/ci-local.sh` and GitHub Actions.

## Known limitations

- Single page, no router, no stream list.
- No token metadata or decimal formatting in the UI; amounts are raw stroops.
- No transaction status UI beyond the returned hash or error string.
- No network guard in Freighter; a mismatched wallet network fails at simulation.
- Uses a public RPC endpoint with no retry/backoff beyond the 60-second poll.
- Styling is inline and minimal; there is no design system.

These are deliberate scope choices for a reference client. The contract API documented in this site is the
stable integration surface.

Next: [CLI cookbook →](/cli)
