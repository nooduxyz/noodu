"use client";

import { useSyncExternalStore } from "react";

/** False on the server and during the first paint, so nothing read from this device can differ from the sent HTML. */
export const useReady = () => useSyncExternalStore(() => () => undefined, () => true, () => false);
