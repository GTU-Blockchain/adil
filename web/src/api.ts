// Relayer client. API: docs/relayer-api.md. In dev the relayer sits behind the page's own origin at /api
// (vite proxy); a deployed build sets VITE_RELAYER_URL.
export const RELAYER = import.meta.env.VITE_RELAYER_URL ?? '/api'
export const EXPLORER = 'https://stellar.expert/explorer/testnet/tx/'

export type DemoConfig = {
  consortium: string
  token: string
  couponValue: string
  decimals: number
  category: number
  consortiumId: number
  periodOrigin: number
  periodSecs: number
  orgs: { name: string; address: string; shareBps: number }[]
  merchants: Record<string, { name: string; address: string }>
}
export type Registration = { status: 'unknown' | 'pending' } | { status: 'approved'; N: number; activeFrom: number }
export type Payment = { txHash: string; ledger: number; at: string; merchantId: number; count: number; amount: string }
export type OrgFunds = { address: string; balance: string; allowance: string }

export class ApiError extends Error {
  readonly code: string
  /** NULLIFIER_USED: which coupons of the request (0-based) are spent. */
  readonly spent?: number[]
  constructor(code: string, message: string, spent?: number[]) {
    super(message)
    this.code = code
    this.spent = spent
  }
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(RELAYER + path, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new ApiError('NETWORK', `Can't reach the relayer at ${RELAYER}`)
  }
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(json.code ?? 'NETWORK', json.error ?? `HTTP ${res.status}`, json.spent)
  return json as T
}

export const api = {
  config: () => call<DemoConfig>('/config'),
  registry: () => call<{ root: string | null; leaves: string[] }>('/registry'),
  register: (commitment: string) => call<Registration>('/registrations', { commitment }),
  registration: (commitment: string) => call<Registration>(`/registrations/${commitment}`),
  payments: (merchantId?: number) => call<{ payments: Payment[] }>(merchantId === undefined ? '/payments' : `/payments/${merchantId}`),
  orgs: () => call<{ orgs: OrgFunds[]; households: number }>('/orgs'),
  // 202 { status: 'pending' }: sent, but not confirmed within ~30 s.
  redeem: (body: { proof: unknown; publicSignals: string[] }) =>
    call<{ txHash: string; amount?: string; status?: 'pending' }>('/redeem', body),
}

export const currentPeriod = (c: DemoConfig) => Math.floor((Date.now() / 1000 - c.periodOrigin) / c.periodSecs)

/** The day the next coupons arrive, from the contract's own period length: "Thursday 31 December". */
export const nextCoupons = (c: DemoConfig) =>
  new Date((c.periodOrigin + (currentPeriod(c) + 1) * c.periodSecs) * 1000).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })

export function usdc(amount: string | bigint, decimals = 7): string {
  const v = BigInt(amount)
  const unit = 10n ** BigInt(decimals)
  const cents = (v % unit) * 100n / unit
  return `${v / unit}${cents ? '.' + cents.toString().padStart(2, '0') : ''} USDC`
}

// Each organization's share of an amount, same rounding as the contract (last one takes the remainder).
export function split(c: DemoConfig, amount: bigint): { name: string; amount: bigint }[] {
  let paid = 0n
  return c.orgs.map((o, i) => {
    const share = i === c.orgs.length - 1 ? amount - paid : (amount * BigInt(o.shareBps)) / 10000n
    paid += share
    return { name: o.name, amount: share }
  })
}
