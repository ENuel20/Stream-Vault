# Security Policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | Yes       |

## Reporting a vulnerability

Please do **not** open a public issue for security vulnerabilities.

- Use GitHub's private vulnerability reporting
  (Security tab → Report a vulnerability), or
- Contact the maintainers directly via the repository owner's profile.

Include: affected component (`contracts/stream_vault` or `frontend`), steps to
reproduce, impact assessment, and the commit hash you tested.

## Scope notes

- The Soroban contract holds real user funds by design: custody, vesting, and
  auth invariants are documented in `ARCHITECTURE.md`.
- The frontend never handles secret keys; signing happens in the Freighter
  wallet. Testnet identities used for deployment hold valueless test XLM only.
- This project has not yet had a third-party security audit.
