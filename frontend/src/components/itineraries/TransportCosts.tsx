"use client";

import { useState } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SelectField, TextField } from "@/components/ui/FormField";
import { Card } from "@/components/ui/PageHeader";
import { api, ApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { TRANSPORT_MODES, TRANSPORT_MODE_LABELS, type City, type TransportCost, type TransportMode } from "@/lib/itinerary-types";
import { cityName } from "@/lib/reference";
import { amountError, MoneyFields } from "./MoneyFields";
import type { EditorContext } from "./types";

type Body = { fromCityId: string; toCityId: string; amount: number; currency: string; description?: string; mode: TransportMode; dayNumber?: number };

/** ITN-16: costs of getting between cities (counted as intercity transport in the budget). */
export function TransportCosts({ costs, ctx, tripCities, dayCount }: { costs: TransportCost[]; ctx: EditorContext; tripCities: City[]; dayCount: number }) {
  const [adding, setAdding] = useState(false);
  return (
    <Card>
      <h2 className="text-lg font-semibold">Transport between cities</h2>
      <p className="text-sm text-muted">Trains, flights, buses or car rides from one city to the next.</p>
      <ul className="mt-3 space-y-2">
        {costs.map((c) => (
          <CostItem key={c._id} cost={c} ctx={ctx} tripCities={tripCities} dayCount={dayCount} />
        ))}
      </ul>
      {costs.length === 0 && !adding && <p className="mt-2 text-sm text-muted">No transport costs yet.</p>}
      <div className="mt-3">
        {adding ? (
          <CostForm
            dayCount={dayCount}
            tripCities={tripCities}
            onCancel={() => setAdding(false)}
            onSubmit={async (body) => {
              await ctx.mutate(() => api(`/itineraries/${ctx.itineraryId}/transport-costs`, { method: "POST", body }), "Transport cost added");
              setAdding(false);
            }}
          />
        ) : (
          <Button variant="secondary" size="sm" onClick={() => setAdding(true)} disabled={tripCities.length === 0}>
            Add transport cost
          </Button>
        )}
      </div>
    </Card>
  );
}

function CostItem({ cost, ctx, tripCities, dayCount }: { cost: TransportCost; ctx: EditorContext; tripCities: City[]; dayCount: number }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const route = `${cityName(ctx.cities, cost.fromCityId)} → ${cityName(ctx.cities, cost.toCityId)}`;
  if (editing) {
    return (
      <li>
        <CostForm
          dayCount={dayCount}
          cost={cost}
          tripCities={tripCities}
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            await ctx.mutate(() => api(`/transport-costs/${cost._id}`, { method: "PATCH", body }), "Transport cost updated");
            setEditing(false);
          }}
        />
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-sm">
      <span>
        <span className="font-medium">{route}</span>
        {cost.mode && <span className="text-muted"> · {TRANSPORT_MODE_LABELS[cost.mode] ?? cost.mode}</span>}
        {cost.dayNumber && <span className="text-muted"> · Day {cost.dayNumber}</span>}
        {cost.description && <span className="text-muted"> · {cost.description}</span>}
      </span>
      <span className="flex items-center gap-1">
        <span className="font-medium">{formatMoney(cost.amount, cost.currency)}</span>
        <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
          Edit
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}>
          Delete
        </Button>
      </span>
      <ConfirmDialog
        open={deleting}
        title="Delete transport cost?"
        message={`${route}: ${formatMoney(cost.amount, cost.currency)} will be removed.`}
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => ctx.mutate(() => api(`/transport-costs/${cost._id}`, { method: "DELETE" }), "Transport cost deleted")}
        onClose={() => setDeleting(false)}
      />
    </li>
  );
}

function CostForm({
  cost,
  tripCities,
  dayCount,
  onSubmit,
  onCancel,
}: {
  cost?: TransportCost;
  tripCities: City[];
  dayCount: number;
  onSubmit: (body: Body) => Promise<void>;
  onCancel: () => void;
}) {
  const [from, setFrom] = useState(cost?.fromCityId ?? tripCities[0]?.id ?? "");
  const [to, setTo] = useState(cost?.toCityId ?? tripCities[1]?.id ?? tripCities[0]?.id ?? "");
  const [amount, setAmount] = useState(cost ? String(cost.amount) : "");
  const [currency, setCurrency] = useState(cost?.currency ?? "EGP");
  const [description, setDescription] = useState(cost?.description ?? "");
  const [mode, setMode] = useState<TransportMode>(cost?.mode ?? "train");
  const [dayNumber, setDayNumber] = useState(cost?.dayNumber ? String(cost.dayNumber) : "");
  const [errors, setErrors] = useState<{ amount?: string; to?: string }>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const next = { amount: amountError(amount) ?? undefined, to: from === to ? "Pick a different city" : undefined };
    setErrors(next);
    if (next.amount || next.to) return;
    setSaving(true);
    setGeneral([]);
    try {
      await onSubmit({
        fromCityId: from,
        toCityId: to,
        amount: Number(amount),
        currency,
        mode,
        ...(dayNumber ? { dayNumber: Number(dayNumber) } : {}),
        ...(description.trim() ? { description: description.trim() } : {}),
      });
    } catch (err) {
      setGeneral(err instanceof ApiError ? err.messages : ["Something went wrong. Please try again."]);
      setSaving(false);
    }
  };

  const options = tripCities.map((c) => (
    <option key={c.id} value={c.id}>
      {c.name}
    </option>
  ));

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-lg border border-primary/30 bg-white p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="From" value={from} onChange={(e) => setFrom(e.target.value)}>
          {options}
        </SelectField>
        <SelectField label="To" value={to} onChange={(e) => setTo(e.target.value)} error={errors.to}>
          {options}
        </SelectField>
        <MoneyFields amount={amount} currency={currency} onAmount={setAmount} onCurrency={setCurrency} error={errors.amount} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="Mode" value={mode} onChange={(e) => setMode(e.target.value as TransportMode)}>
          {TRANSPORT_MODES.map((m) => (
            <option key={m} value={m}>
              {TRANSPORT_MODE_LABELS[m]}
            </option>
          ))}
        </SelectField>
        <SelectField label="Day" value={dayNumber} onChange={(e) => setDayNumber(e.target.value)}>
          <option value="">Not set</option>
          {Array.from({ length: dayCount }, (_, i) => (
            <option key={i + 1} value={String(i + 1)}>
              Day {i + 1}
            </option>
          ))}
        </SelectField>
      </div>
      <TextField label="Note (optional)" placeholder="e.g. first class" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} />
      <ErrorList messages={general} />
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving}>
          {cost ? "Save" : "Add"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
