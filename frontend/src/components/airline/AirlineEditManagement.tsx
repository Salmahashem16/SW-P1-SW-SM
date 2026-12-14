"use client";

import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useRouter } from "next/navigation";

import { api, ApiError } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

import type {
  AirlineDetails,
  Airport,
  Flight,
  Cabin,
} from "@/lib/flight-types";
import { policyTiers } from "@/lib/flight-types";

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

function ErrorMessage({ message }: { message: string }) {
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

function useUpdateAction() {
  const router = useRouter();
  const toast = useToast();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(
    action: () => Promise<void>,
    message: string,
  ) {
    if (busy) return;

    setBusy(true);
    setError("");

    try {
      await action();
      toast.success(message);
      router.refresh();
    } catch (error) {
      setError(
        error instanceof ApiError
          ? error.messages.join(". ")
          : error instanceof Error
            ? error.message
            : "Something went wrong.",
      );
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, run };
}

function fieldValue(data: FormData, name: string) {
  return String(data.get(name) ?? "").trim();
}

// GEN-06: Convert a stored UTC timestamp to an airport's local time.
function toLocalInput(
  value: string,
  timeZone: string,
): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));

  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}`;
}

function withSeconds(value: string) {
  return value.length === 16 ? `${value}:00` : value;
}

export default function AirlineEditManagement({
  airline,
  airports,
  flights,
}: Props) {
  const scheduledFlights = flights.filter(
    (flight) => flight.status === "Scheduled",
  );

  return (
    <div className="space-y-8">
      <EditFlightSection
        flights={scheduledFlights}
        airports={airports}
      />

      <EditCabinSection flights={scheduledFlights} />

      <BaggagePolicyForm
        key={JSON.stringify(airline.baggagePolicy)}
        airline={airline}
      />

      <CancellationPolicyForm
        key={JSON.stringify(airline.cancellationPolicy)}
        airline={airline}
      />
    </div>
  );
}

// FLT-05: Select a flight to edit.
function EditFlightSection({
  flights,
  airports,
}: {
  flights: Flight[];
  airports: Airport[];
}) {
  const [flightId, setFlightId] = useState("");

  const selectedFlight = flights.find(
    (flight) => flight._id === flightId,
  );

  return (
    <section className={cardStyle}>
      <h2 className="text-2xl font-bold">Edit flight</h2>

      <p className="text-sm text-slate-500">
        Update an existing scheduled flight.
      </p>

      {flights.length === 0 ? (
        <p>No scheduled flights are available to edit.</p>
      ) : (
        <Field label="Select flight">
          <select
            value={flightId}
            onChange={(event) =>
              setFlightId(event.target.value)
            }
            className={inputStyle}
          >
            <option value="">Select flight</option>

            {flights.map((flight) => (
              <option key={flight._id} value={flight._id}>
                {flight.flightNumber} -{" "}
                {flight.departureLocalDate}
              </option>
            ))}
          </select>
        </Field>
      )}

      {selectedFlight && (
        <EditFlightForm
          key={JSON.stringify(selectedFlight)}
          flight={selectedFlight}
          airports={airports}
        />
      )}
    </section>
  );
}

// FLT-05: Update flight number, airports and local schedule.
function EditFlightForm({
  flight,
  airports,
}: {
  flight: Flight;
  airports: Airport[];
}) {
  const { busy, error, run } = useUpdateAction();

  const [departureId, setDepartureId] = useState(
    flight.departureAirportId,
  );

  const [arrivalId, setArrivalId] = useState(
    flight.arrivalAirportId,
  );

  const originalDeparture = airports.find(
    (airport) =>
      airport._id === flight.departureAirportId,
  );

  const originalArrival = airports.find(
    (airport) =>
      airport._id === flight.arrivalAirportId,
  );

  const departure = airports.find(
    (airport) => airport._id === departureId,
  );

  const arrival = airports.find(
    (airport) => airport._id === arrivalId,
  );

  const originalDepartureTime = originalDeparture
    ? toLocalInput(
        flight.departureAt,
        originalDeparture.timeZone,
      )
    : "";

  const originalArrivalTime = originalArrival
    ? toLocalInput(
        flight.arrivalAt,
        originalArrival.timeZone,
      )
    : "";

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const data = new FormData(event.currentTarget);

    await run(async () => {
      const flightNumber = fieldValue(
        data,
        "flightNumber",
      ).toUpperCase();

      const departureLocalTime = withSeconds(
        fieldValue(data, "departureLocalTime"),
      );

      const arrivalLocalTime = withSeconds(
        fieldValue(data, "arrivalLocalTime"),
      );

      if (!flightNumber) {
        throw new Error("Flight number is required.");
      }

      if (departureId === arrivalId) {
        throw new Error(
          "Departure and arrival airports must be different.",
        );
      }

      const body: Record<string, string> = {};

      if (flightNumber !== flight.flightNumber) {
        body.flightNumber = flightNumber;
      }

      if (departureId !== flight.departureAirportId) {
        body.departureAirportId = departureId;
        body.departureLocalTime = departureLocalTime;
      } else if (
        departureLocalTime !== originalDepartureTime
      ) {
        body.departureLocalTime = departureLocalTime;
      }

      if (arrivalId !== flight.arrivalAirportId) {
        body.arrivalAirportId = arrivalId;
        body.arrivalLocalTime = arrivalLocalTime;
      } else if (
        arrivalLocalTime !== originalArrivalTime
      ) {
        body.arrivalLocalTime = arrivalLocalTime;
      }

      if (Object.keys(body).length === 0) {
        throw new Error("No changes were made.");
      }

      await api(`/flights/${flight._id}`, {
        method: "PATCH",
        body,
      });
    }, "Flight updated successfully.");
  }

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={busy} className="space-y-4">
        <Field label="Flight number">
          <input
            name="flightNumber"
            defaultValue={flight.flightNumber}
            required
            className={inputStyle}
          />
        </Field>

        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Departure airport">
            <select
              value={departureId}
              onChange={(event) =>
                setDepartureId(event.target.value)
              }
              required
              className={inputStyle}
            >
              {airports.map((airport) => (
                <option
                  key={airport._id}
                  value={airport._id}
                >
                  {airport.city} ({airport.code})
                </option>
              ))}
            </select>
          </Field>

          <Field label="Arrival airport">
            <select
              value={arrivalId}
              onChange={(event) =>
                setArrivalId(event.target.value)
              }
              required
              className={inputStyle}
            >
              {airports.map((airport) => (
                <option
                  key={airport._id}
                  value={airport._id}
                >
                  {airport.city} ({airport.code})
                </option>
              ))}
            </select>
          </Field>

          <Field
            label={`Departure local time (${departure?.timeZone ?? "Unknown"})`}
          >
            <input
              key={departureId}
              type="datetime-local"
              name="departureLocalTime"
              step="1"
              defaultValue={
                departureId === flight.departureAirportId
                  ? originalDepartureTime
                  : ""
              }
              required
              className={inputStyle}
            />
          </Field>

          <Field
            label={`Arrival local time (${arrival?.timeZone ?? "Unknown"})`}
          >
            <input
              key={arrivalId}
              type="datetime-local"
              name="arrivalLocalTime"
              step="1"
              defaultValue={
                arrivalId === flight.arrivalAirportId
                  ? originalArrivalTime
                  : ""
              }
              required
              className={inputStyle}
            />
          </Field>
        </div>

        <p className="rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
          Enter new local times when changing airports.
          Passengers with confirmed bookings will be notified
          of schedule changes.
        </p>

        <ErrorMessage message={error} />

        <button type="submit" className={buttonStyle}>
          {busy ? "Saving..." : "Save flight changes"}
        </button>
      </fieldset>
    </form>
  );
}

// FLT-05: Select a flight and cabin to edit.
function EditCabinSection({
  flights,
}: {
  flights: Flight[];
}) {
  const [flightId, setFlightId] = useState("");
  const [cabinId, setCabinId] = useState("");

  const availableFlights = flights.filter(
    (flight) => flight.cabins.length > 0,
  );

  const selectedFlight = availableFlights.find(
    (flight) => flight._id === flightId,
  );

  const selectedCabin = selectedFlight?.cabins.find(
    (cabin) => cabin._id === cabinId,
  );

  return (
    <section className={cardStyle}>
      <h2 className="text-2xl font-bold">Edit cabin</h2>

      <p className="text-sm text-slate-500">
        Update cabin pricing, capacity and baggage.
      </p>

      {availableFlights.length === 0 ? (
        <p>No cabins are available to edit.</p>
      ) : (
        <>
          <Field label="Select flight">
            <select
              value={flightId}
              onChange={(event) => {
                setFlightId(event.target.value);
                setCabinId("");
              }}
              className={inputStyle}
            >
              <option value="">Select flight</option>

              {availableFlights.map((flight) => (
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
            <Field label="Select cabin class">
              <select
                value={cabinId}
                onChange={(event) =>
                  setCabinId(event.target.value)
                }
                className={inputStyle}
              >
                <option value="">Select cabin</option>

                {selectedFlight.cabins.map((cabin) => (
                  <option
                    key={cabin._id}
                    value={cabin._id}
                  >
                    {cabin.cabinClass}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </>
      )}

      {selectedFlight && selectedCabin && (
        <EditCabinForm
          key={`${selectedFlight._id}:${JSON.stringify(selectedCabin)}`}
          flightId={selectedFlight._id}
          cabin={selectedCabin}
        />
      )}
    </section>
  );
}

function EditCabinForm({
  flightId,
  cabin,
}: {
  flightId: string;
  cabin: Cabin;
}) {
  const { busy, error, run } = useUpdateAction();

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const data = new FormData(event.currentTarget);

    await run(async () => {
      const body = {
        capacity: Number(data.get("capacity")),
        price: Number(data.get("price")),
        freeBaggageCount: Number(
          data.get("freeBaggageCount"),
        ),
        maxBagWeightKg: Number(
          data.get("maxBagWeightKg"),
        ),
      };

      await api(
        `/flights/${flightId}/cabins/${cabin._id}`,
        {
          method: "PATCH",
          body,
        },
      );
    }, "Cabin updated successfully.");
  }

  return (
    <form onSubmit={handleSubmit}>
      <fieldset disabled={busy} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Cabin class">
            <input
              value={cabin.cabinClass}
              readOnly
              className={`${inputStyle} bg-slate-100`}
            />
          </Field>

          <Field label="Currency">
            <input
              value={cabin.currency}
              readOnly
              className={`${inputStyle} bg-slate-100`}
            />
          </Field>

          <Field label="Seat capacity">
            <input
              name="capacity"
              type="number"
              min="1"
              step="1"
              defaultValue={cabin.capacity}
              required
              className={inputStyle}
            />
          </Field>

          <Field label="Ticket price (EGP)">
            <input
              name="price"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={cabin.price}
              required
              className={inputStyle}
            />
          </Field>

          <Field label="Free baggage count">
            <input
              name="freeBaggageCount"
              type="number"
              min="0"
              step="1"
              defaultValue={cabin.freeBaggageCount}
              required
              className={inputStyle}
            />
          </Field>

          <Field label="Maximum bag weight (kg)">
            <input
              name="maxBagWeightKg"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={cabin.maxBagWeightKg}
              required
              className={inputStyle}
            />
          </Field>
        </div>

        <ErrorMessage message={error} />

        <button type="submit" className={buttonStyle}>
          {busy ? "Saving..." : "Save cabin changes"}
        </button>
      </fieldset>
    </form>
  );
}

// FLT-08: Extra baggage policy.
function BaggagePolicyForm({
  airline,
}: {
  airline: AirlineDetails;
}) {
  const { busy, error, run } = useUpdateAction();

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const data = new FormData(event.currentTarget);

    await run(async () => {
      await api(
        `/airlines/${airline._id}/baggage-policy`,
        {
          method: "PUT",
          body: {
            extraBagPrice: Number(
              data.get("extraBagPrice"),
            ),
            maxExtraBags: Number(
              data.get("maxExtraBags"),
            ),
          },
        },
      );
    }, "Baggage policy updated successfully.");
  }

  return (
    <section className={cardStyle}>
      <h2 className="text-2xl font-bold">
        Extra baggage policy
      </h2>

      <p className="text-sm text-slate-500">
        Configure extra baggage fees and limits for your
        airline.
      </p>

      <form onSubmit={handleSubmit}>
        <fieldset disabled={busy} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Price per extra bag">
              <input
                name="extraBagPrice"
                type="number"
                min="0.01"
                step="0.01"
                defaultValue={
                  airline.baggagePolicy?.extraBagPrice ?? ""
                }
                required
                className={inputStyle}
              />
            </Field>

            <Field label="Maximum extra bags">
              <input
                name="maxExtraBags"
                type="number"
                min="0"
                step="1"
                defaultValue={
                  airline.baggagePolicy?.maxExtraBags ?? ""
                }
                required
                className={inputStyle}
              />
            </Field>
          </div>

          <ErrorMessage message={error} />

          <button type="submit" className={buttonStyle}>
            {busy ? "Saving..." : "Save baggage policy"}
          </button>
        </fieldset>
      </form>
    </section>
  );
}

// FLT-09: Cancellation tiers.
function CancellationPolicyForm({
  airline,
}: {
  airline: AirlineDetails;
}) {
  const { busy, error, run } = useUpdateAction();
  const [tiers, setTiers] = useState<{ days: string; pct: string }[]>(() => {
    const existing = policyTiers(airline.cancellationPolicy);
    return existing.length > 0
      ? existing.map((t) => ({ days: String(t.daysBeforeDeparture), pct: String(t.refundPercentage) }))
      : [{ days: "", pct: "" }];
  });
  const [formError, setFormError] = useState("");

  const update = (i: number, key: "days" | "pct", value: string) =>
    setTiers((old) => old.map((t, j) => (j === i ? { ...t, [key]: value } : t)));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");
    const parsed = tiers.map((t) => ({
      daysBeforeDeparture: Number(t.days),
      refundPercentage: Number(t.pct),
    }));
    if (parsed.some((t) => !Number.isInteger(t.daysBeforeDeparture) || t.daysBeforeDeparture < 0)) {
      setFormError("Days before departure must be a whole number, 0 or more.");
      return;
    }
    if (parsed.some((t) => !Number.isFinite(t.refundPercentage) || t.refundPercentage < 0 || t.refundPercentage > 100)) {
      setFormError("Refund percentage must be between 0 and 100.");
      return;
    }
    if (new Set(parsed.map((t) => t.daysBeforeDeparture)).size !== parsed.length) {
      setFormError("Each tier needs a different number of days.");
      return;
    }
    await run(async () => {
      await api(`/airlines/${airline._id}/cancellation-policy`, {
        method: "PUT",
        body: { tiers: parsed },
      });
    }, "Cancellation tiers updated successfully.");
  }

  return (
    <section className={cardStyle}>
      <h2 className="text-2xl font-bold">Cancellation tiers</h2>

      <p className="text-sm text-slate-500">
        A cancellation uses the tier with the highest number of days that is not more than the days left before
        departure. If no tier applies, the refund is 0%.
      </p>

      <form onSubmit={handleSubmit}>
        <fieldset disabled={busy} className="space-y-4">
          {tiers.map((t, i) => (
            <div key={i} className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]">
              <Field label={`Tier ${i + 1}: days before departure`}>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={t.days}
                  onChange={(e) => update(i, "days", e.target.value)}
                  required
                  className={inputStyle}
                />
              </Field>
              <Field label="Refund percentage (%)">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={t.pct}
                  onChange={(e) => update(i, "pct", e.target.value)}
                  required
                  className={inputStyle}
                />
              </Field>
              <button
                type="button"
                className="rounded-lg border px-3 py-2 text-sm"
                disabled={tiers.length === 1}
                onClick={() => setTiers((old) => old.filter((_, j) => j !== i))}
                aria-label={`Remove tier ${i + 1}`}
              >
                Remove
              </button>
            </div>
          ))}

          <button
            type="button"
            className="rounded-lg border px-3 py-2 text-sm"
            onClick={() => setTiers((old) => [...old, { days: "", pct: "" }])}
          >
            Add tier
          </button>

          <ErrorMessage message={formError || error} />

          <button type="submit" className={buttonStyle}>
            {busy ? "Saving..." : "Save cancellation tiers"}
          </button>
        </fieldset>
      </form>
    </section>
  );
}