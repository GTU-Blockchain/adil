// Writes relayer/.env (gitignored) from the local evenhand-relayer identity. Never prints the key.
//   node scripts/relayer-env.mjs <consortium contract id>
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

const ENV = new URL('../relayer/.env', import.meta.url)
const EXAMPLE = new URL('../relayer/.env.example', import.meta.url)

export const relayerEnv = () => (existsSync(ENV) ? parseEnv(readFileSync(ENV, 'utf8')) : {})

export function writeRelayerEnv(contractId) {
  const key = execFileSync('stellar', ['keys', 'show', 'evenhand-relayer'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  if (!/^S[A-Z2-7]{55}$/.test(key)) throw new Error('evenhand-relayer has no secret key on this machine')
  if (!/^C[A-Z2-7]{55}$/.test(contractId ?? '')) throw new Error('usage: relayer-env.mjs <consortium contract id>')
  const text = readFileSync(existsSync(ENV) ? ENV : EXAMPLE, 'utf8')
    .replace(/^RELAYER_SECRET_KEY=.*$/m, `RELAYER_SECRET_KEY=${key}`)
    .replace(/^CONSORTIUM_CONTRACT_ID=.*$/m, `CONSORTIUM_CONTRACT_ID=${contractId}`)
  writeFileSync(ENV, text, { mode: 0o600 })
  chmodSync(ENV, 0o600)
  console.log('relayer/.env written')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) writeRelayerEnv(process.argv[2])
