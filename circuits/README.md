# circuits

Coupon spending circuit (Circom 2.2, Groth16, BN254). Design: [`../docs/TECHNICAL.md`](../docs/TECHNICAL.md#circuit-circuits-circom-groth16-bn254).

- `src/coupon.circom`: `Coupon(DEPTH, MAX)` and Merkle inclusion
- `src/main.circom`: `Coupon(10, 5)`: 1024 households, up to 5 coupons per proof, 4,659 constraints (`--O2`)
- `js/evenhand.mjs`: **the only place outside the circuit that hashes.** Registration script and phone import it
- `test/`: valid spends and every rejection case (`npm test`)

```bash
npm install
npm test                    # needs circom on PATH
npm run build               # compile + demo trusted setup -> build/
node scripts/fixture.mjs    # prove a demo spend, write the contract test fixture
```

## Using `js/evenhand.mjs` (registration script, phone)

```js
import { commitmentHash, leafHash, buildTree, couponInput, DEPTH, MAX } from '../circuits/js/evenhand.mjs'

const commitment = await commitmentHash(secret)        // phone -> registration center; the secret stays on the phone
const leaf = await leafHash(commitment, N, activeFrom) // registration center, with the N it decides
const tree = await buildTree(leaves)                   // tree.root goes on chain; tree.path(i) goes to the phone
const input = await couponInput({ secret, N, activeFrom, tree, index, category, period, consortiumId, merchantId, ks: [0, 1, 2] })
const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, 'main.wasm', 'main.zkey')
```

- `secret`: random field element made on the phone (< BN254 scalar field). `N` ≤ 255, `period` / `activeFrom` < 2³².
- `ks`: coupon indexes to spend, sorted, unique, each `< N`. The phone tracks which it already used this period.
- Public signal order: `root, category, period, consortiumId, merchantId, count, nullifier[0..4]`.

## Artifacts

`npm run build` writes `build/main_js/main.wasm` and `build/main.zkey` (~4 MB): copy both to `web/public/`. `build/verification_key.json` goes to the contract. A new build is a new setup: old proofs stop verifying, so rebuild only on purpose and redeploy together.
