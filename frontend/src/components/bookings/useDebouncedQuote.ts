"use client";

import { useEffect, useState } from "react";

import { api, ApiError } from "@/lib/api";

/**
 * Asks the backend for a price summary whenever `body` changes (after a
 * short pause). `body` null means "not ready yet". Nothing is held.
 */
export function useDebouncedQuote<T>(path: string, body: unknown | null, delayMs = 400) {
  const key = body === null ? null : JSON.stringify(body);
  const [state, setState] = useState<{ key: string | null; quote: T | null; error: string | null; loading: boolean }>({
    key: null,
    quote: null,
    error: null,
    loading: false,
  });

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    const handle = window.setTimeout(async () => {
      setState((s) => ({ ...s, loading: true }));
      try {
        const quote = await api<T>(path, { method: "POST", body: JSON.parse(key), signal: controller.signal });
        setState({ key, quote, error: null, loading: false });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        setState({ key, quote: null, error: e instanceof ApiError ? e.messages.join(" ") : "Could not price this selection", loading: false });
      }
    }, delayMs);
    return () => {
      controller.abort();
      window.clearTimeout(handle);
    };
  }, [path, key, delayMs]);

  const fresh = key !== null && state.key === key;
  return {
    quote: fresh ? state.quote : null,
    error: fresh ? state.error : null,
    loading: key !== null && (!fresh || state.loading),
  };
}
