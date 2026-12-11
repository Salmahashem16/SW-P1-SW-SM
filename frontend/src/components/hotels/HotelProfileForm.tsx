"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

import { ErrorList } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextAreaField, TextField } from "@/components/ui/FormField";
import { useToast } from "@/components/ui/Toast";
import { api, splitFieldErrors } from "@/lib/api";
import type { Hotel } from "@/lib/hotel-types";
import { rules, validate } from "@/lib/validation";

const FIELDS = ["name", "address", "city", "country", "description", "starClass", "amenities"] as const;
type Field = (typeof FIELDS)[number];
type Form = Record<Field, string>;

function toForm(hotel?: Hotel): Form {
  return {
    name: hotel?.name ?? "",
    address: hotel?.address ?? "",
    city: hotel?.city ?? "",
    country: hotel?.country ?? "",
    description: hotel?.description ?? "",
    starClass: hotel?.starClass ? String(hotel.starClass) : "",
    amenities: (hotel?.amenities ?? []).join(", "),
  };
}

/** "wifi, Pool ,wifi" -> ["wifi", "Pool"] (trimmed, no duplicates). */
function parseAmenities(value: string): string[] {
  const seen = new Set<string>();
  return value
    .split(",")
    .map((a) => a.trim())
    .filter((a) => a && !seen.has(a.toLowerCase()) && seen.add(a.toLowerCase()));
}

/**
 * HTL-01: the hotel profile. `hotel` given = the moderator (or admin) edits
 * it (PATCH); no hotel = an admin creates one (POST) and gets its id back.
 */
export function HotelProfileForm({
  hotel,
  onCreated,
}: {
  hotel?: Hotel;
  onCreated?: (hotel: Hotel) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => toForm(hotel));
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [general, setGeneral] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const set = (key: Field) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const amenities = parseAmenities(form.amenities);
    const fieldErrors = validate<Field>({
      name: rules.required(form.name, "Name") ?? rules.maxLength(form.name.trim(), 120, "Name"),
      address: rules.required(form.address, "Address") ?? rules.maxLength(form.address.trim(), 200, "Address"),
      city: rules.required(form.city, "City") ?? rules.maxLength(form.city.trim(), 100, "City"),
      country: rules.required(form.country, "Country") ?? rules.maxLength(form.country.trim(), 100, "Country"),
      description: rules.maxLength(form.description.trim(), 2000, "Description"),
      starClass: null,
      amenities:
        amenities.length > 50
          ? "At most 50 amenities"
          : amenities.some((a) => a.length > 50)
            ? "Each amenity must be at most 50 characters"
            : null,
    });
    setErrors(fieldErrors);
    setGeneral([]);
    if (Object.keys(fieldErrors).length) return;

    const body: Record<string, unknown> = {
      name: form.name.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      country: form.country.trim(),
      description: form.description.trim(),
      amenities,
    };
    if (form.starClass) body.starClass = Number(form.starClass);

    setBusy(true);
    try {
      if (hotel) {
        await api<Hotel>(`/hotels/${hotel.id}`, { method: "PATCH", body });
        toast.success("Hotel profile saved");
        router.refresh();
      } else {
        const created = await api<Hotel>("/hotels", { method: "POST", body });
        toast.success(`${created.name} created`);
        setForm(toForm());
        onCreated?.(created);
      }
    } catch (error) {
      const split = splitFieldErrors(error, FIELDS, { starClass: /star/i });
      setErrors(split.fieldErrors);
      setGeneral(split.general);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ErrorList messages={general} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Hotel name" required maxLength={120} value={form.name} onChange={set("name")} error={errors.name} />
        <SelectField label="Star class" value={form.starClass} onChange={set("starClass")} error={errors.starClass}>
          <option value="">{hotel?.starClass ? "Keep current" : "Not rated"}</option>
          {[1, 2, 3, 4, 5].map((s) => (
            <option key={s} value={s}>
              {"★".repeat(s)} ({s} star{s > 1 ? "s" : ""})
            </option>
          ))}
        </SelectField>
        <div className="sm:col-span-2">
          <TextField label="Address" required maxLength={200} value={form.address} onChange={set("address")} error={errors.address} />
        </div>
        <TextField label="City" required maxLength={100} value={form.city} onChange={set("city")} error={errors.city} />
        <TextField label="Country" required maxLength={100} value={form.country} onChange={set("country")} error={errors.country} />
        <div className="sm:col-span-2">
          <TextAreaField
            label="Description"
            rows={4}
            maxLength={2000}
            value={form.description}
            onChange={set("description")}
            error={errors.description}
            hint={`${form.description.length}/2000`}
          />
        </div>
        <div className="sm:col-span-2">
          <TextField
            label="Amenities"
            value={form.amenities}
            onChange={set("amenities")}
            error={errors.amenities}
            placeholder="wifi, pool, parking"
            hint="Separate amenities with commas."
          />
        </div>
      </div>
      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          {hotel ? "Save profile" : "Create hotel"}
        </Button>
      </div>
    </form>
  );
}
