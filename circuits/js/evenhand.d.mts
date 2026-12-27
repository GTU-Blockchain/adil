// Types for evenhand.mjs (used by the web app).
export const DEPTH: number
export const MAX: number
export type Tree = { root: bigint; path(index: number): { pathElements: bigint[]; pathIndices: number[] } }
export type CircuitInput = Record<string, string | string[]>
export function commitmentHash(secret: bigint): Promise<bigint>
export function leafHash(commitment: bigint, N: number, activeFrom: number): Promise<bigint>
export function nullifierHash(secret: bigint, category: number, period: number, k: number): Promise<bigint>
export function buildTree(leaves: (bigint | string)[], depth?: number): Promise<Tree>
export function couponInput(args: {
  secret: bigint
  N: number
  activeFrom: number
  tree: Tree
  index: number
  category: number
  period: number
  consortiumId: number
  merchantId: number
  ks: number[]
}): Promise<CircuitInput & { nullifier: string[] }>
