/* Browser storage names. Neutral on purpose, so a rename never orphans keys people already hold. The chain id keeps networks apart. */
const PREFIX = "pp1-4663";
export const storageKey = (...parts: string[]) => [PREFIX, ...parts].join(".");
