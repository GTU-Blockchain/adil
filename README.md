# Adil

Aid organizations pay a household's aid **together, under one shared limit**, without sharing beneficiary lists and without pooling their money.

> Built for **Stellar Hacks: Full Orbit**. Status: in development, testnet only.

## How it works

1. **Agreement:** two organizations agree on the coupon value (10 USDC), the split (60% / 40%) and the markets. Each gives the contract a capped allowance; the money stays in their own accounts.
2. **Registration:** the registration center sets each household's weekly coupon count. Only the Merkle root of the list goes on chain.
3. **Spend:** at the market, the household scans a QR and confirms. The phone makes one zero-knowledge proof for up to 5 coupons.
4. **Split payment:** for a 30 USDC purchase, 18 USDC from organization 1 and 12 USDC from organization 2 reach the market in **one transaction**. If one can't pay, neither does.
5. **Limit:** when the coupons run out, the phone can't make a valid proof. A coupon sent twice is rejected by the contract.

The chain sees that a coupon was used, not whose it was, and two purchases by the same household can't be linked.

## Repo

| Folder | What |
| --- | --- |
| [`circuits/`](circuits/) | Circom circuit (Groth16, BN254) |
| [`contracts/`](contracts/) | Soroban contracts: BN254 verifier, Consortium |
| [`relayer/`](relayer/) | Node relayer that submits txs and pays fees |
| [`web/`](web/) | Phone and market screens (React + Vite) |
| [`docs/`](docs/) | [Technical design](docs/TECHNICAL.md), [team](docs/TEAM.md), [tasks](docs/TODO.md) |

## Run locally

```bash
npm run install:all
cp relayer/.env.example relayer/.env   # fill in testnet values
npm run dev:relayer
npm run dev:web
```

## Testnet deployment

_Contract IDs and tx hashes go here._

## Why blockchain?

_TODO: atomic split payment in one tx, rules not held by a single institution, anyone can verify._

## Known limitations

_TODO: see `docs/TECHNICAL.md` and the final report._

## License

[MIT](LICENSE)
