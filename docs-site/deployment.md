# Deployment

## Deploying the contract

```bash
# 1. Configure an identity (funded via friendbot on testnet)
stellar keys generate deployer
stellar keys fund deployer

# 2. Deploy
stellar contract deploy \
  --wasm target/wasm32v1-none/release/stream_vault.wasm \
  --source deployer \
  --network testnet

# 3. Initialize (one time) — save the returned contract id as C...
stellar contract invoke \
  --contract-id <CONTRACT_ID> \
  --source deployer \
  --network testnet \
  -- initialize --admin $(stellar keys address deployer)
```

Mainnet uses `--network mainnet` with a funded identity.

## Live deployment (testnet)

Dec 6, 2026, protocol 30. Full machine-readable record:
[`deployments/testnet.json`](https://github.com/ENuel20/Stream-Vault/blob/main/deployments/testnet.json).

| Item | Value |
|---|---|
| Contract ID | `CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK` |
| Network | testnet (`Test SDF Network ; September 2015`) |
| RPC | `https://soroban-testnet.stellar.org` |
| WASM hash | `f54051f3a4d5285fbbffafcbc44083764a6f5735ae447f732b4a112cbe11cdc6` (22,330 bytes) |
| Deployer / admin | `GCF6F4OUN3VE3B4KJYXJHVA6VR7PKQIV7PKDVRPZTDP44JHNI7QK5JYX` |
| Upload transaction hash | `f6821c7c60ce967da195f172f327c003585abcf7c1fcfbcc3cd801613e1d9e55` (ledger 6108384) |
| Deploy transaction hash | `c433ae627f5ffa377efbac3b0f119882bcafc1c582735c785059177bda2d16a2` (ledger 6108386) |
| Initialize transaction hash | `260acc3d743c61134b9782ad3e1a91318ee758fa9682be5d669e7530fe589acc` (ledger 6108388) |
| Test XLM SAC token | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| E2E smoke test | stream 0: created (ledger 6108393), withdrew 20000000 stroops (ledger 6108511) |
| Explorer | [contract on Stellar Expert](https://stellar.expert/explorer/testnet/contract/CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK) |
