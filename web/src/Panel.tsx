import { useEffect, useState } from 'react'
import { type DemoConfig, EXPLORER, type OrgFunds, type Payment, api, split, usdc } from './api'

// For the organizations: funds, remaining allowance, households and every payment with its split.
// Shows who was paid, never which household paid.
export function Panel({ config }: { config: DemoConfig }) {
  const [funds, setFunds] = useState<OrgFunds[]>([])
  const [households, setHouseholds] = useState<number | null>(null)
  const [payments, setPayments] = useState<Payment[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    const load = () =>
      Promise.all([api.orgs(), api.payments()])
        .then(([o, p]) => {
          if (!live) return
          setFunds(o.orgs)
          setHouseholds(o.households)
          setPayments(p.payments)
          setError('')
        })
        .catch((e) => live && setError(e.message))
    load()
    const t = setInterval(load, 5000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [])

  const fmt = (v: string | bigint) => usdc(v, config.decimals)
  const total = payments.reduce((sum, p) => sum + BigInt(p.amount), 0n)
  const coupons = payments.reduce((sum, p) => sum + p.count, 0)
  const paidBy = split(config, total)

  return (
    <>
      <section className="card">
        <h2>Consortium</h2>
        {error && <p className="warn">{error}</p>}
        <dl className="stats">
          <div>
            <dt>Households</dt>
            <dd>{households ?? '…'}</dd>
          </div>
          <div>
            <dt>Coupons used</dt>
            <dd>{coupons}</dd>
          </div>
          <div>
            <dt>Paid to markets</dt>
            <dd>{fmt(total)}</dd>
          </div>
        </dl>
        <p className="muted small">
          Coupon {fmt(config.couponValue)}. Rules are fixed in the{' '}
          <a href={`https://stellar.expert/explorer/testnet/contract/${config.consortium}`} target="_blank" rel="noreferrer">
            contract
          </a>
          ; nobody can change the split or the coupon value.
        </p>
      </section>

      {config.orgs.map((o, i) => {
        const f = funds.find((x) => x.address === o.address)
        return (
          <section className="card" key={o.address}>
            <h2>
              {o.name} <span className="muted small">pays {o.shareBps / 100}%</span>
            </h2>
            <dl className="stats">
              <div>
                <dt>Balance</dt>
                <dd>{f ? fmt(f.balance) : '…'}</dd>
              </div>
              <div>
                <dt>Contract may still pull</dt>
                <dd>{f ? fmt(f.allowance) : '…'}</dd>
              </div>
              <div>
                <dt>Paid</dt>
                <dd>{fmt(paidBy[i]!.amount)}</dd>
              </div>
            </dl>
          </section>
        )
      })}

      <section className="card">
        <h2>Payments</h2>
        {payments.length === 0 && !error && <p className="muted">None in the last ~14 hours.</p>}
        <ul className="payments">
          {payments.map((p) => (
            <li key={p.txHash}>
              <strong>{fmt(p.amount)}</strong> to {config.merchants[p.merchantId]?.name ?? `market ${p.merchantId}`} · {p.count} coupon
              {p.count > 1 ? 's' : ''} · {new Date(p.at).toLocaleTimeString()}
              <br />
              <span className="muted">
                {split(config, BigInt(p.amount))
                  .map((s) => `${s.name} ${fmt(s.amount)}`)
                  .join(' · ')}
              </span>{' '}
              <a href={EXPLORER + p.txHash} target="_blank" rel="noreferrer">
                explorer
              </a>
            </li>
          ))}
        </ul>
        <p className="muted small">Shows the market paid, never the household. Payments and totals cover the last ~14 hours.</p>
      </section>
    </>
  )
}
