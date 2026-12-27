#!/usr/bin/env bash
# Regenerates ../verification_key.json, ../proof.json, ../public.json. Run from this folder.
set -euo pipefail
B=$(mktemp -d)
circom multiplier2.circom --r1cs --wasm -o "$B"
snarkjs powersoftau new bn128 5 "$B/0.ptau"
snarkjs powersoftau contribute "$B/0.ptau" "$B/1.ptau" --name=fixture -e="evenhand fixture"
snarkjs powersoftau prepare phase2 "$B/1.ptau" "$B/final.ptau"
snarkjs groth16 setup "$B/multiplier2.r1cs" "$B/final.ptau" "$B/0.zkey"
snarkjs zkey contribute "$B/0.zkey" "$B/final.zkey" --name=fixture -e="evenhand fixture"
snarkjs zkey export verificationkey "$B/final.zkey" ../verification_key.json
snarkjs groth16 fullprove input.json "$B/multiplier2_js/multiplier2.wasm" "$B/final.zkey" ../proof.json ../public.json
snarkjs groth16 verify ../verification_key.json ../public.json ../proof.json
