// The household's own data, kept only on this phone. shortcut: localStorage; a real app needs the
// platform keystore. No backup on purpose: a lost phone re-registers (valid from the next week).
// Old key kept on purpose: renaming it would forget phones already registered.
const KEY = 'adil.household'

export type Household = {
  secret: string
  commitment: string
  N?: number
  activeFrom?: number
  used: Record<string, number[]> // period -> coupon indexes spent
  last?: { proof: unknown; publicSignals: string[] } // for the demo's "send it again" step
  passkeyId?: string // set when payments need a passkey confirmation
}

export const loadHousehold = (): Household | null => JSON.parse(localStorage.getItem(KEY) ?? 'null')
/** Another tab (the camera opens a new one for each payment) changed this phone's data. */
export function onHouseholdChange(fn: () => void): () => void {
  const on = (e: StorageEvent) => (e.key === KEY || e.key === null) && fn()
  addEventListener('storage', on)
  return () => removeEventListener('storage', on)
}
export const saveHousehold = (h: Household) => localStorage.setItem(KEY, JSON.stringify(h))
export const forgetHousehold = () => localStorage.removeItem(KEY)

export function randomSecret(): bigint {
  const bytes = crypto.getRandomValues(new Uint8Array(31)) // < 2^248 < BN254 r
  return BigInt('0x' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(''))
}

export function freeCoupons(h: Household, period: number): number[] {
  if (h.N === undefined || h.activeFrom === undefined || period < h.activeFrom) return []
  const used = new Set(h.used[period] ?? [])
  return [...Array(h.N).keys()].filter((k) => !used.has(k))
}
