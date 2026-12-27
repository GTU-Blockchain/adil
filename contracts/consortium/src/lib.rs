#![no_std]

//! Consortium: organizations pay a household's coupons together, split by share, in one transaction.
//! Design and the order of the `redeem` checks: docs/TECHNICAL.md.

use soroban_sdk::{
    Address, Bytes, Env, Map, U256, Vec, contract, contracterror, contractevent, contractimpl,
    contracttype, crypto::bn254::Bn254Fr, token,
};
use verifier::{Proof, VerificationKey};

/// Public signal order fixed by circuits/src/coupon.circom.
const ROOT: u32 = 0;
const CATEGORY: u32 = 1;
const PERIOD: u32 = 2;
const CONSORTIUM_ID: u32 = 3;
const MERCHANT_ID: u32 = 4;
const COUNT: u32 = 5;
const NULLIFIERS: u32 = 6;
pub const MAX_COUPONS: u32 = 5;
const PUBLIC_INPUTS: u32 = NULLIFIERS + MAX_COUPONS;
const BPS: u32 = 10_000;
/// BN254 scalar field modulus r, big-endian.
const FR_MODULUS: [u8; 32] = [
    0x30, 0x64, 0x4e, 0x72, 0xe1, 0x31, 0xa0, 0x29, 0xb8, 0x50, 0x45, 0xb6, 0x81, 0x81, 0x58, 0x5d,
    0x28, 0x33, 0xe8, 0x48, 0x79, 0xb9, 0x70, 0x91, 0x43, 0xe1, 0xf5, 0x93, 0xf0, 0x00, 0x00, 0x01,
];

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    BadConfig = 1,
    BadInputs = 2,
    UnknownRoot = 3,
    WrongCategory = 4,
    WrongConsortium = 5,
    WrongPeriod = 6,
    UnknownMerchant = 7,
    BadCount = 8,
    BadNullifiers = 9,
    NullifierUsed = 10,
    InvalidProof = 11,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Org {
    pub address: Address,
    pub share_bps: u32,
}

/// Fixed at deploy. There is no update function: changing the rules means a new consortium
/// that every organization approves (gives an allowance to).
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub registrar: Address,
    pub token: Address,
    pub orgs: Vec<Org>,
    pub merchants: Map<u32, Address>,
    /// In token units (USDC has 7 decimals on Stellar: 10 USDC = 100_000_000).
    pub coupon_value: i128,
    pub category: u32,
    pub consortium_id: u32,
    /// period = (ledger timestamp - period_origin) / period_secs. A week in production.
    pub period_origin: u64,
    pub period_secs: u64,
}

#[contracttype]
enum DataKey {
    Config,
    Vk,
    Root,
    Nullifier(U256),
}

#[contractevent]
pub struct RootSet {
    pub root: U256,
}

#[contractevent]
pub struct Redeemed {
    #[topic]
    pub merchant_id: u32,
    pub count: u32,
    pub amount: i128,
}

#[contract]
pub struct Consortium;

#[contractimpl]
impl Consortium {
    pub fn __constructor(env: Env, config: Config, vk: VerificationKey) -> Result<(), Error> {
        let total: u32 = config.orgs.iter().map(|o| o.share_bps).sum();
        if config.orgs.is_empty()
            || total != BPS
            || config.coupon_value <= 0
            || config.period_secs == 0
            || vk.ic.len() != PUBLIC_INPUTS + 1
        {
            return Err(Error::BadConfig);
        }
        env.storage().instance().set(&DataKey::Config, &config);
        env.storage().instance().set(&DataKey::Vk, &vk);
        Ok(())
    }

    /// The registration center publishes the list root. Only the latest root is valid,
    /// so a revoked registration stops working as soon as a new root is set.
    pub fn set_root(env: Env, root: U256) {
        config(&env).registrar.require_auth();
        env.storage().instance().set(&DataKey::Root, &root);
        let max_ttl = env.storage().max_ttl();
        env.storage().instance().extend_ttl(max_ttl, max_ttl);
        RootSet { root }.publish(&env);
    }

    pub fn root(env: Env) -> Option<U256> {
        env.storage().instance().get(&DataKey::Root)
    }

    pub fn config(env: Env) -> Config {
        config(&env)
    }

    pub fn current_period(env: Env) -> u64 {
        current_period(&env, &config(&env))
    }

    pub fn is_spent(env: Env, nullifier: U256) -> bool {
        env.storage().persistent().has(&DataKey::Nullifier(nullifier))
    }

