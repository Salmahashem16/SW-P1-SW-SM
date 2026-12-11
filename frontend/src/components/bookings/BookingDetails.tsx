"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/auth/AuthProvider";
import { BookingStatusBadge } from "@/components/bookings/BookingBits";
import { FlightBookingSummary, HotelBookingSummary } from "@/components/bookings/BookingSummary";
import { CancelBookingPanel } from "@/components/bookings/CancelBookingPanel";
import { CheckoutPanel } from "@/components/bookings/CheckoutPanel";
import { RefundStatusCard } from "@/components/bookings/RefundStatusCard";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { LoadingState } from "@/components/ui/Loading";
import { Card, PageHeader } from "@/components/ui/PageHeader";
import { api, ApiError } from "@/lib/api";
import type { AnyBooking, BookingKind, FlightBooking, HotelBooking } from "@/lib/booking-types";
import { bookingTitle } from "@/lib/booking-types";
import { formatDateTime } from "@/lib/format";
import { bookingDocumentPath, ROUTES } from "@/lib/routes";

export function useBooking(kind: BookingKind) {
  const { id } = useParams<{ id: string }>();
  const [booking, setBooking] = useState<AnyBooking | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const fetchBooking = useCallback(
    () => api<AnyBooking>(`/${kind === "flight" ? "flight-bookings" : "hotel-bookings"}/${encodeURIComponent(id)}`),
    [id, kind],
  );
  const toError = (e: unknown) => (e instanceof ApiError ? e : new ApiError(0, ["Could not load the booking"]));

  const reload = useCallback(async () => {
    try {
      const data = await fetchBooking();
      setBooking(data);
      setError(null);
      return data;
    } catch (e) {
      setError(toError(e));
      return null;
    }
  }, [fetchBooking]);

  useEffect(() => {
    let alive = true;
    fetchBooking()
      .then((data) => {
        if (alive) setBooking(data);
      })
      .catch((e: unknown) => {
        if (alive) setError(toError(e));
      });
    return () => {
      alive = false;
    };
  }, [fetchBooking]);

  return { id, booking, error, reload };
}

export function BookingLoadError({ error }: { error: ApiError }) {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Alert tone="error" title={error.status === 404 ? "Booking not found" : "Could not load this booking"}>
        {error.status === 404 ? "It doesn't exist or belongs to another account." : error.message}
      </Alert>
      <ButtonLink href={ROUTES.myBookings} variant="secondary">
        Back to my bookings
      </ButtonLink>
    </div>
  );
}

/**
 * FLT-25 / HTL-20 booking details at /bookings/flights/:id and
 * /bookings/hotels/:id, the pages the backend's notifications link to
 * (GEN-01). Pending bookings show checkout; confirmed ones the reference,
 * e-ticket/voucher and cancellation; cancelled ones the refund.
 */
export function BookingDetails({ kind }: { kind: BookingKind }) {
  const { booking, error, reload } = useBooking(kind);
  const { user } = useAuth();
  // Admins can open any booking (ACC-17) but only its owner pays or cancels.
  const owner = user?.role === "registeredUser";

  if (error) return <BookingLoadError error={error} />;
  if (!booking) return <LoadingState label="Loading booking…" />;

  const paid = booking.status === "confirmed" || booking.status === "completed";
  const docLabel = kind === "flight" ? "e-ticket" : "voucher";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href={ROUTES.myBookings} className="text-sm font-medium text-primary hover:underline">
        ← My bookings
      </Link>
      <PageHeader
        title={bookingTitle(booking)}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <BookingStatusBadge status={booking.status} />
            {booking.bookingReference ? (
              <span>
                Reference <span className="font-mono font-semibold text-foreground">{booking.bookingReference}</span>
              </span>
            ) : (
              <span>Booked {formatDateTime(booking.createdAt)}</span>
            )}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => void reload()}>
              Refresh
            </Button>
            {paid && (
              <ButtonLink href={bookingDocumentPath(kind, booking.id)} size="sm">
                View &amp; print {docLabel}
              </ButtonLink>
            )}
          </>
        }
      />

      {booking.status === "pendingPayment" && owner && (
        <Card>
          <h2 className="mb-4 text-lg font-semibold">Complete your booking</h2>
          <CheckoutPanel kind={kind} booking={booking} onExpired={() => void reload()} />
        </Card>
      )}

      {booking.status === "expired" && (
        <Alert tone="warning" title="This hold expired">
          Payment wasn&apos;t completed within 10 minutes, so the {kind === "flight" ? "seats" : "rooms"} were released.{" "}
          <Link className="font-semibold underline" href={kind === "flight" ? ROUTES.flights : ROUTES.hotels}>
            Search again
          </Link>
          .
        </Alert>
      )}

      {booking.status === "confirmed" && (
        <Alert tone="success" title="Booking confirmed">
          Your {docLabel} is ready to view and print. Show the reference {booking.bookingReference} at{" "}
          {kind === "flight" ? "check-in" : "the front desk"}.
        </Alert>
      )}

      <Card>
        {kind === "flight" ? (
          <FlightBookingSummary booking={booking as FlightBooking} />
        ) : (
          <HotelBookingSummary booking={booking as HotelBooking} />
        )}
      </Card>

      {booking.status === "confirmed" && owner && (
        <CancelBookingPanel kind={kind} booking={booking} onCancelled={async () => void (await reload())} />
      )}
      <RefundStatusCard booking={booking} />
    </div>
  );
}
