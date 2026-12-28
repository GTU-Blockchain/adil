import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, test, vi } from 'vitest'
import { type Deps, createApp as create } from '../src/app.js'
import { makeRegistry } from '../src/registry.js'

const createApp = (deps: Partial<Deps>) =>
  create({
    redeem: vi.fn(),
    payments: vi.fn().mockResolvedValue([]),
    funds: vi.fn().mockResolvedValue([]),
    registry: makeRegistry(join(mkdtempSync(join(tmpdir(), 'evenhand-')), 'registry.json')),
    demoConfig: () => ({ consortium: 'C...' }),
    ...deps,
  })
import { RedeemError, allPages, mapSimulationError, serialize } from '../src/stellar.js'

const fixture = (f: string) => JSON.parse(readFileSync(new URL(`../../contracts/verifier/tests/data/evenhand/${f}`, import.meta.url), 'utf8'))
const body = { proof: fixture('proof.json'), publicSignals: fixture('public.json') }

const post = (app: ReturnType<typeof createApp>, payload: unknown, path = '/redeem') =>
  app.request(path, { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } })

describe('POST /redeem', () => {
  test('passes a valid snarkjs body through and returns the tx', async () => {
    const redeem = vi.fn().mockResolvedValue({ txHash: 'abc', amount: '300000000' })
    const res = await post(createApp({ redeem }), body)
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ txHash: 'abc', amount: '300000000' })
    expect(redeem).toHaveBeenCalledOnce()
  })

  test.each([
    ['not json', 'nope'],
    ['10 signals', { ...body, publicSignals: body.publicSignals.slice(1) }],
    ['signal >= field', { ...body, publicSignals: [...body.publicSignals.slice(0, 10), '21888242871839275222246405745257275088548364400416034343698204186575808495617'] }],
    ['hex signal', { ...body, publicSignals: [...body.publicSignals.slice(0, 10), '0x1'] }],
    ['missing pi_b', { ...body, proof: { ...body.proof, pi_b: undefined } }],
  ])('rejects %s before touching the network', async (_, payload) => {
    const redeem = vi.fn()
    const res = await post(createApp({ redeem }), payload)
    expect(res.status).toBe(400)
    expect(((await res.json()) as { code: string }).code).toBe('BAD_INPUT')
    expect(redeem).not.toHaveBeenCalled()
  })

  test('rejects oversized bodies', async () => {
    const redeem = vi.fn()
    const res = await post(createApp({ redeem }), { ...body, junk: 'x'.repeat(20_000) })
    expect(res.status).toBe(413)
    expect(redeem).not.toHaveBeenCalled()
  })

  test('contract errors become 400 with their code', async () => {
    const redeem = vi.fn().mockRejectedValue(new RedeemError('NULLIFIER_USED', 'contract error #10'))
    const res = await post(createApp({ redeem }), body)
    expect(res.status).toBe(400)
    expect(((await res.json()) as { code: string }).code).toBe('NULLIFIER_USED')
  })

  test('a reused coupon says which ones are spent', async () => {
    const redeem = vi.fn().mockRejectedValue(new RedeemError('NULLIFIER_USED', 'contract error #10', undefined, [0, 2]))
    const res = await post(createApp({ redeem }), body)
    expect(await res.json()).toMatchObject({ code: 'NULLIFIER_USED', spent: [0, 2] })
  })

  test('network failures become 502', async () => {
    const redeem = vi.fn().mockRejectedValue(new Error('ECONNRESET'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await post(createApp({ redeem }), body)
    expect(res.status).toBe(502)
  })
})

describe('mapSimulationError', () => {
  test.each([
    ['HostError: Error(Contract, #10)', 'NULLIFIER_USED'],
    ['HostError: Error(Contract, #3)', 'UNKNOWN_ROOT'],
    ['HostError: Error(Contract, #6)', 'WRONG_PERIOD'],
    ['HostError: Error(Contract, #11)', 'INVALID_PROOF'],
    // real testnet message when an allowance was missing: token error #9 must not read as BadNullifiers
    ['Error(Contract, #9): [contract call failed, transfer_from, [C..., G..., G..., {"i128":"180000000"}]]', 'PAYMENT_FAILED'],
    ['HostError: Error(Budget, ExceededLimit)', 'NETWORK'],
    // real testnet message for a point that is not on the curve
    ['HostError: Error(Crypto, InvalidInput)', 'INVALID_PROOF'],
  ])('%s -> %s', (msg, code) => {
    expect(mapSimulationError(msg).code).toBe(code)
  })
})

test('allPages follows the cursor until a short page', async () => {
  const pages: Record<string, { events: number[]; cursor: string }> = {
    start: { events: [1, 2], cursor: 'a' },
    a: { events: [3, 4], cursor: 'b' },
    b: { events: [5], cursor: 'c' },
  }
  expect(await allPages(2, async (cursor) => pages[cursor ?? 'start']!)).toEqual([1, 2, 3, 4, 5])
})

