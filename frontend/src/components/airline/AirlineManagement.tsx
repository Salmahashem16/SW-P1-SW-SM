"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import { api, ApiError } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

import {
  CABIN_CLASSES,
  type AirlineDetails,
  type Airport,
  type Flight,
} from "@/lib/flight-types";

interface Props {
  airline: AirlineDetails;
  airports: Airport[];
  flights: Flight[];
}

const inputStyle =
  "w-full rounded-lg border border-border bg-white px-3 py-2 text-slate-900";

const buttonStyle =
  "rounded-lg bg-primary px-5 py-3 font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

const cardStyle =
  "space-y-5 rounded-xl border border-border bg-white p-6 shadow-sm";

function fieldValue(data: FormData, name: string) {
  return String(data.get(name) ?? "").trim();
}

function localTimeWithSeconds(value: string) {
  return value.length === 16 ? `${value}:00` : value;
}

function validLogo(value: string) {
  if (value.startsWith("/") && !value.startsWith("//")) {
    return true;
  }

  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return false;
  }
}

function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-2">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

function FormError({ message }: { message: string }) {
  if (!message) return null;

  return (
    <p
      role="alert"
      className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
    >
      {message}
    </p>
  );
}

function useManagementAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const router = useRouter();
  const toast = useToast();

  async function run(
    action: () => Promise<void>,
    successMessage: string,
  ) {
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      await action();

      toast.success(successMessage);
      router.refresh();
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.messages.join(". ")
          : error instanceof Error
            ? error.message
            : "Something went wrong.";

      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run };
}

export default function AirlineManagement({
  airline,
  airports,
  flights,
}: Props) {
  return (
    <div className="space-y-8">
      <AirlineProfileForm
        key={`${airline._id}:${airline.name}:${airline.code}:${airline.logo}`}
        airline={airline}
      />

      <CreateFlightForm airports={airports} />

      <CreateCabinForm flights={flights} />
    </div>
  );
}

// FLT-01: Edit airline profile
function AirlineProfileForm({
  airline,
}: {
  airline: AirlineDetails;
}) {
  const { busy, error, run } = useManagementAction();

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const data = new FormData(event.currentTarget);

    await run(async () => {
      const name = fieldValue(data, "name");
      const code = fieldValue(data, "code").toUpperCase();
      const logo = fieldValue(data, "logo");

      if (name.length < 2 || name.length > 100) {
        throw new Error(
          "Airline name must contain 2 to 100 characters.",
        );
      }

      if (!/^[A-Z0-9]{2,3}$/.test(code)) {
        throw new Error(
          "Airline code must contain 2 or 3 letters or numbers.",
        );
      }

      if (logo && !validLogo(logo)) {
        throw new Error("Please enter a valid logo URL.");
      }

      await api(`/airlines/${airline._id}`, {
        method: "PATCH",
        body: {
          name,
          code,
          ...(logo ? { logo } : {}),
        },
      });
    }, "Airline profile updated successfully.");
  }

  return (
    <section className={cardStyle}>
      <div>
        <h2 className="text-2xl font-bold">
          Edit airline profile
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Update your airline information and logo.
        </p>
      </div>

      {airline.logo && validLogo(airline.logo) && (
        <Image
          src={airline.logo}
          alt={`${airline.name} logo`}
          width={96}
          height={96}
          unoptimized
          className="rounded-lg object-contain"
        />
      )}

      <form onSubmit={handleSubmit}>
        <fieldset disabled={busy} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Airline name">
              <input
                name="name"
                defaultValue={airline.name}
                minLength={2}
                maxLength={100}
                required
                className={inputStyle}
              />
            </Field>

            <Field label="Airline code">
              <input
                name="code"
                defaultValue={airline.code}
                minLength={2}
                maxLength={3}
                pattern="[A-Za-z0-9]{2,3}"
                required
                className={`${inputStyle} uppercase`}
              />
            </Field>
          </div>

          <Field label="Airline logo URL">
            <input
              name="logo"
              defaultValue={airline.logo ?? ""}
              placeholder="https://example.com/logo.png"
              className={inputStyle}
            />
          </Field>

          <p className="text-xs text-slate-500">
            Leave the logo field empty to keep your current
            logo.
          </p>

          <FormError message={error} />

          <button type="submit" className={buttonStyle}>
            {busy ? "Saving..." : "Save airline profile"}
          </button>
        </fieldset>
      </form>
    </section>
  );
}

