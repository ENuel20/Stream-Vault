# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Drips Wave submission hardening: MIT license, Code of Conduct,
  contributing guide, security policy, CI workflow, Semgrep rules, API
  reference, and a testnet deployment record.
- Soroban interface tests (`tests/interface_test.rs`): cancel settlement
  with balance assertions, stream pagination.
- Testnet deployment: contract `CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK`
  with a full end-to-end stream lifecycle smoke test (see
  `deployments/testnet.json`).

### Changed

- Upgraded to `soroban-sdk` 30, `stellar-cli` 30.0.1,
  `@stellar/stellar-sdk` 17.5.0, `@stellar/freighter-api` 6.0.1, and
  `next` 14.2.35 (testnet protocol 30; includes Next.js security fix).
- Migrated contract events to typed `#[contractevent]` structs.
- Enabled release `overflow-checks` (required by current Stellar CLI).

## [1.0.0] - 2026-12-06

### Added

- Soroban `StreamVault` contract: `initialize`, `create_stream`, `withdraw`,
  `cancel`, plus `get_stream`, `vested`, `withdrawable`, `list_streams`,
  `admin`, and `stream_count` views.
- Linear vesting with cliff gate; cancellable and locked stream modes.
- Four contract unit tests covering vesting math, init replay, time
  validation, and a full Stellar Asset Contract lifecycle.
- Next.js frontend (Freighter wallet): create, load, withdraw, and cancel
  streams on Stellar Testnet.
- `ARCHITECTURE.md` with state layout and security invariants.
