#!/usr/bin/env bash
# One-shot testnet demo setup with Circle testnet USDC:
#   accounts -> USDC trustlines -> orgs buy USDC on the testnet DEX -> deploy Consortium (real weeks)
#   -> capped allowances -> 25 fake households + set_root -> scripts/data/demo.json, relayer/.env.
# Identities live in ~/.config/stellar (never in the repo). Run from anywhere: scripts/setup-demo.sh
# Needs: stellar CLI, cargo (wasm32v1-none), node, circuits/node_modules (npm --prefix circuits install).
set -euo pipefail
cd "$(dirname "$0")/.."
NET=(--network testnet)
USDC_ISSUER=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5 # Circle testnet USDC
ASSET="USDC:$USDC_ISSUER"
WEEK=604800
COUPON=100000000 # 10 USDC, 7 decimals

id() { stellar keys address "$1" 2>/dev/null || { stellar keys generate "$1" "${NET[@]}" --fund >/dev/null && stellar keys address "$1"; }; }
quiet() { "$@" 2>&1 | grep -vE '^\s*\+|^$' || true; }

echo "== accounts"
DEPLOYER=$(id evenhand-deployer); REGISTRAR=$(id evenhand-registrar); RELAYER=$(id evenhand-relayer)
ORG1=$(id evenhand-org1); ORG2=$(id evenhand-org2); MARKET1=$(id evenhand-market1); MARKET2=$(id evenhand-market2)
: "$DEPLOYER" "$RELAYER"

echo "== USDC trustlines, orgs buy 200 USDC each with XLM"
for who in evenhand-org1 evenhand-org2 evenhand-market1 evenhand-market2; do
  quiet stellar tx new change-trust --source "$who" --line "$ASSET" "${NET[@]}" >/dev/null
done
for who in evenhand-org1 evenhand-org2; do
  quiet stellar tx new path-payment-strict-receive --source "$who" --send-asset native --send-max 20000000000 \
    --destination "$(stellar keys address $who)" --dest-asset "$ASSET" --dest-amount 2000000000 "${NET[@]}" >/dev/null
done
TOKEN=$(stellar contract id asset --asset "$ASSET" "${NET[@]}")

echo "== deploy consortium"
VK=$(node contracts/scripts/to-cli-args.mjs web/public/zk/verification_key.json contracts/verifier/tests/data/evenhand/proof.json contracts/verifier/tests/data/evenhand/public.json | sed -n 2p)
CONFIG=$(cat <<EOF
{"registrar":"$REGISTRAR","token":"$TOKEN",
 "orgs":[{"address":"$ORG1","share_bps":6000},{"address":"$ORG2","share_bps":4000}],
 "merchants":{"1":"$MARKET1","2":"$MARKET2"},"coupon_value":"$COUPON","category":1,"consortium_id":42,
 "period_origin":0,"period_secs":$WEEK}
EOF
)
(cd contracts && stellar contract build --package consortium >/dev/null 2>&1)
CID=$(stellar contract deploy --wasm contracts/target/wasm32v1-none/release/consortium.wasm --source evenhand-deployer "${NET[@]}" -- --config "$CONFIG" --vk "$VK" 2>/dev/null | tail -1)
echo "consortium: $CID"

echo "== allowances: 1000 USDC cap each, ~29 days"
LEDGER=$(curl -s -X POST https://soroban-testnet.stellar.org -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}' | grep -oE '"sequence":[0-9]+' | cut -d: -f2)
for org in evenhand-org1 evenhand-org2; do
  quiet stellar contract invoke --id "$TOKEN" --source "$org" "${NET[@]}" --send=yes -- approve --from "$org" --spender "$CID" --amount 10000000000 --live_until_ledger $((LEDGER + 500000)) >/dev/null
done

mkdir -p scripts/data
cat > scripts/data/demo.json <<EOF
{
  "network": "testnet",
  "consortium": "$CID",
  "token": "$TOKEN",
  "asset": "$ASSET",
  "couponValue": "$COUPON",
  "decimals": 7,
  "category": 1,
  "consortiumId": 42,
  "periodOrigin": 0,
  "periodSecs": $WEEK,
  "orgs": [
    { "name": "Harbor Aid", "address": "$ORG1", "shareBps": 6000 },
    { "name": "Lantern Relief", "address": "$ORG2", "shareBps": 4000 }
  ],
  "merchants": {
    "1": { "name": "Corner Market", "address": "$MARKET1" },
    "2": { "name": "Green Grocer", "address": "$MARKET2" }
  },
  "registrar": "$REGISTRAR",
  "relayer": "$RELAYER"
}
EOF

echo "== registry: 25 fake households"
node scripts/register.mjs seed 25

if [ -f relayer/.env ]; then
  sed -i.bak "s/^CONSORTIUM_CONTRACT_ID=.*/CONSORTIUM_CONTRACT_ID=$CID/" relayer/.env && rm relayer/.env.bak
  echo "relayer/.env: CONSORTIUM_CONTRACT_ID updated"
else
  echo "create relayer/.env from relayer/.env.example with CONSORTIUM_CONTRACT_ID=$CID and evenhand-relayer's key"
fi
echo "done: scripts/data/demo.json"
