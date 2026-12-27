// snarkjs JSON -> `stellar contract invoke` args for verify_proof.
// Usage: node to-cli-args.mjs verification_key.json proof.json public.json
// Layout matches tests/common/mod.rs: G1 = x||y, G2 = x.c1||x.c0||y.c1||y.c0, 32-byte big-endian each.
import { readFileSync } from 'node:fs'

const [vkPath, proofPath, publicPath] = process.argv.slice(2)
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const fq = (n) => BigInt(n).toString(16).padStart(64, '0')
const g1 = ([x, y]) => fq(x) + fq(y)
const g2 = ([[x0, x1], [y0, y1]]) => fq(x1) + fq(x0) + fq(y1) + fq(y0)

const vk = read(vkPath)
const proof = read(proofPath)
const pub = read(publicPath)

const args = {
  verification_key: {
    alpha: g1(vk.vk_alpha_1),
    beta: g2(vk.vk_beta_2),
    gamma: g2(vk.vk_gamma_2),
    delta: g2(vk.vk_delta_2),
    ic: vk.IC.map(g1),
  },
  proof: { a: g1(proof.pi_a), b: g2(proof.pi_b), c: g1(proof.pi_c) },
  public_inputs: pub,
}
for (const [k, v] of Object.entries(args)) process.stdout.write(`--${k}\n${JSON.stringify(v)}\n`)
