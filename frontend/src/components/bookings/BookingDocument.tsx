"use client";

import Link from "next/link";

import { BookingLoadError, useBooking } from "@/components/bookings/BookingDetails";
import { guestsLabel } from "@/components/bookings/BookingBits";
import { maskDocument } from "@/components/bookings/BookingSummary";
import { TierList } from "@/components/bookings/PolicySummary";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { LoadingState } from "@/components/ui/Loading";
import type { BookingKind, FlightBooking, HotelBooking } from "@/lib/booking-types";
import { PASSENGER_TYPE_LABELS } from "@/lib/booking-types";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { formatAirportTime } from "@/lib/flight-types";
import { bookingPath } from "@/lib/routes";

/**
 * FLT-23 e-ticket / HTL-17 voucher: a printable page for a confirmed
 * booking. The site header and footer are hidden when printing.
 */
export function BookingDocument({ kind }: { kind: BookingKind }) {
  const { booking, error } = useBooking(kind);

  if (error) return <BookingLoadError error={error} />;
  if (!booking) return <LoadingState />;

  const valid = (booking.status === "confirmed" || booking.status === "completed") && booking.bookingReference;
  if (!valid) {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Alert tone="warning" title={kind === "flight" ? "No e-ticket for this booking" : "No voucher for this booking"}>
          {booking.status === "cancelled"
            ? "This booking was cancelled, so it can't be used for travel."
            : "E-tickets and vouchers are issued once the booking is paid and confirmed."}
        </Alert>
        <Link href={bookingPath(kind, booking.id)} className="text-sm font-medium text-primary hover:underline">
          ← Back to booking
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <Link href={bookingPath(kind, booking.id)} className="text-sm font-medium text-primary hover:underline">
          ← Back to booking
        </Link>
        <Button onClick={() => window.print()}>Print / save as PDF</Button>
      </div>
      <article className="rounded-xl border-2 border-foreground/80 bg-white p-8 print:border print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="text-lg font-bold text-primary">✈ TripPlanner</p>
            <h1 className="text-2xl font-bold">{kind === "flight" ? "Electronic ticket" : "Hotel voucher"}</h1>
            <p className="text-sm text-muted">Issued {formatDateTime(booking.confirmedAt)}</p>
          </div>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-muted">Booking reference</p>
            <p className="font-mono text-2xl font-bold tracking-widest">{booking.bookingReference}</p>
            <p className="text-xs text-muted">{booking.status === "completed" ? "Completed" : "Confirmed"} · paid {formatMoney(booking.totalAmount, booking.currency)}</p>
          </div>
        </header>
        {kind === "flight" ? <Ticket booking={booking as FlightBooking} /> : <Voucher booking={booking as HotelBooking} />}
      </article>
    </div>
  );
}

function Ticket({ booking }: { booking: FlightBooking }) {
  return (
    <div className="space-y-6 pt-6">
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Itinerary</h2>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-muted">
            <tr>
              <th className="py-2 pr-2 font-medium">Flight</th>
              <th className="py-2 pr-2 font-medium">From</th>
              <th className="py-2 pr-2 font-medium">To</th>
              <th className="py-2 font-medium">Cabin</th>
            </tr>
          </thead>
          <tbody>
            {booking.segments.map((s) => (
              <tr key={s.flightId} className="border-b border-border align-top">
                <td className="py-2 pr-2">
                  <span className="font-semibold">{s.flightNumber}</span>
                  <span className="block text-muted">{s.airline?.name}</span>
                </td>
                <td className="py-2 pr-2">
                  <span className="font-semibold">{s.origin?.code}</span> {s.origin?.city}
                  <span className="block">{s.departureAt ? formatAirportTime(s.departureAt, s.origin?.timeZone) : "—"}</span>
                </td>
                <td className="py-2 pr-2">
                  <span className="font-semibold">{s.destination?.code}</span> {s.destination?.city}
                  <span className="block">{s.arrivalAt ? formatAirportTime(s.arrivalAt, s.destination?.timeZone) : "—"}</span>
                </td>
                <td className="py-2">{s.cabinClass}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Passengers</h2>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-muted">
            <tr>
              <th className="py-2 pr-2 font-medium">Name</th>
              <th className="py-2 pr-2 font-medium">Type</th>
              <th className="py-2 pr-2 font-medium">Date of birth</th>
              <th className="py-2 font-medium">Passport / ID</th>
            </tr>
          </thead>
          <tbody>
            {booking.passengers.map((p, i) => (
              <tr key={i} className="border-b border-border">
                <td className="py-2 pr-2 font-semibold uppercase">
                  {p.lastName}/{p.firstName}
                </td>
                <td className="py-2 pr-2">{p.passengerType ? PASSENGER_TYPE_LABELS[p.passengerType] : "—"}</td>
                <td className="py-2 pr-2">{formatDate(p.dateOfBirth)}</td>
                <td className="py-2 font-mono">{maskDocument(p.documentNumber)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <p className="text-xs text-muted">
        Bring the passport or ID listed for each passenger. Check-in and baggage rules are set by the airline. Times are local to each airport.
      </p>
    </div>
  );
}

function Voucher({ booking }: { booking: HotelBooking }) {
  const h = booking.hotel;
  return (
    <div className="space-y-6 pt-6 text-sm">
      <section>
        <h2 className="text-lg font-semibold">{h.name}</h2>
        <p className="text-muted">{[h.address, h.city, h.country].filter(Boolean).join(", ")}</p>
      </section>
      <section className="grid gap-4 sm:grid-cols-3">
        <div>
          <p className="text-muted">Check-in</p>
          <p className="font-semibold">{formatDate(booking.checkIn)}</p>
          {booking.checkInTime && <p>from {booking.checkInTime}</p>}
        </div>
        <div>
          <p className="text-muted">Check-out</p>
          <p className="font-semibold">{formatDate(booking.checkOut)}</p>
          {booking.checkOutTime && <p>by {booking.checkOutTime}</p>}
        </div>
        <div>
          <p className="text-muted">Length of stay</p>
          <p className="font-semibold">
            {booking.nights} night{booking.nights === 1 ? "" : "s"}
          </p>
        </div>
      </section>
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Rooms</h2>
        <ul className="divide-y divide-border border-y border-border">
          {booking.rooms.map((r) => (
            <li key={r.roomId} className="flex justify-between gap-4 py-2">
              <span>
                <span className="font-semibold">
                  {r.type ?? "Room"} · Room {r.name}
                </span>
                <span className="block text-muted">{guestsLabel(r.adults, r.children)}</span>
              </span>
              <span>{formatMoney(r.subtotal, booking.currency)}</span>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Cancellation policy</h2>
        <TierList tiers={booking.cancellationTiers} />
      </section>
      <p className="text-xs text-muted">Present this voucher and a photo ID at check-in. Paid in full; no further charge for the room.</p>
    </div>
  );
}
