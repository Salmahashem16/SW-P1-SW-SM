"use client";

import { SelectField, TextField } from "@/components/ui/FormField";
import { COMMON_CURRENCIES } from "@/lib/validation";

/** Amount (0 or more) and currency, shared by budgets and transport costs. */
export function MoneyFields({
  amount,
  currency,
  onAmount,
  onCurrency,
  error,
}: {
  amount: string;
  currency: string;
  onAmount: (v: string) => void;
  onCurrency: (v: string) => void;
  error?: string;
}) {
  return (
    <>
      <TextField
        label="Amount"
        type="number"
        min={0}
        step="0.01"
        inputMode="decimal"
        required
        value={amount}
        onChange={(e) => onAmount(e.target.value)}
        error={error}
      />
      <SelectField label="Currency" value={currency} onChange={(e) => onCurrency(e.target.value)}>
        {COMMON_CURRENCIES.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </SelectField>
    </>
  );
}

/** Returns an error message, or null when the amount is a valid non-negative number. */
export function amountError(value: string): string | null {
  if (value.trim() === "") return "Amount is required";
  const n = Number(value);
  if (!Number.isFinite(n)) return "Enter a number";
  if (n < 0) return "Amount can't be negative";
  return null;
}
