"use client";

import { useState } from "react";
import { DotIcon, type IconName } from "@/components/dots/Icon";
import { CHAIN, explorerAddress, shortAddress } from "@/config/brand";
import { POOL_TOKEN, TOKEN_ADDRESS } from "@/config/contracts";

const ROWS: { name: string; note: string; kind: string; icon: IconName; dim: boolean; address: string }[] = [
  { name: `${POOL_TOKEN.name} (${POOL_TOKEN.symbol})`, note: "At most 500 in one deposit, 10,000 in the pool", kind: "Payments", icon: "token", dim: false, address: TOKEN_ADDRESS },
  { name: CHAIN.nativeSymbol as string, note: "Pays for transactions. The pool does not take it.", kind: "Gas only", icon: "limits", dim: true, address: "" },
];

/** What the pool takes now, and what a later stage may add. */
export function AssetTable() {
  const [later, setLater] = useState(false);
  const tabs: [string, IconName, number][] = [["Now", "globe", ROWS.length], ["Later", "roadmap", 0]];
  return (
    <>
      <div className="nd-chains" role="tablist" aria-label="Stage">
        {tabs.map(([label, icon, n], i) => (
          <button key={label} type="button" role="tab" id={`net-${i}`} aria-controls="assets" aria-selected={later === (i === 1)} tabIndex={later === (i === 1) ? 0 : -1} onClick={() => setLater(i === 1)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              setLater(i === 0);
              document.getElementById(`net-${1 - i}`)?.focus();
            }}>
            <DotIcon name={icon} size={20} />{label}<small>{n}</small>
          </button>
        ))}
      </div>
      <div role="tabpanel" id="assets" aria-labelledby={`net-${later ? 1 : 0}`}>
        <table className="nd-assets">
          <thead><tr><th scope="col" className="nd-caps">Token</th><th scope="col" className="nd-caps">Used for</th></tr></thead>
          <tbody>
            {later ? (
              <tr>
                <th scope="row"><span className="nd-asset"><span className="logo dim"><DotIcon name="roadmap" size={20} /></span><span>Nothing decided<small>Other tokens are planned for a later stage, without a date</small></span></span></th>
                <td>Planned</td>
              </tr>
            ) : ROWS.map((r) => (
              <tr key={r.name}>
                <th scope="row">
                  <span className="nd-asset">
                    <span className={`logo ${r.dim ? "dim" : ""}`}><DotIcon name={r.icon} size={20} /></span>
                    <span>{r.name}<small>{r.note}{r.address ? <> · <a className="nd-link" href={explorerAddress(r.address)} target="_blank" rel="noreferrer">{shortAddress(r.address)}</a></> : null}</small><small className="kind">{r.kind}</small></span>
                  </span>
                </th>
                <td>{r.kind}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
