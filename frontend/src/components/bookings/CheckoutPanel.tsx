"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { CurrencyNote, Money } from "@/components/bookings/Currency";
import { HoldCountdown, useHoldSeconds } from "@/components/bookings/BookingBits";
import { PolicySummary } from "@/components/bookings/PolicySummary";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Loading";
import { api, ApiError } from "@/lib/api";
import type { AnyBooking, BookingKind, BookingPolicies, Payment } from "@/lib/booking-types";
import { formatMoney } from "@/lib/format";
import { bookingConfirmationPath } from "@/lib/routes";

const StripeCardForm = dynamic(() => import("./StripeCardForm"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center gap-2 py-6 text-sm text-muted">
      <Spinner className="h-4 w-4" /> Loading secure payment form…
    </div>
  ),
});

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.messages.join(" ") : fallback);

/**
 * PAY-02 then PAY-01 for a Pending Payment booking: read and accept the
 * policies, then pay with Stripe while the hold lasts. On success it goes to
 * the confirmation page, which waits for the backend to confirm.
 */
export function CheckoutPanel({
  kind,
  booking,
  onExpired,
}: {
  kind: BookingKind;
  booking: AnyBooking;
  onExpired: () => void;
}) {
  const router = useRouter();
  const [policies, setPolicies] = useState<BookingPolicies | null>(null);
  const [checked, setChecked] = useState(false);
  const [accepted, setAccepted] = useState(Boolean(booking.policiesAcceptedAt));
  const [payment, setPayment] = useState<Payment | null>(null);
  const [busy, setBusy] = useState<"accept" | "pay" | "retry" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seconds = useHoldSeconds(booking.holdExpiresAt);
  const expired = seconds === 0;

  useEffect(() => {
    let alive = true;
    api<BookingPolicies>(`/bookings/${kind}/${booking.id}/policies`)
      .then((p) => {
        if (alive) setPolicies(p);
      })
      .catch((e: unknown) => {
        if (alive) setError(message(e, "Could not load the booking policies"));
      });
    return () => {
      alive = false;
    };
  }, [kind, booking.id]);

  const accept = async () => {
    setBusy("accept");
    setError(null);
    try {
      await api(`/bookings/${kind}/${booking.id}/accept-policies`, { method: "POST" });
      setAccepted(true);
    } catch (e) {
      setError(message(e, "Could not save your acceptance"));
    } finally {
      setBusy(null);
    }
  };

  const startPayment = async () => {
    setBusy("pay");
    setError(null);
    try {
      setPayment(await api<Payment>("/payments", { method: "POST", body: { bookingType: kind, bookingId: booking.id } }));
    } catch (e) {
      setError(message(e, "Could not start the payment"));
    } finally {
      setBusy(null);
    }
  };

  const retry = async () => {
    if (!payment) return;
    setBusy("retry");
    setError(null);
    try {
      setPayment(await api<Payment>(`/payments/${payment.id}/retry`, { method: "POST" }));
    } catch (e) {
      setError(message(e, "Could not restart the payment"));
    } finally {
      setBusy(null);
    }
  };

  const goToConfirmation = useCallback(() => {
    if (payment) router.push(bookingConfirmationPath(kind, booking.id, payment.id));
  }, [booking.id, kind, payment, router]);

  const returnUrl =
    typeof window === "undefined" || !payment
      ? ""
      : `${window.location.origin}${bookingConfirmationPath(kind, booking.id, payment.id)}`;

  return (
    <div className="space-y-5">
      <HoldCountdown holdExpiresAt={booking.holdExpiresAt} onExpire={onExpired} />

      <section className="space-y-3">
        <h3 className="text-base font-semibold">1. Review the policies</h3>
        {!policies && !error && <p className="text-sm text-muted">Loading policies…</p>}
        {policies && <PolicySummary policies={policies} />}
        {policies &&
          (accepted ? (
            <Alert tone="success">You accepted these policies.</Alert>
          ) : (
            <div className="space-y-3">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-primary" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
                I have read and agree to the cancellation and {kind === "flight" ? "baggage" : "check-in"} policies above.
              </label>
              <Button onClick={accept} disabled={!checked || expired} loading={busy === "accept"}>
                Accept and continue
              </Button>
            </div>
          ))}
      </section>

      <section className="space-y-3">
        <h3 className={`text-base font-semibold ${accepted ? "" : "text-muted"}`}>2. Pay</h3>
        <div className="flex items-baseline justify-between rounded-lg bg-surface px-4 py-3">
          <span className="text-sm text-muted">Total to pay</span>
          <Money amount={booking.totalAmount} currency={booking.currency} className="text-right text-lg font-bold" />
        </div>
        <CurrencyNote />

        {accepted && !payment && (
          <Button onClick={startPayment} loading={busy === "pay"} disabled={expired}>
            Continue to payment
          </Button>
        )}

        {payment && payment.status === "succeeded" && (
          <Alert tone="success">
            This booking is already paid.{" "}
            <button type="button" className="font-semibold underline" onClick={goToConfirmation}>
              See the confirmation
            </button>
          </Alert>
        )}

        {payment && payment.status !== "succeeded" && (
          <>
            {payment.status === "failed" && payment.failureReason && <Alert tone="error">Last attempt failed: {payment.failureReason}</Alert>}
            {payment.clientSecret ? (
              <StripeCardForm
                clientSecret={payment.clientSecret}
                returnUrl={returnUrl}
                amountLabel={formatMoney(payment.amount, payment.currency)}
                disabled={expired}
                onSucceeded={goToConfirmation}
              />
            ) : (
              <Button variant="secondary" onClick={retry} loading={busy === "retry"} disabled={expired}>
                Get a new payment form
              </Button>
            )}
          </>
        )}
      </section>

      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
