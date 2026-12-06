# Frontend guide

Next.js app (`frontend/`) for creating, loading, withdrawing, and cancelling
streams through the Freighter wallet.

## Run it

```bash
cd frontend
cp .env.example .env.local
# set NEXT_PUBLIC_VAULT_CONTRACT_ID=<C...> in .env.local
npm install
npm run dev
```

Open `http://localhost:3000`, connect Freighter (Testnet mode), then use the
create and manage panels. All invocations are simulated before signing;
failures surface with the simulation error.

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_STELLAR_NETWORK` | No | `testnet` (default) or `pubnet`. Selects RPC URL and passphrase. |
| `NEXT_PUBLIC_VAULT_CONTRACT_ID` | Yes | Deployed `StreamVault` contract id (`C...`). See [Deployment](/deployment). |

Never commit `.env.local` (it is gitignored).

## Typical lifecycle

1. Sender locks tokens: create a stream via the frontend or the
   `create_stream` CLI call in [Getting started](/getting-started).
2. Recipient withdraws vested funds over time (`withdraw`); the UI shows the
   live vested and withdrawable amounts.
3. Sender optionally cancels a cancellable stream (`cancel`): vested funds
   settle to the recipient, the unvested remainder refunds to the sender.

## Checks

```bash
cd frontend
npm run lint
npx tsc --noEmit
npm run build
```
