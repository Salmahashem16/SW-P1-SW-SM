"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { SelectField } from "@/components/ui/FormField";
import { Spinner } from "@/components/ui/Loading";
import { Card } from "@/components/ui/PageHeader";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { CATEGORY_LABELS, dayTotals, type BudgetSummary, type Itinerary } from "@/lib/itinerary-types";
import { COMMON_CURRENCIES } from "@/lib/validation";

const money = (totals: Record<string, number>) =>
  Object.keys(totals).length === 0
    ? "—"
    : Object.entries(totals)
        .map(([c, a]) => formatMoney(a, c))
        .join(" + ");

/**
 * ITN-14: total budget by category and by day (budget entries plus
 * intercity transport). ITN-18: the same total converted to one currency
 * with live exchange rates, showing the rate date.
 */
export function BudgetSummaryPanel({ itinerary }: { itinerary: Itinerary }) {
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [currency, setCurrency] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reload whenever the itinerary changes (updatedAt) or another currency is picked.
  useEffect(() => {
    let active = true;
    const path = currency
      ? `/itineraries/${itinerary._id}/budget-summary/converted?currency=${currency}`
      : `/itineraries/${itinerary._id}/budget-summary`;
    api<BudgetSummary>(path)
      .then((s) => {
        if (!active) return;
        setSummary(s);
        setError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.messages.join(" ") : "Could not load the budget.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [itinerary._id, itinerary.updatedAt, currency]);

  const categories = summary ? Object.keys(CATEGORY_LABELS).filter((cat) => Object.values(summary.categoriesByCurrency).some((m) => m[cat])) : [];

  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-semibold">Budget</h2>
        <div className="w-56">
          <SelectField
            label="Show total in"
            value={currency}
            onChange={(e) => {
              setLoading(true);
              setCurrency(e.target.value);
            }}
          >
            <option value="">Original currencies</option>
            {COMMON_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </SelectField>
        </div>
      </div>

      {loading && (
        <div className="mt-3 flex items-center gap-2 text-sm text-muted" role="status">
          <Spinner className="h-4 w-4" /> Loading budget…
        </div>
      )}
      {error && !loading && (
        <div className="mt-3">
          <Alert tone="error" title="Budget unavailable">
            {error}
          </Alert>
        </div>
      )}

      {summary && !loading && !error && (
        <div className="mt-4 space-y-4 text-sm">
          <div className="rounded-lg bg-surface p-3">
            <p className="text-muted">Total</p>
            <p className="text-2xl font-semibold">
              {summary.conversionApplied && summary.targetCurrency
                ? formatMoney(summary.convertedTotal ?? 0, summary.targetCurrency)
                : money(summary.totalsByCurrency)}
            </p>
            {summary.conversionApplied && summary.rateDate && (
              <p className="text-xs text-muted">Converted with exchange rates from {formatDate(summary.rateDate)}. Amounts are estimates.</p>
            )}
            {summary.ratesStale && (
              <p className="text-xs text-warning-dark">
                The exchange-rate service is unavailable right now, so the last saved rates were used.
              </p>
            )}
            {!summary.conversionApplied && Object.keys(summary.totalsByCurrency).length > 1 && (
              <p className="text-xs text-muted">Pick a currency above to add the amounts together.</p>
            )}
          </div>

          {categories.length > 0 && (
            <div>
              <h3 className="font-semibold">By category</h3>
              <ul className="mt-1 divide-y divide-border">
                {categories.map((cat) => (
                  <li key={cat} className="flex justify-between gap-2 py-1">
                    <span>{CATEGORY_LABELS[cat]}</span>
                    <span className="font-medium">
                      {summary.conversionApplied && summary.targetCurrency
                        ? formatMoney(summary.convertedCategories?.[cat] ?? 0, summary.targetCurrency)
                        : money(
                            Object.fromEntries(
                              Object.entries(summary.categoriesByCurrency)
                                .filter(([, m]) => m[cat])
                                .map(([c, m]) => [c, m[cat]]),
                            ),
                          )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {itinerary.days.length > 0 && (
            <div>
              <h3 className="font-semibold">By day</h3>
              <ul className="mt-1 divide-y divide-border">
                {itinerary.days.map((d) => (
                  <li key={d._id} className="flex justify-between gap-2 py-1">
                    <span>
                      Day {d.dayNumber} · {formatDate(d.date)}
                    </span>
                    <span className="font-medium">{money(dayTotals(itinerary, d))}</span>
                  </li>
                ))}
              </ul>
              {itinerary.transportCosts.some((t) => !t.dayNumber) && (
                <p className="mt-1 text-xs text-muted">Intercity transport without a day is counted in the total, not in a single day.</p>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