test('serialize runs one call at a time and survives failures', async () => {
  let running = 0
  let maxRunning = 0
  const order: number[] = []
  const fn = serialize(async (n: number) => {
    running++
    maxRunning = Math.max(maxRunning, running)
    await new Promise((r) => setTimeout(r, 5))
    running--
    order.push(n)
    if (n === 2) throw new Error('boom')
    return n
  })
  const results = await Promise.allSettled([fn(1), fn(2), fn(3)])
  expect(maxRunning).toBe(1)
  expect(order).toEqual([1, 2, 3])
  expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled'])
})

describe('registration', () => {
  const commitment = '12345678901234567890'

  test('phone sends a commitment, sees pending, then approved with N from the registry', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'evenhand-')), 'registry.json')
    const app = createApp({ registry: makeRegistry(path) })
    expect(await (await app.request(`/registrations/${commitment}`)).json()).toEqual({ status: 'unknown' })
    expect(await (await post(app, { commitment }, '/registrations')).json()).toEqual({ status: 'pending' })
    expect(await (await post(app, { commitment }, '/registrations')).json()).toEqual({ status: 'pending' }) // idempotent
    expect(JSON.parse(readFileSync(path, 'utf8')).pending).toEqual([commitment])

    // what scripts/register.mjs approve writes
    const { writeFileSync } = await import('node:fs')
    writeFileSync(path, JSON.stringify({ root: '9', leaves: ['7'], households: { [commitment]: { N: 4, activeFrom: 2973, leaf: '7' } }, pending: [] }))
    expect(await (await app.request(`/registrations/${commitment}`)).json()).toEqual({ status: 'approved', N: 4, activeFrom: 2973 })
    expect(await (await app.request('/registry')).json()).toEqual({ root: '9', leaves: ['7'] })
  })

  test.each([['hex', '0xabc'], ['>= field', '21888242871839275222246405745257275088548364400416034343698204186575808495617'], ['empty', '']])(
    'rejects %s commitment',
    async (_, value) => {
      const res = await post(createApp({}), { commitment: value }, '/registrations')
      expect(res.status).toBe(400)
    },
  )

  test('caps the pending queue', async () => {
    const app = createApp({})
    for (let i = 0; i < 100; i++) await post(app, { commitment: String(i + 1) }, '/registrations')
    expect((await post(app, { commitment: '999' }, '/registrations')).status).toBe(429)
  })
})

describe('GET /payments/:merchantId', () => {
  test('returns the market payments', async () => {
    const list = [{ txHash: 'abc', ledger: 1, at: 't', count: 3, amount: '300000000' }]
    const payments = vi.fn().mockResolvedValue(list)
    const res = await createApp({ payments }).request('/payments/1')
    expect(await res.json()).toEqual({ payments: list })
    expect(payments).toHaveBeenCalledWith(1)
  })

  test('rejects a bad merchant id', async () => {
    expect((await createApp({}).request('/payments/abc')).status).toBe(400)
    expect((await createApp({}).request('/payments/-1')).status).toBe(400)
  })
})

describe('panel', () => {
  test('GET /payments returns all markets', async () => {
    const payments = vi.fn().mockResolvedValue([])
    expect((await createApp({ payments }).request('/payments')).status).toBe(200)
    expect(payments).toHaveBeenCalledWith()
  })

  test('GET /orgs returns funds for the config orgs and the household count', async () => {
    const funds = vi.fn().mockResolvedValue([{ address: 'GA', balance: '1', allowance: '2' }])
    const res = await createApp({ funds, demoConfig: () => ({ token: 'CT', orgs: [{ address: 'GA' }] }) }).request('/orgs')
    expect(await res.json()).toEqual({ orgs: [{ address: 'GA', balance: '1', allowance: '2' }], households: 0 })
    expect(funds).toHaveBeenCalledWith(['GA'], 'CT')
  })

  test('GET /orgs maps network failure to 502', async () => {
    const funds = vi.fn().mockRejectedValue(new Error('down'))
    const res = await createApp({ funds, demoConfig: () => ({ token: 'CT', orgs: [] }) }).request('/orgs')
    expect(res.status).toBe(502)
  })
})

test('POST /redeem: slow confirmation is 202 pending with the tx hash', async () => {
  const redeem = vi.fn().mockRejectedValue(new RedeemError('PENDING', 'slow', 'abc'))
  const res = await post(createApp({ redeem }), body)
  expect(res.status).toBe(202)
  expect(await res.json()).toMatchObject({ status: 'pending', txHash: 'abc', code: 'PENDING' })
})