// FLT-03: Create a new flight
function CreateFlightForm({
  airports,
}: {
  airports: Airport[];
}) {
  const { busy, error, run } = useManagementAction();

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const form = event.currentTarget;
    const data = new FormData(form);

    await run(async () => {
      const flightNumber = fieldValue(
        data,
        "flightNumber",
      ).toUpperCase();

      const departureAirportId = fieldValue(
        data,
        "departureAirportId",
      );

      const arrivalAirportId = fieldValue(
        data,
        "arrivalAirportId",
      );

      const departureLocalTime = localTimeWithSeconds(
        fieldValue(data, "departureLocalTime"),
      );

      const arrivalLocalTime = localTimeWithSeconds(
        fieldValue(data, "arrivalLocalTime"),
      );

      if (!flightNumber) {
        throw new Error("Flight number is required.");
      }

      if (departureAirportId === arrivalAirportId) {
        throw new Error(
          "Departure and arrival airports must be different.",
        );
      }

      await api("/flights", {
        method: "POST",
        body: {
          flightNumber,
          departureAirportId,
          arrivalAirportId,
          departureLocalTime,
          arrivalLocalTime,
        },
      });

      form.reset();
    }, "Flight created successfully.");
  }

  return (
    <section className={cardStyle}>
      <div>
        <h2 className="text-2xl font-bold">
          Create new flight
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Add a flight to your airline schedule.
        </p>
      </div>

      <form onSubmit={handleSubmit}>
        <fieldset disabled={busy} className="space-y-4">
          <Field label="Flight number">
            <input
              name="flightNumber"
              placeholder="ZT200"
              required
              className={`${inputStyle} uppercase`}
            />
          </Field>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Departure airport">
              <select
                name="departureAirportId"
                defaultValue=""
                required
                className={inputStyle}
              >
                <option value="">Select airport</option>

                {airports.map((airport) => (
                  <option
                    key={airport._id}
                    value={airport._id}
                  >
                    {airport.city} ({airport.code}) -{" "}
                    {airport.timeZone}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Arrival airport">
              <select
                name="arrivalAirportId"
                defaultValue=""
                required
                className={inputStyle}
              >
                <option value="">Select airport</option>

                {airports.map((airport) => (
                  <option
                    key={airport._id}
                    value={airport._id}
                  >
                    {airport.city} ({airport.code}) -{" "}
                    {airport.timeZone}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Departure local date and time">
              <input
                type="datetime-local"
                name="departureLocalTime"
                step="1"
                required
                className={inputStyle}
              />
            </Field>

            <Field label="Arrival local date and time">
              <input
                type="datetime-local"
                name="arrivalLocalTime"
                step="1"
                required
                className={inputStyle}
              />
            </Field>
          </div>

          <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
            Enter each time using the local time zone of the
selected airport. The backend converts these
values to UTC automatically.
          </p>

          <FormError message={error} />

          <button type="submit" className={buttonStyle}>
            {busy ? "Creating..." : "Create flight"}
          </button>
        </fieldset>
      </form>
    </section>
  );
}

// FLT-04: Add cabin inventory to an existing flight
function CreateCabinForm({
  flights,
}: {
  flights: Flight[];
}) {
  const { busy, error, run } = useManagementAction();

  const [flightId, setFlightId] = useState("");

  const scheduledFlights = flights.filter(
    (flight) => flight.status === "Scheduled",
  );

  const selectedFlight = scheduledFlights.find(
    (flight) => flight._id === flightId,
  );

  const availableCabinClasses = CABIN_CLASSES.filter(
    (cabinClass) =>
      !selectedFlight?.cabins.some(
        (cabin) => cabin.cabinClass === cabinClass,
      ),
  );

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const form = event.currentTarget;
    const data = new FormData(form);

    await run(async () => {
      if (!selectedFlight) {
        throw new Error("Please select a flight.");
      }

      const cabinClass = fieldValue(data, "cabinClass");

      if (
        !availableCabinClasses.some(
          (value) => value === cabinClass,
        )
      ) {
        throw new Error(
          "Please select an available cabin class.",
        );
      }

      await api(`/flights/${selectedFlight._id}/cabins`, {
        method: "POST",
        body: {
          cabinClass,
          capacity: Number(data.get("capacity")),
          price: Number(data.get("price")),
          currency: "USD",
          freeBaggageCount: Number(
            data.get("freeBaggageCount"),
          ),
          maxBagWeightKg: Number(
            data.get("maxBagWeightKg"),
          ),
        },
      });

      form.reset();
      setFlightId("");
    }, "Cabin added successfully.");
  }

  return (
    <section className={cardStyle}>
      <div>
        <h2 className="text-2xl font-bold">
          Add cabin class
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Configure capacity, ticket pricing and baggage.
        </p>
      </div>

      {scheduledFlights.length === 0 ? (
        <p className="rounded-lg bg-slate-50 p-4 text-sm">
          Create a scheduled flight before adding cabins.
        </p>
      ) : (
        <form onSubmit={handleSubmit}>
          <fieldset disabled={busy} className="space-y-4">
            <Field label="Select flight">
              <select
                name="flightId"
                value={flightId}
                onChange={(event) =>
                  setFlightId(event.target.value)
                }
                required
                className={inputStyle}
              >
                <option value="">Select flight</option>

                {scheduledFlights.map((flight) => (
                  <option
                    key={flight._id}
                    value={flight._id}
                  >
                    {flight.flightNumber} -{" "}
                    {flight.departureLocalDate}
                  </option>
                ))}
              </select>
            </Field>

            {selectedFlight && (
              <div className="rounded-lg bg-slate-50 p-3 text-sm">
                Existing cabins:{" "}
                {selectedFlight.cabins.length
                  ? selectedFlight.cabins
                      .map((cabin) => cabin.cabinClass)
                      .join(", ")
                  : "None"}
              </div>
            )}

            {availableCabinClasses.length === 0 ? (
              <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
                All supported cabin classes have already
                been added to this flight.
              </p>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Cabin class">
                    <select
                      key={flightId}
                      name="cabinClass"
                      defaultValue=""
                      required
                      className={inputStyle}
                    >
                      <option value="">
                        Select cabin class
                      </option>

                      {availableCabinClasses.map(
                        (cabinClass) => (
                          <option
                            key={cabinClass}
                            value={cabinClass}
                          >
                            {cabinClass}
                          </option>
                        ),
                      )}
                    </select>
                  </Field>

                  <Field label="Seat capacity">
                    <input
                      type="number"
                      name="capacity"
                      min="1"
                      step="1"
                      placeholder="150"
                      required
                      className={inputStyle}
                    />
                  </Field>

                  <Field label="Ticket price (USD)">
                    <input
                      type="number"
                      name="price"
                      min="0.01"
                      step="0.01"
                      placeholder="350"
                      required
                      className={inputStyle}
                    />
                  </Field>

                  <Field label="Free baggage count">
                    <input
                      type="number"
                      name="freeBaggageCount"
                      min="0"
                      step="1"
                      defaultValue="1"
                      required
                      className={inputStyle}
                    />
                  </Field>

                  <Field label="Maximum bag weight (kg)">
                    <input
                      type="number"
                      name="maxBagWeightKg"
                      min="0.01"
                      step="0.01"
                      defaultValue="23"
                      required
                      className={inputStyle}
                    />
                  </Field>

                  <Field label="Currency">
                    <input
                      value="USD"
                      readOnly
                      className={`${inputStyle} bg-slate-100`}
                    />
                  </Field>
                </div>

                <FormError message={error} />

                <button
                  type="submit"
                  disabled={!selectedFlight || busy}
                  className={buttonStyle}
                >
                  {busy ? "Adding..." : "Add cabin"}
                </button>
              </>
            )}
          </fieldset>
        </form>
      )}
    </section>
  );
}