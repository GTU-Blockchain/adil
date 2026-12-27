pragma circom 2.1.0;

include "../node_modules/circomlib/circuits/poseidon.circom";
include "../node_modules/circomlib/circuits/comparators.circom";
include "../node_modules/circomlib/circuits/bitify.circom";
include "../node_modules/circomlib/circuits/mux1.circom";

// Merkle inclusion with Poseidon(2). pathIndices[i] = 1 means the current node is the right child.
template MerkleRoot(DEPTH) {
    signal input leaf;
    signal input pathElements[DEPTH];
    signal input pathIndices[DEPTH];
    signal output root;

    component hashers[DEPTH];
    component muxes[DEPTH];
    signal levels[DEPTH + 1];
    levels[0] <== leaf;

    for (var i = 0; i < DEPTH; i++) {
        pathIndices[i] * (1 - pathIndices[i]) === 0;

        muxes[i] = MultiMux1(2);
        muxes[i].c[0][0] <== levels[i];
        muxes[i].c[0][1] <== pathElements[i];
        muxes[i].c[1][0] <== pathElements[i];
        muxes[i].c[1][1] <== levels[i];
        muxes[i].s <== pathIndices[i];

        hashers[i] = Poseidon(2);
        hashers[i].inputs[0] <== muxes[i].out[0];
        hashers[i].inputs[1] <== muxes[i].out[1];
        levels[i + 1] <== hashers[i].out;
    }
    root <== levels[DEPTH];
}

// Spend `count` (1..MAX) of a household's N weekly coupons in one proof. Design: docs/TECHNICAL.md.
// Public signal order is the declaration order below; the contract and relayer depend on it.
template Coupon(DEPTH, MAX) {
    // public
    signal input root;
    signal input category;
    signal input period;
    signal input consortiumId;
    signal input merchantId;
    signal input count;
    signal input nullifier[MAX];

    // private
    signal input secret;
    signal input N;
    signal input activeFrom;
    signal input pathElements[DEPTH];
    signal input pathIndices[DEPTH];
    signal input k[MAX];

    // Bit bounds first, so the comparators below can't be cheated with field wrap-around.
    component nBits = Num2Bits(8);
    nBits.in <== N;
    component countBits = Num2Bits(3);
    countBits.in <== count;
    component periodBits = Num2Bits(32);
    periodBits.in <== period;
    component activeBits = Num2Bits(32);
    activeBits.in <== activeFrom;
    component kBits[MAX];
    for (var i = 0; i < MAX; i++) {
        kBits[i] = Num2Bits(8);
        kBits[i].in <== k[i];
    }

    // Registration: leaf = Poseidon(commitment, N, activeFrom) is in the tree. The phone hands over only
    // commitment = Poseidon(secret); the registration center computes the leaf with the N it decides.
    component commitment = Poseidon(1);
    commitment.inputs[0] <== secret;
    component leaf = Poseidon(3);
    leaf.inputs[0] <== commitment.out;
    leaf.inputs[1] <== N;
    leaf.inputs[2] <== activeFrom;
    component tree = MerkleRoot(DEPTH);
    tree.leaf <== leaf.out;
    for (var i = 0; i < DEPTH; i++) {
        tree.pathElements[i] <== pathElements[i];
        tree.pathIndices[i] <== pathIndices[i];
    }
    tree.root === root;

    // Re-registration rule: no allowance before activeFrom.
    component started = GreaterEqThan(32);
    started.in[0] <== period;
    started.in[1] <== activeFrom;
    started.out === 1;

    // 1 <= count <= MAX
    component countMin = GreaterEqThan(3);
    countMin.in[0] <== count;
    countMin.in[1] <== 1;
    countMin.out === 1;
    component countMax = LessEqThan(3);
    countMax.in[0] <== count;
    countMax.in[1] <== MAX;
    countMax.out === 1;

    component used[MAX];
    component belowN[MAX];
    component ordered[MAX];
    component nullHash[MAX];
    for (var i = 0; i < MAX; i++) {
        // used[i] = i < count, so used slots are a prefix.
        used[i] = LessThan(3);
        used[i].in[0] <== i;
        used[i].in[1] <== count;

        // k[i] < N for used slots.
        belowN[i] = LessThan(8);
        belowN[i].in[0] <== k[i];
        belowN[i].in[1] <== N;
        used[i].out * (1 - belowN[i].out) === 0;

        // k[0] < k[1] < ... for used slots: no coupon twice in one proof.
        if (i > 0) {
            ordered[i] = LessThan(8);
            ordered[i].in[0] <== k[i - 1];
            ordered[i].in[1] <== k[i];
            used[i].out * (1 - ordered[i].out) === 0;
        }

        // nullifier = Poseidon(secret, category, period, k) for used slots, 0 otherwise.
        nullHash[i] = Poseidon(4);
        nullHash[i].inputs[0] <== secret;
        nullHash[i].inputs[1] <== category;
        nullHash[i].inputs[2] <== period;
        nullHash[i].inputs[3] <== k[i];
        nullifier[i] === used[i].out * nullHash[i].out;
    }

    // Binding: put merchantId and consortiumId in a constraint so the proof is tied to them.
    signal merchantSq <== merchantId * merchantId;
    signal consortiumSq <== consortiumId * consortiumId;
}
