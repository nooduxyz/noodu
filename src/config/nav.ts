import type { IconName } from "@/components/dots/Icon";

export type Item = { href: string; label: string; note: string; icon: IconName };
export type Group = { label: string; items: Item[] };

/** Header menus and footer columns. */
export const NAV: Group[] = [
  {
    label: "Use it",
    items: [
      { href: "/account", label: "Your account", note: "Your key, balance and payments", icon: "key" },
      { href: "/payout", label: "Pay a team", note: "Up to 150 payments from one CSV file", icon: "payout" },
    ],
  },
  {
    label: "Build",
    items: [
      { href: "/how-it-works", label: "How a payout works", note: "Keys, notes and proofs, step by step", icon: "book" },
      { href: "/developers", label: "Contract calls", note: "Five calls and three JSON answers", icon: "code" },
    ],
  },
  {
    label: "Good to know",
    items: [
      { href: "/token-list", label: "Accepted token", note: "USDG, with small limits", icon: "token" },
      { href: "/#faq", label: "Questions", note: "Cost, keys and what can go wrong", icon: "faq" },
      { href: "/limits#powers", label: "Who controls it", note: "No owner and no admin key", icon: "owner" },
      { href: "/evidence", label: "Test results", note: "Attacks we tried and proving times", icon: "evidence" },
    ],
  },
];

/** The small row at the bottom of the footer. */
export const SMALL_LINKS = [
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/roadmap", label: "Roadmap" },
] as const;

/** The four steps of the app card, in the order people take them. */
export const TABS = [
  { href: "/deposit", label: "Deposit" },
  { href: "/send", label: "Send" },
  { href: "/payout", label: "Payout" },
  { href: "/withdraw", label: "Withdraw" },
] as const;

/** Every public route, for the sitemap. */
export const ROUTES = ["/", "/account", "/deposit", "/send", "/payout", "/withdraw", "/receipt", "/how-it-works", "/developers", "/limits", "/evidence", "/token-list", "/roadmap", "/token", "/terms", "/privacy"];
