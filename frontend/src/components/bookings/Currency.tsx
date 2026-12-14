"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { api } from "@/lib/api";
import type { CurrencyRates } from "@/lib/booking-types";
import { PLATFORM_CURRENCY, formatDate, formatMoney } from "@/lib/format";

/**
 * Prices, payments and refunds are always in the platform currency (EGP,
 * PAY-04). When the user's preferred currency (profile) is different and a
 * published rate is available, <Money> also shows an approximate amount in
 * that currency. The approximation is never used for charging.
 */

interface CurrencyApi {
  rates: CurrencyRates | null;
  display: string;
  convert: (amount: number, from: string) => number | null;
}

const CurrencyContext = createContext<CurrencyApi>({
  rates: null,
  display: PLATFORM_CURRENCY,
  convert: () => null,
});

let ratesRequest: Promise<CurrencyRates | null> | null = null;
function loadRates(): Promise<CurrencyRates | null> {
  ratesRequest ??= api<CurrencyRates>("/currency/rates", { retryOnUnauthorized: false }).catch(() => {
    ratesRequest = null;
    return null;
  });
  return ratesRequest;
}

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [rates, setRates] = useState<CurrencyRates | null>(null);
  const display = (user?.preferredCurrency ?? PLATFORM_CURRENCY).toUpperCase();

  useEffect(() => {
    if (display === PLATFORM_CURRENCY) return;
    let alive = true;
    void loadRates().then((r) => {
      if (alive) setRates(r);
    });
    return () => {
      alive = false;
    };
  }, [display]);

  const value = useMemo<CurrencyApi>(
    () => ({
      rates,
      display,
      convert: (amount, from) => {
        if (!rates?.available || from.toUpperCase() !== rates.base) return null;
        const rate = rates.rates[display];
        return typeof rate === "number" ? amount * rate : null;
      },
    }),
    [rates, display],
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  return useContext(CurrencyContext);
}

/** A price in its real currency, plus "≈ EGP 4,850.00" in the preferred one. */
export function Money({
  amount,
  currency,
  className = "",
  approxClassName = "text-xs text-muted",
  inline = false,
}: {
  amount: number | null | undefined;
  currency: string;
  className?: string;
  approxClassName?: string;
  inline?: boolean;
}) {
  const { display, convert } = useCurrency();
  if (typeof amount !== "number" || !Number.isFinite(amount)) return <span className={className}>—</span>;
  const converted = display !== currency.toUpperCase() ? convert(amount, currency) : null;
  return (
    <span className={className}>
      {formatMoney(amount, currency)}
      {converted !== null && (
        <span className={`${approxClassName} ${inline ? "ml-1" : "block font-normal"}`} title="Approximate, for reference only">
          ≈ {formatMoney(converted, display)}
        </span>
      )}
    </span>
  );
}

/** One line under a price summary saying what is charged and where rates come from. */
export function CurrencyNote() {
  const { display, rates } = useCurrency();
  if (display === PLATFORM_CURRENCY) {
    return <p className="text-xs text-muted">All prices are in Egyptian pounds (EGP).</p>;
  }
  if (!rates?.available || rates.rates[display] === undefined) {
    return (
      <p className="text-xs text-muted">
        All prices are charged in EGP. A rate for {display} isn&apos;t available right now, so prices show in EGP only.
      </p>
    );
  }
  return (
    <p className="text-xs text-muted">
      You&apos;ll be charged in EGP. {display} amounts are estimates
      {rates.source ? ` using rates from ${rates.source}` : ""}
      {rates.updatedAt ? ` (updated ${formatDate(rates.updatedAt)})` : ""}; your bank&apos;s rate may differ.
      Change your display currency in your profile.
    </p>
  );
}
