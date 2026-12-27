mod common;

use common::{deploy, fr_from_str, load_fixture};
use soroban_sdk::{Env, Vec};

// Real Evenhand circuit proof (circuits/scripts/fixture.mjs): Ayşe spends 3 of 4 coupons. 11 public inputs.
#[test]
fn verifies_evenhand_coupon_proof() {
    let env = Env::default();
    let fixture = load_fixture(&env, "evenhand");
    assert_eq!(fixture.public_signals.len(), 11);
    let client = deploy(&env);

    assert!(client.verify_proof(&fixture.verification_key, &fixture.proof, &fixture.public_signals));
}

// Binding: the same proof at another market (public input 4 = merchantId) must fail.
#[test]
fn rejects_evenhand_proof_at_another_merchant() {
    let env = Env::default();
    let fixture = load_fixture(&env, "evenhand");
    let client = deploy(&env);

    let mut signals = Vec::new(&env);
    for (i, s) in fixture.public_signals.iter().enumerate() {
        signals.push_back(if i == 4 { fr_from_str(&env, "8") } else { s });
    }
    assert!(!client.verify_proof(&fixture.verification_key, &fixture.proof, &signals));
}
