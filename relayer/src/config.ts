import { Networks } from '@stellar/stellar-sdk'
import { z } from 'zod'

const Env = z.object({
  PORT: z.coerce.number().default(8787),
  STELLAR_NETWORK: z.enum(['testnet']).default('testnet'),
  STELLAR_RPC_URL: z.url().default('https://soroban-testnet.stellar.org'),
  RELAYER_SECRET_KEY: z.string().regex(/^S[A-Z2-7]{55}$/, 'Stellar secret key (S...)'),
  CONSORTIUM_CONTRACT_ID: z.string().regex(/^C[A-Z2-7]{55}$/, 'contract id (C...)'),
  CORS_ORIGIN: z.string().default('*'),
  DEMO_CONFIG_PATH: z.string().default(new URL('../../scripts/data/demo.json', import.meta.url).pathname),
  REGISTRY_PATH: z.string().default(new URL('../../scripts/data/registry.json', import.meta.url).pathname),
})

export type Config = z.infer<typeof Env> & { networkPassphrase: string }

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Env.safeParse(env)
  if (!parsed.success) {
    // Names only: never echo values, they include the secret key.
    const fields = parsed.error.issues.map((i) => i.path.join('.')).join(', ')
    throw new Error(`relayer/.env is missing or invalid: ${fields}`)
  }
  return { ...parsed.data, networkPassphrase: Networks.TESTNET }
}
