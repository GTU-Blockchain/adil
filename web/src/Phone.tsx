import { useEffect, useState } from 'react'
import { ApiError, type DemoConfig, EXPLORER, api, currentPeriod, nextCoupons, split, usdc } from './api'
import { type Household, forgetHousehold, freeCoupons, loadHousehold, onHouseholdChange, randomSecret, saveHousehold } from './household'
import { confirmWithPasskey, createPasskey, passkeySupported } from './passkey'

const zk = () => import('./zk')

type Step =
  | { kind: 'idle' }
  | { kind: 'working'; label: string }
  | { kind: 'paid'; market: string; txHash: string; amount: string; ms: number; pending?: boolean }
  | { kind: 'error'; message: string }

const MESSAGES: Record<string, string> = {
  NULLIFIER_USED: 'Rejected by the contract: these coupons were already used. No money moved.',
  WRONG_PERIOD: 'The week just changed. Open the payment link again.',
  UNKNOWN_ROOT: 'The registration list changed. Try again.',
  UNKNOWN_MERCHANT: 'This market is not approved by the organizations.',
  INVALID_PROOF: 'Rejected by the contract: the proof is not valid.',
  PAYMENT_FAILED: "An organization couldn't pay (its allowance ran out). Nothing was paid.",
}
// The market's link is for one payment. Once it's used, take it out of the address, or a reload offers it again.
const dropLink = () => history.replaceState(null, '', '#phone')
const leavePayment = () => {
  dropLink()
  dispatchEvent(new HashChangeEvent('hashchange')) // replaceState doesn't fire it; App reads the route from it
}

const describe = (e: unknown) =>
  e instanceof DOMException && e.name === 'NotAllowedError'
    ? 'Payment not confirmed.'
    : e instanceof ApiError ? (MESSAGES[e.code] ?? e.message) : e instanceof Error ? e.message : String(e)

