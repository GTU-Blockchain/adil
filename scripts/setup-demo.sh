#!/usr/bin/env bash
# One-shot testnet demo setup with Circle testnet USDC:
#   accounts -> USDC trustlines -> orgs buy USDC on the testnet DEX -> deploy Consortium (real weeks)
#   -> capped allowances -> 25 fake households + set_root -> scripts/data/demo.json, relayer/.env.
# `npm run demo` calls this on the first run.
# Identities live in ~/.config/stellar (never in the repo). Run from anywhere: scripts/setup-demo.sh
# Needs: stellar CLI, cargo (wasm32v1-none), node, circuits/node_modules (npm --prefix circuits install).
set -euo pipefail
cd "$(dirname "$0")/.."
NET=(--network testnet)
USDC_ISSUER=GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5 # Circle testnet USDC
ASSET="USDC:$USDC_ISSUER"
WEEK=604800
COUPON=100000000 # 10 USDC, 7 decimals

# Runs a step quietly, up to 3 times (testnet is sometimes busy). If it still fails, shows why and stops.
step() {
  local out i
  for i in 1 2 3; do
    out=$("$@" 2>&1) && return 0
    sleep $((i * 3))
  done
  { echo "FAILED: ${*:1:4} ..."; echo "$out" | tail -15; } >&2
  exit 1
}
id() { stellar keys address "$1" 2>/dev/null || { step stellar keys generate "$1" "${NET[@]}" --fund --overwrite && stellar keys address "$1" 2>/dev/null; }; }

echo "== accounts"
DEPLOYER=$(id evenhand-deployer); REGISTRAR=$(id evenhand-registrar); RELAYER=$(id evenhand-relayer)
ORG1=$(id evenhand-org1); ORG2=$(id evenhand-org2); MARKET1=$(id evenhand-market1); MARKET2=$(id evenhand-market2)
: "$DEPLOYER" "$RELAYER"

echo "== USDC trustlines, orgs buy 200 USDC each with XLM"
for who in evenhand-org1 evenhand-org2 evenhand-market1 evenhand-market2; do
  step stellar tx new change-trust --source "$who" --line "$ASSET" "${NET[@]}"
done
for who in evenhand-org1 evenhand-org2; do
  step stellar tx new path-payment-strict-receive --source "$who" --send-asset native --send-max 20000000000 \
    --destination "$(stellar keys address $who 2>/dev/null)" --dest-asset "$ASSET" --dest-amount 2000000000 "${NET[@]}"
done
TOKEN=$(stellar contract id asset --asset "$ASSET" "${NET[@]}" 2>/dev/null)

echo "== build and deploy consortium (the first build takes a minute or two)"
VK=$(node contracts/scripts/to-cli-args.mjs web/public/zk/verification_key.json contracts/verifier/tests/data/evenhand/proof.json contracts/verifier/tests/data/evenhand/public.json | sed -n 2p)
CONFIG=$(cat <<EOF
{"registrar":"$REGISTRAR","token":"$TOKEN",
 "orgs":[{"address":"$ORG1","share_bps":6000},{"address":"$ORG2","share_bps":4000}],
 "merchants":{"1":"$MARKET1","2":"$MARKET2"},"coupon_value":"$COUPON","category":1,"consortium_id":42,
 "period_origin":0,"period_secs":$WEEK}
EOF
)
(cd contracts && step stellar contract build --package consortium)
CID=""
for i in 1 2 3; do
  OUT=$(stellar contract deploy --wasm contracts/target/wasm32v1-none/release/consortium.wasm --source evenhand-deployer "${NET[@]}" -- --config "$CONFIG" --vk "$VK" 2>&1) || true
  CID=$(echo "$OUT" | grep -xE 'C[A-Z2-7]{55}' | tail -1) || true
  [ -n "$CID" ] && break
  sleep $((i * 3))
done
[ -n "$CID" ] || { echo "FAILED: contract deploy"; echo "$OUT" | tail -15; exit 1; } >&2
echo "consortium: $CID"

echo "== allowances: 1000 USDC cap each, ~29 days"
LEDGER=$(curl -s -X POST https://soroban-testnet.stellar.org -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getLatestLedger"}' | grep -oE '"sequence":[0-9]+' | cut -d: -f2)
for org in evenhand-org1 evenhand-org2; do
  step stellar contract invoke --id "$TOKEN" --source "$org" "${NET[@]}" --send=yes -- approve --from "$org" --spender "$CID" --amount 10000000000 --live_until_ledger $((LEDGER + 500000))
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

node scripts/relayer-env.mjs "$CID"
echo "done: scripts/data/demo.json"
