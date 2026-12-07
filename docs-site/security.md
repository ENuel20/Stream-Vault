# Security model

::: danger Unaudited software
Stream Vault has not been independently audited. This page describes the intended guarantees and the
assumptions they depend on. It is not a substitute for a professional review before mainnet use.
:::

## Trust model

Stream Vault minimizes trusted parties, but it cannot eliminate them:

| Trusted | Why |
| --- | --- |
| Stellar consensus | Enforces ledger time, transaction ordering, and finality |
| Soroban host | Executes WASM, enforces `require_auth`, performs token calls |
| The token contract | Defines transfer semantics and may freeze or pause balances |
| The deployed WASM | Must match the reviewed source; verify the hash |

Not trusted:

- The admin (has no fund-moving function).
- Any backend, relayer, or frontend.
- The recipient or sender beyond their own authorization.

## Invariants

These are the properties the contract is designed to preserve. Each should be re-checked in any audit.

| # | Invariant | How it is enforced |
| --- | --- | --- |
| 1 | Only the sender can create or cancel their stream | `sender.require_auth()` in both calls |
| 2 | Only the recipient can withdraw | `recipient.require_auth()` in `withdraw` |
| 3 | `withdrawn ≤ vested ≤ deposit` | `owed = vested − withdrawn`; both updated monotonically |
| 4 | A stream cannot pay out more than its deposit | Vesting is clamped to `[0, deposit]`; cancellation splits exactly `deposit` |
| 5 | A cancelled stream cannot be withdrawn or cancelled again | `cancelled` flag checked at the top of both calls |
| 6 | A locked stream cannot be cancelled | `cancellable` checked before settlement |
| 7 | Cancellation settles both legs or neither | State + both transfers in one invocation |
| 8 | No division by zero | `end > start` required at creation |
| 9 | No id reuse | Monotonic counter, incremented once per create |
| 10 | A stream is fully funded before it exists | Deposit transfer precedes the state write |
| 11 | Reentrancy cannot double-spend | State is written before external token transfers |
| 12 | Initialization cannot be replayed | `Admin` presence check |

## Authorization

The contract uses `Address::require_auth`, which checks the transaction's authorization entries. Paying the
fee is irrelevant: the required address must authorize the invocation.

| Call | Required signer | Notes |
| --- | --- | --- |
| `initialize` | `admin` argument | One-time |
| `create_stream` | `sender` | The sender must also hold the tokens |
| `withdraw` | `recipient` | Recipient may be a contract with authorization logic |
| `cancel` | `sender` | Stream must be cancellable |
| Views | None | Read-only simulation |

There is no delegated withdrawal, operator role, or admin override.

## Threat model

### Malicious recipient

Can only call `withdraw` for their own stream, and only up to the vested amount. They cannot cancel, extend,
change the token, or redirect funds. Creating a stream to an address does not require that address's consent,
but the sender bears the cost and the recipient gains only what vests.

### Malicious sender

Can cancel a cancellable stream at any time. Settlement pays the recipient everything vested so far, so the
sender cannot confiscate accrued funds. For locked streams, the sender has no cancellation path at all. A
sender cannot withdraw on the recipient's behalf.

### Malicious third party

Can create streams to any recipient (paying for them), read all public state, and submit transactions. They
cannot move funds from existing streams, cancel someone else's stream, or replay an initialization. Creating
many streams costs them fees and storage rent; it does not block other users.

### Compromised admin key

After initialization, the admin key has no powers. It cannot pause, upgrade, withdraw, or change fees. A
compromised admin is a reputational and key-hygiene problem, not a fund-loss vector.

### Malicious token

The contract trusts the token's `transfer` semantics. A token that:

- charges a transfer fee (sender receives less than `amount`),
- rebases balances,
- reenters the vault during `transfer`, or
- freezes the contract's balance,

can break accounting or liveness. Use standard, well-understood SAC assets. The contract cannot detect or
compensate for non-standard token behavior.

### Reentrancy

`withdraw` and `cancel` update `withdrawn`/`cancelled` **before** calling the token. A reentrant call sees the
updated state and cannot withdraw the same funds twice. `create_stream` transfers before writing the stream,
but the transfer is from the sender to the vault and does not depend on stream state.

### Time manipulation

Vesting uses `env.ledger().timestamp()`, set by validator consensus. It is close to wall-clock time but not
exact. Do not build logic that depends on sub-second precision. A transaction that lands before its intended
`start` is rejected at creation; a transaction that lands early relative to a client clock may revert with
`InvalidTime`.

