import type { CSSProperties } from 'react'
import { type DemoConfig, EXPLORER, type Payment, split, usdc } from './api'

// One payment in its own box: amount, coupons, and who paid how much (the frame is green for the
// first organization's share and amber for the rest, like the logo).
export function PaymentItem({ config, payment: p, to }: { config: DemoConfig; payment: Payment; to?: string }) {
  const parts = split(config, BigInt(p.amount))
  return (
    <li className="payment" style={{ '--first-share': `${config.orgs[0]!.shareBps / 100}%` } as CSSProperties}>
      <div className="row">
        <strong>{usdc(p.amount, config.decimals)}</strong>
        <span className="muted small">{new Date(p.at).toLocaleTimeString()}</span>
      </div>
      <div className="muted small">
        {to && `${to} · `}
        {p.count} coupon{p.count > 1 ? 's' : ''}
      </div>
      <div className="row small shares">
        {parts.map((s) => (
          <span key={s.name}>
            {s.name} {usdc(s.amount, config.decimals)}
          </span>
        ))}
      </div>
      <a className="small" href={EXPLORER + p.txHash} target="_blank" rel="noreferrer">
        See it on the explorer
      </a>
    </li>
  )
}
