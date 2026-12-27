# Relayer API (draft)

Contract between `web/` and `relayer/`. If you change one, update both and this file in the same PR.

Base URL (local): `http://localhost:8787`

## `GET /health`

`200 { "ok": true }`

## `POST /redeem`

Submits a Consortium `redeem` tx for the household and pays the fee.

Request:

```json
{
  "proof": { "pi_a": [], "pi_b": [], "pi_c": [] },
  "publicSignals": ["root", "category", "period", "consortiumId", "merchantId", "count", "n0", "n1", "n2", "n3", "n4"]
}
```

`proof` and `publicSignals` are snarkjs output as-is. Public signal order is fixed by the circuit.

What the relayer sends to the contract (built, `contracts/consortium`):

```
redeem(proof: Proof, public_inputs: Vec<U256>) -> Result<i128, Error>   // returns amount paid, token units
Proof = { a: BytesN<64>, b: BytesN<128>, c: BytesN<64> }
```

- `public_inputs` = `publicSignals` as decimal `u256`, unchanged.
- `a`, `c` = G1 `x‖y`; `b` = G2 `x.c1‖x.c0‖y.c1‖y.c0` (snarkjs JSON gives `[c0, c1]`); 32-byte big-endian each. Reference: `contracts/scripts/to-cli-args.mjs`.
- No auth needed: any account can submit; the proof is the authorization.

Response:

- `200 { "txHash": "...", "amount": "300000000" }`
- `400 { "error": "...", "code": "<name below>" }`: bad input (checked before any network call) or a contract rejection
- `502 { "code": "NETWORK" }`: RPC unreachable or tx failed after submission; safe to retry (a coupon is only marked spent if the tx succeeded)

| Contract error | # | `code` |
| --- | --- | --- |
| BadInputs | 2 | `BAD_INPUT` |
| UnknownRoot | 3 | `UNKNOWN_ROOT` (phone has an old Merkle path: refetch) |
| WrongCategory / WrongConsortium | 4 / 5 | `BAD_INPUT` |
| WrongPeriod | 6 | `WRONG_PERIOD` (week changed: make a new proof) |
| UnknownMerchant | 7 | `UNKNOWN_MERCHANT` |
| BadCount / BadNullifiers | 8 / 9 | `BAD_INPUT` |
| NullifierUsed | 10 | `NULLIFIER_USED` |
| InvalidProof | 11 | `INVALID_PROOF` |
| token `transfer_from` fails | — | `PAYMENT_FAILED` (an organization's allowance ran out; nothing was paid or marked) |

Read-only helpers on the contract: `root()`, `current_period()`, `is_spent(nullifier)`, `config()`.

## `GET /merkle-path/:leaf` [Open]

Whether the phone fetches its Merkle path from the relayer or gets it at registration is undecided (Nazan's call with the registration script).
