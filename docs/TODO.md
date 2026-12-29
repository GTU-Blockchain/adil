# Hackathon task list

Whoever takes a task writes their name next to it and checks the box when the PR merges. Deadline: **29 Dec 2026 23:00 TR (20:00 UTC)**, target 21:00 TR. **New code stops at noon on 29 Dec.**

**Never cut:** split payment with a ZK proof on testnet, and reuse rejected on chain.

Split: [`TEAM.md`](./TEAM.md). Uğur = circuit + contracts, Nazan = relayer + web + scripts.

## 27 Dec

- [x] **Uğur** Verify a circom proof with `bn254_verifier`: upgrade to soroban-sdk 30, convert snarkjs `proof.json` / `verification_key.json` to the verifier's format (G2 c0/c1 order)
- [x] **Uğur** Circuit: membership, `period >= activeFrom`, `k < N` with bit bounds, ordered `k`, nullifiers, merchant/consortium binding; circuit tests
- [x] **Uğur** Verify a proof on testnet (**evening checkpoint**; if missed, lower depth and coupons 5 → 3)
- [x] **Uğur** Testnet accounts: relayer, two organizations, two markets, registration center; Circle testnet USDC bought on the testnet DEX (`scripts/setup-demo.sh`)
- [x] **Uğur** Measure proving time on a real phone in the browser: **3.2 s** (Android, Samsung Internet, 27 Dec)
- [x] **Nazan** Register on DoraHacks and confirm the deadline there

## 28 Dec

- [x] **Uğur** Consortium contract: valid roots, market table, `redeem` checks 1–10 (`TECHNICAL.md`), split `transfer_from`
- [x] **Uğur** Contract tests: reuse rejected, wrong merchant / root / period rejected, one failing `transfer_from` reverts all, nullifier with advanced TTL still rejected
- [x] **Uğur** `g1_msm` in the verifier (Yardstick); if not, drop it from README
- [x] **Uğur** Command line end to end works by evening
- [x] **Uğur** Relayer `POST /redeem`: convert snarkjs output, submit tx, map errors (`relayer-api.md`)
- [x] **Uğur** Registration: phone sends `Poseidon(secret)`, center approves with N (`scripts/register.mjs`), 25 fake households, root on chain
- [x] **Uğur** Phone screen: market QR is a link the camera opens; proof on the phone, send, result, demo tools
- [x] **Uğur** Market screen: QR with `merchantId` + coupons, incoming payments with the 60/40 split
- [x] Stage B: passkey confirmation and organizations' panel (built 27 Dec)
- [x] **Nazan** One command for the whole demo: `npm run demo` sets up testnet and starts everything
- [x] **Nazan** Lost phone: `reregister` removes the old registration, so a household can't spend from two phones
- [x] **Nazan** Payment edge cases on the phone and in the relayer (slow network, lost record, used payment link), "Forget this phone"
- [x] **Nazan** Logo, payment boxes in the organizations' colors, clickable payment link, clearer texts

## 29 Dec

- [ ] **Uğur** Final deploy, contract IDs and tx hashes into README
- [x] **Nazan** Approval page: approve households one by one, on the demo computer only (`scripts/approve-server.mjs`)
- [x] **Nazan** End-to-end test of the README steps from a fresh clone, on testnet
- [x] **Nazan** README: who it's for, what's different, comparison, screenshots, run steps
- [x] **Uğur** README: Why blockchain, known limitations, what is simulated, WFP figure with its source (US$270M up to 2025; the $35M figure could not be verified)
- [x] **Nazan** Demo video: https://youtu.be/7PZdfcjk1Kc
- [ ] **Nazan** Submit on DoraHacks by 21:00 TR
