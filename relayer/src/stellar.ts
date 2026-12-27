import { BASE_FEE, Contract, Keypair, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from '@stellar/stellar-sdk'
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
  const n = Number(/Error\(Contract, #(\d+)\)/.exec(error)?.[1])
  const code = CONTRACT_ERRORS[n]
  return code ? new RedeemError(code, `contract error #${n}`) : new RedeemError('NETWORK', `simulation failed: ${error.slice(0, 500)}`)
}

export function makeRedeem(config: Config): Redeem {
  const server = new rpc.Server(config.STELLAR_RPC_URL)
  const keypair = Keypair.fromSecret(config.RELAYER_SECRET_KEY)
  const contract = new Contract(config.CONSORTIUM_CONTRACT_ID)

  const submit: Redeem = async (body) => {
    const account = await server.getAccount(keypair.publicKey())
    const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: config.networkPassphrase })
      .addOperation(contract.call('redeem', proofScVal(body.proof), signalsScVal(body.publicSignals)))
      .setTimeout(30)
      .build()

    // Simulation runs every contract check for free; we only pay a fee for txs that will succeed.
    const sim = await server.simulateTransaction(tx)
    if (rpc.Api.isSimulationError(sim)) throw mapSimulationError(sim.error)

    const prepared = rpc.assembleTransaction(tx, sim).build()
    prepared.sign(keypair)
    const sent = await server.sendTransaction(prepared)
    if (sent.status === 'ERROR') throw new RedeemError('NETWORK', 'transaction rejected by the network')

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

// Redeemed events for one market, newest first. Topics: ["redeemed", merchantId], data: { amount, count }.
export function makePayments(config: Config): Payments {
  const server = new rpc.Server(config.STELLAR_RPC_URL)
  return async (merchantId) => {
    const { sequence } = await server.getLatestLedger()
    const res = await server.getEvents({
      startLedger: Math.max(1, sequence - 10_000), // ~14 h, inside the public RPC's event retention
      filters: [
        {
          type: 'contract',
          contractIds: [config.CONSORTIUM_CONTRACT_ID],
          topics: [[xdr.ScVal.scvSymbol('redeemed').toXDR('base64'), merchantId === undefined ? '*' : nativeToScVal(merchantId, { type: 'u32' }).toXDR('base64')]],
        },
      ],
      limit: 100,
    })
    return res.events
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
