# Hackathon task list

Whoever takes a task writes their name next to it and checks the box when the PR merges. Deadline: **29 Dec 2026 23:00 TR (20:00 UTC)**, target 21:00 TR. **New code stops at noon on 29 Dec.**

**Never cut:** split payment with a ZK proof on testnet, and reuse rejected on chain.

Split proposal: [`TEAM.md`](./TEAM.md). Track A = circuit + contracts, Track B = relayer + web.

## 27 Dec

- [ ] **A** Verify a circom proof with `bn254_verifier`: upgrade to soroban-sdk 30, convert snarkjs `proof.json` / `verification_key.json` to the verifier's format (G2 c0/c1 order)
- [ ] **A** Circuit: membership, `period >= activeFrom`, `k < N` with bit bounds, ordered `k`, nullifiers, merchant/consortium binding; circuit tests
- [ ] **A** Verify a proof on testnet (**evening checkpoint**; if missed, lower depth and coupons 5 → 3)
- [ ] **B** Testnet accounts: relayer, two organizations, two markets, registration center; testnet USDC + trustlines
- [ ] **B** Measure proving time for the circuit on a real phone in the browser (snarkjs)
- [ ] **Both** Register on DoraHacks and confirm the deadline there

## 28 Dec

- [ ] **A** Consortium contract: valid roots, market table, `redeem` checks 1–10 (`TECHNICAL.md`), split `transfer_from`
- [ ] **A** Contract tests: reuse rejected, wrong merchant / root / period rejected, one failing `transfer_from` reverts all, nullifier with advanced TTL still rejected
- [ ] **A** `g1_msm` in the verifier (Yardstick); if not, drop it from README
- [ ] **A** Command line end to end works by evening
- [ ] **B** Relayer `POST /redeem`: convert snarkjs output, submit tx, map errors (`relayer-api.md`)
- [ ] **B** Registration script: households (Ayşe with 4 coupons + 20–30 fake), Merkle tree, set root on chain, per-household secret for the phone
- [ ] **B** Phone screen: scan market QR, choose coupon count, make proof, send, show result
- [ ] **B** Market screen: QR with `merchantId` + amount, show incoming payment
- [ ] Stage B starts only if Stage A works on the evening of 28 Dec

## 29 Dec

- [ ] **A** Final deploy, contract IDs and tx hashes into README
- [ ] **Both** End-to-end test of the demo script (`README.md` → Demo)
- [ ] **B** README: Why blockchain, known limitations, what's mocked, WFP $35M figure with its source link next to it
- [ ] **Both** Demo video (2–3 min), submit by 21:00 TR
