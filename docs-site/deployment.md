# Deployment

Stream Vault is a single contract with no proxy, no admin upgrade path, and no constructor arguments. Deploying
means uploading a WASM, creating a contract instance, and initializing it once.

## Live testnet deployment

| Item | Value |
| --- | --- |
| Network | Stellar testnet (protocol 30) |
| Contract id | `CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK` |
| RPC | `https://soroban-testnet.stellar.org` |
| Passphrase | `Test SDF Network ; September 2015` |
| WASM hash | `f54051f3a4d5285fbbffafcbc44083764a6f5735ae447f732b4a112cbe11cdc6` |
| WASM size | 22,330 bytes |
| Deployer / admin | `GCF6F4OUN3VE3B4KJYXJHVA6VR7PKQIV7PKDVRPZTDP44JHNI7QK5JYX` |
| Upload tx | `f6821c7c60ce967da195f172f327c003585abcf7c1fcfbcc3cd801613e1d9e55` (ledger 6108384) |
| Deploy tx | `c433ae627f5ffa377efbac3b0f119882bcafc1c582735c785059177bda2d16a2` (ledger 6108386) |
| Initialize tx | `260acc3d743c61134b9782ad3e1a91318ee758fa9682be5d669e7530fe589acc` (ledger 6108388) |
| Smoke-test token | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` (native XLM SAC) |
| Smoke-test stream | id `0`, created at ledger 6108393, withdrew 20,000,000 stroops at ledger 6108511 |
| Explorer | [Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK) |

Machine-readable source of truth:
[`deployments/testnet.json`](https://github.com/cask-protocol/Stream-Vault/blob/main/deployments/testnet.json).

Verify the deployed hash yourself:

```bash
stellar contract info hash \
  --id CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK \
  --network testnet
```

It must match the WASM hash above.

## Build

```bash
cd contracts/stream_vault
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test --locked
stellar contract build
```

Output:

```text
contracts/stream_vault/target/wasm32v1-none/release/stream_vault.wasm
```

The release profile enables `overflow-checks`, and the committed `Cargo.lock` pins the dependency tree.
Build with the same toolchain versions recorded in the deployment JSON for reproducibility:

| Tool | Version |
| --- | --- |
| Rust | 1.96.0 |
| `soroban-sdk` | 30.0.0 |
| `stellar-cli` | 30.0.1 |
| Protocol | 30 |

## Deploy to testnet

```bash
# 1. Identity, funded by Friendbot
stellar keys generate deployer
stellar keys fund deployer --network testnet

# 2. Upload + deploy
stellar contract deploy \
  --wasm target/wasm32v1-none/release/stream_vault.wasm \
  --source deployer \
  --network testnet
# → returns C...

# 3. Initialize once
stellar contract invoke \
  --id <CONTRACT_ID> \
  --source deployer \
  --network testnet \
  -- initialize --admin $(stellar keys address deployer)
```

Save the deploy output. If you need to separate upload from deploy, use `stellar contract upload` and then
`stellar contract deploy --wasm-hash <hash>`.

::: danger Verify before initializing
Initialization is irreversible: the admin is fixed and there is no second call. Confirm the contract id and
admin address before signing. A wrong admin cannot be corrected without deploying a new contract.
:::

## Post-deploy verification

Run this checklist immediately after deploying:

```bash
export C=<CONTRACT_ID>

# 1. Admin is who you expect
stellar contract invoke --id $C --source deployer --network testnet -- admin

# 2. Counter starts at zero
stellar contract invoke --id $C --source deployer --network testnet -- stream_count

# 3. End-to-end smoke test with a small amount
TOKEN=$(stellar contract id asset --asset native --network testnet)
NOW=$(date +%s); START=$((NOW + 120)); END=$((START + 86400))

stellar contract invoke --id $C --source deployer --network testnet \
  -- create_stream \
  --sender $(stellar keys address deployer) \
  --recipient <G... test recipient> \
  --token $TOKEN \
  --amount 1000000 \
  --start $START --cliff $START --end $END \
  --cancellable true

# 4. Read it back
stellar contract invoke --id $C --source deployer --network testnet \
  -- get_stream --stream_id 0
