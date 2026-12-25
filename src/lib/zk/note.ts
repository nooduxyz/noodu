import { bigToBytes, bytesToBig, isField, randomField } from "@/lib/zk/field";
import { commitmentOf } from "@/lib/zk/hash";
import { suite, type Address, type Keys } from "@/lib/zk/keys";

/*
 * A note on chain is its commitment plus an envelope only the receiver can open: HPKE base mode (RFC 9180) with X25519,
 * HKDF-SHA-256 and AES-256-GCM. Every envelope has the same size, padding notes included, so its length says nothing.
 */
export type Note = { amount: bigint; owner: bigint; blinding: bigint; memo: string };
export type Sealed = { note: Note; commitment: bigint; envelope: Uint8Array };

export const MEMO_BYTES = 32;
const PLAIN = 8 + 32 + MEMO_BYTES;
export const ENVELOPE_BYTES = 32 + PLAIN + 16;
export const MAX_AMOUNT = (1n << 64n) - 1n;

const enc = new TextEncoder();
const INFO = enc.encode("noodu/note/v1").buffer as ArrayBuffer;

/** Line breaks, characters that turn the reading direction, and invisible ones: a memo could show something else than it says. */
const HIDDEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;
export const memoFits = (memo: string) => enc.encode(memo).length <= MEMO_BYTES && memo.search(HIDDEN) < 0;

function pack(n: Note): Uint8Array {
  if (n.amount < 0n || n.amount > MAX_AMOUNT) throw new Error("The amount does not fit in a note.");
  if (!memoFits(n.memo)) throw new Error(`A memo holds at most ${MEMO_BYTES} bytes and no hidden characters.`);
  const out = new Uint8Array(PLAIN);
  out.set(bigToBytes(n.amount, 8), 0);
  out.set(bigToBytes(n.blinding, 32), 8);
  out.set(enc.encode(n.memo), 40);
  return out;
}

const aad = (commitment: bigint) => bigToBytes(commitment, 32).buffer as ArrayBuffer;

export async function seal(to: Address, amount: bigint, memo = ""): Promise<Sealed> {
  const note: Note = { amount, owner: to.owner, blinding: randomField(), memo };
  const commitment = commitmentOf(amount, to.owner, note.blinding);
  const recipientPublicKey = await suite.kem.deserializePublicKey(to.read.slice().buffer as ArrayBuffer);
  const sender = await suite.createSenderContext({ recipientPublicKey, info: INFO });
  const box = new Uint8Array(await sender.seal(pack(note).buffer as ArrayBuffer, aad(commitment)));
  const envelope = new Uint8Array(ENVELOPE_BYTES);
  envelope.set(new Uint8Array(sender.enc), 0);
  envelope.set(box, 32);
  return { note, commitment, envelope };
}

/** Opens an envelope with your key. Null when it is not for you, or when it does not describe the commitment it came with. */
export async function open(keys: Keys, commitment: bigint, envelope: Uint8Array): Promise<Note | null> {
  if (envelope.length !== ENVELOPE_BYTES) return null;
  let plain: Uint8Array;
  try {
    const context = await suite.createRecipientContext({ recipientKey: keys.readKey, enc: envelope.slice(0, 32).buffer as ArrayBuffer, info: INFO });
    plain = new Uint8Array(await context.open(envelope.slice(32).buffer as ArrayBuffer, aad(commitment)));
  } catch {
    return null;
  }
  const amount = bytesToBig(plain.slice(0, 8));
  const blinding = bytesToBig(plain.slice(8, 40));
  if (!isField(blinding) || commitmentOf(amount, keys.address.owner, blinding) !== commitment) return null;
  const memo = new TextDecoder().decode(plain.slice(40)).replace(/\u0000+$/, "").replace(HIDDEN, "").replace(/\ufffd/g, "");
  return { amount, owner: keys.address.owner, blinding, memo };
}
