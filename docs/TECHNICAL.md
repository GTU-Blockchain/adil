# Evenhand: technical design

Source of truth for the design. If you decide an `[Open]` item, update this file in the same PR.

## Flow

1. **Agreement:** Two aid organizations agree on the coupon value (10 USDC), the split (60% / 40%) and the approved markets. Each gives the Consortium contract a capped SEP-41 `approve` allowance. The money stays in their own accounts.
2. **Registration:** The phone makes a random secret and gives the registration center (the "approver" in the README) only `commitment = Poseidon(secret)`. The center decides the weekly coupon count `N` and computes the leaf itself. Only the Merkle root of the leaves goes on chain.
3. **Spend:** The household scans the market's QR on their phone and confirms. One proof spends up to 5 coupons.
4. **Split payment:** A 30 USDC purchase pays 18 USDC from organization 1 and 12 USDC from organization 2 to the market in one transaction. If either transfer fails, neither happens.
5. **Limit:** Once the coupons run out, the phone can't make a valid proof. A coupon sent a second time is rejected by the contract.

## Circuit (`circuits/`: Circom, Groth16, BN254)

- **Private inputs:** `secret`, `N`, `activeFrom`, Merkle path, coupon indexes `k[0..4]`
- **Public inputs (11):** `root`, `category`, `period`, `consortiumId`, `merchantId`, `count`, `nullifier[0..4]`
- **Membership:** `leaf = Poseidon(Poseidon(secret), N, activeFrom)` is in the tree with root `root`. The inner hash is the commitment the phone hands over, so the center, not the household, fixes `N` (changed from `Poseidon(secret, N, activeFrom)` in the report, where the phone would have chosen `N`). `period >= activeFrom`, so re-registering doesn't create a second allowance for the same week.
- **Coupons:** every used `k` has `k < N` and `k[0] < k[1] < ...`. Range-check the values (bit bounds), otherwise the comparisons can be cheated.
- **Nullifier:** `nullifier = Poseidon(secret, category, period, k)`. Unused slots are `0`.
- **Binding:** `merchantId` and `consortiumId` go into a constraint, so a proof can't be replayed at another market.
- **Parameters (decided):** tree depth 10 (1024 households), up to 5 coupons per proof, `N` and `k` 8-bit, `period` and `activeFrom` 32-bit, `count` 3-bit. Empty tree leaves are `0`. 4,659 constraints with `--O2`; a proof takes ~0.4 s in Node on a laptop and 3.2 s in a phone browser (Android, measured 27 Dec).
- **Hashing outside the circuit:** only `circuits/js/evenhand.mjs`, so the registration script and the phone hash exactly like the circuit.
- **No `scope` / `actionHash`:** they would make the contract compute Poseidon. If its parameters didn't match circomlib, every proof would fail. Exposing the inputs directly removes that risk.

## Contracts (`contracts/`: Rust, Soroban)

### Verifier

