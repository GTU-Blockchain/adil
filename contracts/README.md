# contracts

Soroban workspace (Rust, soroban-sdk 30). Design: [`../docs/TECHNICAL.md`](../docs/TECHNICAL.md#contracts-contracts-rust-soroban).

- `verifier/`: Groth16 verifier on BN254, from [soroban-examples `bn254_verifier`](https://github.com/stellar/soroban-examples/tree/main/groth16_verifier), with the `vk_x` loop replaced by one `g1_msm` (Yardstick)
- `consortium/`: root, market table, `redeem` (all ten checks), split `transfer_from`. Uses `verifier` as a library

End to end on testnet (creates identities in `~/.config/stellar`, never in the repo): `./scripts/e2e-testnet.sh`

```bash
cargo test                 # includes the real Evenhand proof: verifier/tests/evenhand.rs
stellar contract build
```

## snarkjs → contract

No conversion beyond byte layout: G1 = `x‖y`, G2 = `x.c1‖x.c0‖y.c1‖y.c0` (snarkjs JSON gives `[c0, c1]`), each 32-byte big-endian; public inputs as decimal `u256`. `scripts/to-cli-args.mjs` does it for `stellar contract invoke`; the relayer needs the same mapping.

Regenerate the circom fixture: `cd verifier/tests/data/circom/auxiliary && ./generate.sh`

## Testnet

| What | Value |
| --- | --- |
| Verifier (standalone, format check) | `CBDQJFHVXVOQBXZ3N2BYFSRYK2WWIJRVF3L4QP7L2EFBSQR4I6K2JUKJ` |
| `a*b=c` format check verified (`true`) | [8b4261af…](https://stellar.expert/explorer/testnet/tx/8b4261afb03e352e85761a9931397354764ebd13f46593fd77b65558d15a8342) |
| Real Evenhand proof (Ayşe, 3 coupons) verified (`true`) | [03345826…](https://stellar.expert/explorer/testnet/tx/033458264d7f55421c5a84a91007942c0d0f912cdad1d75fb3a09d43589efc1a) |
| Consortium (fixed, e2e, TUSDC test token) | `CD5WBUU7Y5LXWY62ISZMMLZ7J2KHWXNOUHXLPEBK3LQFODHWX6WEXX5D` |
| 3 coupons: 18 + 12 → market, one tx | [4f9c93ff…](https://stellar.expert/explorer/testnet/tx/4f9c93ff7e6e713811501c8663998b056c38c68ebe8e99265ca5d21ed0fdd906) |
| Same proof again | rejected, `NullifierUsed (#10)` |
| Nullifiers + r (aliasing attack) | rejected, `BadInputs (#2)` |
| Via relayer, two requests at once | [one paid](https://stellar.expert/explorer/testnet/tx/6b26f53fbddb07e5448f2c0704abeaf87a658b87e4cb639d7683be866836bafc), the other `NULLIFIER_USED` |

Consortiums deployed before the review fix (`CBK2ZKSO…`, `CCQBTUIF…`) accept aliased nullifiers (double spend). Don't use them.
