import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { RedeemBody } from './proof.js'
import { type Redeem, RedeemError } from './stellar.js'

// Routes live here so tests can call them without a network. API contract: docs/relayer-api.md
export function createApp({ redeem, corsOrigin = '*' }: { redeem: Redeem; corsOrigin?: string }) {
  const app = new Hono()
  app.use('*', cors({ origin: corsOrigin }))
  app.get('/health', (c) => c.json({ ok: true }))

  // A snarkjs proof + 11 signals is ~2 KB.
  app.post('/redeem', bodyLimit({ maxSize: 16 * 1024 }), async (c) => {
    const parsed = RedeemBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid proof or publicSignals', code: 'BAD_INPUT' }, 400)
    try {
      return c.json(await redeem(parsed.data))
    } catch (err) {
      if (err instanceof RedeemError && err.code !== 'NETWORK') {
        return c.json({ error: err.message, code: err.code }, 400)
      }
      console.error('redeem failed', err)
      return c.json({ error: 'could not reach the network, try again', code: 'NETWORK' }, 502)
    }
  })
  return app
}
