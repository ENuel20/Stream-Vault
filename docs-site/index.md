---
layout: home

hero:
  name: Stream Vault
  text: Real-time payment streams on Soroban
  tagline: Lock any Stellar token into a stream. Recipients withdraw vested funds linearly over time, gated by an optional cliff.
  actions:
    - theme: brand
      text: Get started
      link: /getting-started
    - theme: alt
      text: Contract API
      link: /api
    - theme: alt
      text: View on GitHub
      link: https://github.com/ENuel20/Stream-Vault

features:
  - title: Linear vesting with cliff
    details: Funds unlock proportionally between start and end, with an optional cliff before anything vests.
  - title: Any Stellar token
    details: Works with any Stellar Asset Contract token — XLM, USDC, and custom assets.
  - title: Cancellable or locked
    details: Cancellable streams refund unvested funds to the sender; locked streams guarantee the full schedule.
  - title: Typed on-chain events
    details: init, created, withdraw, and cancel events for indexers and activity feeds.
---

## Live on testnet

Contract `CAU35I3HNB5LB5HFQVJ5LHNWHQJBOHQMZC3HRJGVDNLFM6MDEK5GEKGK` — see
[Deployment](/deployment) for the full record.
