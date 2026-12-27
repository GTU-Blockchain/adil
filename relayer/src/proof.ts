import { nativeToScVal, xdr } from '@stellar/stellar-sdk'
import { z } from 'zod'

// BN254 base field (coordinates) and scalar field (public signals).
const P = 21888242871839275222246405745257275088696311157297823662689037894645226208583n
const R = 21888242871839275222246405745257275088548364400416034343698204186575808495617n
export const PUBLIC_SIGNALS = 11

const below = (max: bigint) =>
  z.string().regex(/^\d{1,78}$/, 'decimal string').refine((s) => BigInt(s) < max, 'out of field range')
const fq = below(P)
const g1 = z.tuple([fq, fq]).rest(fq) // snarkjs adds a projective "1"
const g2 = z.tuple([z.tuple([fq, fq]), z.tuple([fq, fq])]).rest(z.array(fq))

// Trust boundary: everything from the phone is checked here before it reaches the network.
export const RedeemBody = z.object({
  proof: z.object({ pi_a: g1, pi_b: g2, pi_c: g1 }).loose(),
  publicSignals: z.array(below(R)).length(PUBLIC_SIGNALS),
})
export type RedeemBody = z.infer<typeof RedeemBody>

const be32 = (n: string) => Buffer.from(BigInt(n).toString(16).padStart(64, '0'), 'hex')

// Same layout as contracts/scripts/to-cli-args.mjs (verified on testnet):
// G1 = x||y, G2 = x.c1||x.c0||y.c1||y.c0 (snarkjs JSON gives [c0, c1]), 32-byte big-endian each.
export function g1Bytes([x, y]: readonly string[]): Buffer {
  return Buffer.concat([be32(x!), be32(y!)])
}
export function g2Bytes(point: readonly (readonly string[])[]): Buffer {
  const [x0, x1] = point[0]!
  const [y0, y1] = point[1]!
  return Buffer.concat([be32(x1!), be32(x0!), be32(y1!), be32(y0!)])
}

// A #[contracttype] struct is a map with Symbol keys in field order. Built by hand because
// nativeToScVal turns object keys into Strings, which the contract rejects (Error(Value, UnexpectedType)).
export function proofScVal(proof: RedeemBody['proof']): xdr.ScVal {
  const field = (name: string, bytes: Buffer) =>
    new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(name), val: xdr.ScVal.scvBytes(bytes) })
  return xdr.ScVal.scvMap([
    field('a', g1Bytes(proof.pi_a)),
    field('b', g2Bytes(proof.pi_b)),
    field('c', g1Bytes(proof.pi_c)),
  ])
}

export function signalsScVal(signals: readonly string[]): xdr.ScVal {
  return xdr.ScVal.scvVec(signals.map((s) => nativeToScVal(BigInt(s), { type: 'u256' })))
}
