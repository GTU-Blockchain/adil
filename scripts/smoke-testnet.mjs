// End-to-end smoke test of the demo story against a running relayer (default http://localhost:8787),
// acting as a phone: register -> center approves N=4 -> 3 coupons at market 1 -> 1 at market 2
// -> no coupons left -> resend rejected. Registers a new household each run.
// Usage: node scripts/smoke-testnet.mjs [relayerUrl]
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import * as snarkjs from '../circuits/node_modules/snarkjs/main.js'
import { buildTree, commitmentHash, couponInput, leafHash } from '../circuits/js/evenhand.mjs'

const RELAYER = process.argv[2] ?? 'http://localhost:8787'
const zk = new URL('../web/public/zk/', import.meta.url).pathname
const call = async (path, body) => {
  const res = await fetch(RELAYER + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { status: res.status, json: await res.json() }
}
const check = (ok, msg) => {
  if (!ok) throw new Error(`FAIL: ${msg}`)
  console.log(`ok   ${msg}`)
}

const config = (await call('/config')).json
const period = Math.floor((Date.now() / 1000 - config.periodOrigin) / config.periodSecs)

// phone
const secret = BigInt('0x' + randomBytes(31).toString('hex'))
const commitment = (await commitmentHash(secret)).toString()
check((await call('/registrations', { commitment })).json.status === 'pending', 'phone registered, pending')

// registration center
execFileSync('node', [new URL('register.mjs', import.meta.url).pathname, 'approve', '4', commitment], { stdio: ['ignore', 'ignore', 'inherit'] })
const reg = (await call(`/registrations/${commitment}`)).json
check(reg.status === 'approved' && reg.N === 4, `center approved N=${reg.N} from week ${reg.activeFrom}`)

async function spend(merchantId, ks) {
  const { root, leaves } = (await call('/registry')).json
  const tree = await buildTree(leaves)
  check(tree.root.toString() === root, `phone rebuilt the tree of ${leaves.length} households`)
  const leaf = (await leafHash(BigInt(commitment), reg.N, reg.activeFrom)).toString()
  const input = await couponInput({ secret, N: reg.N, activeFrom: reg.activeFrom, tree, index: leaves.indexOf(leaf), category: config.category, period, consortiumId: config.consortiumId, merchantId, ks })
  const t0 = performance.now()
  const proved = await snarkjs.groth16.fullProve(input, zk + 'main.wasm', zk + 'main.zkey')
  console.log(`     proof in ${Math.round(performance.now() - t0)} ms`)
  return proved
}

const first = await spend(1, [0, 1, 2])
let r = await call('/redeem', first)
check(r.status === 200 && r.json.amount === '300000000', `3 coupons at market 1 paid 30 USDC: ${r.json.txHash}`)

r = await call('/redeem', await spend(2, [3]))
check(r.status === 200 && r.json.amount === '100000000', `1 coupon at market 2 paid 10 USDC: ${r.json.txHash}`)

let failed = false
try {
  await spend(1, [4])
} catch {
  failed = true
}
check(failed, 'fifth coupon of four: no proof can be made')

r = await call('/redeem', first)
check(r.status === 400 && r.json.code === 'NULLIFIER_USED', 'same proof again: rejected by the contract')

await new Promise((ok) => setTimeout(ok, 6000))
const pays = (await call('/payments/1')).json.payments
check(pays.some((p) => p.amount === '300000000'), `market 1 sees its payment (${pays.length} total)`)
console.log('smoke test passed')
process.exit(0)
