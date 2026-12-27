import { before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { wasm as wasmTester } from 'circom_tester'
import { buildTree, commitmentHash, couponInput, leafHash, nullifierHash } from '../js/evenhand.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n

// Ayşe: index 7 among 30 households, 4 coupons/week, registered from week 100.
const ayse = { secret: 123456789n, N: 4, activeFrom: 100 }
const ctx = { category: 1, period: 101, consortiumId: 42, merchantId: 7 }

let circuit
let tree
async function input(overrides = {}) {
  return couponInput({ ...ayse, tree, index: 7, ...ctx, ks: [0, 1, 2], ...overrides })
}
async function rejects(inp) {
  await assert.rejects(circuit.calculateWitness(inp, true))
}

before(async () => {
  circuit = await wasmTester(path.join(here, '../src/main.circom'))
  const leaves = []
  for (let i = 0; i < 30; i++) leaves.push(await leafHash(await commitmentHash(1000n + BigInt(i)), 3, 90))
  leaves[7] = await leafHash(await commitmentHash(ayse.secret), ayse.N, ayse.activeFrom)
  tree = await buildTree(leaves)
})

describe('valid spends', () => {
  test('3 of 4 coupons in one proof', async () => {
    const w = await circuit.calculateWitness(await input(), true)
    await circuit.checkConstraints(w)
  })

  test('1 coupon, last one', async () => {
    const w = await circuit.calculateWitness(await input({ ks: [3] }), true)
    await circuit.checkConstraints(w)
  })

  test('5 coupons when N = 5', async () => {
    const t = await buildTree([await leafHash(await commitmentHash(9n), 5, 100)])
    const inp = await couponInput({ secret: 9n, N: 5, activeFrom: 100, tree: t, index: 0, ...ctx, ks: [0, 1, 2, 3, 4] })
    await circuit.checkConstraints(await circuit.calculateWitness(inp, true))
  })

  test('same coupon gives the same nullifier at another market (contract rejects reuse)', async () => {
    const a = await input({ ks: [2] })
    const b = await input({ ks: [2], merchantId: 8 })
    assert.equal(a.nullifier[0], b.nullifier[0])
  })
})

describe('couponInput guards (phone gets a clear error)', () => {
  for (const [name, ks] of [['none', []], ['six', [0, 1, 2, 3, 4, 5]], ['>= N', [4]], ['unsorted', [2, 1]], ['duplicate', [1, 1]], ['negative', [-1]]]) {
    test(name, async () => {
      await assert.rejects(input({ ks }))
    })
  }
})

describe('rejected', () => {
  test('coupon index >= N (the fifth coupon of four)', async () => {
    const inp = await input({ ks: [3] })
    inp.k[0] = '4'
    inp.nullifier[0] = (await nullifierHash(ayse.secret, ctx.category, ctx.period, 4)).toString()
    await rejects(inp)
  })

  test('same coupon twice in one proof', async () => {
    const inp = await input({ ks: [1, 2] })
    inp.k[1] = inp.k[0]
    inp.nullifier[1] = inp.nullifier[0]
    await rejects(inp)
  })

  test('coupons out of order', async () => {
    const inp = await input({ ks: [1, 2] })
    ;[inp.k[0], inp.k[1]] = [inp.k[1], inp.k[0]]
    ;[inp.nullifier[0], inp.nullifier[1]] = [inp.nullifier[1], inp.nullifier[0]]
    await rejects(inp)
  })

  test('k wrapped around the field', async () => {
    const inp = await input({ ks: [0] })
    inp.k[0] = (P - 1n).toString()
    await rejects(inp)
  })

  test('count = 0', async () => {
    const inp = await input({ ks: [0] })
    inp.count = '0'
    inp.nullifier[0] = '0'
    await rejects(inp)
  })

  test('count larger than the used slots (fake extra nullifier = 0)', async () => {
    const inp = await input({ ks: [0, 1] })
    inp.count = '3'
    await rejects(inp)
  })

  test('period before activeFrom (re-registration)', async () => {
    await rejects(await input({ period: 99 }))
  })

  test('wrong root (not registered)', async () => {
    const inp = await input()
    inp.root = '1'
    await rejects(inp)
  })

  test('N higher than the registration center set (household claims 5, registered 4)', async () => {
    const inp = await input({ ks: [3] })
    inp.N = '5'
    inp.k[0] = '4'
    inp.nullifier[0] = (await nullifierHash(ayse.secret, ctx.category, ctx.period, 4)).toString()
    await rejects(inp)
  })

  test('wrong secret', async () => {
    const inp = await input()
    inp.secret = '1'
    await rejects(inp)
  })

  test('non-zero nullifier in an unused slot', async () => {
    const inp = await input({ ks: [0] })
    inp.nullifier[1] = '5'
    await rejects(inp)
  })
})
