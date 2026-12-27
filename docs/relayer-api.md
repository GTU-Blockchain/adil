# Relayer API (draft)

Contract between `web/` and `relayer/`. If you change one, update both and this file in the same PR.

Base URL (local): `http://localhost:8787`

## `GET /health`

`200 { "ok": true }`

## `POST /redeem` [Open: not built]

Submits a Consortium `redeem` tx for the household and pays the fee.

Request:

```json
{
  "proof": { "pi_a": [], "pi_b": [], "pi_c": [] },
  "publicSignals": ["root", "category", "period", "consortiumId", "merchantId", "count", "n0", "n1", "n2", "n3", "n4"]
}
```

`proof` and `publicSignals` are snarkjs output as-is; the relayer converts them to the contract's format. Public signal order is fixed by the circuit (see `TECHNICAL.md`).

Response:

- `200 { "txHash": "..." }`
- `400 { "error": "...", "code": "NULLIFIER_USED" | "INVALID_PROOF" | "UNKNOWN_ROOT" | "UNKNOWN_MERCHANT" | "BAD_INPUT" }`

## `GET /merkle-path/:leaf` [Open]

Whether the phone fetches its Merkle path from the relayer or gets it at registration is undecided.
