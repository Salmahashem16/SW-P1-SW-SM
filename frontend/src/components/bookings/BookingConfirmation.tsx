"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { BookingLoadError, useBooking } from "@/components/bookings/BookingDetails";
import { Money } from "@/components/bookings/Currency";
import { Facts } from "@/components/bookings/BookingBits";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { LoadingState, Spinner } from "@/components/ui/Loading";
import { Card } from "@/components/ui/PageHeader";
import { api } from "@/lib/api";
import type { BookingKind, FlightBooking, HotelBooking, Payment } from "@/lib/booking-types";
import { bookingTitle, isFlightBooking } from "@/lib/booking-types";
import { formatDate, formatDateTime } from "@/lib/format";
import { bookingDocumentPath, bookingPath, ROUTES } from "@/lib/routes";

const POLL_MS = 2000;
const GIVE_UP_MS = 90_000;

/**
 * FLT-23 / HTL-17: the page after paying. Stripe's answer in the browser is
 * not proof of payment, so this waits for the backend (webhook) to confirm
 * the booking, then shows the reference and the e-ticket / voucher.
 */
export function BookingConfirmation({ kind }: { kind: BookingKind }) {
  const { booking, error, reload } = useBooking(kind);
  const paymentId = useSearchParams().get("paymentId");
  const [payment, setPayment] = useState<Payment | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const started = useRef<number | null>(null);

  const waiting = booking?.status === "pendingPayment" && payment?.status !== "failed" && payment?.status !== "cancelled";

  useEffect(() => {
    if (!waiting || timedOut) return;
    started.current ??= Date.now();
    const handle = window.setInterval(async () => {
      await reload();
      if (paymentId && /^[a-f\d]{24}$/i.test(paymentId)) {
        try {
          setPayment(await api<Payment>(`/payments/${paymentId}`));
        } catch {
          // keep polling the booking
        }
      }
      if (Date.now() - (started.current ?? Date.now()) > GIVE_UP_MS) setTimedOut(true);
    }, POLL_MS);
    return () => window.clearInterval(handle);
  }, [waiting, timedOut, reload, paymentId]);

  if (error) return <BookingLoadError error={error} />;
  if (!booking) return <LoadingState label="Loading your booking…" />;

  const details = bookingPath(kind, booking.id);

  if (booking.status === "pendingPayment") {
    if (payment?.status === "failed" || payment?.status === "cancelled") {
      return (
        <div className="mx-auto max-w-xl space-y-4">
          <Alert tone="error" title="Payment not completed">
            {payment.failureReason ?? "The payment didn't go through."} You can try again while the hold lasts.
          </Alert>
          <ButtonLink href={details}>Back to payment</ButtonLink>
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Card className="text-center">
          {timedOut ? (
            <>
              <h1 className="text-xl font-semibold">Still confirming your payment</h1>
              <p className="mt-2 text-sm text-muted">
                This is taking longer than usual. You&apos;ll get a notification as soon as the booking is confirmed; you won&apos;t be charged twice.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <ButtonLink href={details} variant="secondary">
                  Booking details
                </ButtonLink>
              </div>
            </>
          ) : (
            <>
              <Spinner className="mx-auto h-8 w-8" />
              <h1 className="mt-4 text-xl font-semibold">Confirming your payment…</h1>
              <p className="mt-2 text-sm text-muted">Please keep this page open. This usually takes a few seconds.</p>
            </>
          )}
        </Card>
      </div>
    );
  }

  if (booking.status === "expired") {
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <Alert tone="error" title="The hold expired before payment was confirmed">
          If you were charged, the amount is refunded automatically.
        </Alert>
        <ButtonLink href={kind === "flight" ? ROUTES.flights : ROUTES.hotels}>Search again</ButtonLink>
      </div>
    );
  }

  const docLabel = kind === "flight" ? "e-ticket" : "voucher";
  const facts: [string, React.ReactNode][] = isFlightBooking(booking)
    ? flightFacts(booking)
    : hotelFacts(booking);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card className="text-center">
        <div aria-hidden className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success/10 text-3xl text-success-dark">
          ✓
        </div>
        <h1 className="mt-4 text-2xl font-bold">{booking.status === "cancelled" ? "Booking cancelled" : "You're booked!"}</h1>
        <p className="mt-1 text-muted">{bookingTitle(booking)}</p>
        {booking.bookingReference && (
          <p className="mt-4 text-sm text-muted">
            Booking reference
            <span className="mt-1 block font-mono text-3xl font-bold tracking-widest text-foreground">{booking.bookingReference}</span>
          </p>
        )}
      </Card>

      <Card>
        <Facts
          items={[
            ...facts,
            ["Total paid", <Money key="m" amount={booking.totalAmount} currency={booking.currency} />],
            ["Confirmed", formatDateTime(booking.confirmedAt)],
          ]}
        />
        <p className="mt-4 text-sm text-muted">A confirmation was also added to your notifications.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          {booking.status !== "cancelled" && <ButtonLink href={bookingDocumentPath(kind, booking.id)}>View &amp; print {docLabel}</ButtonLink>}
          <ButtonLink href={details} variant="secondary">
            Manage booking
          </ButtonLink>
          <Link href={ROUTES.myBookings} className="self-center px-2 text-sm font-medium text-primary hover:underline">
            All my bookings
          </Link>
        </div>
      </Card>
    </div>
  );
}

function flightFacts(b: FlightBooking): [string, React.ReactNode][] {
  const first = b.segments[0];
  return [
    ["Flights", b.segments.map((s) => s.flightNumber).join(" / ")],
    ["Departure", first?.departureAt ? formatDateTime(first.departureAt) : "—"],
    ["Passengers", b.passengers.map((p) => `${p.firstName} ${p.lastName}`).join(", ")],
  ];
}

function hotelFacts(b: HotelBooking): [string, React.ReactNode][] {
  return [
    ["Stay", `${formatDate(b.checkIn)} – ${formatDate(b.checkOut)} (${b.nights} night${b.nights === 1 ? "" : "s"})`],
    ["Rooms", b.rooms.map((r) => r.name).join(", ")],
  ];
}
