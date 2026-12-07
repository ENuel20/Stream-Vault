# Contributing

Stream Vault is a small, opinionated codebase. Contributions are welcome, especially tests, integrations,
and documentation fixes. This page covers the workflow; the repository
[CONTRIBUTING.md](https://github.com/cask-protocol/Stream-Vault/blob/main/CONTRIBUTING.md) remains the canonical
guide.

## Setup

Follow [Quickstart](/getting-started) to install the toolchain. Then:

```bash
git clone https://github.com/cask-protocol/Stream-Vault.git
cd Stream-Vault

# contract
cd contracts/stream_vault
cargo test --locked
stellar contract build

# frontend
cd ../../frontend
cp .env.example .env.local
npm ci
npm run dev
```

::: tip One command for CI
```bash
./scripts/ci-local.sh              # contract + frontend + security + docs
./scripts/ci-local.sh contract     # one job
./scripts/ci-local.sh --no-install # reuse node_modules
```
:::

## Repository layout

| Path | What lives there |
| --- | --- |
| `contracts/stream_vault/src/lib.rs` | Contract, types, errors, events, unit tests |
| `contracts/stream_vault/tests/` | Black-box interface tests |
| `frontend/lib/` | SDK wrappers and transaction pipeline |
| `frontend/app/` | Reference UI |
| `docs-site/` | This VitePress site |
| `deployments/` | Deployment records per network |
| `scripts/ci-local.sh` | Local CI runner |

## Change guidelines

### Contract

- Keep the public surface small. New entry points need a strong justification.
- Never add an admin path that can move user funds, pause streams, or upgrade in place without an explicit
  design discussion and a security review.
- Preserve the checks-effects-interactions ordering: state before token transfers.
- Validate before transferring. Reject invalid schedules with the existing `VaultError` variants unless a new
  variant is truly necessary (numeric codes are part of the API).
- Extend TTL on new storage paths.
- Add tests for every branch you add. See [Testing](/testing).
- Run `cargo fmt`, `cargo clippy --all-targets -- -D warnings`, and `cargo test --locked`.

### Frontend

- Keep `lib/` framework-agnostic; UI code belongs in `app/`.
- Simulate before signing. Do not hand-roll footprints.
- Use `bigint` for stroops. Never pass amounts through `Number`.
- Surface contract error codes with friendly messages.
- Run `npm run lint`, `npx tsc --noEmit`, and `npm run build`.

### Docs

- Write for an integrator who has not read the source.
- Document behavior as implemented, including limitations. If code and docs disagree, fix both in the same
  PR.
- Use real commands and real values from `deployments/`; do not invent hashes.
- When adding a page, add it to the sidebar in `docs-site/.vitepress/config.mts` and check for dead links.
- Build locally: `cd docs-site && npm run docs:build`.

## Tests and CI

| Before you push | Command |
| --- | --- |
| Contract formatting | `cargo fmt --check` |
| Contract lints | `cargo clippy --all-targets -- -D warnings` |
| Contract tests | `cargo test --locked` |
| WASM build | `stellar contract build` |
| Frontend | `npm run lint && npx tsc --noEmit && npm run build` |
| Security scan | `semgrep scan --config .semgrep.yml` |
| Docs | `npm run docs:build` |

`./scripts/ci-local.sh` runs all of them and stops at the first failure. CI runs the same checks on pushes
and pull requests to `main`.

## Commit and PR workflow

1. Fork the repository.
2. Create a branch: `git checkout -b feat/stream-listing`.
3. Make focused changes with tests.
4. Run `./scripts/ci-local.sh`.
5. Commit with a clear, imperative message (`Add withdraw simulation helper`).
6. Open a PR against `main` with:
   - what changed and why,
   - the contract id/network if behavior was verified on-chain,
   - test output or a link to the run,
   - screenshots for UI changes,
   - docs updated.

### PR checklist

- [ ] Tests added or updated for behavior changes
- [ ] `./scripts/ci-local.sh` passes
- [ ] Error codes and events unchanged, or the change is documented
- [ ] Deployment record updated if a new contract was deployed
- [ ] Docs and README updated
- [ ] No secrets, `.env.local`, keys, or generated artifacts committed

## Adding a contract method

If a change really requires a new entry point:

1. Add the method to `#[contractimpl]` with explicit auth and validation.
2. Add a `#[contracttype]` parameter/return type if needed.
3. Reuse or add a `VaultError` variant; never renumber existing codes.
4. Emit a typed event if state changes.
5. Extend TTL for any new storage key.
6. Add unit and interface tests, including failure paths.
7. Update [Contract API](/api), [Events](/events), and [Architecture](/architecture).
8. Consider the migration implications — existing contracts cannot be upgraded.

## Adding a docs page

```bash
# create docs-site/my-page.md
# add to themeConfig.sidebar in docs-site/.vitepress/config.mts
cd docs-site && npm run docs:build
```

VitePress fails the build on broken internal links. Prefer relative links (`/api`) over absolute URLs so the
site continues to work under the `/Stream-Vault/` base path.

## Reporting issues

Open a GitHub issue with:

- what you expected and what happened,
- the exact command or UI action,
- network and contract id,
- transaction hash or simulation error,
- tool versions (`rustc`, `stellar`, `node`),
- logs with secrets removed.

For security vulnerabilities, do **not** open a public issue. Follow
[SECURITY.md](https://github.com/cask-protocol/Stream-Vault/blob/main/SECURITY.md).

## Good first contributions

- Add a test for a boundary case (cliff edge, zero-leg cancel, auth failure).
- Add a stream list page to the reference frontend.
- Improve error messages for contract codes in the UI.
- Add a deployment record for a new network.
- Fix inaccurate or stale documentation — especially this site.

## Maintainer release checklist

1. `./scripts/ci-local.sh` is green.
2. Version and changelog updated (`CHANGELOG.md`).
3. WASM built with the pinned toolchain; hash recorded.
4. Deployment record committed.
5. Docs built and deployed.
6. Testnet smoke test completed.
7. Frontend environment updated and rebuilt.
