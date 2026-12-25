import { MAX_ROWS } from "@/config/contracts";
import { parseAmount } from "@/lib/amount";
import { EXAMPLE_PREFIX, decodeAddress, encodeAddress, type Address, type Prefix } from "@/lib/zk/keys";
import { memoFits, MEMO_BYTES } from "@/lib/zk/note";

/* A payout file: address, amount and an optional memo per line. It is read in the browser and never uploaded. */
export type Row = { line: number; address: string; to: Address; amount: bigint; memo: string };
export type CsvResult = { rows: Row[]; total: bigint; problems: { line: number; text: string }[]; repeated: number; unclear: string | null };
export const MAX_CSV_BYTES = 200_000;

/** `quote`: text follows a closing quote, or a quote was never closed. What the cell says is then a guess. */
type CsvRecord = { line: number; cells: string[]; quote?: true; comma: boolean };

/** Splits CSV text into records. Quotes may hold commas, line breaks and doubled quotes. Semicolons and tabs work too, as some spreadsheets write them. */
export function records(text: string): CsvRecord[] {
  const src = text.replace(/^\ufeff/, "");
  const first = src.split(/\r|\n/, 1)[0];
  const sep = first.includes(",") ? "," : first.includes(";") ? ";" : first.includes("\t") ? "\t" : ",";
  const out: CsvRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let closed = false;
  let wrong = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    cells.push(cell);
    cell = "";
    if (cells.some((c) => c.trim() !== "") || wrong) out.push({ line: start, cells: cells.map((c) => c.trim()), comma: sep === ",", ...(wrong ? { quote: true } : {}) });
    cells = [];
    closed = wrong = false;
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
        closed = true;
      }
      else {
        if (c === "\n") line++;
        cell += c;
      }
    } else if (c === '"' && !closed && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (c === sep) {
      cells.push(cell);
      cell = "";
      closed = false;
    } else if (c === "\n") {
      endRow();
      line++;
      start = line;
    } else if (c !== "\r") {
      if (closed && c.trim() !== "") wrong = true;
      cell += c;
    }
  }
  if (quoted) wrong = true;
  if (cell !== "" || cells.length) endRow();
  return out;
}

/** `prefix`: the simulation reads its own example addresses with the same rules, and nothing else reads those. */
export function readCsv(text: string, prefix: Prefix = "noodu"): CsvResult {
  const res: CsvResult = { rows: [], total: 0n, problems: [], repeated: 0, unclear: null };
  if (text.length > MAX_CSV_BYTES) return { ...res, problems: [{ line: 0, text: "The file is too large." }] };
  const all = records(text);
  if (all[0] && /^(address|recipient|to|wallet|name)$/i.test(all[0].cells[0])) all.shift();
  const seen = new Set<string>();
  for (const { line, cells, quote, comma } of all) {
    const [address = "", amountText = "", memo = "", ...rest] = cells;
    const bad = (t: string) => void res.problems.push({ line, text: t });
    const to = decodeAddress(address, prefix);
    const amount = parseAmount(amountText);
    // `1,250` without quotes arrives as the amount 1 and the memo 250.
    const cut = comma && /^\d{1,3}$/.test(amountText) && /^\d{3}(\.\d+)?$/.test(memo);
    if (quote) bad("A quote in this line is not closed, or something follows the closing quote. Remove the quotes or write them around the whole field.");
    else if (/^0x[0-9a-fA-F]{40}$/.test(address)) bad("This is a wallet address. Ask the person for their NOODU address, which starts with noodu1.");
    else if (!to && prefix === EXAMPLE_PREFIX && decodeAddress(address)) bad("This is a real NOODU address. The simulation takes its own example addresses only.");
    else if (!to && decodeAddress(address, EXAMPLE_PREFIX)) bad("This is an example address of the simulation. It cannot be paid.");
    else if (!to) bad("The address is not a NOODU address, or it has a typo.");
    else if (cut) bad(`"${amountText},${memo}" reads like one amount with a thousands separator. Write it without the comma. If ${memo} is really the memo, write the amount as ${amountText}.00.`);
    else if (amount === null) bad(`"${amountText.slice(0, 24)}" is not an amount. Write it like 1250.50, without a thousands separator.`);
    else if (amount === 0n) bad("The amount is zero.");
    else if (!memoFits(memo)) bad(`The memo is longer than ${MEMO_BYTES} bytes or holds a line break or a hidden character.`);
    else if (rest.some((c) => c !== "")) bad("There are more than three columns.");
    else {
      // One spelling per address: capitals are valid too, but receipts and comparisons use this one.
      const plain = encodeAddress(to, prefix);
      if (seen.has(plain)) res.repeated++;
      seen.add(plain);
      // "1.250" is a thousand and more in some countries.
      if (/^\d{1,3}\.\d{3}$/.test(amountText)) res.unclear ??= amountText;
      res.rows.push({ line, address: plain, to, amount, memo });
      res.total += amount;
    }
  }
  if (all.length > MAX_ROWS) res.problems.push({ line: 0, text: `The file has ${all.length} rows. The limit is ${MAX_ROWS}. Split it into several files.` });
  if (!all.length) res.problems.push({ line: 0, text: "The file has no rows." });
  return res;
}
