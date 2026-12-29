// Adapted from stellar/soroban-examples (groth16_verifier/contracts/bn254_verifier), Apache 2.0, see ../LICENSE.
// Changed by GTU Blockchain: soroban-sdk 30, one g1_msm instead of the vk_x loop.
#![no_std]

use soroban_sdk::{
    Env, Vec, contracterror, contracttype,
    crypto::bn254::{Bn254Fr, Bn254G1Affine, Bn254G2Affine},
};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Groth16Error {
    MalformedVerifyingKey = 0,
}

#[derive(Clone)]
#[contracttype]
pub struct VerificationKey {
    pub alpha: Bn254G1Affine,
    pub beta: Bn254G2Affine,
    pub gamma: Bn254G2Affine,
    pub delta: Bn254G2Affine,
    pub ic: Vec<Bn254G1Affine>,
}

#[derive(Clone)]
#[contracttype]
pub struct Proof {
    pub a: Bn254G1Affine,
    pub b: Bn254G2Affine,
    pub c: Bn254G1Affine,
}

/// Groth16 check on BN254. Used by the Consortium contract as a library and by the standalone contract below.
pub fn verify(
    env: &Env,
    verification_key: &VerificationKey,
    proof: &Proof,
    public_inputs: Vec<Bn254Fr>,
) -> Result<bool, Groth16Error> {
    if public_inputs.len() + 1 != verification_key.ic.len() {
        return Err(Groth16Error::MalformedVerifyingKey);
    }

    let bn = env.crypto().bn254();
    // Yardstick (P26): one g1_msm instead of a g1_mul + g1_add per public input.
    let ic_0 = verification_key.ic.get(0).unwrap();
    let vk_x = if public_inputs.is_empty() {
        ic_0
    } else {
        bn.g1_add(&ic_0, &bn.g1_msm(verification_key.ic.slice(1..), public_inputs))
    };

    let neg_a = -proof.a.clone();
    let lhs = soroban_sdk::vec![env, neg_a, verification_key.alpha.clone(), vk_x, proof.c.clone()];
    let rhs = soroban_sdk::vec![
        env,
        proof.b.clone(),
        verification_key.beta.clone(),
        verification_key.gamma.clone(),
        verification_key.delta.clone()
    ];

    Ok(bn.pairing_check(lhs, rhs))
}

// Off for library users (default-features = false), so the Consortium wasm doesn't export verify_proof.
#[cfg(feature = "contract")]
#[soroban_sdk::contract]
pub struct Groth16Verifier;

#[cfg(feature = "contract")]
#[soroban_sdk::contractimpl]
impl Groth16Verifier {
    pub fn verify_proof(
        env: Env,
        verification_key: VerificationKey,
        proof: Proof,
        public_inputs: Vec<Bn254Fr>,
    ) -> Result<bool, Groth16Error> {
        verify(&env, &verification_key, &proof, public_inputs)
    }
}
