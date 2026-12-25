import { bytesToHex, hexToBytes } from "viem";
import { keysFrom, newSeed, type Keys } from "@/lib/zk/keys";

/*
 * The key of a NOODU balance, kept by its holder. The seed is encrypted with the holder's password (PBKDF2-SHA-256, 600,000 rounds,
 * then AES-256-GCM, both from the browser) and only that box is stored or downloaded. The address is not shown until the holder has
 * opened the downloaded file again with the password.
 */
export type Box = { format: "noodu-key"; version: 1; network: "robinhood-chain-4663"; rounds: number; salt: string; iv: string; data: string };
export const ROUNDS = 600_000;
export const MIN_PASSWORD = 12;

/** Words and runs that every guessing list starts with. */
const COMMON = ["password", "passwort", "passphrase", "letmein", "iloveyou", "welcome", "monkey", "dragon", "admin", "sunshine", "football", "qwertyuiop", "asdfghjkl", "zxcvbnm", "qwerty", "abcdefghijklmnopqrstuvwxyz", "abcdef", "01234567890", "1234567890", "123456789", "12345678", "1234567", "123456", "12345", "1234", "robinhood", "bitcoin", "ethereum", "crypto", "wallet", "noodu"];

/** Why a password for a NEW key is too easy to guess, or null. Opening an existing key file never asks this. */
export function weakPassword(password: string): string | null {
  if (password.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  const p = password.toLowerCase();
  const easy = "This password is one of the first that somebody would guess. Use several words that do not belong together.";
  if (new Set(p).size < 5 || /^(.{1,4})\1+.{0,3}$/.test(p)) return easy;
  const rest = COMMON.reduce((t, w) => t.replaceAll(w, ""), p);
  // With a common word in it, digits and signs around it add little.
  return rest !== p && rest.replace(/[^\p{L}]/gu, "").length < 5 ? easy : null;
}

const enc = new TextEncoder();
const buf = (b: Uint8Array) => b.slice().buffer as ArrayBuffer;
const fromHex = (h: string) => buf(hexToBytes(h as `0x${string}`));

async function passwordKey(password: string, salt: ArrayBuffer, rounds: number) {
  const raw = await crypto.subtle.importKey("raw", buf(enc.encode(password.normalize("NFKC"))), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
const aad = (rounds: number) => buf(enc.encode(`noodu-key/1/robinhood-chain-4663/${rounds}`));

export async function lockSeed(seed: Uint8Array, password: string): Promise<Box> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await passwordKey(password, buf(salt), ROUNDS);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(iv), additionalData: aad(ROUNDS) }, key, buf(seed)));
  return { format: "noodu-key", version: 1, network: "robinhood-chain-4663", rounds: ROUNDS, salt: bytesToHex(salt), iv: bytesToHex(iv), data: bytesToHex(data) };
}

export function readBox(text: string): Box | null {
  try {
    const b = JSON.parse(text) as Box;
    const hex = (v: unknown, bytes: number) => typeof v === "string" && new RegExp(`^0x[0-9a-f]{${bytes * 2}}$`).test(v);
    if (b.format !== "noodu-key" || b.version !== 1 || b.network !== "robinhood-chain-4663") return null;
    if (!Number.isInteger(b.rounds) || b.rounds < 100_000 || b.rounds > 5_000_000) return null;
    if (!hex(b.salt, 16) || !hex(b.iv, 12) || !hex(b.data, 48)) return null;
    return { format: b.format, version: 1, network: b.network, rounds: b.rounds, salt: b.salt, iv: b.iv, data: b.data };
  } catch {
    return null;
  }
}

/** Null when the password is wrong or the file was changed. */
export async function openBox(box: Box, password: string): Promise<Uint8Array | null> {
  try {
    const key = await passwordKey(password, fromHex(box.salt), box.rounds);
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromHex(box.iv), additionalData: aad(box.rounds) }, key, fromHex(box.data)));
  } catch {
    return null;
  }
}

export async function createVault(password: string): Promise<{ box: Box; seed: Uint8Array; keys: Keys }> {
  const weak = weakPassword(password);
  if (weak) throw new Error(weak);
  const seed = newSeed();
  return { box: await lockSeed(seed, password), seed, keys: await keysFrom(seed) };
}

/* Payout records (who was paid what) stay on this device, encrypted with a key that comes from the seed. */
async function recordKey(seed: Uint8Array) {
  const raw = await crypto.subtle.importKey("raw", buf(seed), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: buf(enc.encode("noodu/v1")), info: buf(enc.encode("records")) }, raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

export async function sealRecord(seed: Uint8Array, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, await recordKey(seed), buf(enc.encode(JSON.stringify(value)))));
  return bytesToHex(new Uint8Array([...iv, ...data]));
}

export async function openRecord<T>(seed: Uint8Array, sealed: string): Promise<T | null> {
  try {
    const all = hexToBytes(sealed as `0x${string}`);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(all.slice(0, 12)) }, await recordKey(seed), buf(all.slice(12)));
    return JSON.parse(new TextDecoder().decode(plain)) as T;
  } catch {
    return null;
  }
}
