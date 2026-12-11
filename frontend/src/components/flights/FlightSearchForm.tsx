"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import {
  CABIN_CLASSES,
  type Airport,
  type TripType,
} from "@/lib/flight-types";

import { ROUTES } from "@/lib/routes";

interface Props {
  airports: Airport[];
  defaults: Record<string, string>;
}

const inputStyle =
  "w-full rounded-lg border border-slate-300 bg-white p-3 text-slate-900";

export default function FlightSearchForm({
  airports,
  defaults,
}: Props) {
  const [tripType, setTripType] = useState<TripType>(
    defaults.tripType === "round-trip"
      ? "round-trip"
      : "one-way",
  );

  const [error, setError] = useState("");

  function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    const data = new FormData(event.currentTarget);

    const departure = data.get("departureAirportId");
    const arrival = data.get("arrivalAirportId");

    const departureDate = String(
      data.get("departureDate") ?? "",
    );

    const returnDate = String(
      data.get("returnDate") ?? "",
    );

    const adults = Number(data.get("adults"));
    const infants = Number(data.get("infants"));

    const minPrice = data.get("minPrice");
    const maxPrice = data.get("maxPrice");

    let message = "";

    if (departure === arrival) {
      message =
        "Departure and arrival airports must be different.";
    } else if (
      tripType === "round-trip" &&
      (!returnDate || returnDate < departureDate)
    ) {
      message =
        "Return date cannot be before departure date.";
    } else if (infants > adults) {
      message =
        "Infants cannot exceed the number of adults.";
    } else if (
      minPrice &&
      maxPrice &&
      Number(minPrice) > Number(maxPrice)
    ) {
      message =
        "Minimum price cannot exceed maximum price.";
    }

    if (message) {
      event.preventDefault();
      setError(message);
      return;
    }

    setError("");
  }

  return (
    <form
      action={ROUTES.flights}
      method="GET"
      onSubmit={handleSubmit}
      className="space-y-6 rounded-xl border p-6 shadow-sm"
    >
      <div className="flex flex-wrap gap-6">
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="tripType"
            value="one-way"
            checked={tripType === "one-way"}
            onChange={() => setTripType("one-way")}
          />
          One way
        </label>

        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="tripType"
            value="round-trip"
            checked={tripType === "round-trip"}
            onChange={() => setTripType("round-trip")}
          />
          Round trip
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <label className="space-y-2">
          <span>Departure airport</span>

          <select
            name="departureAirportId"
            defaultValue={defaults.departureAirportId ?? ""}
            required
            className={inputStyle}
          >
            <option value="">Select departure airport</option>

            {airports.map((airport) => (
              <option key={airport._id} value={airport._id}>
                {airport.city} ({airport.code}) - {airport.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2">
          <span>Arrival airport</span>

          <select
            name="arrivalAirportId"
            defaultValue={defaults.arrivalAirportId ?? ""}
            required
            className={inputStyle}
          >
            <option value="">Select arrival airport</option>

            {airports.map((airport) => (
              <option key={airport._id} value={airport._id}>
                {airport.city} ({airport.code}) - {airport.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2">
          <span>Departure date</span>

          <input
            type="date"
            name="departureDate"
            defaultValue={defaults.departureDate ?? ""}
            required
            className={inputStyle}
          />
        </label>

        {tripType === "round-trip" && (
          <label className="space-y-2">
            <span>Return date</span>

            <input
              type="date"
              name="returnDate"
              defaultValue={defaults.returnDate ?? ""}
              required
              className={inputStyle}
            />
          </label>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-2">
          <span>Adults</span>

          <input
            type="number"
            name="adults"
            min="1"
            step="1"
            defaultValue={defaults.adults ?? "1"}
            required
            className={inputStyle}
          />
        </label>

        <label className="space-y-2">
          <span>Children</span>

          <input
            type="number"
            name="children"
            min="0"
            step="1"
            defaultValue={defaults.children ?? "0"}
            required
            className={inputStyle}
          />
        </label>

        <label className="space-y-2">
          <span>Infants</span>

          <input
            type="number"
            name="infants"
            min="0"
            step="1"
            defaultValue={defaults.infants ?? "0"}
            required
            className={inputStyle}
          />
        </label>

        <label className="space-y-2">
          <span>Cabin class</span>

          <select
            name="cabinClass"
            defaultValue={defaults.cabinClass ?? ""}
            className={inputStyle}
          >
            <option value="">Any cabin</option>

            {CABIN_CLASSES.map((cabin) => (
              <option key={cabin} value={cabin}>
                {cabin}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-2">
          <span>Minimum price</span>

          <input
            type="number"
            name="minPrice"
            min="0"
            step="0.01"
            placeholder="No minimum"
            defaultValue={defaults.minPrice ?? ""}
            className={inputStyle}
          />
        </label>

        <label className="space-y-2">
          <span>Maximum price</span>

          <input
            type="number"
            name="maxPrice"
            min="0"
            step="0.01"
            placeholder="No maximum"
            defaultValue={defaults.maxPrice ?? ""}
            className={inputStyle}
          />
        </label>

        <label className="space-y-2">
          <span>Sort by</span>

          <select
            name="sortBy"
            defaultValue={defaults.sortBy ?? "departure"}
            className={inputStyle}
          >
            <option value="departure">Departure time</option>
            <option value="arrival">Arrival time</option>
            <option value="price">Price</option>
          </select>
        </label>

        <label className="space-y-2">
          <span>Sort order</span>

          <select
            name="sortOrder"
            defaultValue={defaults.sortOrder ?? "asc"}
            className={inputStyle}
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </label>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-3 text-red-700"
        >
          {error}
        </p>
      )}

      <button
        type="submit"
        className="w-full rounded-lg bg-blue-600 px-6 py-3 font-semibold text-white hover:bg-blue-700"
      >
        Search flights
      </button>
    </form>
  );
}