"use client";

import { useEffect, useState } from "react";

import { Money } from "@/components/bookings/Currency";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { api, ApiError } from "@/lib/api";
import type {
  AnyBooking,
  BookingKind,
  FlightCancellationPreview,
  HotelCancellationPreview,
} from "@/lib/booking-types";
import { formatDateTime } from "@/lib/format";

type Preview =
  | { kind: "flight"; data: FlightCancellationPreview }
  | { kind: "hotel"; data: HotelCancellationPreview };

/**
 * FLT-26 / HTL-21: before cancelling, show how much comes back and until
 * when cancelling is possible, then ask for confirmation (GEN-03).
 */
export function CancelBookingPanel({
  kind,
  booking,
  onCancelled,
}: {
  kind: BookingKind;
  booking: AnyBooking;
  onCancelled: () => Promise<void> | void;
}) {
  const toast = useToast();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const base = kind === "flight" ? "/flight-bookings" : "/hotel-bookings";

  useEffect(() => {
    let alive = true;
    api<FlightCancellationPreview | HotelCancellationPreview>(`${base}/${booking.id}/cancellation-preview`)
      .then((data) => {
        if (alive) setPreview({ kind, data } as Preview);
      })
      .catch((e: unknown) => {
        // The hotel preview answers 400 once cancelling is no longer allowed.
        if (alive) setError(e instanceof ApiError ? e.message : "Could not load the cancellation terms");
      });
    return () => {
      alive = false;
    };
  }, [base, booking.id, kind]);

  if (booking.status !== "confirmed") return null;

  const eligible = preview ? (preview.kind === "flight" ? preview.data.eligible : true) : false;
  const refundAmount = preview?.data.refundAmount ?? 0;
  const refundPercentage = preview?.data.refundPercentage ?? 0;

  return (
    <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
      <h3 className="font-semibold">Cancel this booking</h3>
      {!preview && !error && <p className="text-muted">Checking the cancellation terms…</p>}
      {error && <Alert tone="info">{error}</Alert>}

      {preview?.kind === "flight" && (
        <>
          {preview.data.eligible ? (
            <p>
              If you cancel now you get <Money amount={refundAmount} currency={booking.currency} inline className="font-semibold" /> back ({refundPercentage}% of
              the total).
            </p>
          ) : (
            <Alert tone="warning">{preview.data.reason ?? "This booking can no longer be cancelled online."}</Alert>
          )}
          {preview.data.deadline && (
            <p className="text-muted">Cancellation deadline: {formatDateTime(preview.data.deadline)}.</p>
          )}
          {preview.data.segments.length > 1 && (
            <ul className="list-disc space-y-1 pl-5 text-muted">
              {preview.data.segments.map((s) => (
                <li key={s.flightId}>
                  {s.flightNumber}: {s.refundPercentage ?? 0}% refund
                  {s.deadline && `, cancel before ${formatDateTime(s.deadline)}`}
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {preview?.kind === "hotel" && (
        <>
          <p>
            If you cancel now ({preview.data.daysBeforeCheckIn} day{preview.data.daysBeforeCheckIn === 1 ? "" : "s"} before check-in) you get{" "}
            <Money amount={refundAmount} currency={booking.currency} inline className="font-semibold" /> back ({refundPercentage}% of the total).
          </p>
          {refundAmount === 0 && <p className="text-muted">No refund tier applies this close to check-in.</p>}
        </>
      )}

      <Button variant="danger" disabled={!eligible} onClick={() => setOpen(true)}>
        Cancel booking
      </Button>

      <ConfirmDialog
        open={open}
        title="Cancel this booking?"
        confirmLabel="Yes, cancel booking"
        message={
          <>
            This can&apos;t be undone.{" "}
            {refundAmount > 0 ? (
              <>
                <Money amount={refundAmount} currency={booking.currency} inline className="font-semibold text-foreground" /> will be refunded to your card.
              </>
            ) : (
              "No money will be refunded."
            )}
          </>
        }
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          try {
            await api(`${base}/${booking.id}/cancel`, { method: "POST" });
          } catch (e) {
            throw new Error(e instanceof ApiError ? e.messages.join(" ") : "Could not cancel the booking");
          }
          toast.success(refundAmount > 0 ? "Booking cancelled. Your refund is on its way." : "Booking cancelled.");
          await onCancelled();
        }}
      />
    </div>
  );
}
