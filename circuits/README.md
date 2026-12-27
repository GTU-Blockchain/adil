# circuits

Circom circuit for coupon spending (Groth16, BN254). Design: [`../docs/TECHNICAL.md`](../docs/TECHNICAL.md#circuit-circuits-circom-groth16-bn254).

Not built yet. When you add `package.json` here, give it a `test` script: CI runs `npm ci && npm test` in this folder from then on.

Build output goes to `circuits/build/` (gitignored). Copy the `.wasm` and `.zkey` the phone needs into `web/public/` on purpose.
