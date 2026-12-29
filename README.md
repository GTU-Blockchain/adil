<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/evenhand-logo-dark.svg">
    <img src="docs/assets/evenhand-logo.svg" alt="Evenhand" width="380">
  </picture>
</h1>

Aid organizations pay a household's aid **together, under one shared limit**, without sharing beneficiary lists and without pooling their money.

> Built for **Stellar Hacks: Full Orbit**. Working prototype on Stellar **testnet** with Circle testnet USDC.

**[▶ Watch the demo video](https://youtu.be/7PZdfcjk1Kc)** (2 min 21 s)

<p>
  <img src="docs/assets/screen-approve.png" width="19%" alt="Approval page: a waiting code, 4 coupons a week and an Approve button">
  <img src="docs/assets/screen-market.png" width="19%" alt="Market: a QR code for 3 coupons and the 30 USDC payment that arrived">
  <img src="docs/assets/screen-paid.png" width="19%" alt="Phone: paid 30 USDC, 18 from Harbor Aid and 12 from Lantern Relief">
  <img src="docs/assets/screen-limit.png" width="19%" alt="Phone: 0 of 4 coupons left, no proof can be made for a fifth">
  <img src="docs/assets/screen-panel.png" width="19%" alt="Organizations' panel: what each paid and what the contract may still pull">
</p>

## Problem

When many organizations help in the same place, some households are paid twice and others are missed. In Ukraine [more than 600 organizations were active at one point](https://www.uninnovation.network/blog/how-the-building-blocks-blockchain-network-is-transforming-humanitarian-aid). A shared limit fixes this, but it usually means sharing beneficiary lists, which exposes vulnerable people, or pooling the money, which takes control away from each organization.

It's worth solving: the UN World Food Programme's Building Blocks network puts the overlap it prevented at [an estimated US$270 million in Ukraine up to 2025](https://www.uninnovation.network/blog/how-the-building-blocks-blockchain-network-is-transforming-humanitarian-aid).

## What's different

- **No shared list, no shared view:** an organization sees that a coupon was used, not by whom. The household's phone proves the limit itself.
- **No pooled money:** each organization's USDC stays in its own account until a household pays.
- **One payment from two organizations:** the contract takes each share in the same transaction. Both pay or neither does.

## Who it's for

Aid organizations that help the same families after a disaster and want one shared limit. Households pay with a phone, markets show a QR code, and the organizations follow everything on a panel.

It fits the weeks of regular aid that follow a disaster, not the first days: a household needs a smartphone and internet, and a market has to be open.

## How it works

1. **Agreement:** two organizations agree on the coupon value (10 USDC), the split (60% / 40%) and the markets. Each gives the contract a capped USDC allowance; the money stays in their own accounts.
2. **Registration:** the household's phone makes a random secret and sends only a code made from it (a hash). An **approver**, someone the organizations appoint together, decides how many coupons a week the household gets and adds it to the list. Only the list's Merkle root goes on chain.
3. **Spend:** the market shows a QR code. The household scans it with the phone camera and confirms. The phone makes a zero-knowledge proof for up to 5 coupons.
4. **Split payment:** for a 30 USDC purchase, 18 USDC from organization 1 and 12 USDC from organization 2 reach the market in **one transaction**. If one can't pay, neither does.
5. **Limit:** when the coupons run out, the phone can't make a valid proof. A coupon sent twice is rejected by the contract.

The chain sees that coupons were used and which market was paid, not which household paid. Two purchases by the same household can't be linked.

### Who decides which household gets aid?

The organizations do. Evenhand doesn't judge need; it makes sure the shared limit they agreed on is kept.

- **Who qualifies:** they can use what they already use, such as damage records, address or household size. Each household can get a different number of coupons.
- **How the list is filled:** from an existing list, with digital ID or by field staff. The contract only needs the list's root. In this demo you approve households yourself on the approval page.
- **Who knows the household:** whoever approves it. The organizations don't have to give each other their lists, and not even the approver can see on chain where a household spends.
- **What the approver can't do:** change the split, pay a market that isn't in the contract, or spend more than the organizations allowed. The contract accepts list changes only from the approver's account.

## Demo on testnet

| What | Link |
| --- | --- |
| Consortium contract | [`CDHIJHSK…ABZIGDUM`](https://stellar.expert/explorer/testnet/contract/CDHIJHSKPTQT6YIX2FYZGZ3IEOEOQNHVFWNACTURKAJTGKI4ABZIGDUM) |
| USDC (Circle testnet, SAC) | [`CBIELTK6…HMXQDAMA`](https://stellar.expert/explorer/testnet/contract/CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA) |
| 3 coupons at Corner Market: 18 + 12 USDC in one tx | [afeb5511…](https://stellar.expert/explorer/testnet/tx/afeb551162bfb169e5973b3a4fa525464f63c2dfea6d8bc082d71c277a7445d6) |
| Same household, 1 coupon at Green Grocer (not linkable to the first) | [7e9f8da4…](https://stellar.expert/explorer/testnet/tx/7e9f8da4baf2c6c95b21393d5c1d240c6cbdf6c5fe23dc1b0c2338b32c21e51b) |
| Fifth coupon of four | no proof can be made |
| Same proof sent again | rejected by the contract (`NullifierUsed`), no money moves. The relayer asks the contract before sending, so there is no transaction to link |

The transactions are sent by our relayer, so the household's account never appears. A `redeem` uses ~32M CPU instructions for any coupon count; the fee was 0.034 to 0.054 XLM per coupon in our payments between 27 and 29 December, almost all of it rent for storing the spent coupons ([details](docs/TECHNICAL.md#cost-of-redeem-measured-on-testnet-27-dec)).

## How to run

Needs macOS or Linux, Node 24, [Rust](https://rustup.rs) (then `rustup target add wasm32v1-none`) and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli). On Windows, use WSL (we haven't tested it). No keys or environment variables to prepare.

```bash
git clone https://github.com/GTU-Blockchain/evenhand.git
cd evenhand
npm run demo
```

The first run takes a few minutes: it installs packages, makes and funds testnet accounts, buys test USDC, deploys your own copy of the contract and writes `relayer/.env` (gitignored). After that it only starts the relayer, the web app and the approval page. Ctrl+C stops everything.

- Ports busy? `RELAYER_PORT=8790 WEB_PORT=5180 APPROVE_PORT=8791 npm run demo`
- Start over with a new contract and a new list: `npm run demo -- --fresh`

**Check everything automatically**, in a second terminal: register, pay at two markets, run out of coupons, get a reused proof rejected.

```bash
node scripts/smoke-testnet.mjs
```

With another relayer port, add its address: `node scripts/smoke-testnet.mjs http://localhost:8790`.

**Or try it yourself, no phone needed.** Open **`https://localhost:5173`** and accept the self-signed certificate warning once. The home page has a button for every screen; the logo at the top left brings you back.

1. Household: press **A household (phone)** and get a registration code.
2. Approver: on the home page press **Approve households**. You play the approver: find the same code, leave it at 4 coupons and press **Approve**. The household's page updates by itself. (Same thing in a terminal: `node scripts/register.mjs approve 4`, which approves everyone waiting.)
3. Market: open the home page in another tab and press **Market: Corner Market**. Click the link under the QR code (it does what scanning does) and pay.
4. Reuse: under **Demo tools**, press **Send the last payment again**. The contract rejects it.
5. Limit: at **Market: Green Grocer** choose 1 coupon and pay, then click the link once more. No coupons are left, so no proof can be made.
6. Organizations: **The organizations (panel)** shows both balances and every payment, never the household.

To try again as a new household, press **Forget this phone** under **Demo tools** and register again. On a computer that supports passkeys you can also turn on confirming payments with one; it's optional.

**With a real phone** on the same Wi-Fi, open the household and market screens with the address `npm run demo` prints instead of `localhost`, and scan the QR code with the phone's camera app. Approving still happens on the computer that runs the demo.

## Architecture

| Folder | What |
| --- | --- |
| [`circuits/`](circuits/) | Circom circuit (Groth16, BN254): membership, coupon limit, nullifiers, market binding. 4,659 constraints, proved in 3.2 s in a phone browser |
| [`contracts/`](contracts/) | Soroban: BN254 Groth16 verifier and the Consortium contract (`redeem`, split `transfer_from`) |
| [`relayer/`](relayer/) | Node + Hono: submits `redeem` and pays the fee, serves the registry and market payments |
| [`web/`](web/) | React + Vite: phone screen (proof made in the browser, passkey confirmation), market screen, organizations' panel |
| [`scripts/`](scripts/) | Demo setup, approval page, registration tool, testnet smoke test |
| [`docs/`](docs/) | [Technical design](docs/TECHNICAL.md), [relayer API](docs/relayer-api.md) |

`redeem` checks, in order: inputs are canonical field elements, the root is current, category and consortium are its own, the week comes from the ledger, the market address comes from its own table, the coupon count and nullifier shape, nullifiers unused, the proof. Then it marks the nullifiers in persistent storage, computes `count × 10 USDC` itself and calls `transfer_from` once per organization. Details: [`docs/TECHNICAL.md`](docs/TECHNICAL.md).

## Stellar features used

| Feature | Where |
| --- | --- |
| **X-Ray (Protocol 25)** BN254 host functions | The Groth16 proof is verified on chain with `g1_add` and `pairing_check` |
| **Yardstick (Protocol 26)** `g1_msm` | One multi-scalar multiplication for the 11 public inputs instead of a loop |
| SEP-41 allowances + Stellar Asset Contract | Organizations keep their USDC; the contract pulls each share with `transfer_from` |

## Why blockchain?

- **One atomic split payment:** both organizations pay in the same transaction or nobody does. No reconciliation afterwards.
- **No single owner of the rules:** the split, coupon value and markets are fixed in the contract when it's deployed. There is no update function.
- **Anyone can verify:** every payment and every used coupon is on a public network, without revealing who the household is.

## Compared with other ways to share a limit

| | Shared list | Pooled fund | [Building Blocks](https://www.uninnovation.network/blog/how-the-building-blocks-blockchain-network-is-transforming-humanitarian-aid) (WFP) | Evenhand |
| --- | --- | --- | --- | --- |
| Who can see a household's aid | Everyone who has the list | Whoever runs the fund | Members serving that person see the balance and what was used, [without personal details](https://www.uninnovation.network/blog/how-the-building-blocks-blockchain-network-is-transforming-humanitarian-aid) | No organization: they see that a coupon was used, not whose. The approver knows who is registered |
| Who sets the rules | Agreement on paper | Whoever runs the fund | Full members, with [an equal say](https://www.uninnovation.network/blog/how-the-building-blocks-blockchain-network-is-transforming-humanitarian-aid) | Fixed in the contract |
| Who can check payments | The organizations | Whoever runs the fund | Members of a [private, permissioned](https://www.uninnovation.network/blog/how-the-building-blocks-blockchain-network-is-transforming-humanitarian-aid) chain | Anyone, on public Stellar |
| Maturity | Common practice | Common practice | [Around six million people supported](https://www.uninnovation.network/blog/how-the-building-blocks-blockchain-network-is-transforming-humanitarian-aid) | Testnet prototype |

Building Blocks is proven at a scale we are nowhere near. What we add is a limit that holds without the organizations seeing each other's households.

## Known limitations

- **Trust in the approver:** one account changes the list. It could add a household that doesn't exist, remove a real one or register one twice, and the system can't tell.
- **Public data:** market, amount, time and number of coupons per payment. The market cashier sees the person; the relayer sees their IP. With few households, privacy is weak (the demo list has ~27).
- **No logins:** the approval page opens only on the computer that runs the demo. The panel is open to anyone who can reach the web app; almost everything on it is public on chain anyway.
- **Markets are fixed in the contract:** adding one means a new contract and new allowances.
- **One consortium per limit:** a second consortium in the same category isn't covered by the shared limit.
- **Cryptography:** BN254 gives about 100 bits of security (circomlibjs warns about this); we use it because Stellar verifies BN254 natively. The trusted setup is a demo setup made on one machine. The contracts are not audited.

<details>
<summary>8 smaller ones</summary>

- **Allowances expire:** if one organization's allowance runs out, all payments stop until it is renewed.
- **Lost phone:** the household registers again; the approver removes the old registration right away and the new one counts from the next week. The approver has to know which registration was the household's. No recovery flow, on purpose.
- **Markets need a Stellar account and a USDC trustline.** Roadmap: pay through a provider's W-addresses (Bell, Protocol 30).
- **Short payment history:** the market page and the panel read payments from the chain and show the last ~14 hours. Older ones stay on chain; a longer history needs a database.
- **Amounts are multiples of 10 USDC.** No conversion to local currency, no refunds.
- **Week boundary:** a proof made just before the week changes is rejected; the phone makes a new one.
- **Passkey is a local check:** it confirms the payment on the phone (fingerprint, face or screen lock); the relayer and contract don't verify it. Browsers don't allow passkeys on a bare IP address, so the option is hidden when a phone opens the demo by the laptop's IP.
- **Demo shortcuts:** the household secret is in the browser's localStorage; the registry is a JSON file shared by the relayer and the registration script; the relayer runs on a laptop.

</details>

## What is real and what is simulated

- **Real on testnet:** the proofs, the on-chain verification, the Consortium contract, Circle testnet USDC, the split payments, and the contract's rejections (it is asked before anything is sent, so they leave no transaction).
- **Simulated:** the two organizations and the two markets are our own testnet accounts; the 25 other households are random entries with no phone behind them. You approve households yourself; nobody checks who they are.

## Roadmap

None of this is built yet.

- **ID card proof:** a zero-knowledge proof from the chip of an ID card that a household is real and not registered twice, without showing the name.
- **Shared control of the list:** every list change needs more than one organization's signature, for example two of three.
- **Approver login**, so approvers can work from anywhere.
- **Local currency** for markets.
- **Later:** random audits, CCTP, confidential token amounts, and Bell W-addresses for markets.

## Team

GTU Blockchain: Uğur ([@ugurkrca](https://github.com/ugurkrca)), Nazan ([@NazanErtekin](https://github.com/NazanErtekin)).

## License

[MIT](LICENSE), except [`contracts/verifier/`](contracts/verifier/): it is adapted from Stellar's [soroban-examples](https://github.com/stellar/soroban-examples/tree/main/groth16_verifier) and stays under [Apache 2.0](contracts/verifier/LICENSE). Thanks to the Stellar Development Foundation for it.
