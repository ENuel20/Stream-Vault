# Contributing

Thank you for your interest in contributing to Stellar Stream Vault! Here's how to get started.

## Prerequisites

- Rust stable (1.96) with the `wasm32v1-none` target (`rustup target add wasm32v1-none` if missing)
- [Stellar CLI](https://developers.stellar.org/docs/tools/cli/install-cli) v30.0.1+ (`stellar --version`)
- Node.js 18+ with npm
- [Freighter wallet](https://www.freighter.app/) (browser extension) for Testnet
- Python 3.11+ (only for running the project-prep readiness audit)

## Development setup

1. Clone the repository:

   ```bash
   git clone https://github.com/cask-protocol/Stream-Vault.git
   cd Stream-Vault
   ```

2. Build and test the contract:

   ```bash
   cd contracts/stream_vault
   cargo test
   stellar contract build
   ```

3. Set up the frontend:

   ```bash
   cd frontend
   cp .env.example .env.local
   # Set NEXT_PUBLIC_VAULT_CONTRACT_ID in .env.local (see README deployment table)
   npm install
   npm run dev
   ```

## Running tests

Run everything the CI runs with one command:

```bash
./scripts/ci-local.sh              # contract + frontend + security + docs
./scripts/ci-local.sh contract     # a single job (contract | frontend | security | docs)
./scripts/ci-local.sh --no-install # reuse existing node_modules instead of npm ci
./scripts/ci-local.sh --skip-wasm  # skip `stellar contract build`
```

It mirrors `.github/workflows/ci.yml` and `.github/workflows/deploy-docs.yml`, and exits non-zero on the first failure. `semgrep` is optional locally; the security scan is skipped if it is not installed.

Or run the steps by hand:

```bash
cd contracts/stream_vault
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test --locked        # unit + integration tests
stellar contract build

cd ../../frontend
npm ci
npm run lint
npx tsc --noEmit
npm run build
```

## Code style

- Rust: `cargo fmt` + `cargo clippy` with zero warnings; no `unsafe` without written justification.
- TypeScript: typed code (avoid `any`), Next.js conventions, `npm run lint` clean.
- Write tests for new contract logic (unit tests in `src/lib.rs`, interface tests in `tests/`).
- Keep `README.md`, `ARCHITECTURE.md`, and `docs/api.md` in sync with behavior changes.

## Readiness audit

Before a release, run the readiness audit:

```bash
python3 -m project_prep.cli /path/to/Stream-Vault --profile stellar-soroban
```

See `.project-prep.json` for documented check exceptions (monorepo layout, N/A runtime checks).

## Pull request process

1. Fork the repository.
2. Create a feature branch: `git checkout -b feature/my-feature`.
3. Make your changes with tests.
4. Run the full test + lint matrix: `./scripts/ci-local.sh`.
5. Commit with a clear message.
6. Push and open a pull request against `main`.
7. Wait for review; CI must be green before merge.

## Reporting issues

Open an issue on GitHub with:

- A clear description of the problem
- Steps to reproduce
- Expected vs actual behavior
- Environment details (OS, `rustc --version`, `stellar --version`, `node --version`, network)
