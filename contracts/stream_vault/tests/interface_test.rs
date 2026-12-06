//! Black-box interface tests for StreamVault: drive the deployed contract API
//! (create / withdraw / cancel / views) through the generated client with a
//! real Stellar Asset Contract token.

use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{Address, Env};
use stream_vault::StreamVaultClient;

#[test]
fn test_cancel_settles_both_legs() {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let sender = Address::generate(&env);
    let recipient = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_id = env.register_stellar_asset_contract_v2(token_admin);
    let token = token_id.address();
    StellarAssetClient::new(&env, &token).mint(&sender, &100_000);

    let vault_id = env.register(stream_vault::StreamVault, ());
    let vault = StreamVaultClient::new(&env, &vault_id);
    vault.initialize(&admin);

    let now = env.ledger().timestamp();
    let start = now + 10;
    let end = start + 100;
    let sid = vault.create_stream(
        &sender,
        &recipient,
        &token,
        &10_000i128,
        &start,
        &start,
        &end,
        &true,
    );
    assert_eq!(sid, 0);
    assert_eq!(vault.stream_count(), 1);

    // Jump to 30% vested, withdraw, then cancel: both legs must settle.
    let mut li = env.ledger().get();
    li.timestamp = start + 30;
    env.ledger().set(li);
    assert_eq!(vault.vested(&sid), 3_000);
    assert_eq!(vault.withdraw(&sid), 3_000);

    let res = vault.cancel(&sid);
    assert_eq!(res.recipient_payout, 0);
    assert_eq!(res.sender_refund, 7_000);
    assert_eq!(vault.withdrawable(&sid), 0);

    let balances = TokenClient::new(&env, &token);
    assert_eq!(balances.balance(&recipient), 3_000);
    assert_eq!(balances.balance(&sender), 97_000);

    // Second cancel must fail.
    assert!(vault.try_cancel(&sid).is_err());
}

#[test]
fn test_list_streams_pagination() {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let sender = Address::generate(&env);
    let recipient = Address::generate(&env);

    let token_admin = Address::generate(&env);
    let token_id = env.register_stellar_asset_contract_v2(token_admin);
    let token = token_id.address();
    StellarAssetClient::new(&env, &token).mint(&sender, &100_000);

    let vault_id = env.register(stream_vault::StreamVault, ());
    let vault = StreamVaultClient::new(&env, &vault_id);
    vault.initialize(&admin);

    let now = env.ledger().timestamp();
    for i in 0..3u64 {
        let sid = vault.create_stream(
            &sender,
            &recipient,
            &token,
            &1_000i128,
            &(now + 10),
            &(now + 10),
            &(now + 100),
            &true,
        );
        assert_eq!(sid, i);
    }
    assert_eq!(vault.stream_count(), 3);

    let all = vault.list_streams(&0u64, &10u64);
    assert_eq!(all.len(), 3);
    let page = vault.list_streams(&1u64, &1u64);
    assert_eq!(page.len(), 1);
    assert_eq!(page.get(0), Some(1u64));
    let empty = vault.list_streams(&9u64, &10u64);
    assert_eq!(empty.len(), 0);
}
