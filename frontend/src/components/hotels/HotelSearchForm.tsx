"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/FormField";
import { useToday } from "@/components/hotels/useToday";
import { addDaysIso, isValidDay, stayDatesError, todayIso } from "@/lib/hotel-types";

const KEYS = ["city", "country", "checkIn", "checkOut", "guests", "rooms", "minPrice", "maxPrice", "minRating", "sortBy", "order"] as const;
type Key = (typeof KEYS)[number];
type Form = Record<Key, string>;

/**
 * HTL-11 search + HTL-12 filters and sorting. Writes everything to the URL
 * so the results page renders on the server (Dynamic SSR) and can be shared.
 * The checks mirror the backend; the backend checks again.
 */
export function HotelSearchForm() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [form, setForm] = useState<Form>(() => {
    const initial = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? ""])) as Form;
    initial.guests ||= "2";
    initial.rooms ||= "1";
    initial.sortBy ||= "price";
    initial.order ||= "asc";
    return initial;
  });
  const today = useToday();
  const [errors, setErrors] = useState<Partial<Record<Key | "where", string>>>({});
  const [showFilters, setShowFilters] = useState(Boolean(params.get("minPrice") || params.get("maxPrice") || params.get("minRating")));

  const set = (key: Key) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.city.trim() && !form.country.trim()) next.where = "Enter a city or a country";
    const dateError = stayDatesError(form.checkIn, form.checkOut);
    if (dateError) {
      if (!isValidDay(form.checkIn) || form.checkIn < todayIso()) next.checkIn = dateError;
      else next.checkOut = dateError;
    }
    const guests = Number(form.guests);
    if (!Number.isInteger(guests) || guests < 1 || guests > 50) next.guests = "Guests must be between 1 and 50";
    const rooms = Number(form.rooms);
    if (!Number.isInteger(rooms) || rooms < 1 || rooms > 20) next.rooms = "Rooms must be between 1 and 20";
    const min = form.minPrice ? Number(form.minPrice) : null;
    const max = form.maxPrice ? Number(form.maxPrice) : null;
    if (min !== null && (!Number.isFinite(min) || min < 0)) next.minPrice = "Minimum price must be 0 or more";
    if (max !== null && (!Number.isFinite(max) || max < 0)) next.maxPrice = "Maximum price must be 0 or more";
    if (min !== null && max !== null && min > max) next.maxPrice = "Maximum price must be at least the minimum";
    setErrors(next);
    if (Object.keys(next).length) return;

    const query = new URLSearchParams();
    for (const key of KEYS) {
      const value = form[key].trim();
      if (value) query.set(key, value);
    }
    router.push(`${pathname}?${query.toString()}`);
  };

  return (
    <form onSubmit={submit} noValidate className="mb-6 space-y-4 rounded-xl border border-border bg-white p-4" role="search">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <TextField label="City" value={form.city} onChange={set("city")} maxLength={100} error={errors.where} placeholder="Cairo" />
        <TextField label="or Country" value={form.country} onChange={set("country")} maxLength={100} placeholder="Egypt" />
        <TextField
          label="Check-in"
          type="date"
          required
          min={today || undefined}
          value={form.checkIn}
          onChange={set("checkIn")}
          error={errors.checkIn}
        />
        <TextField
          label="Check-out"
          type="date"
          required
          min={(form.checkIn ? addDaysIso(form.checkIn, 1) : today) || undefined}
          value={form.checkOut}
          onChange={set("checkOut")}
          error={errors.checkOut}
        />
        <TextField label="Guests" type="number" min={1} max={50} required value={form.guests} onChange={set("guests")} error={errors.guests} />
        <TextField label="Rooms" type="number" min={1} max={20} required value={form.rooms} onChange={set("rooms")} error={errors.rooms} />
      </div>

      <div>
        <button
          type="button"
          className="text-sm font-medium text-primary hover:underline"
          aria-expanded={showFilters}
          onClick={() => setShowFilters((v) => !v)}
        >
          {showFilters ? "Hide filters and sorting" : "Filters and sorting"}
        </button>
      </div>
      {showFilters && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <TextField label="Min price / night" type="number" min={0} step="any" value={form.minPrice} onChange={set("minPrice")} error={errors.minPrice} />
          <TextField label="Max price / night" type="number" min={0} step="any" value={form.maxPrice} onChange={set("maxPrice")} error={errors.maxPrice} />
          <SelectField label="Minimum rating" value={form.minRating} onChange={set("minRating")}>
            <option value="">Any (incl. unrated)</option>
            {[5, 4, 3, 2, 1].map((r) => (
              <option key={r} value={r}>
                {r}★ and up
              </option>
            ))}
          </SelectField>
          <SelectField label="Sort by" value={form.sortBy} onChange={set("sortBy")}>
            <option value="price">Price per night</option>
            <option value="rating">Rating</option>
          </SelectField>
          <SelectField label="Order" value={form.order} onChange={set("order")}>
            <option value="asc">{form.sortBy === "rating" ? "Lowest first" : "Cheapest first"}</option>
            <option value="desc">{form.sortBy === "rating" ? "Highest first" : "Most expensive first"}</option>
          </SelectField>
        </div>
      )}

      <div className="flex justify-end">
        <Button type="submit">Search hotels</Button>
      </div>
    </form>
  );
}
