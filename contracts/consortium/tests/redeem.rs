// Real Evenhand proof (circuits/scripts/fixture.mjs): Ayşe spends 3 coupons, category 1, period 101,
// consortium 42, merchant 7. Shares 60/40, coupon 10 USDC.
#[path = "../../verifier/tests/common/mod.rs"]
mod common;

use consortium::{Config, Consortium, ConsortiumClient, Error, Org};
use soroban_sdk::{
    Address, Env, Map, U256, Vec, map,
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    vec,
};
use verifier::Proof;

const WEEK: u64 = 604_800;
const USDC: i128 = 10_000_000; // 7 decimals
const COUPON: i128 = 10 * USDC;
const MERCHANT_ID: u32 = 7;

struct Setup<'a> {
    env: Env,
    client: ConsortiumClient<'a>,
    usdc: TokenClient<'a>,
    org1: Address,
    org2: Address,
    merchant: Address,
    proof: Proof,
    inputs: Vec<U256>,
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().with_mut(|l| {
        l.timestamp = 101 * WEEK + 3_600;
        l.sequence_number = 1_000;
    });

    let fixture = common::load_fixture(&env, "evenhand");
    let inputs: Vec<U256> = {
        let mut v = Vec::new(&env);
        for s in fixture.public_signals.iter() {
            v.push_back(s.to_u256());
        }
        v
    };

    let sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
    let usdc = TokenClient::new(&env, &sac.address());
    let (org1, org2, merchant, other_merchant) = (
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
        Address::generate(&env),
    );
    StellarAssetClient::new(&env, &usdc.address).mint(&org1, &(1_000 * USDC));
    StellarAssetClient::new(&env, &usdc.address).mint(&org2, &(1_000 * USDC));

    let merchants: Map<u32, Address> = map![&env, (MERCHANT_ID, merchant.clone()), (8, other_merchant)];
    let config = Config {
        registrar: Address::generate(&env),
        token: usdc.address.clone(),
        orgs: vec![
            &env,
            Org { address: org1.clone(), share_bps: 6_000 },
            Org { address: org2.clone(), share_bps: 4_000 },
        ],
        merchants,
        coupon_value: COUPON,
        category: 1,
        consortium_id: 42,
        period_origin: 0,
        period_secs: WEEK,
    };
    let id = env.register(Consortium, (config, fixture.verification_key));
    let client = ConsortiumClient::new(&env, &id);
    client.set_root(&inputs.get(0).unwrap());

    // Capped allowances with an expiration ledger, as in the demo.
    let expires = env.ledger().sequence() + 2_000_000;
    usdc.approve(&org1, &id, &(500 * USDC), &expires);
    usdc.approve(&org2, &id, &(500 * USDC), &expires);

    Setup { env, client, usdc, org1, org2, merchant, proof: fixture.proof, inputs }
}

fn with_input(s: &Setup, index: u32, value: u32) -> Vec<U256> {
    let mut v = s.inputs.clone();
    v.set(index, U256::from_u32(&s.env, value));
    v
}

fn assert_no_money_moved(s: &Setup) {
    assert_eq!(s.usdc.balance(&s.merchant), 0);
    assert_eq!(s.usdc.balance(&s.org1), 1_000 * USDC);
    assert_eq!(s.usdc.balance(&s.org2), 1_000 * USDC);
}

#[test]
fn three_coupons_pay_18_and_12_in_one_tx() {
    let s = setup();
    assert_eq!(s.client.redeem(&s.proof, &s.inputs), 30 * USDC);
    assert_eq!(s.usdc.balance(&s.merchant), 30 * USDC);
    assert_eq!(s.usdc.balance(&s.org1), 1_000 * USDC - 18 * USDC);
    assert_eq!(s.usdc.balance(&s.org2), 1_000 * USDC - 12 * USDC);
    assert!(s.client.is_spent(&s.inputs.get(6).unwrap()));
}

#[test]
fn reused_coupon_is_rejected_and_no_money_moves() {
    let s = setup();
    s.client.redeem(&s.proof, &s.inputs);
    assert_eq!(s.client.try_redeem(&s.proof, &s.inputs), Err(Ok(Error::NullifierUsed)));
    assert_eq!(s.usdc.balance(&s.merchant), 30 * USDC);
}

#[test]
fn spent_coupon_with_advanced_ttl_is_still_rejected() {
    let s = setup();
    s.client.redeem(&s.proof, &s.inputs);
    // Far past any temporary-storage TTL; persistent entries were extended to max TTL.
    s.env.ledger().with_mut(|l| l.sequence_number += 1_000_000);
    assert_eq!(s.client.try_redeem(&s.proof, &s.inputs), Err(Ok(Error::NullifierUsed)));
}

#[test]
fn one_org_without_allowance_reverts_everything() {
    let s = setup();
    s.usdc.approve(&s.org2, &s.client.address, &0, &s.env.ledger().sequence());
    assert!(s.client.try_redeem(&s.proof, &s.inputs).is_err());
    assert_no_money_moved(&s);
    // Nothing was marked spent, so the household can pay once the allowance is back.
    assert!(!s.client.is_spent(&s.inputs.get(6).unwrap()));
}

