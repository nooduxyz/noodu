"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { storageKey } from "@/config/storage";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useLocalStore } from "@/components/wallet/useLocalStore";
import { explain } from "@/lib/client";
import { getServerSnapshot, getSnapshot, runJob, subscribe, type Answer, type Job, type Stage } from "@/lib/engine";
import type { Box } from "@/lib/vault";

export const useEngine = () => useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

/** The encrypted key file kept in this browser, once its download has been opened again. */
export const useBox = () => useLocalStore<Box | null>(storageKey("key"), null);

export { useReady } from "@/components/app/useReady";

export function useJob() {
  const { address, sendTransaction } = useWallet();
  const [stage, setStage] = useState<Stage | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Job | null>(null);
  const busy = stage !== null;
  const run = useCallback(
    async (job: Job, isNew = false, again?: Answer) => {
      if (!address) return null;
      setError("");
      setDone(null);
      setStage({ step: "sync", part: 1, parts: job.parts.length, merge: false });
      try {
        const r = await runJob(job, isNew, { address, send: sendTransaction }, setStage, again);
        setDone(r);
        return r;
      } catch (e) {
        setError(explain(e));
        return null;
      } finally {
        setStage(null);
      }
    },
    [address, sendTransaction],
  );
  useBusyGuard(busy);
  return { run, stage, error, done, busy, setDone, setError };
}

/** Asks before the tab is closed while a transaction is being made. */
export function useBusyGuard(busy: boolean) {
  useEffect(() => {
    if (!busy) return;
    const stop = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", stop);
    return () => window.removeEventListener("beforeunload", stop);
  }, [busy]);
}

export function download(name: string, value: unknown) {
  save(name, JSON.stringify(value, null, 1), "application/json");
}
export function save(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
