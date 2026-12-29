# Contributing to Evenhand

Setup and who owns what: [docs/TEAM.md](docs/TEAM.md). Design: [docs/TECHNICAL.md](docs/TECHNICAL.md).

## Claiming a task

1. Pick an open [issue](https://github.com/GTU-Blockchain/evenhand/issues), or open one.
2. Write your name next to it; check the box when your PR merges.

## Branches, commits and pull requests

- **Branch names:** `feat/<short-name>`, `fix/<short-name>`, `docs/<short-name>`, `chore/<short-name>`.
- **Language:** commit messages, PR titles and descriptions in **English**.
- **Protected `main`:** never push or force-push to `main`. Every change goes through a small PR.
- **Required check:** `ci` must pass. Run locally first:
  ```bash
  npm run lint && npm run typecheck && npm test
  ```

## `CLAUDE.md`

[CLAUDE.md](CLAUDE.md) holds the rules every Claude Code session reads in this repo. Keep it short and current.

## Secrets

- Never commit secret keys (S...), seed phrases, Stellar identity files or `.env`. The relayer key lives only in gitignored `relayer/.env`.
- If one is committed by accident: it's testnet, but still make a new account, move the funds, tell the team, then clean history.
