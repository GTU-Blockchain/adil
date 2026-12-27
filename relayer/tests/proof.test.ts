import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { RedeemBody, g1Bytes, g2Bytes, proofScVal } from '../src/proof.js'

const dir = new URL('../../contracts/verifier/tests/data/evenhand/', import.meta.url)
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'))

// The CLI converter is what verified this proof on testnet; the relayer must produce the same bytes.
test('proof bytes match contracts/scripts/to-cli-args.mjs', () => {
  const script = new URL('../../contracts/scripts/to-cli-args.mjs', import.meta.url).pathname
  const out = execFileSync('node', [script, ...['verification_key.json', 'proof.json', 'public.json'].map((f) => new URL(f, dir).pathname)], { encoding: 'utf8' })
  const cli = JSON.parse(out.split('\n')[3]!)
  const proof = RedeemBody.parse({ proof: read('proof.json'), publicSignals: read('public.json') }).proof

  expect(g1Bytes(proof.pi_a).toString('hex')).toBe(cli.a)
  expect(g2Bytes(proof.pi_b).toString('hex')).toBe(cli.b)
  expect(g1Bytes(proof.pi_c).toString('hex')).toBe(cli.c)
})

// Regression: field keys must be Symbols; Strings fail on chain with Error(Value, UnexpectedType).
test('Proof struct is a map with Symbol keys a, b, c', () => {
  const proof = RedeemBody.parse({ proof: read('proof.json'), publicSignals: read('public.json') }).proof
  const xdrBase64 = proofScVal(proof).toXDR('base64')
  const raw = Buffer.from(xdrBase64, 'base64')
  // ScVal map (0x11), 3 entries, first key = SCV_SYMBOL (0x0f) "a"
  expect(raw.readUInt32BE(0)).toBe(0x11)
  expect(raw.readUInt32BE(8)).toBe(3)
  expect(raw.readUInt32BE(12)).toBe(0x0f)
})
