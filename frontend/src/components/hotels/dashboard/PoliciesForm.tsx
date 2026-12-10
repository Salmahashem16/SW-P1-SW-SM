"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import type { CancellationTier } from "@/lib/hotel-types";

type TierRow = { key: number; days: string; refund: string };

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * HTL-09 check-in / check-out times and HTL-10 cancellation tiers.
 * Rule: the tier with the highest threshold that is not more than the days
 * left before check-in applies; with no matching tier the refund is 0%.
 */
export function PoliciesForm({
  hotelId,
  checkInTime,
  checkOutTime,
  tiers,
}: {
  hotelId: string;
  checkInTime: string;
  checkOutTime: string;
  tiers: CancellationTier[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [checkIn, setCheckIn] = useState(checkInTime);
  const [checkOut, setCheckOut] = useState(checkOutTime);
  const [rows, setRows] = useState<TierRow[]>(() =>
    [...tiers]
      .sort((a, b) => b.daysBeforeCheckIn - a.daysBeforeCheckIn)
      .map((t, i) => ({ key: i, days: String(t.daysBeforeCheckIn), refund: String(t.refundPercentage) })),
  );
  const [nextKey, setNextKey] = useState(tiers.length);
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const update = (key: number, field: "days" | "refund", value: string) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, [field]: value } : r)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problems: string[] = [];
    if (!TIME.test(checkIn)) problems.push("Check-in time must be HH:mm");
    if (!TIME.test(checkOut)) problems.push("Check-out time must be HH:mm");
    const seen = new Set<number>();
    rows.forEach((row, i) => {
      const days = Number(row.days);
      const refund = Number(row.refund);
      if (!/^\d+$/.test(row.days.trim())) problems.push(`Tier ${i + 1}: days must be a whole number of 0 or more`);
      else if (seen.has(days)) problems.push(`Tier ${i + 1}: ${days} days is used by another tier`);
      else seen.add(days);
      if (row.refund.trim() === "" || !Number.isFinite(refund) || refund < 0 || refund > 100)
        problems.push(`Tier ${i + 1}: refund must be between 0 and 100%`);
    });
    if (rows.length > 20) problems.push("At most 20 tiers");
    setErrors(problems);
    if (problems.length) return;

    setBusy(true);
    try {
      await api(`/hotels/${hotelId}/policies`, {
        method: "PUT",
        body: {
          checkInTime: checkIn,
          checkOutTime: checkOut,
          cancellationTiers: rows.map((r) => ({
            daysBeforeCheckIn: Number(r.days),
            refundPercentage: Number(r.refund),
          })),
        },
      });
      toast.success("Policies saved");
      router.refresh();
    } catch (error) {
      setErrors(error instanceof ApiError ? error.messages : ["Something went wrong. Please try again."]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <ErrorList messages={errors} />

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Check-in and check-out</legend>
        <p className="text-sm text-muted">Shown on your hotel page and on the booking summary.</p>
        <div className="grid max-w-md gap-4 sm:grid-cols-2">
          <TextField label="Check-in from" type="time" required value={checkIn} onChange={(e) => setCheckIn(e.target.value)} />
          <TextField label="Check-out until" type="time" required value={checkOut} onChange={(e) => setCheckOut(e.target.value)} />
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Cancellation tiers</legend>
        <p className="text-sm text-muted">
          When a guest cancels, the tier with the highest number of days that is not more than the days left before
          check-in applies. If no tier applies, there is no refund. Tip: add a 0-day tier to set the refund for
          last-minute cancellations.
        </p>
        {rows.length === 0 && <p className="text-sm text-muted">No tiers: cancellations get no refund.</p>}
        <ul className="space-y-2">
          {rows.map((row, i) => (
            <li key={row.key} className="grid items-end gap-3 rounded-lg bg-surface p-3 sm:grid-cols-[1fr_1fr_auto]">
              <TextField
                label={`Tier ${i + 1}: days before check-in`}
                type="number"
                min={0}
                step={1}
                value={row.days}
                onChange={(e) => update(row.key, "days", e.target.value)}
              />
              <TextField
                label="Refund (%)"
                type="number"
                min={0}
                max={100}
                step="any"
                value={row.refund}
                onChange={(e) => update(row.key, "refund", e.target.value)}
              />
              <Button
                variant="ghost"
                className="mb-6 text-danger"
                onClick={() => setRows((list) => list.filter((r) => r.key !== row.key))}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
        <Button
          variant="secondary"
          size="sm"
          disabled={rows.length >= 20}
          onClick={() => {
            setRows((list) => [...list, { key: nextKey, days: "", refund: "" }]);
            setNextKey((k) => k + 1);
          }}
        >
          + Add tier
        </Button>
      </fieldset>

      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          Save policies
        </Button>
      </div>
    </form>
  );
}
