import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { z } from 'zod'
import { RedeemBody } from './proof.js'
import { FieldString, type Registry } from './registry.js'
import { type Funds, type Payments, type Redeem, RedeemError } from './stellar.js'

export type Deps = {
  redeem: Redeem
  registry: Registry
  payments: Payments
  funds: Funds
  demoConfig: () => unknown
  corsOrigin?: string
}

// Routes live here so tests can call them without a network. API contract: docs/relayer-api.md
export function createApp({ redeem, registry, payments, funds, demoConfig, corsOrigin = '*' }: Deps) {
  const app = new Hono()
  app.use('*', cors({ origin: corsOrigin }))
  app.use('*', bodyLimit({ maxSize: 16 * 1024 })) // a snarkjs proof + 11 signals is ~2 KB
  app.get('/health', (c) => c.json({ ok: true }))
  app.get('/config', (c) => c.json(demoConfig() as object))
  app.get('/registry', (c) => c.json(registry.tree()))

  app.post('/registrations', async (c) => {
    const parsed = z.object({ commitment: FieldString }).safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid commitment', code: 'BAD_INPUT' }, 400)
    try {
      return c.json(registry.request(parsed.data.commitment))
    } catch {
      return c.json({ error: 'registration queue is full', code: 'BUSY' }, 429)
    }
  })

  app.get('/registrations/:commitment', (c) => {
    const parsed = FieldString.safeParse(c.req.param('commitment'))
    if (!parsed.success) return c.json({ error: 'invalid commitment', code: 'BAD_INPUT' }, 400)
    return c.json(registry.status(parsed.data))
  })

  app.get('/payments', async (c) => {
    try {
      return c.json({ payments: await payments() })
    } catch (err) {
      console.error('payments failed', err)
      return c.json({ error: 'could not reach the network, try again', code: 'NETWORK' }, 502)
    }
  })

  // Panel: each organization's balance and remaining allowance, and the number of registered households.
  app.get('/orgs', async (c) => {
    const cfg = demoConfig() as { token: string; orgs: { address: string }[] }
    try {
      return c.json({ orgs: await funds(cfg.orgs.map((o) => o.address), cfg.token), households: registry.tree().leaves.length })
    } catch (err) {
      console.error('orgs failed', err)
      return c.json({ error: 'could not reach the network, try again', code: 'NETWORK' }, 502)
    }
  })

  app.get('/payments/:merchantId', async (c) => {
    const id = z.coerce.number().int().min(0).max(0xffffffff).safeParse(c.req.param('merchantId'))
    if (!id.success) return c.json({ error: 'invalid merchant id', code: 'BAD_INPUT' }, 400)
    try {
      return c.json({ payments: await payments(id.data) })
    } catch (err) {
      console.error('payments failed', err)
      return c.json({ error: 'could not reach the network, try again', code: 'NETWORK' }, 502)
    }
  })

  app.post('/redeem', async (c) => {
    const parsed = RedeemBody.safeParse(await c.req.json().catch(() => null))
    if (!parsed.success) return c.json({ error: 'invalid proof or publicSignals', code: 'BAD_INPUT' }, 400)
    try {
      return c.json(await redeem(parsed.data))
    } catch (err) {
      if (err instanceof RedeemError && err.code === 'PENDING') {
        return c.json({ status: 'pending', txHash: err.txHash, error: err.message, code: err.code }, 202)
      }
      if (err instanceof RedeemError && err.code !== 'NETWORK') {
        return c.json({ error: err.message, code: err.code, spent: err.spent }, 400)
      }
      console.error('redeem failed', err)
      return c.json({ error: 'could not reach the network, try again', code: 'NETWORK' }, 502)
    }
  })
  return app
}
