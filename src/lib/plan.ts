import type { OwnedNote } from "@/lib/zk/transaction";

/*
 * Which notes to spend. One transaction takes at most two, so many small notes are first merged two at a time. The step is chosen
 * again after each transaction from the notes that really exist, never from a plan made earlier.
 */
export type Step = { kind: "merge" | "final"; spend: OwnedNote[] };

export function nextStep(notes: readonly OwnedNote[], amount: bigint): Step | null {
  const list = [...notes].sort((a, b) => (a.amount < b.amount ? 1 : a.amount > b.amount ? -1 : a.index - b.index));
  if (amount <= 0n || list.reduce((s, n) => s + n.amount, 0n) < amount) return null;
  const one = list.filter((n) => n.amount >= amount).at(-1);
  if (one) return { kind: "final", spend: [one] };
  const pair = list.slice(0, 2);
  return { kind: pair[0].amount + pair[1].amount >= amount ? "final" : "merge", spend: pair };
}

/** How many transactions these payments take with these notes: merges first, then one per chunk. Null when the money is not there. */
export function countTransactions(notes: readonly OwnedNote[], chunks: readonly bigint[]): number | null {
  let list = [...notes];
  let count = 0;
  let index = -1;
  for (const amount of chunks) {
    for (;;) {
      const step = nextStep(list, amount);
      if (!step) return null;
      count++;
      const spent = step.spend.reduce((s, n) => s + n.amount, 0n);
      list = list.filter((n) => !step.spend.includes(n));
      const left = step.kind === "merge" ? spent : spent - amount;
      if (left > 0n) list.push({ ...step.spend[0], amount: left, index: index-- });
      if (step.kind === "final") break;
    }
  }
  return count;
}

export function chunk<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