### Rounding

Vesting floors integer division. The recipient can lose less than one stroop of precision at each withdrawal,
but the remainder stays in `deposit` and becomes claimable as time advances. At or after `end`, the full
deposit is vested, so the final withdrawal settles exactly.

The helper uses checked arithmetic and defaults to `0` on overflow rather than reverting:

```rust
stream.deposit.checked_mul(elapsed)
    .and_then(|v| v.checked_div(duration))
    .unwrap_or(0)
    .clamp(0, stream.deposit)
```

An overflow would under-report vesting, never overpay. With `i128` and real Stellar token supplies, the
product is many orders of magnitude below the overflow bound.

### Storage exhaustion / griefing

There is no on-chain loop over all streams, so adding streams cannot make other calls more expensive.
`list_streams` is paginated and capped at 50. The counter is `u64`; exhaustion is not reachable in practice.
Each stream costs its creator storage rent and TTL maintenance.

### Archival (liveness)

A stream that is not touched for longer than its TTL can be archived. Reads and writes then fail until the
entry is restored. This is a liveness risk, not a loss of funds; restoration is permissionless and state is
preserved. See [Storage and TTL](/operations#storage-and-ttl).

## What can go wrong

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Bug in vesting or settlement | Incorrect payouts | Audit, property tests, invariant monitoring |
| Non-standard token | Broken accounting | Allowlist/curate tokens at the app layer |
| Archived entries | Temporary inability to withdraw | Restore, or proactively extend TTL |
| Lost recipient key | Funds remain claimable only by that address | Key management; no recovery mechanism |
| Lost sender key | Cannot cancel cancellable streams | Key management; use multisig for treasuries |
| Wrong contract id in frontend | Funds sent to an unintended contract | Verify id and hash out-of-band |
| RPC compromise | Incorrect reads / censored submissions | Use multiple providers; verify transactions on-chain |
| No audit | Unknown unknown | Independent review before mainnet |

## Frontend and integration risks

The contract is the trust anchor; the frontend is not. Keep these in mind:

- **Supply chain:** pin dependencies and review lockfile changes. `@stellar/stellar-sdk` and
  `@stellar/freighter-api` can change behavior across versions.
- **Phishing:** users should verify the contract id and domain. A malicious site can prompt a valid-looking
  signature for a different contract.
- **Environment mismatch:** `NEXT_PUBLIC_*` is inlined at build time. A stale build can point at an old
  contract or the wrong network.
- **RPC trust:** a malicious RPC can return stale or false simulation results. Confirm critical transactions
  on a block explorer or a second RPC.
- **XSS:** never render unvalidated on-chain strings as HTML. Addresses and symbols are attacker-controlled
  data.
- **Secret handling:** a browser bundle is public. Never put a sender or recipient secret in a
  `NEXT_PUBLIC_*` variable.

## Audit checklist

If you commission a review, point the auditor at:

1. `vested_amount_for` — cliff, boundary behavior, overflow, rounding, cancelled state.
2. `cancel` — both legs, zero-amount transfers, state ordering, double-cancel.
3. `withdraw` — auth, cancelled check, `owed <= 0`, state-before-transfer.
4. `create_stream` — validation order, `sender == recipient`, time checks, transfer-before-write.
5. `initialize` — replay protection, admin semantics.
6. Storage layout — instance vs persistent, TTL extension, counter monotonicity.
7. Events — payload accuracy, no sensitive data.
8. Token interactions — reentrancy, fee-on-transfer, frozen balances.
9. Upgrade/migration assumptions — no in-place upgrade.
10. Frontend transaction construction — simulation, assembly, network passphrase, error handling.

## Reporting a vulnerability

Do not open a public issue for a security bug. Follow the repository's
[security policy](https://github.com/cask-protocol/Stream-Vault/blob/main/SECURITY.md) and contact the maintainer
privately with reproduction steps and impact.

## Limitations by design

- No pause or emergency stop.
- No upgrade or migration entry point.
- No admin rescue of stuck tokens.
- No recipient approval or stream rejection.
- No partial withdrawal amount.
- No custom vesting curves, revocable cliffs, or top-ups.
- No on-chain enumeration of a recipient's streams (only global id paging).
- No fee switch or protocol revenue.

If your product needs any of these, build them in a wrapper contract or off-chain, and understand that the
underlying guarantees stop at the Stream Vault boundary.

Next: [Testing →](/testing)
