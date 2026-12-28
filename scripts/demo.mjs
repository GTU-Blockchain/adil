// One command for the whole demo: npm run demo
//   first run: installs packages, sets up testnet accounts and contracts, writes relayer/.env
//   every run: starts the relayer, the web app and the approval page, prints what to open. Ctrl+C stops all.
//   npm run demo -- --fresh   new contract and empty registry (phones have to register again)
// Ports: RELAYER_PORT (8787), WEB_PORT (5173) and APPROVE_PORT (8788).
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { networkInterfaces } from 'node:os'
import { fileURLToPath } from 'node:url'
import { relayerEnv, writeRelayerEnv } from './relayer-env.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const at = (path) => root + path
const RELAYER_PORT = process.env.RELAYER_PORT ?? '8787'
const WEB_PORT = process.env.WEB_PORT ?? '5173'
const APPROVE_PORT = process.env.APPROVE_PORT ?? '8788'
const fail = (msg) => {
  console.error(`\n${msg}`)
  process.exit(1)
}
const run = (cmd, args) => {
  if (spawnSync(cmd, args, { cwd: root, stdio: 'inherit' }).status !== 0) fail(`failed: ${cmd} ${args.join(' ')}`)
}
const has = (cmd, args = ['--version']) => spawnSync(cmd, args, { stdio: 'ignore' }).status === 0
const portFree = (port) =>
  new Promise((done) => {
    const s = createServer().once('error', () => done(false)).once('listening', () => s.close(() => done(true)))
    s.listen(Number(port))
  })

if (Number(process.versions.node.split('.')[0]) < 24) fail(`Node 24 or newer is needed (this is ${process.version}).`)
for (const [port, name] of [[RELAYER_PORT, 'RELAYER_PORT'], [WEB_PORT, 'WEB_PORT'], [APPROVE_PORT, 'APPROVE_PORT']]) {
  if (!(await portFree(port))) fail(`Port ${port} is busy. Is the demo already running? Otherwise: ${name}=<other port> npm run demo`)
}

// The registration script needs the Stellar CLI on every run; Rust is only for the first deploy.
if (!has('stellar')) fail('The Stellar CLI is missing: https://developers.stellar.org/docs/tools/cli')

for (const dir of ['relayer', 'web', 'circuits']) {
  if (existsSync(at(`${dir}/node_modules`))) continue
  console.log(`== installing ${dir} packages`)
  run('npm', ['--prefix', dir, 'ci', '--no-audit', '--no-fund', '--loglevel=error'])
}

const demo = () => JSON.parse(readFileSync(at('scripts/data/demo.json'), 'utf8'))
// demo.json in the repo is the team's deployment; registry.json exists only where the setup ran.
if (process.argv.includes('--fresh') || !existsSync(at('scripts/data/registry.json'))) {
  if (!has('cargo')) fail('Rust is missing: https://rustup.rs, then: rustup target add wasm32v1-none')
  console.log('== testnet setup, a few minutes, only the first time')
  run('bash', ['scripts/setup-demo.sh'])
} else if (!relayerEnv().RELAYER_SECRET_KEY) {
  writeRelayerEnv(demo().consortium)
}
if (relayerEnv().CONSORTIUM_CONTRACT_ID !== demo().consortium) {
  fail('relayer/.env and scripts/data/demo.json name different contracts (did git change demo.json?).\nRestore your demo.json, or start over with: npm run demo -- --fresh')
}

const children = []
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  for (const c of children) {
    try {
      process.kill(-c.pid, 'SIGTERM')
    } catch {
      // already gone
    }
  }
  process.exit(code)
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

// Own process group each, so stopping npm also stops what it started.
function start(name, cmd, args, env) {
  const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
  children.push(child)
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (log = (log + d).slice(-4000)))
  child.on('exit', (code) => {
    if (stopping) return
    console.error(`\n${name} stopped (exit ${code}):\n${log}`)
    stop(1)
  })
}
async function waitFor(name, url) {
  for (let i = 0; i < 60; i++) {
    if (await fetch(url).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 500))
  }
  console.error(`${name} did not answer in 30 s`)
  stop(1)
}

console.log('== starting relayer, approval page and web')
start('relayer', 'npm', ['--prefix', 'relayer', 'run', 'dev'], { PORT: RELAYER_PORT })
await waitFor('relayer', `http://localhost:${RELAYER_PORT}/health`)
start('approval page', 'node', ['scripts/approve-server.mjs'], { APPROVE_PORT })
await waitFor('approval page', `http://localhost:${APPROVE_PORT}/list`)
start('web', 'npm', ['--prefix', 'web', 'run', 'dev', '--', '--host', '--strictPort', '--port', WEB_PORT], { RELAYER_PORT, VITE_APPROVE_PORT: APPROVE_PORT })
// Self-signed certificate, so only check that the port is taken.
for (let i = 0; i < 60 && (await portFree(WEB_PORT)); i++) await new Promise((r) => setTimeout(r, 500))

const ip = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address
const web = (host) => `https://${host}:${WEB_PORT}`
console.log(`
Evenhand is running on Stellar testnet. Contract:
  https://stellar.expert/explorer/testnet/contract/${demo().consortium}

The browser warns about the self-signed certificate: accept it once.

  Start here  ${web('localhost')}   (a button for every screen)

  Household   ${web('localhost')}/#phone
  Approve     http://localhost:${APPROVE_PORT}   (this computer only)
  Market      ${web('localhost')}/#market?m=1
  Panel       ${web('localhost')}/#panel
${ip ? `  From a phone on the same Wi-Fi, use ${web(ip)} instead of localhost on both screens.\n` : ''}
The whole story, automatic, in a second terminal:
  node scripts/smoke-testnet.mjs http://localhost:${RELAYER_PORT}

Ctrl+C stops everything.`)