    /// Anyone may submit (the relayer pays the fee); the proof is the authorization.
    /// `public_inputs` is snarkjs `publicSignals` as-is. Returns the amount paid.
    pub fn redeem(env: Env, proof: Proof, public_inputs: Vec<U256>) -> Result<i128, Error> {
        if public_inputs.len() != PUBLIC_INPUTS {
            return Err(Error::BadInputs);
        }
        // Every input must be canonical (< r). Bn254Fr::from_u256 reduces mod r, so n and n + r would
        // verify with the same proof while being different nullifier keys: a double spend.
        let modulus = U256::from_be_bytes(&env, &Bytes::from_array(&env, &FR_MODULUS));
        if public_inputs.iter().any(|v| v >= modulus) {
            return Err(Error::BadInputs);
        }
        let cfg = config(&env);
        let input = |i: u32| public_inputs.get_unchecked(i);
        let small = |i: u32| input(i).to_u128().ok_or(Error::BadInputs);

        // 1. root
        let root: Option<U256> = env.storage().instance().get(&DataKey::Root);
        if root != Some(input(ROOT)) {
            return Err(Error::UnknownRoot);
        }
        // 2. category and consortium are ours
        if small(CATEGORY)? != cfg.category as u128 {
            return Err(Error::WrongCategory);
        }
        if small(CONSORTIUM_ID)? != cfg.consortium_id as u128 {
            return Err(Error::WrongConsortium);
        }
        // 3. period from the ledger, never from the caller
        if small(PERIOD)? != current_period(&env, &cfg) as u128 {
            return Err(Error::WrongPeriod);
        }
        // 4. market address from our table
        let merchant_id = u32::try_from(small(MERCHANT_ID)?).map_err(|_| Error::UnknownMerchant)?;
        let merchant = cfg.merchants.get(merchant_id).ok_or(Error::UnknownMerchant)?;
        // 5. count, and nullifier shape: first `count` non-zero and distinct, the rest zero
        let count = u32::try_from(small(COUNT)?).map_err(|_| Error::BadCount)?;
        if count == 0 || count > MAX_COUPONS {
            return Err(Error::BadCount);
        }
        let zero = U256::from_u32(&env, 0);
        let mut used = Vec::new(&env);
        for i in 0..MAX_COUPONS {
            let n = input(NULLIFIERS + i);
            if i < count {
                if n == zero || used.contains(&n) {
                    return Err(Error::BadNullifiers);
                }
                used.push_back(n);
            } else if n != zero {
                return Err(Error::BadNullifiers);
            }
        }
        // 6. not spent before
        for n in used.iter() {
            if env.storage().persistent().has(&DataKey::Nullifier(n)) {
                return Err(Error::NullifierUsed);
            }
        }
        // 7. proof
        let vk: VerificationKey = env.storage().instance().get(&DataKey::Vk).unwrap();
        let mut signals = Vec::new(&env);
        for s in public_inputs.iter() {
            signals.push_back(Bn254Fr::from_u256(s));
        }
        if !verifier::verify(&env, &vk, &proof, signals).map_err(|_| Error::InvalidProof)? {
            return Err(Error::InvalidProof);
        }
        // 8. mark spent in persistent storage: a temporary entry would expire and the coupon could be reused
        let max_ttl = env.storage().max_ttl();
        for n in used.iter() {
            let key = DataKey::Nullifier(n);
            env.storage().persistent().set(&key, &true);
            env.storage().persistent().extend_ttl(&key, max_ttl, max_ttl);
        }
        env.storage().instance().extend_ttl(max_ttl, max_ttl);
        // 9. amount computed here
        let amount = cfg.coupon_value * count as i128;
        // 10. one transfer_from per organization; any failure reverts the whole tx
        let token = token::TokenClient::new(&env, &cfg.token);
        let me = env.current_contract_address();
        let mut paid = 0i128;
        let last = cfg.orgs.len() - 1;
        for (i, org) in cfg.orgs.iter().enumerate() {
            // The last organization takes the rounding remainder, so the market always gets `amount`.
            let share = if i as u32 == last {
                amount - paid
            } else {
                amount * org.share_bps as i128 / BPS as i128
            };
            token.transfer_from(&me, &org.address, &merchant, &share);
            paid += share;
        }

        Redeemed { merchant_id, count, amount }.publish(&env);
        Ok(amount)
    }
}

fn config(env: &Env) -> Config {
    env.storage().instance().get(&DataKey::Config).unwrap()
}

fn current_period(env: &Env, cfg: &Config) -> u64 {
    env.ledger().timestamp().saturating_sub(cfg.period_origin) / cfg.period_secs
}