```

Also confirm:

- `stellar contract info hash --id $C --network testnet` equals the local WASM hash.
- Events appear: `stellar events --id $C --start-ledger <ledger> --count 5`.
- The frontend loads stream `0` when pointed at the new id.
- `initialize` replay fails with `Error(Contract, #1)`.

## Deployment record

Every deployment should produce a JSON record like `deployments/testnet.json`:

```json
{
  "network": "testnet",
  "network_passphrase": "Test SDF Network ; September 2015",
  "rpc_url": "https://soroban-testnet.stellar.org",
  "protocol_version": 30,
  "contract_id": "C...",
  "wasm_hash": "...",
  "wasm_size_bytes": 22330,
  "deployer": "G...",
  "admin": "G...",
  "deployed_at": "2026-12-06",
  "toolchain": {
    "soroban_sdk": "30.0.0",
    "stellar_cli": "30.0.1",
    "rust": "1.96.0"
  },
  "transactions": {
    "upload_wasm": { "hash": "...", "ledger": 0 },
    "deploy": { "hash": "...", "ledger": 0 },
    "initialize": { "hash": "...", "ledger": 0 }
  }
}
```

Commit the record with the release. It is the reference for auditors, indexers, and frontend builds.

## Mainnet checklist

Do not skip these because the testnet deployment worked.

- [ ] **Audit.** The contract is unaudited. Get an independent review of the vesting math, cancellation
      settlement, auth, and storage lifetime.
- [ ] **Reproduce the build.** Build on a clean machine with the pinned toolchain and compare the WASM hash.
- [ ] **Choose an admin key.** The admin has no fund powers, but `initialize` is one-shot. Use a key you
      control long-term and consider a multisig or hardware wallet for deployment.
- [ ] **Choose an RPC provider.** The default public endpoints are rate-limited and may not retain events.
      Use a provider with an SLA for production indexing.
- [ ] **Fund the deployer.** Mainnet upload/deploy costs real XLM.
- [ ] **Deploy and initialize.** Follow the same sequence with `--network mainnet`.
- [ ] **Smoke test with a small amount.** Create, vest, withdraw, and cancel a small stream.
- [ ] **Verify the hash.** Compare `stellar contract info hash` with the release artifact.
- [ ] **Wire the frontend.** Set `NEXT_PUBLIC_STELLAR_NETWORK=pubnet` and the new contract id, then rebuild.
- [ ] **Publish the record.** Add `deployments/mainnet.json`, the explorer link, and the release notes.
- [ ] **Monitor.** Track outstanding liabilities, RPC errors, and event lag. See
      [Operations](/operations).
- [ ] **Plan the migration path.** New code means a new contract; locked streams on the old contract cannot
      be moved by anyone. Decide this before launch.
- [ ] **Review the legal and compliance posture** for the assets and jurisdictions you serve.

## Network configuration

| Setting | Testnet | Mainnet |
| --- | --- | --- |
| Passphrase | `Test SDF Network ; September 2015` | `Public Global Stellar Network ; September 2015` |
| RPC (default in app) | `https://soroban-testnet.stellar.org` | `https://mainnet.sorobanrpc.com` |
| Friendbot | `https://friendbot.stellar.org` | None |
| Explorer | `stellar.expert/explorer/testnet` | `stellar.expert/explorer/public` |

The mainnet RPC URL is a public endpoint configured in `frontend/lib/stellar.ts`. Replace it with your own
provider for production. The contract has no network-specific logic; the same WASM works on both networks.

## Upgrades and migration

**There is no in-place upgrade.** The contract does not expose `update_current_contract_wasm`, and the admin
has no special powers. Upgrading means deploying a new contract at a new address.

Consequences:

- Streams on the old contract keep working under the old code.
- A frontend can point at one contract id at a time; supporting both requires a version switch.
- Locked (non-cancellable) streams cannot be migrated by anyone before `end`.
- Cancellable streams can be migrated by their sender:

```text
1. Read the old stream: deposit, withdrawn, start, cliff, end.
2. now = current ledger time.
3. Cancel the old stream → recipient gets accrued, sender gets unvested.
4. Create a new stream on the new contract for the remainder, with:
     amount  = deposit − (accrued paid on cancel)
     start   = now
     cliff   = max(now, old cliff)
     end     = old end
5. Both parties re-verify the new schedule.
```

This is a manual, sender-driven migration. Design your launch around it: if you expect to ship breaking
changes, prefer cancellable streams until the code is stable, or budget for a parallel old-contract
interface.

## Rollback

Because contracts are immutable and independent:

- Point the frontend back at the previous contract id.
- Keep the old deployment funded and monitored until all streams settle.
- Do not cancel streams as part of a rollback unless the sender intends to settle them.

## Docs deployment

The docs site deploys through `.github/workflows/deploy-docs.yml` on pushes to `main` that touch
`docs-site/**`. It builds with `npm ci && npm run docs:build` and publishes `docs-site/.vitepress/dist` to
GitHub Pages. If Actions is unavailable, build locally with `./scripts/ci-local.sh docs` and publish the
`dist` directory with any static host.

Next: [Operations runbook →](/operations)
