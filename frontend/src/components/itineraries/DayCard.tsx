"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { SelectField, TextAreaField } from "@/components/ui/FormField";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { City, ItineraryDay } from "@/lib/itinerary-types";
import { cityName } from "@/lib/reference";
import { ActivityList } from "./ActivityList";
import { BudgetList } from "./BudgetList";
import type { EditorContext } from "./types";

/** One day: city (ITN-05), move (ITN-08), delete (ITN-07), activities and budget. */
export function DayCard({
  day,
  index,
  total,
  ctx,
  tripCities,
  onMove,
}: {
  day: ItineraryDay;
  index: number;
  total: number;
  ctx: EditorContext;
  tripCities: City[];
  onMove: (from: number, to: number) => Promise<void>;
}) {
  const [deleting, setDeleting] = useState(false);
  const [moving, setMoving] = useState(false);

  const move = async (to: number) => {
    setMoving(true);
    try {
      await onMove(index, to);
    } catch {
      // mutate() already showed the error
    } finally {
      setMoving(false);
    }
  };

  const changeCity = (cityId: string) =>
    ctx
      .mutate(() => api(`/itineraries/${ctx.itineraryId}/days/${day._id}`, { method: "PATCH", body: { cityId } }), "City updated")
      .catch(() => undefined);

  const [notes, setNotes] = useState(day.notes ?? "");
  const [savingNotes, setSavingNotes] = useState(false);
  const notesChanged = notes !== (day.notes ?? "");
  const saveNotes = async () => {
    setSavingNotes(true);
    try {
      await ctx.mutate(
        () => api(`/itineraries/${ctx.itineraryId}/days/${day._id}`, { method: "PATCH", body: { notes } }),
        "Notes saved",
      );
    } catch {
      // mutate() already showed the error
    } finally {
      setSavingNotes(false);
    }
  };

  const hasCity = tripCities.some((c) => c.id === day.cityId);

  return (
    <article className="rounded-xl border border-border bg-white p-4" aria-label={`Day ${day.dayNumber}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-semibold">Day {day.dayNumber}</h3>
          <p className="text-sm text-muted">{formatDate(day.date)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-44">
            <SelectField label="City" value={day.cityId} onChange={(e) => changeCity(e.target.value)}>
              {!hasCity && <option value={day.cityId}>{cityName(ctx.cities, day.cityId)}</option>}
              {tripCities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectField>
          </div>
          <Button variant="ghost" size="sm" onClick={() => move(index - 1)} disabled={index === 0 || moving} aria-label={`Move day ${day.dayNumber} up`}>
            ↑
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => move(index + 1)}
            disabled={index === total - 1 || moving}
            aria-label={`Move day ${day.dayNumber} down`}
          >
            ↓
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDeleting(true)}>
            Delete day
          </Button>
        </div>
      </div>
      <div className="mt-3">
        <TextAreaField
          label="Notes"
          value={notes}
          maxLength={2000}
          rows={2}
          placeholder="Anything to remember for this day"
          onChange={(e) => setNotes(e.target.value)}
        />
        {notesChanged && (
          <div className="mt-2 flex gap-2">
            <Button size="sm" onClick={saveNotes} loading={savingNotes}>
              Save notes
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setNotes(day.notes ?? "")} disabled={savingNotes}>
              Cancel
            </Button>
          </div>
        )}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <ActivityList day={day} ctx={ctx} />
        <BudgetList day={day} ctx={ctx} />
      </div>
      <ConfirmDialog
        open={deleting}
        title={`Delete day ${day.dayNumber}?`}
        message="Its activities and budget entries are deleted too. The days after it move up and their dates change."
        confirmLabel="Delete day"
        tone="danger"
        onConfirm={() => ctx.mutate(() => api(`/itineraries/${ctx.itineraryId}/days/${day._id}`, { method: "DELETE" }), "Day deleted")}
        onClose={() => setDeleting(false)}
      />
    </article>
  );
}
