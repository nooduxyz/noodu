"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { CHAIN as chain, explorerAddress, shortAddress } from "@/config/brand";
import { useWallet, type DiscoveredWallet } from "@/components/wallet/WalletProvider";
import { WALLET_CATALOG, catalogIcon } from "@/config/wallets";
import { ArrowUpRight, CheckIcon, CloseIcon, CopyIcon, LogOutIcon, PlayIcon, RefreshIcon, WalletIcon } from "@/components/site/Icons";
import { DotChevron } from "@/components/dots/Icon";
import { useFocusTrap } from "@/components/site/useFocusTrap";

/** Where "Your account" in the account menu goes. */
export const APP_HOME = "/account";

/* One wallet dialog for the whole site; every connect button opens it through this context. */

const ModalContext = createContext<{ open: () => void } | null>(null);

export function WalletModalProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const value = useCallback(() => setOpen(true), []);
  return (
    <ModalContext.Provider value={{ open: value }}>
      {children}
      {open ? <WalletDialog onClose={() => setOpen(false)} /> : null}
    </ModalContext.Provider>
  );
}

export function useWalletModal() {
  const context = useContext(ModalContext);
  if (!context) throw new Error("useWalletModal must be used inside WalletModalProvider");
  return context;
}

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

function Glyph({ src }: { src: string | null }) {
  const [broken, setBroken] = useState("");
   
  return src && src !== broken ? <img src={src} alt="" width={28} height={28} onError={() => setBroken(src)} /> : <span className="ph grid grid-cols-1 place-items-center bg-field text-muted"><WalletIcon size={14} /></span>;
}

function Group({ label, children }: { n?: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="nd-wgroup-label">
        {label}
      </p>
      <div>{children}</div>
    </div>
  );
}

