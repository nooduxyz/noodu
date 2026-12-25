/* Display helpers. Amounts arrive as integers and are formatted without floating-point drift. */

function decimal(v: bigint, decimals: number, max: number, min = 0): string {
  const base = 10n ** BigInt(decimals);
  const frac = (v % base).toString().padStart(decimals, "0").slice(0, max).replace(/0+$/, "").padEnd(min, "0");
  const whole = (v / base).toLocaleString("en-US");
  return frac ? `${whole}.${frac}` : whole;
}

export const ethFromWei = (wei: string | bigint, digits = 6) => decimal(BigInt(wei), 18, digits);

export function age(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`;
  return `${Math.floor(s / 86_400)} d ${Math.floor((s % 86_400) / 3600)} h`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
