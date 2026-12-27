import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { z } from 'zod'

// shortcut: the registry is scripts/data/registry.json shared with scripts/register.mjs on one machine;
// a real registration center needs a database and staff authentication.
const R = 21888242871839275222246405745257275088548364400416034343698204186575808495617n
export const FieldString = z.string().regex(/^\d{1,78}$/).refine((s) => BigInt(s) < R, 'out of field range')
const MAX_PENDING = 100

type Household = { N: number; activeFrom: number; leaf: string }
type RegistryFile = { root?: string; leaves: string[]; households: Record<string, Household>; pending: string[] }

export type Registration =
  | { status: 'unknown' }
  | { status: 'pending' }
  | { status: 'approved'; N: number; activeFrom: number }

export function makeRegistry(path: string) {
  const load = (): RegistryFile =>
    existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { leaves: [], households: {}, pending: [] }

  return {
    // All leaves, so the phone builds its own Merkle path and never says which leaf is its own.
    tree() {
      const { root, leaves } = load()
      return { root: root ?? null, leaves }
    },
    request(commitment: string): Registration {
      const file = load()
      if (file.households[commitment]) return this.status(commitment)
      if (!file.pending.includes(commitment)) {
        if (file.pending.length >= MAX_PENDING) throw new Error('too many pending registrations')
        file.pending.push(commitment)
        writeFileSync(path, JSON.stringify(file, null, 1) + '\n')
      }
      return { status: 'pending' }
    },
    status(commitment: string): Registration {
      const file = load()
      const h = file.households[commitment]
      if (h) return { status: 'approved', N: h.N, activeFrom: h.activeFrom }
      return file.pending.includes(commitment) ? { status: 'pending' } : { status: 'unknown' }
    },
  }
}
export type Registry = ReturnType<typeof makeRegistry>
