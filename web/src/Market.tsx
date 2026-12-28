import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { type DemoConfig, type Payment, api, usdc } from './api'
import { PaymentItem } from './PaymentItem'

export function Market({ config, merchantId }: { config: DemoConfig; merchantId: number }) {
  const market = config.merchants[merchantId]
  const [count, setCount] = useState(3)
  const [qr, setQr] = useState('')
  const [payments, setPayments] = useState<Payment[]>([])
  const [error, setError] = useState('')
  // The QR is a plain link: the phone's own camera opens it, no scanner app needed.
  const link = `${location.origin}${location.pathname}#pay?m=${merchantId}&c=${count}`

  useEffect(() => {
    QRCode.toDataURL(link, { margin: 1, width: 320 }).then(setQr)
  }, [link])

  useEffect(() => {
    let live = true
    const load = () =>
      api
        .payments(merchantId)
        .then((r) => live && (setPayments(r.payments), setError('')))
        .catch((e) => live && setError(e.message))
    load()
    const t = setInterval(load, 4000)
    return () => {
      live = false
      clearInterval(t)
    }
  }, [merchantId])

  if (!market) return <p className="warn">Unknown market {merchantId}.</p>
  const amount = BigInt(config.couponValue) * BigInt(count)

  return (
    <>
      <section className="card">
        <h2>{market.name}</h2>
        <label className="row">
          Coupons
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} · {usdc(BigInt(config.couponValue) * BigInt(n), config.decimals)}
              </option>
            ))}
          </select>
        </label>
        {qr && <img className="qr" src={qr} alt={`Payment QR for ${usdc(amount, config.decimals)}`} />}
        <p className="muted small">
          No phone at hand? Open the payment here:{' '}
          <a className="mono" href={link} target="_blank" rel="noreferrer">
            {link}
          </a>
        </p>
      </section>

      <section className="card">
        <h2>Payments</h2>
        <p className="muted small">Last ~14 hours.</p>
        {error && <p className="warn">{error}</p>}
        {payments.length === 0 && !error && <p className="muted">None yet. They show up here a few seconds after the phone pays.</p>}
        <ul className="payments">
          {payments.map((p) => (
            <PaymentItem key={p.txHash} config={config} payment={p} />
          ))}
        </ul>
      </section>
    </>
  )
}
