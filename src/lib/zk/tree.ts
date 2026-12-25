import { hashPair } from "@/lib/zk/hash";

/*
 * The pool's tree, rebuilt in the browser from public events. Every transaction owns one group of 16 leaves; unused leaves are zero. The
 * position of a note is therefore fixed the moment it is written: 16 × transaction number + place in the group.
 */
export const DEPTH = 20;
export const GROUP = 16;
const GROUP_LEVELS = 4;

const ZEROS: bigint[] = [0n];
for (let i = 1; i <= DEPTH; i++) ZEROS.push(hashPair(ZEROS[i - 1], ZEROS[i - 1]));
export const zeroAt = (level: number) => ZEROS[level];

export class NoteTree {
  /** levels[l][i] is node i of level l; missing nodes are zero subtrees. */
  private levels: bigint[][] = Array.from({ length: DEPTH + 1 }, () => []);
  private groups = 0;
  private stale = 0;

  get size() {
    return this.groups;
  }

  /** Adds the commitments of one transaction. Parents above the group are recomputed lazily, once for many groups. */
  addGroup(commitments: readonly bigint[]) {
    if (commitments.length < 1 || commitments.length > GROUP) throw new Error("A transaction has 1 to 16 notes.");
    const base = this.groups * GROUP;
    for (let i = 0; i < GROUP; i++) this.levels[0][base + i] = commitments[i] ?? 0n;
    let level = this.levels[0].slice(base);
    for (let l = 1; l <= GROUP_LEVELS; l++) {
      const up: bigint[] = [];
      for (let i = 0; i < level.length; i += 2) up.push(this.pair(l, level[i], level[i + 1]));
      up.forEach((v, i) => (this.levels[l][(base >> l) + i] = v));
      level = up;
    }
    this.groups++;
  }

  private pair(level: number, a: bigint, b: bigint) {
    return a === ZEROS[level - 1] && b === ZEROS[level - 1] ? ZEROS[level] : hashPair(a, b);
  }

  private settle() {
    if (this.stale === this.groups) return;
    let from = this.stale;
    let to = this.groups - 1;
    for (let l = GROUP_LEVELS + 1; l <= DEPTH; l++) {
      from >>= 1;
      to >>= 1;
      for (let i = from; i <= to; i++) this.levels[l][i] = this.pair(l, this.levels[l - 1][2 * i] ?? ZEROS[l - 1], this.levels[l - 1][2 * i + 1] ?? ZEROS[l - 1]);
    }
    this.stale = this.groups;
  }

  get root(): bigint {
    this.settle();
    return this.levels[DEPTH][0] ?? ZEROS[DEPTH];
  }

  siblings(index: number): bigint[] {
    this.settle();
    const out: bigint[] = [];
    for (let l = 0; l < DEPTH; l++) out.push(this.levels[l][(index >> l) ^ 1] ?? ZEROS[l]);
    return out;
  }
}
