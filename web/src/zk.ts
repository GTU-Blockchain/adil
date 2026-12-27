// Loaded on demand: snarkjs + circomlibjs are ~5 MB.
import * as snarkjs from 'snarkjs'
import { buildTree, commitmentHash, couponInput, leafHash } from '../../circuits/js/evenhand.mjs'
import { type DemoConfig, api, currentPeriod } from './api'
import type { Household } from './household'

export { commitmentHash }

export async function prove(h: Household, c: DemoConfig, merchantId: number, ks: number[]) {
  const { root, leaves } = await api.registry()
  const leaf = (await leafHash(BigInt(h.commitment), h.N!, h.activeFrom!)).toString()
  const index = leaves.indexOf(leaf)
  if (index < 0) throw new Error('This phone is not in the registration list yet.')
  const tree = await buildTree(leaves)
  if (tree.root.toString() !== root) throw new Error('Registration list changed while loading. Try again.')

  const input = await couponInput({
    secret: BigInt(h.secret),
    N: h.N!,
    activeFrom: h.activeFrom!,
    tree,
    index,
    category: c.category,
    period: currentPeriod(c),
    consortiumId: c.consortiumId,
    merchantId,
    ks,
  })
  const t0 = performance.now()
  const { proof, publicSignals } = await snarkjs.groth16.fullProve(input, '/zk/main.wasm', '/zk/main.zkey')
  return { proof, publicSignals, ms: Math.round(performance.now() - t0) }
}
