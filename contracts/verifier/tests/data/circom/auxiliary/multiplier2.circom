pragma circom 2.0.0;

// Format check only: proves snarkjs BN254 output parses and verifies in the contract.
template Multiplier2() {
    signal input a;
    signal input b;
    signal output c;
    c <== a * b;
}

component main = Multiplier2();