function WalletDialog({ onClose }: { onClose: () => void }) {
  const { wallets, connect, connecting, error, clearError } = useWallet();
  const [pending, setPending] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    onClose();
    clearError();
  }, [onClose, clearError]);

  // Focus moves into the dialog, Tab cycles inside it, Escape closes it, and focus returns to the Connect button.
  useFocusTrap(box, true, close);

  useEffect(() => {
    // Late-loading extensions announce on request, so ask again on open.
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const installed = [...wallets].sort((a, b) => Number(Boolean(a.unsupported)) - Number(Boolean(b.unsupported)));
  const detected = new Set(wallets.map((w) => w.rdns));
  const more = WALLET_CATALOG.filter((c) => !c.rdns.some((r) => detected.has(r)));
  const mobile = isMobile();
  // Deep links carry only this page's origin and path: never the query or hash (they can hold anything a link put there),
  // and nothing at all when the page is not served over http(s).
  const here = /^https?:$/.test(window.location.protocol) ? `${window.location.origin}${window.location.pathname}` : "";

  async function pick(wallet: DiscoveredWallet) {
    setPending(wallet.rdns);
    const ok = await connect(wallet);
    setPending(null);
    if (ok) onClose();
  }

  // Portalled to <body>: a blurred header would otherwise become the containing block and clip it.
  return createPortal(
    <div className="nd-modal" onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="wallet-title" className="nd-modal-box" data-testid="wallet-dialog" tabIndex={-1}>
        <div className="nd-modal-head">
          <div className="min-w-0">
            <h2 id="wallet-title">Connect wallet</h2>
            <p>A wallet pays the gas and holds your USDG. It is not your NOODU key. Connecting shares your address with this page; every transaction opens in your wallet for you to read and sign.</p>
          </div>
          <button type="button" aria-label="Close" onClick={close} className="nd-iconbtn shrink-0">
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="nd-modal-body">
          {installed.length ? (
            <Group n="01" label="Detected in this browser">
              {installed.map((wallet) => (
                <button key={wallet.rdns} type="button" disabled={connecting || Boolean(wallet.unsupported)} onClick={() => pick(wallet)} className="nd-wrow" data-testid={`wallet-${wallet.rdns}`}>
                  <Glyph src={wallet.icon || catalogIcon(wallet.rdns)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{wallet.name}</span>
                    <small>{wallet.unsupported ? `Not supported · ${wallet.unsupported}` : "Ready"}</small>
                  </span>
                  {pending === wallet.rdns ? <span className="go">Check wallet</span> : null}
                </button>
              ))}
            </Group>
          ) : null}

          {more.length ? (
            <Group n={installed.length ? "02" : "01"} label={mobile ? "Open this site inside a wallet app" : `Get a wallet that reaches ${chain.name}`}>
              {more.map((w) => {
                const deep = mobile && w.deepLink && here ? w.deepLink(here) : null;
                const href = deep ?? w.install;
                const label = deep ? "Open" : "Install";
                return (
                  <a key={w.id} href={href} target="_blank" rel="noreferrer" className="nd-wrow">
                    <Glyph src={`/wallets/${w.id}.webp`} />
                    <span className="min-w-0 flex-1 truncate">{w.name}</span>
                    <span className="go inline-flex items-center gap-1">
                      {label} <ArrowUpRight size={12} />
                    </span>
                  </a>
                );
              })}
            </Group>
          ) : null}

          {error ? (
            <p role="alert" className="nd-alert m-0">
              {error}
            </p>
          ) : null}
        </div>

        <p className="nd-modal-foot m-0">
          <span className="nd-dot" aria-hidden="true" />
          <span>
            {chain.name} · chain id {chain.id} · added to your wallet on connect
          </span>
        </p>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- navbar / app bar control ---------- */

export function NavWallet({ label = "Connect wallet", className = "nd-pill", onlyConnected = false }: { label?: string; className?: string; onlyConnected?: boolean }) {
  const { address } = useWallet();
  const { open } = useWalletModal();
  if (address) return <AccountMenu />;
  if (onlyConnected) return null;
  return (
    <button type="button" onClick={open} className={className} aria-label="Connect wallet" data-testid="nav-connect">
      {label}
    </button>
  );
}

function AccountMenu() {
  const { address, walletName, chainId, balance, onChain, switchNetwork, switching, disconnect, error } = useWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [place, setPlace] = useState<{ top: number; left: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const WIDTH = 290;
    const position = () => {
      const rect = root.current?.getBoundingClientRect();
      if (!rect) return;
      setPlace({ top: rect.bottom + 10, left: Math.max(8, Math.min(rect.right - WIDTH, window.innerWidth - WIDTH - 8)) });
    };
    position();
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!root.current?.contains(target) && !menu.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", position, true);
    window.addEventListener("resize", position);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", position, true);
      window.removeEventListener("resize", position);
    };
  }, [open]);

  if (!address) return null;
  const wrong = chainId !== null && !onChain;

  return (
    <div ref={root} className="flex min-w-0 items-center">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="nd-acct"
        title={wrong ? `Wallet is on chain ${chainId}, not ${chain.name}` : `Connected on ${chain.name}`}
        data-testid="account-chip"
      >
        <span className="nd-avatar" aria-hidden="true">
          <span className={`nd-dot ${wrong ? "bad" : ""}`} data-testid="account-dot" />
        </span>
        <span className="truncate">{shortAddress(address, 5, 4)}</span>
        <span className="chev" aria-hidden="true"><DotChevron size={10} /></span>
      </button>

      {open && place
        ? createPortal(
            <div ref={menu} role="menu" style={{ top: place.top, left: place.left }} className="nd-menu" data-testid="account-menu">
              <div className="flex items-center justify-between gap-2">
                <span className="nd-label">{walletName ?? "Wallet"}</span>
                <span className={`inline-flex items-center gap-1.5 text-[12px] ${wrong ? "nd-warn" : "text-[#0f7a35]"}`} data-testid="account-network">
                  <span className={`nd-dot ${wrong ? "bad" : ""}`} />
                  {chainId === null ? "Reading network" : onChain ? chain.name : `Chain ${chainId}`}
                </span>
              </div>
              <span className="nd-hash mt-2 block">{address}</span>
              <span className="nd-label mt-3 block">Native balance</span>
              <span className="block text-[22px] leading-tight" style={{ fontWeight: 600 }} data-testid="account-balance">
                {balance === null ? "…" : `${balance} ${chain.nativeSymbol}`}
              </span>
              {wrong ? (
                <button type="button" role="menuitem" disabled={switching} onClick={switchNetwork} className="nd-btn mini mt-3 w-full" data-testid="account-switch">
                  <RefreshIcon size={13} /> {switching ? "Confirm in wallet…" : `Switch to ${chain.name}`}
                </button>
              ) : null}
              {wrong && error ? <p className="mt-2 text-[13px] nd-warn">{error}</p> : null}
              <div className="mt-3">
                <Link role="menuitem" href={APP_HOME} onClick={() => setOpen(false)} className="nd-menu-item" data-testid="account-open-app">
                  <PlayIcon size={13} /> Your account
                </Link>
                <button
                  type="button"
                  role="menuitem"
                  className="nd-menu-item"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(address);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    } catch {
                      // Clipboard refused; the address stays readable above.
                    }
                  }}
                >
                  {copied ? <CheckIcon size={13} /> : <CopyIcon size={13} />} {copied ? "Copied" : "Copy address"}
                </button>
                <a role="menuitem" href={explorerAddress(address)} target="_blank" rel="noreferrer" className="nd-menu-item">
                  <ArrowUpRight size={13} /> View on explorer
                </a>
                <button
                  type="button"
                  role="menuitem"
                  className="nd-menu-item bad"
                  onClick={() => {
                    setOpen(false);
                    disconnect();
                  }}
                  data-testid="account-disconnect"
                >
                  <LogOutIcon size={13} /> Disconnect
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
