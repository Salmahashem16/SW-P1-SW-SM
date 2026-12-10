"use client";

import { useSyncExternalStore } from "react";

import { todayIso } from "@/lib/hotel-types";

const noSubscribe = () => () => {};
const serverToday = () => "";

/**
 * Today's date (YYYY-MM-DD) read in the browser only. While rendering on the
 * server it is "", so pages can still be prerendered (cacheComponents does not
 * allow reading the clock there); the value fills in right after hydration.
 */
export function useToday(): string {
  return useSyncExternalStore(noSubscribe, todayIso, serverToday);
}
