"use client";

import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/FormField";
import { splitFieldErrors } from "@/lib/api";
import type { ManagedRoom } from "@/lib/hotel-types";
import { HOTEL_CURRENCY } from "@/lib/hotel-types";
import { rules, validate } from "@/lib/validation";

const FIELDS = ["name", "type", "beds", "maxOccupancy", "pricePerNight"] as const;
type Field = (typeof FIELDS)[number];
type Form = Record<Field, string>;

export interface RoomInput {
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
}

const positiveInt = (value: string, label: string) =>
  /^\d+$/.test(value.trim()) && Number(value) >= 1 ? null : `${label} must be a whole number of at least 1`;

/**
 * HTL-03 add / HTL-05 edit. The room number/name is fixed after creation
 * (it identifies the room on reservations), so it is only asked when adding.
 */
export function RoomForm({
  room,
  submitLabel,
  onSubmit,
}: {
  room?: ManagedRoom;
  submitLabel: string;
  onSubmit: (input: RoomInput) => Promise<void>;
}) {
  const empty: Form = { name: "", type: "", beds: "1", maxOccupancy: "2", pricePerNight: "" };
  const [form, setForm] = useState<Form>(
    room
      ? {
          name: room.name,
          type: room.type,
          beds: String(room.beds),
          maxOccupancy: String(room.maxOccupancy),
          pricePerNight: String(room.pricePerNight),
        }
      : empty,
  );
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const set = (key: Field) => (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const price = Number(form.pricePerNight);
    const fieldErrors = validate<Field>({
      name: room ? null : (rules.required(form.name, "Room number/name") ?? rules.maxLength(form.name.trim(), 50, "Room number/name")),
      type: rules.required(form.type, "Type") ?? rules.maxLength(form.type.trim(), 50, "Type"),
      beds: positiveInt(form.beds, "Beds"),
      maxOccupancy: positiveInt(form.maxOccupancy, "Maximum occupancy"),
      pricePerNight:
        form.pricePerNight.trim() && Number.isFinite(price) && price > 0 && /^\d+(\.\d{1,2})?$/.test(form.pricePerNight.trim())
          ? null
          : "Price per night must be more than 0 (max 2 decimals)",
    });
    setErrors(fieldErrors);
    setGeneral([]);
    if (Object.keys(fieldErrors).length) return;

    setBusy(true);
    try {
      await onSubmit({
        name: form.name.trim(),
        type: form.type.trim(),
        beds: Number(form.beds),
        maxOccupancy: Number(form.maxOccupancy),
        pricePerNight: price,
      });
      if (!room) setForm(empty);
    } catch (error) {
      const split = splitFieldErrors(error, FIELDS, {
        name: /room (number|name)|already exists/i,
        maxOccupancy: /occupancy/i,
        pricePerNight: /price/i,
      });
      setErrors(split.fieldErrors);
      setGeneral(split.general);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ErrorList messages={general} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {!room && (
          <TextField label="Room number/name" required maxLength={50} value={form.name} onChange={set("name")} error={errors.name} placeholder="101" />
        )}
        <TextField label="Type" required maxLength={50} value={form.type} onChange={set("type")} error={errors.type} placeholder="Double" />
        <TextField label="Beds" required type="number" min={1} step={1} value={form.beds} onChange={set("beds")} error={errors.beds} />
        <TextField
          label="Max occupancy"
          required
          type="number"
          min={1}
          step={1}
          value={form.maxOccupancy}
          onChange={set("maxOccupancy")}
          error={errors.maxOccupancy}
        />
        <TextField
          label={`Price per night (${HOTEL_CURRENCY})`}
          required
          type="number"
          min={0.01}
          step={0.01}
          value={form.pricePerNight}
          onChange={set("pricePerNight")}
          error={errors.pricePerNight}
          hint={room ? "Existing reservations keep the price they were booked at." : undefined}
        />
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
