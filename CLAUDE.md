# CLAUDE.md: Evenhand

Every Claude Code session working in this repo reads this file. Keep it short and update it when decisions change.

## Project

Aid organizations pay a household's aid together, under one shared limit, without sharing beneficiary lists or pooling money. The household proves with a ZK proof (Circom, Groth16, BN254) that it still has coupons; the Soroban contract verifies it with the X-Ray host functions and pays the market from each organization in **one atomic split transaction** via `transfer_from`.

Stellar Hacks: Full Orbit. Deadline: **29 Dec 2026 23:00 TR (20:00 UTC)**, target 21:00 TR. New code stops at noon on 29 Dec.

Details: `docs/TECHNICAL.md` (circuit, `redeem` checks, fallbacks). Read the relevant section before starting a task.

## Repo structure

```
circuits/   Circom circuit + snarkjs scripts (Groth16, BN254)
contracts/  Rust Soroban workspace: verifier (from soroban-examples bn254_verifier), consortium
relayer/    Node + TypeScript (Hono). Submits txs and pays fees; its secret key lives only here
web/        React + Vite: household phone screen and market screen
scripts/    Registration (Merkle tree), deploy, demo setup
docs/       TECHNICAL.md, TEAM.md, TODO.md, relayer-api.md
```

## Never do

- **Never write any secret key (S...), seed phrase or Stellar identity** into code, commits, logs, fixtures or issues. Real values live only in `relayer/.env` (gitignored).
- Do not put secrets in `web/`. Everything there ships to the browser.
- Do not read `.env` files and print their contents.
- Testnet only. Never mainnet.
- Do not push directly to `main`. Every piece of work goes on its own branch, via PR.
- Do not write code to skip or disable tests.

## Invariant rules

- `redeem` does all checks in `docs/TECHNICAL.md` itself, in that order. Never trust an amount, period or market address from the caller.
- Public inputs must be `< r` before anything uses them: `Bn254Fr` silently reduces mod r (aliasing = double spend).
- Nullifiers live in **persistent** storage, never temporary.
- No update function for split or coupon value.
- Circuit public input order is fixed; changing it means changing the contract, relayer and web in the same PR.
- The household secret is random on the phone, never derived from a passkey, never sent to the relayer.
- README never says "first" or "no one else does this". Every number has its source link next to it.

## Commands

- Root: `npm run demo` (sets up testnet on the first run, then starts relayer + web) · `npm run install:all` · `npm run lint` · `npm run typecheck` · `npm test` · `npm run test:contracts`
- Relayer: `cd relayer && npm run dev` (port 8787) · `npm test`
- Web: `cd web && npm run dev` · `npm run build`
- Circuits: `cd circuits && npm test` (needs circom) · `npm run build` (new setup: invalidates old proofs) · `node scripts/fixture.mjs`
- Contracts: `cd contracts && cargo test` · `stellar contract build` · testnet end to end: `./scripts/e2e-testnet.sh`
- CI: `.github/workflows/ci.yml` (single required check `ci`)

## How we work

- Branch names: `feat/...`, `fix/...`, `docs/...`, `chore/...`. Small PRs.
- Commit messages and PRs: short, in English.
- When uncertain, do not guess: ask.
