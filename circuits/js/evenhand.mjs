// Shared by tests, the registration script and the phone: one place that hashes like the circuit.
import { buildPoseidon } from 'circomlibjs'

export const DEPTH = 10
export const MAX = 5

let poseidon
async function hasher() {
  // BN254 on purpose: Soroban X-Ray verifies BN254 and circomlib's Poseidon constants are BN254's.
  poseidon ??= await buildPoseidon('bn128')
  return (inputs) => poseidon.F.toObject(poseidon(inputs))
}

// Phone: the only value it gives the registration center. Reveals nothing about the secret.
export async function commitmentHash(secret) {
  return (await hasher())([secret])
}

// Registration center: it chooses N and activeFrom, so a household can't give itself more coupons.
export async function leafHash(commitment, N, activeFrom) {
  return (await hasher())([commitment, N, activeFrom])
}

export async function nullifierHash(secret, category, period, k) {
  return (await hasher())([secret, category, period, k])
}

// Fixed-depth Poseidon tree; empty slots are 0. Returns { root, path(index) }.
export async function buildTree(leaves, depth = DEPTH) {
  if (leaves.length > 2 ** depth) throw new Error(`more than ${2 ** depth} leaves`)
  const H = await hasher()
  const zeros = [0n]
  for (let i = 0; i < depth; i++) zeros.push(H([zeros[i], zeros[i]]))

  const levels = [leaves.map(BigInt)]
  for (let d = 0; d < depth; d++) {
    const cur = levels[d]
    const next = []
    for (let i = 0; i < Math.max(1, Math.ceil(cur.length / 2)); i++) {
      next.push(H([cur[2 * i] ?? zeros[d], cur[2 * i + 1] ?? zeros[d]]))
    }
    levels.push(next)
  }

  return {
    root: levels[depth][0],
    path(index) {
      const pathElements = []
      const pathIndices = []
      for (let d = 0; d < depth; d++) {
        pathElements.push(levels[d][index ^ 1] ?? zeros[d])
        pathIndices.push(index & 1)
        index >>= 1
      }
      return { pathElements, pathIndices }
    },
  }
}

// Circuit input for spending coupons `ks` (sorted, unique, each < N). Unused slots get k = 0, nullifier = 0.
export async function couponInput({ secret, N, activeFrom, tree, index, category, period, consortiumId, merchantId, ks }) {
  // Same rules as the circuit, so the phone gets a clear error instead of a failed witness.
  if (ks.length < 1 || ks.length > MAX) throw new Error(`spend 1..${MAX} coupons`)
  ks.forEach((k, i) => {
    if (!Number.isInteger(k) || k < 0) throw new Error(`bad coupon index ${k}`)
    if (k >= N) throw new Error(`No proof can be made: this household gets ${N} coupons a week, and this would be coupon number ${k + 1}.`)
    if (i > 0 && k <= ks[i - 1]) throw new Error('coupons must be sorted and unique')
  })
  const k = [...ks, ...Array(MAX - ks.length).fill(0)]
  const nullifier = []
  for (let i = 0; i < MAX; i++) {
    nullifier.push(i < ks.length ? await nullifierHash(secret, category, period, k[i]) : 0n)
  }
  const s = (v) => BigInt(v).toString()
  const { pathElements, pathIndices } = tree.path(index)
  return {
    root: s(tree.root),
    category: s(category),
    period: s(period),
    consortiumId: s(consortiumId),
    merchantId: s(merchantId),
    count: s(ks.length),
    nullifier: nullifier.map(s),
    secret: s(secret),
    N: s(N),
    activeFrom: s(activeFrom),
    pathElements: pathElements.map(s),
    pathIndices: pathIndices.map(s),
    k: k.map(s),
  }
}
