/** Order of the BN254 scalar field: every value inside a proof is a number below it. */
export const P = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

export const hex32 = (n: bigint): `0x${string}` => `0x${n.toString(16).padStart(64, "0")}`;

export function bytesToBig(b: Uint8Array): bigint {
  let n = 0n;
  for (const x of b) n = (n << 8n) | BigInt(x);
  return n;
}

export function bigToBytes(n: bigint, length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = length - 1; i >= 0; i--) {
    out[i] = Number(n & 255n);
    n >>= 8n;
  }
  if (n !== 0n) throw new Error("Number does not fit.");
  return out;
}

/** 48 bytes reduced modulo P: the result is within 2^-128 of uniform. */
export function fieldFrom48(bytes: Uint8Array): bigint {
  if (bytes.length !== 48) throw new Error("48 bytes expected.");
  return bytesToBig(bytes) % P;
}

export const randomField = () => fieldFrom48(crypto.getRandomValues(new Uint8Array(48)));

export const isField = (n: bigint) => n >= 0n && n < P;