export function Phone({ config, merchantId, count }: { config: DemoConfig; merchantId?: number; count?: number }) {
  const [h, setH] = useState<Household | null>(loadHousehold)
  const [step, setStep] = useState<Step>({ kind: 'idle' })
  const [canPasskey, setCanPasskey] = useState(false)
  const [askForget, setAskForget] = useState(false)
  useEffect(() => {
    passkeySupported().then(setCanPasskey)
  }, [])
  useEffect(() => onHouseholdChange(() => setH(loadHousehold())), [])
  // A new QR in the same tab: don't show the last payment's result as if it were this one's.
  const request = `${merchantId}/${count}`
  const [shownFor, setShownFor] = useState(request)
  if (shownFor !== request) {
    setShownFor(request)
    if (step.kind !== 'working') setStep({ kind: 'idle' })
  }
  const update = (next: Household) => {
    saveHousehold(next)
    setH(next)
  }

  // Waiting for the registration center: poll until it approves and tells us N.
  useEffect(() => {
    if (!h || h.N !== undefined) return
    const t = setInterval(async () => {
      const r = await api.registration(h.commitment).catch(() => null)
      if (r?.status === 'approved') update({ ...h, N: r.N, activeFrom: r.activeFrom })
      // The center's list was reset while we waited: ask again instead of waiting forever.
      if (r?.status === 'unknown') await api.register(h.commitment).catch(() => null)
    }, 3000)
    return () => clearInterval(t)
  }, [h])

  async function register() {
    setStep({ kind: 'working', label: 'Creating your private key…' })
    try {
      const secret = randomSecret()
      const commitment = (await (await zk()).commitmentHash(secret)).toString()
      const next: Household = { secret: secret.toString(), commitment, used: {} }
      await api.register(commitment)
      update(next)
      setStep({ kind: 'idle' })
    } catch (e) {
      setStep({ kind: 'error', message: describe(e) })
    }
  }

  async function pay(ks: number[]) {
    if (!h || merchantId === undefined) return
    try {
      if (h.passkeyId) {
        setStep({ kind: 'working', label: 'Confirm with your fingerprint, face or screen lock…' })
        await confirmWithPasskey(h.passkeyId)
      }
      setStep({ kind: 'working', label: 'Making the proof on this device…' })
      const { proof, publicSignals, ms } = await (await zk()).prove(h, config, merchantId, ks)
      setStep({ kind: 'working', label: 'Sending…' })
      const period = currentPeriod(config)
      const withLast = { ...h, last: { proof, publicSignals } }
      update(withLast)
      const markUsed = (spent: number[]) => update({ ...withLast, used: { ...h.used, [period]: [...(h.used[period] ?? []), ...spent] } })
      try {
        const r = await api.redeem({ proof, publicSignals })
        // Pending may never land, so don't count the coupons as used: if it did, the contract rejects them next time.
        if (r.status !== 'pending') {
          markUsed(ks)
          dropLink()
        }
        const amount = r.amount ?? String(BigInt(config.couponValue) * BigInt(ks.length))
        setStep({ kind: 'paid', market: config.merchants[merchantId]?.name ?? 'Paid', txHash: r.txHash, amount, ms, pending: r.status === 'pending' })
      } catch (e) {
        if (e instanceof ApiError && e.code === 'NULLIFIER_USED') {
          markUsed(e.spent ? ks.filter((_, i) => e.spent!.includes(i)) : ks)
        }
        throw e
      }
    } catch (e) {
      setStep({ kind: 'error', message: describe(e) })
    }
  }

  async function addPasskey() {
    if (!h) return
    try {
      update({ ...h, passkeyId: await createPasskey() })
      setStep({ kind: 'idle' })
    } catch (e) {
      setStep({ kind: 'error', message: e instanceof DOMException ? 'Passkey was not created.' : describe(e) })
    }
  }

  async function sendAgain() {
    if (!h?.last) return
    setStep({ kind: 'working', label: 'Sending the last payment again…' })
    try {
      await api.redeem(h.last)
      setStep({ kind: 'error', message: 'The contract accepted it. This should never happen.' })
    } catch (e) {
      setStep({ kind: 'error', message: describe(e) })
    }
  }

  if (!h) {
    return (
      <section className="card">
        <h2>Register this phone</h2>
        <p>Your phone makes a private key that never leaves it. The registration center only gets a code made from it.</p>
        <button onClick={register} disabled={step.kind === 'working'}>
          Get my registration code
        </button>
        <Status step={step} />
      </section>
    )
  }

  if (h.N === undefined) {
    return (
      <section className="card">
        <h2>Show this code at the registration center</h2>
        <p className="code">{h.commitment.slice(0, 6)}…{h.commitment.slice(-6)}</p>
        <p className="muted">Waiting for approval. This page updates by itself.</p>
        <details>
          <summary>Full code</summary>
          <p className="mono">{h.commitment}</p>
        </details>
      </section>
    )
  }

  const period = currentPeriod(config)
  const free = freeCoupons(h, period)
  const market = merchantId !== undefined ? config.merchants[merchantId] : undefined
  const amount = BigInt(config.couponValue) * BigInt(count ?? 0)

  return (
    <>
      <section className="card">
        <p className="muted">This week</p>
        <p className="big">
          {free.length} of {h.N} coupons left
        </p>
        {period < h.activeFrom! && <p className="muted">Your registration starts next week.</p>}
        {h.passkeyId ? (
          <p className="muted small">Payments are confirmed with your passkey.</p>
        ) : (
          canPasskey && (
            <button className="secondary" onClick={addPasskey} disabled={step.kind === 'working'}>
              Confirm payments with fingerprint or face
            </button>
          )
        )}
      </section>

      {step.kind === 'paid' ? (
        <section className="card">
          <h2>{step.market}</h2>
          <p className="big ok">
            {step.pending ? 'Sent' : 'Paid'} {usdc(step.amount, config.decimals)}
          </p>
          {step.pending && <p className="muted">The network is slow to confirm. Check the explorer in a minute. If it didn't go through, pay again: the same coupons can't be paid twice.</p>}
          <ul className="split">
            {split(config, BigInt(step.amount)).map((s) => (
              <li key={s.name}>
                {s.name} paid {usdc(s.amount, config.decimals)}
              </li>
            ))}
          </ul>
          <p className="muted">
            Proof made on this device in {(step.ms / 1000).toFixed(1)} s. The payment is public, but it doesn't show which household paid.
          </p>
          <a href={EXPLORER + step.txHash} target="_blank" rel="noreferrer">
            See it on the explorer
          </a>
          <button
            onClick={() => {
              setStep({ kind: 'idle' })
              leavePayment()
            }}
          >
            Done
          </button>
        </section>
      ) : market && count ? (
        <section className="card">
          <h2>{market.name}</h2>
          <p className="big">
            {count} coupon{count > 1 ? 's' : ''} · {usdc(amount, config.decimals)}
          </p>
          <ul className="split">
            {split(config, amount).map((s) => (
              <li key={s.name}>
                {s.name} pays {usdc(s.amount, config.decimals)}
              </li>
            ))}
          </ul>
          {free.length >= count ? (
            <button onClick={() => pay(free.slice(0, count))} disabled={step.kind === 'working'}>
              Pay with {count} coupon{count > 1 ? 's' : ''}
            </button>
          ) : (
            <>
              <p className="warn">
                Only {free.length} coupon{free.length === 1 ? '' : 's'} left this week. Your phone can't make a proof for {count}.
              </p>
              <button className="secondary" onClick={() => pay([...free, ...Array.from({ length: count - free.length }, (_, i) => h.N! + i)])} disabled={step.kind === 'working'}>
                Try anyway
              </button>
            </>
          )}
          <Status step={step} />
        </section>
      ) : (
        <section className="card">
          {free.length === 0 && period >= h.activeFrom! ? (
            <p>You've used all your coupons this week. New ones arrive on {nextCoupons(config)}.</p>
          ) : (
            <p>To pay, open your phone's camera app and point it at the market's QR code.</p>
          )}
          <Status step={step} />
        </section>
      )}

      <details className="dev">
        <summary>Demo tools</summary>
        <button className="secondary" onClick={sendAgain} disabled={!h.last || step.kind === 'working'}>
          Send the last payment again
        </button>
        {/* Asked on the page, not with confirm(): browsers can block dialogs, and then the button did nothing. */}
        {askForget ? (
          <>
            <p className="warn">Forget this phone? You would need to register again.</p>
            <button
              onClick={() => {
                forgetHousehold()
                setH(null)
                setAskForget(false)
                setStep({ kind: 'idle' })
                leavePayment()
              }}
            >
              Yes, forget it
            </button>
            <button className="secondary" onClick={() => setAskForget(false)}>
              Keep it
            </button>
          </>
        ) : (
          <button className="secondary" onClick={() => setAskForget(true)} disabled={step.kind === 'working'}>
            Forget this phone
          </button>
        )}
      </details>
    </>
  )
}

function Status({ step }: { step: Step }) {
  if (step.kind === 'working') return <p className="muted" aria-live="polite">{step.label}</p>
  if (step.kind === 'error') return <p className="warn" role="alert">{step.message}</p>
  return null
}
