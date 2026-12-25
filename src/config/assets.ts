/*
 * Picture slots. The cards draw their pictures live as dots (src/components/dots/scenes.ts); these stills stand in for them when JavaScript
 * is off. Same crop as the cards. scripts/make-stills.mjs takes them from the running site.
 */
export const ASSETS = {
  file: "/images/card-payout-file.webp",
  deposit: "/images/card-deposit.webp",
  withdraw: "/images/card-withdraw.webp",
  receipt: "/images/card-receipt.webp",
  key: "/images/section-key.webp",
} as const;
