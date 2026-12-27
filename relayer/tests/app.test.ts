import { readFileSync } from 'node:fs'
import { describe, expect, test, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { RedeemError, mapSimulationError, serialize } from '../src/stellar.js'

const fixture = (f: string) => JSON.parse(readFileSync(new URL(`../../contracts/verifier/tests/data/adil/${f}`, import.meta.url), 'utf8'))
const body = { proof: fixture('proof.json'), publicSignals: fixture('public.json') }

const post = (app: ReturnType<typeof createApp>, payload: unknown) =>
  app.request('/redeem', { method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json' } })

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
  ])('%s -> %s', (msg, code) => {
    expect(mapSimulationError(msg).code).toBe(code)
  })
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
