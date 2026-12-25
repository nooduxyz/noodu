import { Aes256Gcm, CipherSuite, DhkemX25519HkdfSha256, HkdfSha256 } from "@hpke/core";
import { bech32m } from "@scure/base";
import { bigToBytes, bytesToBig, fieldFrom48, isField } from "@/lib/zk/field";
import { ownerOf } from "@/lib/zk/hash";

/*
 * One 32-byte seed, made by the browser's random generator, gives two keys through HKDF-SHA-256: a spending key (a number for the
 * circuit) and an X25519 key for reading the notes sent to you (HPKE, RFC 9180). A NOODU address holds the two public halves.
 */
export const suite = new CipherSuite({ kem: new DhkemX25519HkdfSha256(), kdf: new HkdfSha256(), aead: new Aes256Gcm() });

/** The prefix says what the address is for: NOODU on Robinhood Chain mainnet. Another network gets another prefix. */
const PREFIX = "noodu";
/** Addresses of the simulation. The checksum covers the prefix, so such an address is refused by every form that pays, also with its beginning changed. */
export const EXAMPLE_PREFIX = "nooduexample";
export type Prefix = typeof PREFIX | typeof EXAMPLE_PREFIX;
const enc = new TextEncoder();

export type Address = { owner: bigint; read: Uint8Array };
export type Keys = { spendKey: bigint; readKey: CryptoKey; address: Address; text: string };

export const newSeed = () => crypto.getRandomValues(new Uint8Array(32));

async function derive(seed: Uint8Array, info: string, length: number) {
  const key = await crypto.subtle.importKey("raw", seed as BufferSource, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: enc.encode("noodu/v1"), info: enc.encode(info) }, key, length * 8));
}

export async function keysFrom(seed: Uint8Array): Promise<Keys> {
  if (seed.length !== 32) throw new Error("The seed must be 32 bytes.");
  const spendKey = fieldFrom48(await derive(seed, "spend", 48));
  const pair = await suite.kem.deriveKeyPair((await derive(seed, "read", 32)).buffer as ArrayBuffer);
  const read = new Uint8Array(await suite.kem.serializePublicKey(pair.publicKey));
  const address = { owner: ownerOf(spendKey), read };
  return { spendKey, readKey: pair.privateKey, address, text: encodeAddress(address) };
}

export function encodeAddress(a: Address, prefix: Prefix = PREFIX): string {
  const bytes = new Uint8Array(64);
  bytes.set(bigToBytes(a.owner, 32), 0);
  bytes.set(a.read, 32);
  return bech32m.encode(prefix, bech32m.toWords(bytes), 200);
}

/**
 * Points of small order on Curve25519 (RFC 7748, section 6.1). Anybody can work out the shared secret for such a reading key, so HPKE
 * refuses to encrypt to it, and one address like that would stop a whole payout. The top bit of the 32 bytes is ignored by the curve.
 */
const FIELD = 2n ** 255n - 19n;
const SMALL_ORDER = [0n, 1n, FIELD - 1n, 0x00b8495f16056286fdb1329ceb8d09da6ac49ff1fae35616aeb8413b7c7aebe0n, 0x57119fd0dd4e22d8868e1c58c45c44045bef839c55b1d0b1248c50a3bc959c5fn];
const canSealTo = (read: Uint8Array) => !SMALL_ORDER.includes((bytesToBig(read.slice().reverse()) & (2n ** 255n - 1n)) % FIELD);

/** Reads an address; the checksum catches any single wrong character. Null when it is not one. */
export function decodeAddress(text: string, wanted: Prefix = PREFIX): Address | null {
  try {
    const { prefix, words } = bech32m.decode(text.trim() as `${string}1${string}`, 200);
    const bytes = bech32m.fromWords(words);
    if (prefix !== wanted || bytes.length !== 64) return null;
    const owner = bytesToBig(bytes.slice(0, 32));
    const read = bytes.slice(32);
    if (owner === 0n || !isField(owner) || !canSealTo(read)) return null;
    return { owner, read };
  } catch {
    return null;
  }
}
