# Contributing

Quick pointers — the full guide lives in
[`CONTRIBUTING.md`](https://github.com/ENuel20/Stream-Vault/blob/main/CONTRIBUTING.md).

## Setup

See [Getting started](/getting-started) for prerequisites, contract tests,
and the frontend dev server.

## Before every PR

```bash
cd contracts/stream_vault
cargo test
cargo clippy --all-targets -- -D warnings
cargo fmt --check

cd ../../frontend
npm run lint
npx tsc --noEmit
npm run build
```

## Rules of the road

- Rust: `cargo fmt` plus zero-warning `clippy`; no `unsafe` without written
  justification.
- TypeScript: typed code (avoid `any`); `npm run lint` clean.
- New contract logic needs tests (unit tests in `src/lib.rs`, interface
  tests in `tests/`).
- Keep the docs in sync: when behavior changes, update this site, the
  README, `ARCHITECTURE.md`, and the API reference together.
