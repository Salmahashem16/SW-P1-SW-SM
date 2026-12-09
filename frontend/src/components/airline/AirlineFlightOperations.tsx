"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { api, ApiError } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";

import {
  formatAirportTime,
  type Flight,
  type Airport,
  type FlightStatus,
} from "@/lib/flight-types";

interface Props {
  flights: Flight[];
  airports: Airport[];
}

interface FlightBookingRow {
  id: string;
  bookingReference: string | null;
  status: string;
  totalAmount: number;
  currency: string;
  createdAt: string;
  passengerCount: number;
  cabinClass?: string;
}

interface CancellationPreview {
  flightId: string;
  flightNumber: string;
  status: FlightStatus;
  [key: string]: unknown;
}

const cardStyle =
  "space-y-5 rounded-xl border border-border bg-white p-6 shadow-sm";

const buttonStyle =
  "rounded-lg border border-border px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50";

const statusStyles: Record<FlightStatus, string> = {
  Scheduled: "bg-green-100 text-green-800",
  Departed: "bg-slate-100 text-slate-800",
  Cancelled: "bg-red-100 text-red-800",
};

function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.messages.join(". ")
    : error instanceof Error
      ? error.message
      : "Something went wrong.";
}

function formatLabel(value: string) {
  return value
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/_/g, " ")
    .replace(/^./, (character) =>
      character.toUpperCase(),
    );
}

// Display the actual values returned by the refund preview API.
function PreviewValue({
  value,
}: {
  value: unknown;
}) {
  if (value === null || value === undefined) {
    return <span>Not available</span>;
  }

  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span>None</span>;
    }

    return (
      <div className="space-y-2">
        {value.map((item, index) => (
          <div
            key={index}
            className="rounded border border-border p-2"
          >
            <PreviewValue value={item} />
          </div>
        ))}
      </div>
    );
  }

  if (typeof value === "object") {
    return (
      <div className="space-y-2">
        {Object.entries(value).map(([key, item]) => (
          <div key={key}>
            <span className="font-medium">
              {formatLabel(key)}:{" "}
            </span>

            <PreviewValue value={item} />
          </div>
        ))}
      </div>
    );
  }

  if (typeof value === "boolean") {
    return <span>{value ? "Yes" : "No"}</span>;
  }

  return <span>{String(value)}</span>;
}

