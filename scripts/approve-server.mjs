// Approval page: whoever the organizations appoint sees waiting codes and approves them one by one.
//   node scripts/approve-server.mjs      http://localhost:8788 (APPROVE_PORT); npm run demo starts it
// It has no login, so it listens on this computer only: nobody on the network can approve themselves.
// Approving runs scripts/register.mjs, which signs with the evenhand-registrar identity.
import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const PORT = Number(process.env.APPROVE_PORT ?? 8788)
const HOSTS = [`localhost:${PORT}`, `127.0.0.1:${PORT}`]
const root = fileURLToPath(new URL('..', import.meta.url))
const REGISTRY = root + 'scripts/data/registry.json'
const registry = () => (existsSync(REGISTRY) ? JSON.parse(readFileSync(REGISTRY, 'utf8')) : { households: {}, pending: [] })
const MAX_COUPONS_PER_WEEK = 10

const run = promisify(execFile)
let queue = Promise.resolve() // one list change at a time
function approve(commitment, n) {
  const job = queue.then(async () => {
    if (!registry().pending.includes(commitment)) throw new Error('This code is not waiting any more.')
    await run('node', ['scripts/register.mjs', 'approve', String(n), commitment], { cwd: root })
  })
  queue = job.catch(() => {})
  return job
}

const page = () => `<!doctype html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Evenhand: approve households</title><link rel="icon" type="image/svg+xml" href="/logo.svg">
<style>${readFileSync(root + 'web/src/index.css', 'utf8')}
.code { font-size: 1.3rem; } li.item { padding: 0.9rem 0; border-top: 1px solid var(--line); } ul { list-style: none; padding: 0; margin: 0.5rem 0 0; }</style></head>
<body><main>
<header><span class="brand"><img src="/logo.svg" alt="" width="32" height="32">Evenhand</span><span class="muted small">testnet demo</span></header>
<section class="card"><h2>Approve households</h2>
<p class="muted small">For whoever the organizations appoint. Compare the code with the one on the household's phone. No names are asked or stored.</p>
<p class="warn" id="error" role="alert"></p><p class="muted" id="none">Nobody is waiting. New codes show up here by themselves.</p><ul id="waiting"></ul></section>
<section class="card"><h2>Approved</h2><p class="muted" id="noneYet">None yet.</p><ul id="approved"></ul></section>
</main><script>
const $ = (id) => document.getElementById(id), short = (c) => c.slice(0, 6) + '…' + c.slice(-6)
const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
const rows = new Map()
function row(c) {
  const select = el('select', {}, ...Array.from({ length: ${MAX_COUPONS_PER_WEEK} }, (_, i) => el('option', { value: i + 1, textContent: i + 1, selected: i === 3 })))
  const button = el('button', { textContent: 'Approve' })
  button.onclick = async () => {
    button.disabled = select.disabled = true; button.textContent = 'Writing the new list to the contract…'; $('error').textContent = ''
    const r = await fetch('/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ commitment: c, n: Number(select.value) }) }).then((r) => r.json(), () => ({ error: 'The demo is not running.' }))
    if (r.error) { $('error').textContent = r.error; button.disabled = select.disabled = false; button.textContent = 'Approve' }
    load()
  }
  return el('li', { className: 'item' }, el('p', { className: 'code', textContent: short(c) }), el('label', { className: 'row' }, 'Coupons a week', select), button)
}
async function load() {
  const d = await fetch('/list').then((r) => r.json(), () => null)
  if (!d?.pending) return
  for (const [c, li] of rows) if (!d.pending.includes(c)) { li.remove(); rows.delete(c) }
  for (const c of d.pending) if (!rows.has(c)) { rows.set(c, row(c)); $('waiting').append(rows.get(c)) }
  $('none').hidden = d.pending.length > 0; $('noneYet').hidden = d.approved.length > 0
  $('approved').replaceChildren(...d.approved.map((h) => el('li', { className: 'item row' }, el('span', { className: 'mono', textContent: short(h.commitment) }), el('span', { textContent: h.N + ' coupons a week' }))))
}
load(); setInterval(load, 2000)
</script></body></html>`

const server = createServer(async (req, res) => {
  const send = (status, body, type = 'application/json') => res.writeHead(status, { 'Content-Type': type, 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' }).end(type === 'application/json' ? JSON.stringify(body) : body)
  try {
    // Another website open in this browser must not be able to reach the page or approve anyone.
    if (!HOSTS.includes(req.headers.host)) return send(403, { error: 'open this page on this computer' })
    if (req.method === 'GET' && req.url === '/') return send(200, page(), 'text/html; charset=utf-8')
    if (req.method === 'GET' && req.url === '/logo.svg') return send(200, readFileSync(root + 'web/public/favicon.svg'), 'image/svg+xml')
    if (req.method === 'GET' && req.url === '/list') {
      const { pending, households } = registry()
      return send(200, { pending, approved: Object.entries(households).map(([commitment, h]) => ({ commitment, N: h.N })).reverse() })
    }
    if (req.method === 'POST' && req.url === '/approve') {
      if (!HOSTS.some((h) => req.headers.origin === `http://${h}`)) return send(403, { error: 'wrong origin' })
      let body = ''
      for await (const chunk of req) if ((body += chunk).length > 1000) return send(413, { error: 'too large' })
      const { commitment, n } = JSON.parse(body)
      if (typeof commitment !== 'string' || !/^\d{1,78}$/.test(commitment) || !Number.isInteger(n) || n < 1 || n > MAX_COUPONS_PER_WEEK) return send(400, { error: 'bad request' })
      await approve(commitment, n)
      return send(200, { ok: true })
    }
    send(404, { error: 'not found' })
  } catch (err) {
    console.error(err)
    send(500, { error: err.stderr ? 'The contract did not take the new list. Try again.' : err.message })
  }
})
server.listen(PORT, '127.0.0.1', () => console.log(`approval page on http://localhost:${PORT}`))
