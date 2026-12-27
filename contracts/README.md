# contracts

Soroban workspace (Rust, soroban-sdk 30). Design: [`../docs/TECHNICAL.md`](../docs/TECHNICAL.md#contracts-contracts-rust-soroban).

- `verifier/`: Groth16 verifier on BN254, from [soroban-examples `bn254_verifier`](https://github.com/stellar/soroban-examples/tree/main/groth16_verifier), with the `vk_x` loop replaced by one `g1_msm` (Yardstick)
- `consortium/`: root, market table, `redeem` (all ten checks), split `transfer_from`. Uses `verifier` as a library

End to end on testnet (creates identities in `~/.config/stellar`, never in the repo): `./scripts/e2e-testnet.sh`

```bash
cargo test                 # includes the real Adil proof: verifier/tests/adil.rs
stellar contract build
```

## snarkjs → contract

No conversion beyond byte layout: G1 = `x‖y`, G2 = `x.c1‖x.c0‖y.c1‖y.c0` (snarkjs JSON gives `[c0, c1]`), each 32-byte big-endian; public inputs as decimal `u256`. `scripts/to-cli-args.mjs` does it for `stellar contract invoke`; the relayer needs the same mapping.

Regenerate the circom fixture: `cd verifier/tests/data/circom/auxiliary && ./generate.sh`

## Testnet

| What | Value |
| --- | --- |
| Verifier (format check deploy) | `CBDQJFHVXVOQBXZ3N2BYFSRYK2WWIJRVF3L4QP7L2EFBSQR4I6K2JUKJ` |
| `a*b=c` format check verified (`true`) | [8b4261af…](https://stellar.expert/explorer/testnet/tx/8b4261afb03e352e85761a9931397354764ebd13f46593fd77b65558d15a8342) |
| Real Adil proof (Ayşe, 3 coupons) verified (`true`) | [03345826…](https://stellar.expert/explorer/testnet/tx/033458264d7f55421c5a84a91007942c0d0f912cdad1d75fb3a09d43589efc1a) |
| Consortium (e2e, TUSDC test token) | `CBK2ZKSOTHLD3H76XNZRTSUFJZ55IJF6EYER4SW5NP4U73E3EOTFJXEC` |
| 3 coupons: 18 + 12 → market, one tx | [e6df037d…](https://stellar.expert/explorer/testnet/tx/e6df037d2573cc74ed298068d02a3686e33804b281c278678ca8e7bb5f84c4cb) |
| Same proof again | rejected, `NullifierUsed (#10)` |
