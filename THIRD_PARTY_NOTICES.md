# Third-Party Notices

This project depends on third-party open-source packages. The complete,
pinned dependency trees live in:

- `contracts/stream_vault/Cargo.lock` (Rust / Soroban contract)
- `frontend/package-lock.json` (Next.js frontend)

## Direct dependencies

Contract (`contracts/stream_vault/Cargo.toml`):

- `soroban-sdk` 30.0.0 (Apache-2.0) — Soroban smart-contract SDK, including
  `testutils` for tests.

Frontend (`frontend/package.json`):

- `next` 14.2.35 (MIT)
- `react`, `react-dom` 18.3.1 (MIT)
- `@stellar/stellar-sdk` 17.x (Apache-2.0)
- `@stellar/freighter-api` 6.x (Apache-2.0)
- `typescript` 5.5.x (Apache-2.0, dev)
- `@types/node`, `@types/react` (MIT, dev)
- `eslint`, `eslint-config-next` (MIT, dev)

Refer to each package's upstream repository for its full license text.
To regenerate the full transitive list:

```bash
cd contracts/stream_vault && cargo tree
cd ../../frontend && npm ls
```
