/* Amounts of USDG: six decimals, always bigint. */
const UNIT = 1_000_000n;

/** A comma is refused on purpose: it means different things in different places. */
export function parseAmount(text: string): bigint | null {
  const t = text.trim();
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return BigInt(whole) * UNIT + BigInt(frac.padEnd(6, "0"));
}

export function showAmount(n: bigint | string): string {
  const v = BigInt(n);
  const frac = (v % UNIT).toString().padStart(6, "0").replace(/0+$/, "");
  const whole = (v / UNIT).toString().replace(/\B(?=(\d{3})+$)/g, ",");
  return frac ? `${whole}.${frac.padEnd(2, "0")}` : whole;
}