#[test]
fn proof_for_one_market_fails_at_another() {
    let s = setup();
    let inputs = with_input(&s, 4, 8); // merchant 8 is approved, but the proof is for 7
    assert_eq!(s.client.try_redeem(&s.proof, &inputs), Err(Ok(Error::InvalidProof)));
    assert_no_money_moved(&s);
}

#[test]
fn unknown_merchant_is_rejected() {
    let s = setup();
    assert_eq!(s.client.try_redeem(&s.proof, &with_input(&s, 4, 99)), Err(Ok(Error::UnknownMerchant)));
}

#[test]
fn old_root_is_rejected_after_new_root() {
    let s = setup();
    s.client.set_root(&U256::from_u32(&s.env, 1));
    assert_eq!(s.client.try_redeem(&s.proof, &s.inputs), Err(Ok(Error::UnknownRoot)));
}

#[test]
fn proof_from_last_week_is_rejected() {
    let s = setup();
    s.env.ledger().with_mut(|l| l.timestamp += WEEK);
    assert_eq!(s.client.try_redeem(&s.proof, &s.inputs), Err(Ok(Error::WrongPeriod)));
}

#[test]
fn other_category_or_consortium_is_rejected() {
    let s = setup();
    assert_eq!(s.client.try_redeem(&s.proof, &with_input(&s, 1, 2)), Err(Ok(Error::WrongCategory)));
    assert_eq!(s.client.try_redeem(&s.proof, &with_input(&s, 3, 43)), Err(Ok(Error::WrongConsortium)));
}

#[test]
fn bad_count_and_nullifier_shapes_are_rejected() {
    let s = setup();
    assert_eq!(s.client.try_redeem(&s.proof, &with_input(&s, 5, 0)), Err(Ok(Error::BadCount)));
    assert_eq!(s.client.try_redeem(&s.proof, &with_input(&s, 5, 6)), Err(Ok(Error::BadCount)));
    // count 3 but a used slot is zero
    assert_eq!(s.client.try_redeem(&s.proof, &with_input(&s, 8, 0)), Err(Ok(Error::BadNullifiers)));
    // unused slot non-zero
    assert_eq!(s.client.try_redeem(&s.proof, &with_input(&s, 9, 5)), Err(Ok(Error::BadNullifiers)));
    // duplicate nullifier
    let mut dup = s.inputs.clone();
    dup.set(7, s.inputs.get(6).unwrap());
    assert_eq!(s.client.try_redeem(&s.proof, &dup), Err(Ok(Error::BadNullifiers)));
    // wrong length
    let mut short = s.inputs.clone();
    short.pop_back();
    assert_eq!(s.client.try_redeem(&s.proof, &short), Err(Ok(Error::BadInputs)));
}

#[test]
fn tampered_count_fails_the_proof() {
    let s = setup();
    // count 2 with the third nullifier zeroed passes the shape checks; the proof must catch it.
    let mut inputs = with_input(&s, 5, 2);
    inputs.set(8, U256::from_u32(&s.env, 0));
    assert_eq!(s.client.try_redeem(&s.proof, &inputs), Err(Ok(Error::InvalidProof)));
    assert_no_money_moved(&s);
}

#[test]
fn shares_must_add_up_to_100_percent() {
    let env = Env::default();
    let fixture = common::load_fixture(&env, "evenhand");
    let config = Config {
        registrar: Address::generate(&env),
        token: Address::generate(&env),
        orgs: vec![&env, Org { address: Address::generate(&env), share_bps: 9_000 }],
        merchants: Map::new(&env),
        coupon_value: COUPON,
        category: 1,
        consortium_id: 42,
        period_origin: 0,
        period_secs: WEEK,
    };
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        env.register(Consortium, (config, fixture.verification_key))
    }));
    assert!(result.is_err());
}

// BN254 scalar field modulus r. Bn254Fr::from_u256 reduces mod r, so n and n + r verify the same.
const R: &str = "21888242871839275222246405745257275088548364400416034343698204186575808495617";

#[test]
fn nullifier_plus_field_modulus_cannot_double_spend() {
    let s = setup();
    s.client.redeem(&s.proof, &s.inputs);

    let r = U256::from_be_bytes(&s.env, &soroban_sdk::Bytes::from_slice(&s.env, &common_r_bytes()));
    let mut aliased = s.inputs.clone();
    for i in 6..9 {
        aliased.set(i, aliased.get(i).unwrap().add(&r));
    }
    assert_eq!(s.client.try_redeem(&s.proof, &aliased), Err(Ok(Error::BadInputs)));
    assert_eq!(s.usdc.balance(&s.merchant), 30 * USDC);
}

#[test]
fn non_canonical_root_is_rejected() {
    let s = setup();
    let r = U256::from_be_bytes(&s.env, &soroban_sdk::Bytes::from_slice(&s.env, &common_r_bytes()));
    let mut aliased = s.inputs.clone();
    aliased.set(0, aliased.get(0).unwrap().add(&r));
    assert!(s.client.try_redeem(&s.proof, &aliased).is_err());
    assert_no_money_moved(&s);
}

fn common_r_bytes() -> [u8; 32] {
    use ark_ff::{BigInteger, PrimeField};
    use std::str::FromStr;
    let r = <ark_bn254::Fr as PrimeField>::BigInt::from_str(R).unwrap();
    r.to_bytes_be().try_into().unwrap()
}