export default function AirlineFlightOperations({
  flights,
  airports,
}: Props) {
  const router = useRouter();
  const toast = useToast();

  const [statusFilter, setStatusFilter] = useState<
    FlightStatus | "All"
  >("All");

  const [selectedFlightId, setSelectedFlightId] =
    useState("");

  const [bookings, setBookings] =
    useState<FlightBookingRow[] | null>(null);

  const [preview, setPreview] =
    useState<CancellationPreview | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const airportMap = new Map(
    airports.map((airport) => [airport._id, airport]),
  );

  const selectedFlight = flights.find(
    (flight) => flight._id === selectedFlightId,
  );

  const filteredFlights =
    statusFilter === "All"
      ? flights
      : flights.filter(
          (flight) => flight.status === statusFilter,
        );

  // FLT-29: Retrieve bookings for an owned flight.
  async function loadBookings(flight: Flight) {
    if (busy) return;

    setBusy(true);
    setError("");
    setSelectedFlightId(flight._id);
    setBookings(null);

    try {
      const result = await api<FlightBookingRow[]>(
        `/flights/${flight._id}/bookings`,
      );

      setBookings(result);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  // FLT-06: Preview cancellation before confirmation.
  async function previewCancellation(flight: Flight) {
    if (busy) return;

    setBusy(true);
    setError("");
    setPreview(null);

    try {
      const result = await api<CancellationPreview>(
        `/flights/${flight._id}/cancel-preview`,
      );

      if (result.status !== "Scheduled") {
        throw new Error(
          "Only scheduled flights can be cancelled.",
        );
      }

      setPreview(result);
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  // FLT-06: Cancel only after explicit confirmation.
  async function confirmCancellation() {
    if (!preview) {
      throw new Error("Cancellation preview is missing.");
    }

    await api(`/flights/${preview.flightId}/cancel`, {
      method: "POST",
    });

    toast.success(
      `Flight ${preview.flightNumber} cancelled successfully.`,
    );

    // Clear any booking data that may now be outdated.
    setBookings(null);
    setSelectedFlightId("");

    router.refresh();
  }

  return (
    <div className="space-y-8">
      <section className={cardStyle}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold">
              Manage flights
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              View flights, bookings and flight statuses.
            </p>
          </div>

          {/* FLT-30: Filter flights by status */}
          <label className="space-y-1">
            <span className="block text-sm font-medium">
              Flight status
            </span>

            <select
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(
                  event.target.value as FlightStatus | "All",
                )
              }
              className="rounded-lg border border-border bg-white px-4 py-2"
            >
              <option value="All">All flights</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Departed">Departed</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </label>
        </div>

        <p className="text-sm text-slate-500">
          Showing {filteredFlights.length} of{" "}
          {flights.length} flights
        </p>

        {error && (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-3 text-red-700"
          >
            {error}
          </p>
        )}

        {filteredFlights.length === 0 ? (
          <div className="rounded-lg border border-border p-8 text-center">
            <h3 className="font-semibold">
              No flights found
            </h3>

            <p className="mt-2 text-sm text-slate-500">
              {flights.length === 0
                ? "Your airline does not have any flights."
                : "No flights match the selected status."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50">
                <tr>
                  <th className="p-3">Flight</th>
                  <th className="p-3">Route</th>
                  <th className="p-3">Departure</th>
                  <th className="p-3">Arrival</th>
                  <th className="p-3">Cabins</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredFlights.map((flight) => {
                  const departure = airportMap.get(
                    flight.departureAirportId,
                  );

                  const arrival = airportMap.get(
                    flight.arrivalAirportId,
                  );

                  return (
                    <tr
                      key={flight._id}
                      className="border-b border-border last:border-b-0"
                    >
                      <td className="p-3 font-semibold">
                        {flight.flightNumber}
                      </td>

                      <td className="whitespace-nowrap p-3">
                        {departure?.code ?? "Unknown"}
                        {" → "}
                        {arrival?.code ?? "Unknown"}
                      </td>

                      <td className="p-3">
                        {formatAirportTime(
                          flight.departureAt,
                          departure?.timeZone,
                        )}
                      </td>

                      <td className="p-3">
                        {formatAirportTime(
                          flight.arrivalAt,
                          arrival?.timeZone,
                        )}
                      </td>

                      <td className="p-3">
                        {flight.cabins.length}
                      </td>

                      <td className="p-3">
                        <span
                          className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${statusStyles[flight.status]}`}
                        >
                          {flight.status}
                        </span>
                      </td>

                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void loadBookings(flight)
                            }
                            className={buttonStyle}
                          >
                            Bookings
                          </button>

                          {flight.status === "Scheduled" && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void previewCancellation(
                                  flight,
                                )
                              }
                              className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              Cancel flight
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {busy && (
          <p role="status" className="text-sm text-slate-500">
            Loading flight information...
          </p>
        )}
      </section>

      {/* FLT-29: Flight bookings */}
      {selectedFlight && (
        <section className={cardStyle}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold">
                Bookings for {selectedFlight.flightNumber}
              </h2>

              <p className="mt-1 text-sm text-slate-500">
                View reservations and passenger counts.
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSelectedFlightId("");
                setBookings(null);
              }}
              className={buttonStyle}
            >
              Close
            </button>
          </div>

          {bookings !== null && (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <SummaryCard
                  label="Total bookings"
                  value={bookings.length}
                />

                <SummaryCard
                  label="Confirmed bookings"
                  value={
                    bookings.filter(
                      (booking) =>
                        booking.status === "confirmed",
                    ).length
                  }
                />

                <SummaryCard
                  label="Confirmed passengers"
                  value={bookings
                    .filter(
                      (booking) =>
                        booking.status === "confirmed",
                    )
                    .reduce(
                      (total, booking) =>
                        total + booking.passengerCount,
                      0,
                    )}
                />
              </div>

              <div>
                <a
                  href={`/api/flights/${selectedFlight._id}/passengers/export`}
                  download={`${selectedFlight.flightNumber}-passengers.csv`}
                  className="inline-block rounded-lg bg-primary px-4 py-3 font-medium text-white hover:opacity-90"
                >
                  Export passengers CSV
                </a>

                <p className="mt-2 text-xs text-slate-500">
                  The CSV includes passengers from confirmed
                  bookings only.
                </p>
              </div>

              {bookings.length === 0 ? (
                <div className="rounded-lg border border-border p-8 text-center">
                  No bookings have been made for this flight.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b bg-slate-50">
                      <tr>
                        <th className="p-3">Reference</th>
                        <th className="p-3">Status</th>
                        <th className="p-3">Cabin</th>
                        <th className="p-3">Passengers</th>
                        <th className="p-3">Total amount</th>
                        <th className="p-3">Created (UTC)</th>
                      </tr>
                    </thead>

                    <tbody>
                      {bookings.map((booking) => (
                        <tr
                          key={booking.id}
                          className="border-b border-border last:border-b-0"
                        >
                          <td className="p-3 font-medium">
                            {booking.bookingReference ??
                              "Not assigned"}
                          </td>

                          <td className="p-3">
                            <BookingStatusBadge
                              status={booking.status}
                            />
                          </td>

                          <td className="p-3">
                            {booking.cabinClass ?? "Unknown"}
                          </td>

                          <td className="p-3">
                            {booking.passengerCount}
                          </td>

                          <td className="whitespace-nowrap p-3">
                            {booking.currency}{" "}
                            {booking.totalAmount.toFixed(2)}
                          </td>

                          <td className="p-3">
                            {formatAirportTime(
                              booking.createdAt,
                              "UTC",
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* FLT-06 / GEN-03: Destructive action confirmation */}
      <ConfirmDialog
        open={preview !== null}
        title={`Cancel flight ${preview?.flightNumber ?? ""}?`}
        confirmLabel="Confirm flight cancellation"
        tone="danger"
        onClose={() => setPreview(null)}
        onConfirm={confirmCancellation}
        message={
          preview && (
            <div className="space-y-4">
              <div className="rounded-lg bg-red-50 p-4 text-red-800">
                <p className="font-semibold">
                  This action cannot be undone.
                </p>

                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>The flight will be cancelled.</li>

                  <li>
                    Confirmed bookings will be cancelled
                    with a 100% refund.
                  </li>

                  <li>Pending inventory holds will be released.</li>

                  <li>Affected passengers will be notified.</li>

                  <li>
                    The flight will no longer appear in public
                    search results.
                  </li>
                </ul>
              </div>

              <div className="space-y-3 rounded-lg border border-border p-4">
                <h3 className="font-semibold">
                  Cancellation impact
                </h3>

                {Object.entries(preview)
                  .filter(
                    ([key]) =>
                      ![
                        "flightId",
                        "flightNumber",
                        "status",
                      ].includes(key),
                  )
                  .map(([key, value]) => (
                    <div key={key}>
                      <p className="font-medium">
                        {formatLabel(key)}
                      </p>

                      <PreviewValue value={value} />
                    </div>
                  ))}
              </div>
            </div>
          )
        }
      />
    </div>
  );
}

function SummaryCard({
  label,
  value,
}: {
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-lg border border-border p-4">
      <p className="text-sm text-slate-500">{label}</p>

      <p className="mt-2 text-2xl font-bold">
        {value}
      </p>
    </div>
  );
}

function BookingStatusBadge({
  status,
}: {
  status: string;
}) {
  const styles: Record<string, string> = {
    confirmed: "bg-green-100 text-green-800",
    pendingPayment: "bg-yellow-100 text-yellow-800",
    cancelled: "bg-red-100 text-red-800",
    expired: "bg-slate-100 text-slate-800",
    completed: "bg-blue-100 text-blue-800",
  };

  return (
    <span
      className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium ${
        styles[status] ?? "bg-slate-100 text-slate-800"
      }`}
    >
      {formatLabel(status)}
    </span>
  );
}