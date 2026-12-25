"use client";

import { useId, useState } from "react";

/** Reads a small text file in the browser. Nothing is uploaded. */
export function FileDrop({ label, accept, onText, chosen, note, max = 200_000 }: { label: string; accept: string; onText: (text: string) => void; chosen?: string; note?: string; max?: number }) {
  const id = useId();
  const [over, setOver] = useState(false);
  const [large, setLarge] = useState(false);
  const take = async (f: File | undefined) => {
    if (!f) return;
    setLarge(f.size > max);
    if (f.size <= max) onText(await f.text());
  };
  return (
    <div
      className={`nd-drop !bg-white ${over ? "over" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}
    >
      <label htmlFor={id} className="nd-btn-line cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-blue">
        {label}
        <input id={id} type="file" accept={accept} className="sr-only" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <span className="text-[13px] leading-[18px] text-[#565d5e]" role="status">{large ? "This file is too large." : chosen || note || "or drop it here"}</span>
    </div>
  );
}
