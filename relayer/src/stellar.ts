import { Account, BASE_FEE, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk'
import type { Config } from './config.js'
import { type RedeemBody, proofScVal, signalsScVal } from './proof.js'

export type RedeemCode =
  | 'BAD_INPUT'
  | 'UNKNOWN_ROOT'
  | 'WRONG_PERIOD'
  | 'UNKNOWN_MERCHANT'
  | 'NULLIFIER_USED'
  | 'INVALID_PROOF'
  | 'PAYMENT_FAILED'
  | 'NETWORK'
  | 'PENDING'

export class RedeemError extends Error {
  constructor(
    readonly code: RedeemCode,
    message: string,
    readonly txHash?: string,
    /** NULLIFIER_USED: which coupons of the request (0-based) are spent. */
    readonly spent?: number[],
  ) {
    super(message)
  }
}

export type Redeem = (body: RedeemBody) => Promise<{ txHash: string; amount: string }>

// Consortium error numbers (contracts/consortium/src/lib.rs) -> API codes (docs/relayer-api.md).
const CONTRACT_ERRORS: Record<number, RedeemCode> = {
  2: 'BAD_INPUT',
  3: 'UNKNOWN_ROOT',
  4: 'BAD_INPUT',
  5: 'BAD_INPUT',
  6: 'WRONG_PERIOD',
  7: 'UNKNOWN_MERCHANT',
  8: 'BAD_INPUT',
  9: 'BAD_INPUT',
  10: 'NULLIFIER_USED',
  11: 'INVALID_PROOF',
}

export function mapSimulationError(error: string): RedeemError {
  // The token's own errors also look like Error(Contract, #n), so check for transfer_from first.
  if (error.includes('transfer_from')) {
    return new RedeemError('PAYMENT_FAILED', 'An organization could not pay (allowance or balance). Nothing was paid.')
  }
  // Points that are not on the curve make the host function fail before the contract can answer.
  if (error.includes('Error(Crypto,')) return new RedeemError('INVALID_PROOF', 'malformed proof')
  const n = Number(/Error\(Contract, #(\d+)\)/.exec(error)?.[1])
  const code = CONTRACT_ERRORS[n]
  return code ? new RedeemError(code, `contract error #${n}`) : new RedeemError('NETWORK', `simulation failed: ${error.slice(0, 500)}`)
}

export function makeRedeem(config: Config): Redeem {
  const server = new rpc.Server(config.STELLAR_RPC_URL)
  const keypair = Keypair.fromSecret(config.RELAYER_SECRET_KEY)
  const contract = new Contract(config.CONSORTIUM_CONTRACT_ID)

  // A phone that lost an earlier answer may mix spent and unspent coupons; tell it which ones are gone.
  const spentCoupons = async (signals: string[]): Promise<number[] | undefined> => {
    const nullifiers = signals.slice(6).filter((s) => BigInt(s) !== 0n)
    try {
      const spent = await Promise.all(
        nullifiers.map(async (n) => {
          const tx = new TransactionBuilder(new Account(keypair.publicKey(), '0'), { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
            .addOperation(contract.call('is_spent', nativeToScVal(BigInt(n), { type: 'u256' })))
            .setTimeout(30)
            .build()
          const sim = await server.simulateTransaction(tx)
          if (rpc.Api.isSimulationError(sim) || !sim.result) throw new Error('is_spent failed')
          return scValToNative(sim.result.retval) === true
        }),
      )
      return spent.flatMap((s, i) => (s ? [i] : []))
    } catch {
      return undefined
    }
  }

  const submit: Redeem = async (body) => {
    const account = await server.getAccount(keypair.publicKey())
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
      .addOperation(contract.call('redeem', proofScVal(body.proof), signalsScVal(body.publicSignals)))
      .setTimeout(30)
      .build()

    // Simulation runs every contract check for free; we only pay a fee for txs that will succeed.
    const sim = await server.simulateTransaction(tx)
    if (rpc.Api.isSimulationError(sim)) {
      const err = mapSimulationError(sim.error)
      if (err.code !== 'NULLIFIER_USED') throw err
      throw new RedeemError(err.code, err.message, undefined, await spentCoupons(body.publicSignals))
    }

    const prepared = rpc.assembleTransaction(tx, sim).build()
    prepared.sign(keypair)
    const sent = await server.sendTransaction(prepared)
    // TRY_AGAIN_LATER also means the network did not take it: nothing to wait for.
    if (sent.status === 'ERROR' || sent.status === 'TRY_AGAIN_LATER') throw new RedeemError('NETWORK', 'transaction rejected by the network')

    const result = await server.pollTransaction(sent.hash, { attempts: 30 })
    // Sent but not seen in ~30 s: it may still land, so don't report a failure the market won't see.
    if (result.status === rpc.Api.GetTransactionStatus.NOT_FOUND) {
      throw new RedeemError('PENDING', 'sent, confirmation is slow', sent.hash)
    }
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new RedeemError('NETWORK', `transaction ${result.status}`)
    }
    const amount = result.returnValue ? String(scValToNative(result.returnValue)) : '0'
    return { txHash: sent.hash, amount }
  }
  // One submission at a time: concurrent txs from one account would reuse a sequence number.
  return serialize(submit)
}

// shortcut: a single in-process queue, fine for one relayer instance; use channel accounts to scale.
export function serialize<A, R>(fn: (arg: A) => Promise<R>): (arg: A) => Promise<R> {
  let queue: Promise<unknown> = Promise.resolve()
  return (arg) => {
    const run = queue.then(() => fn(arg))
    queue = run.catch(() => {})
    return run
  }
}

export type Payment = { txHash: string; ledger: number; at: string; merchantId: number; count: number; amount: string }
export type Payments = (merchantId?: number) => Promise<Payment[]>

const PAGE = 100
export async function allPages<E>(size: number, get: (cursor?: string) => Promise<{ events: E[]; cursor: string }>): Promise<E[]> {
  const all: E[] = []
  let cursor: string | undefined
  for (;;) {
    const page = await get(cursor)
    all.push(...page.events)
    if (page.events.length < size) return all
    cursor = page.cursor
  }
}

// Redeemed events for one market, newest first. Topics: ["redeemed", merchantId], data: { amount, count }.
export function makePayments(config: Config): Payments {
  const server = new rpc.Server(config.STELLAR_RPC_URL)
  return async (merchantId) => {
    const { sequence } = await server.getLatestLedger()
    const filters: rpc.Api.EventFilter[] = [
      {
        type: 'contract',
        contractIds: [config.CONSORTIUM_CONTRACT_ID],
        topics: [[xdr.ScVal.scvSymbol('redeemed').toXDR('base64'), merchantId === undefined ? '*' : nativeToScVal(merchantId, { type: 'u32' }).toXDR('base64')]],
      },
    ]
    // ~14 h: the most ledgers the RPC scans per request. Pages come oldest first, so read them all.
    const events = await allPages(PAGE, (cursor) =>
      server.getEvents(cursor ? { cursor, filters, limit: PAGE } : { startLedger: Math.max(1, sequence - 10_000), filters, limit: PAGE }),
    )
    return events
      .map((e) => {
        const v = scValToNative(e.value) as { amount: bigint; count: number }
        const merchant = Number(scValToNative(e.topic[1]!))
        return { txHash: e.txHash, ledger: e.ledger, at: e.ledgerClosedAt, merchantId: merchant, count: Number(v.count), amount: String(v.amount) }
      })
      .reverse()
  }
}

export type OrgFunds = { address: string; balance: string; allowance: string }
export type Funds = (orgs: string[], token: string) => Promise<OrgFunds[]>

// Each organization's token balance and what the Consortium may still pull (read-only simulations, no fee).
export function makeFunds(config: Config): Funds {
  const server = new rpc.Server(config.STELLAR_RPC_URL)
  const source = Keypair.fromSecret(config.RELAYER_SECRET_KEY).publicKey()
  const read = async (token: string, fn: string, args: xdr.ScVal[]) => {
    const tx = new TransactionBuilder(await server.getAccount(source), { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
      .addOperation(new Contract(token).call(fn, ...args))
      .setTimeout(30)
      .build()
    const sim = await server.simulateTransaction(tx)
    if (rpc.Api.isSimulationError(sim) || !sim.result) throw new Error(`${fn} failed`)
    return String(scValToNative(sim.result.retval))
  }
  const addr = (a: string) => nativeToScVal(a, { type: 'address' })
  return (orgs, token) =>
    Promise.all(
      orgs.map(async (address) => ({
        address,
        balance: await read(token, 'balance', [addr(address)]),
        allowance: await read(token, 'allowance', [addr(address), addr(config.CONSORTIUM_CONTRACT_ID)]),
      })),
    )
}