- **Built.** Adapted from [`soroban-examples/groth16_verifier/contracts/bn254_verifier`](https://github.com/stellar/soroban-examples/tree/main/groth16_verifier), on soroban-sdk 30. X-Ray host functions (`g1_add`, `pairing_check`).
- snarkjs output needs only a byte layout, no format conversion: G2 is `x.c1‖x.c0‖y.c1‖y.c0` (snarkjs JSON gives `[c0, c1]`). Reference: `contracts/scripts/to-cli-args.mjs`.
- `vk_x` uses one `g1_msm` call (Yardstick, P26) instead of a `g1_mul` + `g1_add` loop.
- `verify()` does **not** check that public inputs are canonical (`Bn254Fr` reduces mod r). Callers that key storage on inputs must check `< r` themselves, as the Consortium does.

### Consortium (single main contract)

- **Built.** `contracts/consortium`. Calls the verifier as a library (`verifier::verify`), so it is one contract to deploy.
- Stores **one** valid root (decided): the registration center signs `set_root`; a new root invalidates the old one at once, which is how a revoked registration stops working. Phones refetch their path after a root change.
- Config is fixed in the constructor: registrar, token, organizations with shares (must total 100%), approved markets (`merchantId → address`), coupon value, category, consortium id, period origin and length. Constructor also stores the verification key.
- The split and coupon value can't change: there's no update function. New rules mean a new consortium, and it can pay only after every organization gives it an allowance.
- `redeem` does these checks itself, in this order (step 0 was added after review):
  0. Every public input is canonical (`< r`). Otherwise `n` and `n + r` would verify with one proof but be different nullifier keys: a double spend. Test: `nullifier_plus_field_modulus_cannot_double_spend`.
  1. `root` equals the current root.
  2. `category` and `consortiumId` equal the contract's own values.
  3. Computes `period` from the ledger timestamp and compares.
  4. Looks up `merchantId` in the approved market table and takes the market address from there.
  5. `1 <= count <= 5`. The first `count` nullifiers are non-zero and distinct; the rest are `0`.
  6. None of the nullifiers was used before.
  7. Verifies the proof.
  8. Marks the nullifiers in **persistent** storage.
  9. Computes the amount as `count × 10 USDC` itself.
  10. Calls `transfer_from` once per organization. If one fails, the whole tx reverts.
- **Nullifier storage is persistent.** In temporary storage an expired entry disappears and the coupon becomes spendable again. Required test: "a nullifier whose TTL was advanced is still rejected".
- **Allowance:** SEP-41 `approve` has an expiration ledger. For the demo pick one that won't expire. In production allowances must be renewed periodically.

## Relayer (`relayer/`: Node, TypeScript, Hono)

- **Built.** Submits the household's `redeem` tx from our own testnet account (`evenhand-relayer`) and pays the fee.
- Validates input before any network call, simulates first (free), submits one tx at a time (one account, one sequence number).
- The secret key lives only on the server (`relayer/.env`), never in the repo.
- API: [`relayer-api.md`](./relayer-api.md).

## Web (`web/`: React, Vite)

- Two screens: household phone (`/#phone`) and market (`/#market`).
- The household secret is generated randomly on the phone, not derived from a passkey. No backup: if the phone is lost, the household registers again; the center removes the old leaf (`register.mjs reregister <N> <new> <old>`) and the new registration is valid from the next week (`activeFrom`).
- Proofs are made in the browser with snarkjs: 3.2 s on an Android phone.
- **Panel (stage B, built):** `#panel` shows each organization's balance, remaining allowance and share paid, the household count, and every payment with market and split (`/orgs`, `/payments`). Never the household.
- **Passkey (stage B, built):** optional, offered after approval. When on, every payment needs a WebAuthn user-verification (fingerprint, face or screen lock) before the proof is made. Local gate only; the secret is not derived from it. Needs HTTPS, so the dev server uses a self-signed cert and proxies the relayer at `/api`.

## Scope order

| Stage | Work | Rule |
| --- | --- | --- |
| A. Minimum | Registration by script, split payment with coupons, reuse rejected, phone and market screens | Don't start B before A works |
| B. If time | 1) Passkey confirmation 2) Panel | In this order |
| C. Roadmap | 2/3 signatures for the list, registration screen, TRY off-ramp, card support, random audit, CCTP, TRY index, Bell W-addresses | README only |

## Fallbacks

- **Checkpoint, 27 Dec evening:** a proof verified on testnet. If not, lower tree depth and coupon count (5 → 3) first.
- **Format conversion stuck:** first make the verifier pass with the example's gnark fixture, then map snarkjs output to it.
- **BLS12-381 is the last resort:** circomlib's Poseidon constants are for BN254, so switching is extra work.
- **If we switch to Noir:** use the Nethermind UltraHonk verifier in ZK mode (`bb prove -t evm`). The default mode doesn't hide private inputs.
- **If the allowance flow breaks:** organizations deposit their share into the contract upfront.

## Cost of `redeem` (measured on testnet, 27 Dec)

| | 1 coupon | 3 coupons |
| --- | --- | --- |
| Tx | [7e9f8da4…](https://stellar.expert/explorer/testnet/tx/7e9f8da4baf2c6c95b21393d5c1d240c6cbdf6c5fe23dc1b0c2338b32c21e51b) | [f4adebd0…](https://stellar.expert/explorer/testnet/tx/f4adebd0bb3d7a6c028c710ec440e5dd754bd974cea444a91094686ae9124e6d) |
| CPU instructions | 32.2M | 32.4M |
| Fee charged | 0.036 XLM | 0.103 XLM |
| of which rent | 0.033 XLM | 0.100 XLM |

The proof check costs the same for any coupon count (one `g1_msm`, one pairing). Almost all of the fee is rent for keeping each nullifier in persistent storage at the maximum TTL, about 0.033 XLM per coupon that day. The rent price moves with the network: on 28 and 29 Dec we paid 0.047 to 0.054 XLM per coupon in total. The relayer pays it. Shorter nullifier TTL (a few weeks past the period) would cut this; we keep max TTL because an expired nullifier could be spent again.
