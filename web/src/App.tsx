import { useEffect, useState } from 'react'
import { type DemoConfig, api } from './api'
import { Market } from './Market'
import { Panel } from './Panel'
import { Phone } from './Phone'

// Routes: #panel, #phone, #pay?m=<merchant>&c=<coupons> (opened from the market QR), #market?m=<merchant>
function parseHash() {
  const [route, query = ''] = location.hash.slice(1).split('?')
  const q = new URLSearchParams(query)
  const num = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined)
  return { route: route || 'home', m: num('m'), c: num('c') }
}

// Set by `npm run demo`. The page answers only on the computer that runs the demo, so other devices don't get the link.
const approvePage =
  import.meta.env.VITE_APPROVE_PORT && location.hostname === 'localhost' ? `http://localhost:${import.meta.env.VITE_APPROVE_PORT}` : undefined

export default function App() {
  const [hash, setHash] = useState(parseHash)
  const [config, setConfig] = useState<DemoConfig | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const on = () => setHash(parseHash())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  useEffect(() => {
    api.config().then(setConfig, (e) => setError(e.message))
  }, [])

  return (
    <main>
      <header>
        <a href="#" className="brand">
          <img src="/favicon.svg" alt="" width="32" height="32" />
          Evenhand
        </a>
        <span className="muted small">testnet demo</span>
      </header>
      {error && <p className="warn">{error}</p>}
      {config && <Route config={config} {...hash} />}
    </main>
  )
}

function Route({ config, route, m, c }: { config: DemoConfig; route: string; m?: number; c?: number }) {
  const validCount = c !== undefined && Number.isInteger(c) && c >= 1 && c <= 5 ? c : undefined
  if (route === 'pay' || route === 'phone') return <Phone config={config} merchantId={m} count={validCount} />
  if (route === 'market' && m !== undefined) return <Market config={config} merchantId={m} />
  if (route === 'panel') return <Panel config={config} />
  return (
    <section className="card">
      <h2>Who is using this screen?</h2>
      <a className="button" href="#phone">
        A household (phone)
      </a>
      {approvePage && (
        <a className="button secondary" href={approvePage} target="_blank" rel="noreferrer">
          Approve households
        </a>
      )}
      {Object.entries(config.merchants).map(([id, mk]) => (
        <a key={id} className="button secondary" href={`#market?m=${id}`}>
          Market: {mk.name}
        </a>
      ))}
      <a className="button secondary" href="#panel">
        The organizations (panel)
      </a>
    </section>
  )
}
