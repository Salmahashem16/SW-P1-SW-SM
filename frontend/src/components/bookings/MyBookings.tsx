"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { BookingStatusBadge, useHoldSeconds } from "@/components/bookings/BookingBits";
import { Money } from "@/components/bookings/Currency";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { Pagination } from "@/components/ui/Pagination";
import { api, ApiError } from "@/lib/api";
import type { AnyBooking, BookingGroup, BookingKind, FlightBooking, HotelBooking, Payment } from "@/lib/booking-types";
import { BOOKING_GROUPS, bookingTitle, isFlightBooking } from "@/lib/booking-types";
import { formatDate, formatDateTime } from "@/lib/format";
import type { Paginated } from "@/lib/types";
import {
  bookingConfirmationPath,
  bookingPath,
  newFlightBookingPath,
  newHotelBookingPath,
  ROUTES,
} from "@/lib/routes";

type TypeFilter = "all" | BookingKind;
const TYPES: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "flight", label: "Flights" },
  { value: "hotel", label: "Hotels" },
];
const PAGE_SIZE = 10;

/**
 * FLT-25 / HTL-20: My bookings with Upcoming / Past / Cancelled tabs and a
 * flights / hotels filter. The tab and filter live in the URL so they
 * survive a refresh and can be linked to.
 */
