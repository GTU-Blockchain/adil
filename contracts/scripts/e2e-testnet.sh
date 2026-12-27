#!/usr/bin/env bash
# Command-line end to end on testnet with the demo fixture proof (Ayşe, 3 coupons, merchant 7):
# test token -> two orgs + market -> Consortium -> root -> allowances -> redeem (18 + 12) -> replay rejected.
# SKIP_REDEEM=1 stops before redeem. Identities live in ~/.config/stellar (never in the repo). Run from contracts/: ./scripts/e2e-testnet.sh
# shortcut: uses our own TUSDC test token, not Circle testnet USDC; switch the asset once the demo accounts hold USDC.
set -euo pipefail
cd "$(dirname "$0")/.."
NET=(--network testnet)
FIX=verifier/tests/data/evenhand
WEEK=604800

id() { stellar keys address "$1" 2>/dev/null || { stellar keys generate "$1" "${NET[@]}" --fund >/dev/null && stellar keys address "$1"; }; }
quiet() { "$@" 2>&1 | grep -vE 'dotenv|^\s*\+|^$' || true; }

DEPLOYER=$(id evenhand-deployer); ORG1=$(id evenhand-org1); ORG2=$(id evenhand-org2); MERCHANT=$(id evenhand-merchant7); REGISTRAR=$(id evenhand-registrar)
ASSET="TUSDC:$DEPLOYER"

echo "== token: $ASSET"
for who in evenhand-org1 evenhand-org2 evenhand-merchant7; do
  quiet stellar tx new change-trust --source "$who" --line "$ASSET" "${NET[@]}" >/dev/null
done
for to in "$ORG1" "$ORG2"; do
  quiet stellar tx new payment --source evenhand-deployer --destination "$to" --asset "$ASSET" --amount 10000000000 "${NET[@]}" >/dev/null # 1000 TUSDC
done
TOKEN=$(stellar contract id asset --asset "$ASSET" "${NET[@]}")
quiet stellar contract asset deploy --asset "$ASSET" --source evenhand-deployer "${NET[@]}" >/dev/null # no-op error if already deployed

echo "== deploy consortium"
ARGS=$(node scripts/to-cli-args.mjs $FIX/verification_key.json $FIX/proof.json $FIX/public.json)
VK=$(sed -n 2p <<<"$ARGS"); PROOF=$(sed -n 4p <<<"$ARGS"); PUBLIC=$(sed -n 6p <<<"$ARGS")
# Put "now" inside period 101 (the fixture's period), with almost a week left.
ORIGIN=$(( $(date +%s) - 101 * WEEK - 60 ))
CONFIG=$(cat <<EOF
{"registrar":"$REGISTRAR","token":"$TOKEN",
 "orgs":[{"address":"$ORG1","share_bps":6000},{"address":"$ORG2","share_bps":4000}],
 "merchants":{"7":"$MERCHANT"},"coupon_value":"100000000","category":1,"consortium_id":42,
 "period_origin":$ORIGIN,"period_secs":$WEEK}
EOF
)
stellar contract build --package consortium >/dev/null 2>&1
CID=$(stellar contract deploy --wasm target/wasm32v1-none/release/consortium.wasm --source evenhand-deployer "${NET[@]}" -- --config "$CONFIG" --vk "$VK" 2>/dev/null | tail -1)
echo "consortium: $CID"

ROOT=$(node -e "console.log(JSON.parse(process.argv[1])[0])" "$PUBLIC")
quiet stellar contract invoke --id "$CID" --source evenhand-registrar "${NET[@]}" --send=yes -- set_root --root "$ROOT" >/dev/null

LEDGER=$(curl -s -X POST https://soroban-testnet.stellar.org -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}' | grep -oE '"sequence":[0-9]+' | cut -d: -f2)
for org in evenhand-org1 evenhand-org2; do
  quiet stellar contract invoke --id "$TOKEN" --source "$org" "${NET[@]}" --send=yes -- approve --from "$org" --spender "$CID" --amount 5000000000 --live_until_ledger $((LEDGER + 500000)) >/dev/null
done

# SKIP_REDEEM=1: stop here, leaving a fresh consortium for the relayer / web to redeem against.
if [ -n "${SKIP_REDEEM:-}" ]; then echo "ready: CONSORTIUM_CONTRACT_ID=$CID"; exit 0; fi

bal() { stellar contract invoke --id "$TOKEN" --source evenhand-deployer "${NET[@]}" --send=no -- balance --id "$1" 2>/dev/null | tr -d '"'; }

echo "== redeem (3 coupons = 30 TUSDC)"
quiet stellar contract invoke --id "$CID" --source evenhand-deployer "${NET[@]}" --send=yes -- redeem --proof "$PROOF" --public_inputs "$PUBLIC" | grep -E 'stellar.expert|^"?[0-9]'
echo "merchant: $(bal "$MERCHANT")  org1: $(bal "$ORG1")  org2: $(bal "$ORG2")  (stroops, 7 decimals)"

echo "== replay (must fail with NullifierUsed = #10)"
quiet stellar contract invoke --id "$CID" --source evenhand-deployer "${NET[@]}" --send=yes -- redeem --proof "$PROOF" --public_inputs "$PUBLIC" | grep -oE 'Error\(Contract, #[0-9]+\)' | head -1
