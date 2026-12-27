declare module 'snarkjs' {
  export type Groth16Proof = { pi_a: string[]; pi_b: string[][]; pi_c: string[]; protocol: string; curve: string }
  export const groth16: {
    fullProve(input: object, wasm: string, zkey: string): Promise<{ proof: Groth16Proof; publicSignals: string[] }>
  }
}
