import { Money } from "@/components/bookings/Currency";
import { guestsLabel } from "@/components/bookings/BookingBits";
import { TierList } from "@/components/bookings/PolicySummary";
import type { FlightBooking, FlightSegment, HotelBooking } from "@/lib/booking-types";
import { PASSENGER_TYPE_LABELS } from "@/lib/booking-types";
import { formatDate } from "@/lib/format";
import { formatAirportTime, formatFlightDuration } from "@/lib/flight-types";

/** Departure/arrival in each airport's own time zone (GEN-06). */
export function SegmentLine({ segment, label }: { segment: FlightSegment; label?: string }) {
  const { origin, destination } = segment;
  return (
    <div className="grid gap-3 rounded-lg border border-border p-4 sm:grid-cols-[1fr_auto_1fr]">
      <div>
        {label && <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>}
        <p className="text-xl font-bold">{origin?.code ?? "—"}</p>
        <p className="text-sm text-muted">{origin ? `${origin.city}, ${origin.country}` : "Departure airport"}</p>
        {segment.departureAt && <p className="mt-1 text-sm">{formatAirportTime(segment.departureAt, origin?.timeZone)}</p>}
      </div>
      <div className="self-center text-center text-sm text-muted">
        <p className="font-medium text-foreground">{segment.flightNumber}</p>
        <p>{segment.airline?.name}</p>
        {segment.departureAt && segment.arrivalAt && <p>{formatFlightDuration(segment.departureAt, segment.arrivalAt)}</p>}
        <p>{segment.cabinClass}</p>
        {segment.flightStatus && segment.flightStatus !== "Scheduled" && (
          <p className="font-semibold text-danger">Flight {segment.flightStatus.toLowerCase()}</p>
        )}
      </div>
      <div className="sm:text-right">
        <p className="text-xl font-bold">{destination?.code ?? "—"}</p>
        <p className="text-sm text-muted">{destination ? `${destination.city}, ${destination.country}` : "Arrival airport"}</p>
        {segment.arrivalAt && <p className="mt-1 text-sm">{formatAirportTime(segment.arrivalAt, destination?.timeZone)}</p>}
      </div>
    </div>
  );
}

/** Passport/ID shown with only the last 3 characters. */
export const maskDocument = (doc: string | null) =>
  doc ? `${"•".repeat(Math.max(0, doc.length - 3))}${doc.slice(-3)}` : "—";

export function FlightBookingSummary({ booking }: { booking: FlightBooking }) {
  return (
    <div className="space-y-5">
      <div className="space-y-3">
        {booking.segments.map((s, i) => (
          <SegmentLine
            key={s.flightId}
            segment={s}
            label={booking.segments.length > 1 ? (i === 0 ? "Outbound" : "Return") : undefined}
          />
        ))}
      </div>

      <div>
        <h3 className="mb-2 font-semibold">Passengers</h3>
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {booking.passengers.map((p, i) => (
            <li key={i} className="flex flex-wrap justify-between gap-2 px-4 py-2">
              <span className="font-medium">
                {p.firstName} {p.lastName}
              </span>
              <span className="text-muted">
                {p.passengerType ? PASSENGER_TYPE_LABELS[p.passengerType] : ""} · born {formatDate(p.dateOfBirth)} · ID {maskDocument(p.documentNumber)}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="mb-2 font-semibold">Price</h3>
        <ul className="space-y-1 text-sm">
          {booking.segments.map((s) => (
            <li key={s.flightId} className="flex justify-between gap-4">
              <span className="text-muted">
                {s.flightNumber} · {s.cabinClass} · fare <Money amount={s.fare} currency={booking.currency} inline approxClassName="hidden" /> per seat
              </span>
              <Money amount={s.subtotal} currency={booking.currency} />
            </li>
          ))}
          <li className="flex justify-between gap-4 border-t border-border pt-2 font-semibold">
            <span>Total ({booking.passengers.length} passenger{booking.passengers.length === 1 ? "" : "s"})</span>
            <Money amount={booking.totalAmount} currency={booking.currency} className="text-right" />
          </li>
        </ul>
        <p className="mt-1 text-xs text-muted">Infants under 2 travel on an adult&apos;s lap and pay 10% of the fare.</p>
      </div>
    </div>
  );
}

export function HotelBookingSummary({ booking }: { booking: HotelBooking }) {
  const h = booking.hotel;
  return (
    <div className="space-y-5">
      <div className="grid gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-lg border border-border p-4">
          <p className="text-muted">Check-in</p>
          <p className="font-semibold">{formatDate(booking.checkIn)}</p>
          {booking.checkInTime && <p className="text-muted">from {booking.checkInTime}</p>}
        </div>
        <div className="rounded-lg border border-border p-4">
          <p className="text-muted">Check-out</p>
          <p className="font-semibold">{formatDate(booking.checkOut)}</p>
          {booking.checkOutTime && <p className="text-muted">by {booking.checkOutTime}</p>}
        </div>
        <div className="rounded-lg border border-border p-4">
          <p className="text-muted">Hotel</p>
          <p className="font-semibold">{h.name ?? "Hotel"}</p>
          <p className="text-muted">{[h.address, h.city, h.country].filter(Boolean).join(", ")}</p>
        </div>
      </div>

      <div>
        <h3 className="mb-2 font-semibold">Rooms and price</h3>
        <ul className="space-y-2 text-sm">
          {booking.rooms.map((r) => (
            <li key={r.roomId} className="flex flex-wrap justify-between gap-2 rounded-lg border border-border px-4 py-2">
              <span>
                <span className="font-medium">
                  {r.type ?? "Room"} · Room {r.name}
                </span>
                <span className="block text-muted">
                  {guestsLabel(r.adults, r.children)} · <Money amount={r.pricePerNight} currency={booking.currency} inline approxClassName="hidden" /> × {booking.nights} night
                  {booking.nights === 1 ? "" : "s"}
                </span>
              </span>
              <Money amount={r.subtotal} currency={booking.currency} className="text-right font-medium" />
            </li>
          ))}
          <li className="flex justify-between gap-4 border-t border-border pt-2 font-semibold">
            <span>Total</span>
            <Money amount={booking.totalAmount} currency={booking.currency} className="text-right" />
          </li>
        </ul>
      </div>

      <div className="text-sm">
        <h3 className="mb-2 font-semibold">Cancellation policy</h3>
        <TierList tiers={booking.cancellationTiers} currency={booking.currency} total={booking.totalAmount} />
      </div>
    </div>
  );
}
