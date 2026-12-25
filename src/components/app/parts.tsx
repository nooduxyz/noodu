"use client";

import { useEffect, useState } from "react";
import { explorerTx } from "@/config/brand";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import type { TxState } from "@/components/app/useTx";

export function TxNote({ state, done }: { state: TxState; done?: string }) {
  if (state.step === "idle") return null;
  const text = { wallet: "Confirm in your wallet…", mining: "Sent. Waiting for the chain…", done: done ?? "Done.", error: state.message ?? "That did not work.", idle: "" }[state.step];
  return (
    <p role="status" className={`nd-note ${state.step === "error" ? "bad" : ""}`} data-testid="tx-note" data-step={state.step}>
      {text}
      {state.hash ? (
        <>
          {" "}
          <a className="nd-link" href={explorerTx(state.hash)} target="_blank" rel="noreferrer">View transaction</a>
        </>
      ) : null}
    </p>
  );
}

/** Shows children only with a wallet on the right network; otherwise the one button that gets there. */
export function NeedWallet({ why, children }: { why: string; children: React.ReactNode }) {
  const { address, onChain, switchNetwork, switching } = useWallet();
  const { open } = useWalletModal();
  if (!address) return <div className="grid justify-items-start gap-3"><p>{why}</p><button type="button" className="nd-btn" onClick={open} data-testid="connect-here">Connect wallet</button></div>;
  if (!onChain) return <div className="grid justify-items-start gap-3"><p>Your wallet is on another network.</p><button type="button" className="nd-btn" onClick={switchNetwork} disabled={switching}>Switch to Robinhood Chain</button></div>;
  return <>{children}</>;
}

/** Current time in seconds, ticking. 0 on the server. */
export function useNow(every = 1000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const f = () => setNow(Math.floor(Date.now() / 1000));
    const t = setInterval(f, every);
    const first = setTimeout(f, 0);
    return () => {
      clearInterval(t);
      clearTimeout(first);
    };
  }, [every]);
  return now;
}

export const NotDeployed = ({ what }: { what: string }) => (
  <p className="nd-note" data-testid="not-deployed">
    <b>Not open yet.</b> The contracts are written and tested but not deployed yet, so {what}.
  </p>
);
