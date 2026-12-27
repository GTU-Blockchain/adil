import { Hono } from 'hono'

// Routes live here so tests can call them without opening a port. API contract: docs/relayer-api.md
export function createApp() {
  const app = new Hono()
  app.get('/health', (c) => c.json({ ok: true }))
  return app
}
