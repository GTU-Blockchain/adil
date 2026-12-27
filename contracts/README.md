# contracts

Soroban workspace (Rust, soroban-sdk 30). Design: [`../docs/TECHNICAL.md`](../docs/TECHNICAL.md#contracts-contracts-rust-soroban).

- `verifier/`: from [soroban-examples `groth16_verifier/contracts/bn254_verifier`](https://github.com/stellar/soroban-examples/tree/main/groth16_verifier)
- `consortium/`: roots, market table, `redeem`, split `transfer_from`

Not built yet. When you add `Cargo.toml` (workspace) here, CI runs `cargo test` in this folder from then on.
