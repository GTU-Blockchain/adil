#!/usr/bin/env bash
# Compile the circuit and run a demo trusted setup. Output in build/ (gitignored):
#   main_js/main.wasm, main.zkey (copy both to web/public/), verification_key.json (goes to the contract).
# shortcut: phase 1 is generated locally because the public Hermez ptau mirrors return 403; demo only, as the README says.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build
circom src/main.circom --r1cs --wasm --O2 -o build

if [ ! -f build/pot13_final.ptau ]; then
  npx snarkjs powersoftau new bn128 13 build/pot13_0.ptau
  npx snarkjs powersoftau contribute build/pot13_0.ptau build/pot13_1.ptau --name=evenhand -e="$(openssl rand -hex 32)"
  npx snarkjs powersoftau prepare phase2 build/pot13_1.ptau build/pot13_final.ptau
  rm build/pot13_0.ptau build/pot13_1.ptau
fi

npx snarkjs groth16 setup build/main.r1cs build/pot13_final.ptau build/main_0.zkey
npx snarkjs zkey contribute build/main_0.zkey build/main.zkey --name=evenhand -e="$(openssl rand -hex 32)"
rm build/main_0.zkey
npx snarkjs zkey export verificationkey build/main.zkey build/verification_key.json
echo "built: build/main_js/main.wasm build/main.zkey build/verification_key.json"