export function MyBookings() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const group = (BOOKING_GROUPS.some((g) => g.value === params.get("tab")) ? params.get("tab") : "upcoming") as BookingGroup;
  const type = (TYPES.some((t) => t.value === params.get("type")) ? params.get("type") : "all") as TypeFilter;

  const setQuery = (next: Record<string, string>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) q.set(k, v);
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  return (
    <div className="space-y-6">
      <LegacyLinks />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Booking status" className="inline-flex rounded-lg border border-border bg-white p-1">
          {BOOKING_GROUPS.map((g) => (
            <button
              key={g.value}
              role="tab"
              type="button"
              aria-selected={group === g.value}
              onClick={() => setQuery({ tab: g.value })}
              className={`rounded-md px-4 py-1.5 text-sm font-medium ${group === g.value ? "bg-primary text-white" : "text-muted hover:text-foreground"}`}
            >
              {g.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">Show</span>
          <select
            className="rounded-lg border border-border bg-white px-3 py-1.5 text-sm"
            value={type}
            onChange={(e) => setQuery({ type: e.target.value })}
          >
            {TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {type !== "hotel" && <BookingSection key={`f-${group}`} kind="flight" group={group} showHeading={type === "all"} />}
      {type !== "flight" && <BookingSection key={`h-${group}`} kind="hotel" group={group} showHeading={type === "all"} />}
    </div>
  );
}

function BookingSection({ kind, group, showHeading }: { kind: BookingKind; group: BookingGroup; showHeading: boolean }) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<AnyBooking> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const path = kind === "flight" ? "/flight-bookings" : "/hotel-bookings";
    api<Paginated<AnyBooking>>(`${path}?group=${group}&page=${page}&limit=${PAGE_SIZE}`)
      .then((result) => {
        if (!alive) return;
        setData(result);
        setError(null);
      })
      .catch((e: unknown) => {
        if (alive) setError(e instanceof ApiError ? e.message : "Could not load your bookings");
      });
    return () => {
      alive = false;
    };
  }, [kind, group, page]);

  const label = kind === "flight" ? "Flights" : "Hotels";
  return (
    <section aria-label={label} className="space-y-3">
      {showHeading && (
        <h2 className="text-lg font-semibold">
          {label}
          {data && <span className="ml-2 text-sm font-normal text-muted">({data.total})</span>}
        </h2>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {!data && !error && <TableSkeleton rows={2} />}
      {data && data.items.length === 0 && (
        <EmptyState
          icon={kind === "flight" ? "✈" : "🏨"}
          title={`No ${group} ${kind === "flight" ? "flight bookings" : "hotel stays"}`}
          message={group === "upcoming" ? "When you book, your trips show up here." : undefined}
          action={
            group === "upcoming" ? (
              <ButtonLink href={kind === "flight" ? ROUTES.flights : ROUTES.hotels} variant="secondary">
                {kind === "flight" ? "Search flights" : "Search hotels"}
              </ButtonLink>
            ) : undefined
          }
        />
      )}
      {data && data.items.length > 0 && (
        <ul className="space-y-3">
          {data.items.map((b) => (
            <BookingRow key={b.id} kind={kind} booking={b} />
          ))}
        </ul>
      )}
      {data && <Pagination page={data.page} totalPages={data.totalPages} total={data.total} onPageChange={setPage} />}
    </section>
  );
}

function BookingRow({ kind, booking }: { kind: BookingKind; booking: AnyBooking }) {
  const seconds = useHoldSeconds(booking.status === "pendingPayment" ? booking.holdExpiresAt : null);
  const when = isFlightBooking(booking) ? flightWhen(booking) : hotelWhen(booking);

  return (
    <li>
      <Link
        href={bookingPath(kind, booking.id)}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white p-4 shadow-sm hover:border-primary/50"
      >
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{bookingTitle(booking)}</span>
            <BookingStatusBadge status={booking.status} />
          </span>
          <span className="block text-sm text-muted">{when}</span>
          <span className="block text-xs text-muted">
            {booking.bookingReference ? (
              <>
                Ref <span className="font-mono">{booking.bookingReference}</span>
              </>
            ) : (
              `Created ${formatDateTime(booking.createdAt)}`
            )}
            {booking.status === "cancelled" && booking.refundStatus !== "none" && ` · refund ${booking.refundStatus}`}
          </span>
        </span>
        <span className="text-right">
          <Money amount={booking.totalAmount} currency={booking.currency} className="font-semibold" />
          {seconds !== null && seconds > 0 && (
            <span className="block text-xs font-medium text-warning-dark">
              Pay within {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} →
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

function flightWhen(b: FlightBooking) {
  const first = b.segments[0];
  const last = b.segments[b.segments.length - 1];
  const out = first?.departureAt ? formatDate(first.departureAt) : formatDate(b.departureAt);
  const back = b.segments.length > 1 && last?.departureAt ? ` – ${formatDate(last.departureAt)}` : "";
  return `${out}${back} · ${b.passengers.length} passenger${b.passengers.length === 1 ? "" : "s"} · ${b.segments.map((s) => s.flightNumber).join(" / ")}`;
}

function hotelWhen(b: HotelBooking) {
  return `${formatDate(b.checkIn)} – ${formatDate(b.checkOut)} · ${b.rooms.length} room${b.rooms.length === 1 ? "" : "s"}${b.hotel.city ? ` · ${b.hotel.city}` : ""}`;
}

/**
 * Links built before the dedicated pages existed (/bookings?flightId=…,
 * ?hotelId=…, and Stripe's ?paymentId=… return) forward to the new ones.
 */
function LegacyLinks() {
  const params = useSearchParams();
  const router = useRouter();
  const flightId = params.get("flightId");
  const hotelId = params.get("hotelId");
  const paymentId = params.get("paymentId");

  useEffect(() => {
    if (flightId) {
      router.replace(newFlightBookingPath({ outboundFlightId: flightId, cabinClass: params.get("cabinClass") ?? undefined }));
    } else if (hotelId) {
      const rooms = (params.get("rooms") ?? params.get("roomId") ?? "").split(",").filter(Boolean);
      router.replace(
        newHotelBookingPath({ hotelId, checkIn: params.get("checkIn") ?? "", checkOut: params.get("checkOut") ?? "", roomIds: rooms }),
      );
    } else if (paymentId && /^[a-f\d]{24}$/i.test(paymentId)) {
      api<Payment>(`/payments/${paymentId}`)
        .then((p) => router.replace(bookingConfirmationPath(p.bookingType, p.bookingId, p.id)))
        .catch(() => router.replace(ROUTES.myBookings));
    }
  }, [flightId, hotelId, paymentId, params, router]);

  return null;
}
