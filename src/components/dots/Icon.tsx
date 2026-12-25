/* Icons on a five by five grid of dots: "#" strong, "+" soft, "." barely there. */
const ART = {
  key: ".##.. #..#. .##.. .+#.. ..##.",
  deposit: "..#.. ..#.. #.#.# .###. +++++",
  send: "....# ..### ##### ..#.. .+#..",
  payout: "#.+.# .#+#. ++#++ .#+#. #.+.#",
  withdraw: "+++++ .###. #.#.# ..#.. ..#..",
  book: "##.## #.#.# #.#.# #.#.# ##.##",
  limits: "#...# ..#.. .#+#. ..#.. #...#",
  evidence: "....# ...## #.##. ###.. .#...",
  receipt: "##### #+++# #+#+# #+++# #.#.#",
  roadmap: "#.... ##... ###.. ####. #####",
  token: ".###. ##.## #.#.# ##.## .###.",
  code: ".#.#. #...# #.#.# #...# .#.#.",
  people: ".#.#. .#.#. ..... ##.## ##.##",
  gift: ".#.#. ..#.. ##### #.#.# #####",
  bounty: "..#.. .###. ##### .###. ..#..",
  contract: "####. #..#. ####. #..## ####.",
  shield: "##### #...# #.#.# .#.#. ..#..",
  refund: ".##.. #..#. #.##. #.... .###.",
  event: "#.#.# ##### #...# #.#.# #####",
  team: "..#.. .#.#. ..... #.#.# #.#.#",
  faq: ".###. #...# ..##. ..... ..#..",
  globe: ".###. #.#.# ##### #.#.# .###.",
  owner: "#...# .#.#. ..#.. .#.#. #...#",
} as const;
export type IconName = keyof typeof ART;

export function DotIcon({ name, size = 24, glint = false }: { name: IconName; size?: number; glint?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" fill="currentColor" aria-hidden="true" className={glint ? "nd-glint" : undefined}>
      {ART[name].split(" ").flatMap((row, y) =>
        [...row].map((c, x) => {
          const o = c === "#" ? 0.95 : c === "+" ? 0.5 : 0.18;
          return <circle key={`${x}${y}`} cx={3 + x * 6} cy={3 + y * 6} r={2.2} opacity={o} style={glint ? ({ "--i": x + y, "--o": o } as React.CSSProperties) : undefined} />;
        }),
      )}
    </svg>
  );
}

const dots = (list: string, n: number, r: number) => list.split(" ").map((p) => <circle key={p} cx={+p[0] * n + n / 2} cy={+p[1] * n + n / 2} r={r} />);

export const DotChevron = ({ size = 12, right = false }: { size?: number; right?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">{right ? dots("10 21 32 23 14", 2, 0.85) : dots("01 12 23 32 41", 2, 0.85)}</svg>
);
/** The small chevron of the header and its menus: dots close together. */
export const NavChevron = ({ size = 12, right = false }: { size?: number; right?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
    {[0, 1, 2, 3, 4].map((i) => {
      const along = 2.6 + i * 1.7;
      const across = 4.4 + (2 - Math.abs(i - 2)) * 1.7;
      return <circle key={i} cx={right ? across : along} cy={right ? along : across} r={0.8} />;
    })}
  </svg>
);
/** An open ring, for a point that is planned and not there yet. */
export const DotRing = () => (
  <svg width={34} height={34} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    {Array.from({ length: 12 }, (_, i) => <circle key={i} cx={+(8 + 5.2 * Math.cos((i * Math.PI) / 6)).toFixed(2)} cy={+(8 + 5.2 * Math.sin((i * Math.PI) / 6)).toFixed(2)} r={0.72} />)}
  </svg>
);
export const DotTick = () => (
  <svg width={34} height={34} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">{dots("04 15 26 35 44 53 62 71", 2, 0.72)}</svg>
);
export const DotMenu = ({ open }: { open: boolean }) => (
  <svg width={20} height={20} viewBox="0 0 10 10" fill="currentColor" aria-hidden="true">{dots(open ? "00 11 22 33 44 40 31 13 04" : "01 11 21 31 41 02 12 22 32 42 03 13 23 33 43", 2, 0.62)}</svg>
);
