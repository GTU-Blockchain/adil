// Registration center tool. Phones send commitment = Poseidon(secret) (POST /registrations on the relayer);
// the center decides N and computes leaf = Poseidon(commitment, N, activeFrom). Secrets never leave phones.
//   node scripts/register.mjs seed <n>                 new registry with n fake households (anonymity set), set_root
//   node scripts/register.mjs pending                  list commitments waiting for approval
//   node scripts/register.mjs approve <N> [commitment] approve one (or all pending) with N coupons/week, set_root
//   node scripts/register.mjs reregister <N> <new> <old>  lost phone: removes the old commitment now, the new one is valid from next week
//   node scripts/register.mjs sync                     push the file's root to the contract again
// shortcut: one JSON file shared with the relayer on the same machine; a real registry needs a database.
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { buildTree, leafHash } from '../circuits/js/evenhand.mjs'

const dir = new URL('./data/', import.meta.url)
const REGISTRY = new URL('registry.json', dir)
const demo = JSON.parse(readFileSync(new URL('demo.json', dir), 'utf8'))

export const currentPeriod = () => Math.floor((Date.now() / 1000 - demo.periodOrigin) / demo.periodSecs)
const load = () => (existsSync(REGISTRY) ? JSON.parse(readFileSync(REGISTRY, 'utf8')) : { leaves: [], households: {}, pending: [] })
const randomField = () => BigInt('0x' + randomBytes(31).toString('hex')) // < 2^248 < r

function setRootOnChain(root) {
  const args = ['contract', 'invoke', '--id', demo.consortium, '--source', 'evenhand-registrar', '--network', 'testnet', '--send=yes', '--', 'set_root', '--root', root]
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync('stellar', args, { stdio: ['ignore', 'ignore', 'pipe'] })
      return
    } catch (err) {
      if (attempt === 5) throw new Error(`set_root failed after 5 attempts: ${String(err.stderr ?? err).slice(0, 300)}`)
      console.log(`set_root attempt ${attempt} failed (testnet RPC busy?), retrying…`)
      execFileSync('sleep', [String(attempt * 3)])
    }
  }
}

// Chain first, file second: phones read the file, so it must never show a root the contract doesn't have.
async function publish(registry) {
  const tree = await buildTree(registry.leaves.map(BigInt))
  registry.root = tree.root.toString()
  setRootOnChain(registry.root)
  // Keep commitments phones sent (via the relayer) while set_root was running.
  const fresh = load().pending.filter((c) => !registry.households[c] && !registry.pending.includes(c))
  registry.pending.push(...fresh)
  writeFileSync(REGISTRY, JSON.stringify(registry, null, 1) + '\n')
  console.log(`${registry.leaves.length} households, root ${registry.root.slice(0, 12)}… set on chain`)
}

const isField = (s) => /^\d{1,78}$/.test(s ?? '') && BigInt(s) < 21888242871839275222246405745257275088548364400416034343698204186575808495617n

async function approve(registry, commitment, N, activeFrom) {
  if (!isField(commitment)) throw new Error(`not a commitment: ${commitment}`)
  if (!Number.isInteger(N) || N < 1 || N > 255) throw new Error('N must be 1..255')
  if (registry.households[commitment]) throw new Error('already registered')
  const leaf = (await leafHash(BigInt(commitment), N, activeFrom)).toString()
  registry.leaves.push(leaf)
  registry.households[commitment] = { N, activeFrom, leaf }
  registry.pending = registry.pending.filter((c) => c !== commitment)
  console.log(`approved ${commitment.slice(0, 10)}…: N=${N}, from week ${activeFrom}`)
}

const [cmd, a1, a2, a3] = process.argv.slice(2)
const registry = load()
if (cmd === 'seed') {
  const leaves = []
  // Fake households: random commitments nobody holds a secret for.
  for (let i = 0; i < Number(a1 ?? 25); i++) leaves.push((await leafHash(randomField(), 2 + (i % 4), currentPeriod())).toString())
  await publish({ leaves, households: {}, pending: [] })
} else if (cmd === 'pending') {
  console.log(registry.pending.length ? registry.pending.join('\n') : 'no pending registrations')
} else if (cmd === 'approve' && a1) {
  const todo = a2 ? [a2] : [...registry.pending]
  if (!todo.length) {
    console.log('nothing to approve')
    process.exit(0)
  }
  for (const c of todo) await approve(registry, c, Number(a1), currentPeriod())
  await publish(registry)
} else if (cmd === 'reregister' && a1 && a2 && a3) {
  const old = registry.households[a3]
  if (!old) throw new Error(`old commitment is not registered: ${a3}`)
  // Drop the old leaf, or the household could spend with both phones. The contract accepts only the latest root.
  registry.leaves = registry.leaves.filter((leaf) => leaf !== old.leaf)
  // Report rule: a new registration only counts from the next week, so the same week can't be spent twice.
  await approve(registry, a2, Number(a1), currentPeriod() + 1)
  delete registry.households[a3]
  await publish(registry)
} else if (cmd === 'sync') {
  await publish(registry)
} else {
  console.log('usage: register.mjs seed <n> | pending | approve <N> [commitment] | reregister <N> <new> <old> | sync')
  process.exit(1)
}
process.exit(0)
