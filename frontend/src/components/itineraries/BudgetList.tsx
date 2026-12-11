"use client";

import { useState } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SelectField, TextField } from "@/components/ui/FormField";
import { api, ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { BUDGET_CATEGORIES, CATEGORY_LABELS, type BudgetCategory, type BudgetEntry, type ItineraryDay } from "@/lib/itinerary-types";
import { amountError, MoneyFields } from "./MoneyFields";
import type { EditorContext } from "./types";

/** ITN-14: non-negative budget entries for one day, by category and currency. */
export function BudgetList({ day, ctx }: { day: ItineraryDay; ctx: EditorContext }) {
  const [adding, setAdding] = useState(false);
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold">Budget</h4>
      {day.budgets.length === 0 && !adding && <p className="text-sm text-muted">No budget entries yet.</p>}
      <ul className="space-y-1">
        {day.budgets.map((b) => (
          <BudgetItem key={b._id} entry={b} ctx={ctx} />
        ))}
      </ul>
      {adding ? (
        <BudgetForm
          onCancel={() => setAdding(false)}
          onSubmit={async (body) => {
            await ctx.mutate(() => api(`/itineraries/${ctx.itineraryId}/days/${day._id}/budgets`, { method: "POST", body }), "Budget entry added");
            setAdding(false);
          }}
        />
      ) : (
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
          Add budget entry
        </Button>
      )}
    </div>
  );
}

function BudgetItem({ entry, ctx }: { entry: BudgetEntry; ctx: EditorContext }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  if (editing) {
    return (
      <li>
        <BudgetForm
          entry={entry}
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            await ctx.mutate(() => api(`/budgets/${entry._id}`, { method: "PATCH", body }), "Budget entry updated");
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-1.5 text-sm">
      <span>
        <span className="font-medium">{CATEGORY_LABELS[entry.category] ?? entry.category}</span>
        {entry.description && <span className="text-muted"> · {entry.description}</span>}
      </span>
      <span className="flex items-center gap-1">
        <span className="font-medium">{formatMoney(entry.amount, entry.currency)}</span>
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Edit
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}>
          Delete
        </Button>
      </span>
      <ConfirmDialog
        open={deleting}
        title="Delete budget entry?"
        message={`${CATEGORY_LABELS[entry.category]}: ${formatMoney(entry.amount, entry.currency)} will be removed.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => ctx.mutate(() => api(`/budgets/${entry._id}`, { method: "DELETE" }), "Budget entry deleted")}
        onClose={() => setDeleting(false)}
      />
    </li>
  );
}

function BudgetForm({
  entry,
  onSubmit,
  onCancel,
}: {
  entry?: BudgetEntry;
  onSubmit: (body: { category: BudgetCategory; amount: number; currency: string; description?: string }) => Promise<void>;
  onCancel: () => void;
}) {
  const [category, setCategory] = useState<BudgetCategory>(entry?.category ?? "food");
  const [amount, setAmount] = useState(entry ? String(entry.amount) : "");
  const [currency, setCurrency] = useState(entry?.currency ?? "USD");
  const [description, setDescription] = useState(entry?.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const [general, setGeneral] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const e = amountError(amount);
    setError(e);
    if (e) return;
    setSaving(true);
    setGeneral([]);
    try {
      await onSubmit({ category, amount: Number(amount), currency, ...(description.trim() ? { description: description.trim() } : {}) });
    } catch (err) {
      setGeneral(err instanceof ApiError ? err.messages : ["Something went wrong. Please try again."]);
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg border border-primary/30 bg-white p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value as BudgetCategory)}>
          {BUDGET_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </SelectField>
        <MoneyFields amount={amount} currency={currency} onAmount={setAmount} onCurrency={setCurrency} error={error ?? undefined} />
      </div>
      <TextField label="Note (optional)" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
      <ErrorList messages={general} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving}>
          {entry ? "Save" : "Add"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
