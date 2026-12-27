import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { makeRegistry } from './registry.js'
import { makeFunds, makePayments, makeRedeem } from './stellar.js'

const config = loadConfig()
const app = createApp({
  redeem: makeRedeem(config),
  payments: makePayments(config),
  funds: makeFunds(config),
  registry: makeRegistry(config.REGISTRY_PATH),
  // Re-read on each request so scripts/setup-demo.sh can redeploy without restarting the relayer.
  demoConfig: () => JSON.parse(readFileSync(config.DEMO_CONFIG_PATH, 'utf8')),
  corsOrigin: config.CORS_ORIGIN,
})
serve({ fetch: app.fetch, port: config.PORT, hostname: '0.0.0.0' })
console.log(`relayer listening on :${config.PORT}, consortium ${config.CONSORTIUM_CONTRACT_ID}`)
