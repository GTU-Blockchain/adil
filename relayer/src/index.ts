import 'dotenv/config'
import { serve } from '@hono/node-server'
import { createApp } from './app.js'
import { loadConfig } from './config.js'
import { makeRedeem } from './stellar.js'

const config = loadConfig()
serve({ fetch: createApp({ redeem: makeRedeem(config), corsOrigin: config.CORS_ORIGIN }).fetch, port: config.PORT })
console.log(`relayer listening on http://localhost:${config.PORT}, consortium ${config.CONSORTIUM_CONTRACT_ID}`)
