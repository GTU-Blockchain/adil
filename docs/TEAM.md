# Team

Two people, split by folder so we rarely touch the same files. Tasks: [`TODO.md`](./TODO.md).

|  | Track A: proof and money | Track B: everything around it |
| --- | --- | --- |
| Who | **Uğur** (`@ugurkrca`) | **Nazan** (`@NazanErtekin`) |
| Folders | `circuits/`, `contracts/` | `relayer/`, `web/`, `scripts/` |
| Owns | Circuit, verifier, Consortium contract, contract tests, testnet deploy | Testnet accounts, registration script, relayer, phone + market screens, README, demo video |

## Where our work meets

- **Circuit public inputs** (order and meaning, `TECHNICAL.md`): A owns them. Changing them breaks the contract and the phone; tell the other person first.
- **Circuit artifacts** (`.wasm`, `.zkey`): A builds them, B copies them into `web/public/` for proving on the phone.
- **Contract interface** (`redeem` args, errors): A owns it; B calls it from the relayer. Write the final signature into `relayer-api.md`.
- **Leaf format** `Poseidon(secret, N, activeFrom)`: the registration script (B) and the circuit (A) must hash identically. Add one shared test vector.
- Need a change in the other person's folder? Ask, or open a small PR and request their review.

## Setup

- Node 24 (`.nvmrc`), `npm run install:all`
- Rust + `wasm32v1-none` target, [Stellar CLI](https://developers.stellar.org/docs/tools/cli) (Track A)
- [circom](https://docs.circom.io/getting-started/installation/) + snarkjs (Track A)
- `cp relayer/.env.example relayer/.env` and fill it (Track B). Never commit it.
