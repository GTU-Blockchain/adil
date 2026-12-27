// Proves a demo spend (Ayşe, 3 of 4 coupons) with build/ artifacts and writes the contract test fixture.
// Usage: node scripts/fixture.mjs [outDir]   (default: ../contracts/verifier/tests/data/evenhand)
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import * as snarkjs from 'snarkjs'
import { buildTree, commitmentHash, couponInput, leafHash } from '../js/evenhand.mjs'

const out = process.argv[2] ?? '../contracts/verifier/tests/data/evenhand'
const leaves = []
for (let i = 0; i < 30; i++) leaves.push(await leafHash(await commitmentHash(1000n + BigInt(i)), 3, 90))
leaves[7] = await leafHash(await commitmentHash(123456789n), 4, 100)
const tree = await buildTree(leaves)
const input = await couponInput({
  secret: 123456789n, N: 4, activeFrom: 100, tree, index: 7,
  category: 1, period: 101, consortiumId: 42, merchantId: 7, ks: [0, 1, 2],
})

const t0 = performance.now()
const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, 'build/main_js/main.wasm', 'build/main.zkey')
console.log(`proved in ${Math.round(performance.now() - t0)} ms (node, this machine)`)

mkdirSync(out, { recursive: true })
writeFileSync(`${out}/proof.json`, JSON.stringify(proof, null, 1))
writeFileSync(`${out}/public.json`, JSON.stringify(publicSignals, null, 1))
copyFileSync('build/verification_key.json', `${out}/verification_key.json`)
console.log(`wrote ${out}`)
process.exit(0)
