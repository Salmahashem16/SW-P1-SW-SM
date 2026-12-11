"use client";

import { useCallback, useEffect, useState } from "react";

import { Money } from "@/components/bookings/Currency";
import { RefundStatusBadge } from "@/components/bookings/BookingBits";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { api, ApiError } from "@/lib/api";
import type { AnyBooking, Refund } from "@/lib/booking-types";
import { formatDateTime } from "@/lib/format";

/**
 * PAY-03: refund status for a cancelled booking. Uses the refundId the
 * booking already stores; nothing to type.
 */
export function RefundStatusCard({ booking }: { booking: AnyBooking }) {
  const [refund, setRefund] = useState<Refund | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refundId = booking.refundId;
  const fetchRefund = useCallback(() => api<Refund>(`/refunds/${encodeURIComponent(refundId ?? "")}`), [refundId]);
  const toMessage = (e: unknown) => (e instanceof ApiError ? e.message : "Could not load the refund status");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setRefund(await fetchRefund());
    } catch (e) {
      setError(toMessage(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!refundId) return;
    let alive = true;
    fetchRefund()
      .then((r) => {
        if (alive) setRefund(r);
      })
      .catch((e: unknown) => {
        if (alive) setError(toMessage(e));
      });
    return () => {
      alive = false;
    };
  }, [refundId, fetchRefund]);

  if (booking.status !== "cancelled") return null;

  return (
    <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Refund</h3>
        <RefundStatusBadge status={booking.refundStatus} />
      </div>
      {booking.refundStatus === "none" ? (
        <p className="text-muted">No refund applies to this cancellation under the policy you accepted.</p>
      ) : (
        <>
          <p>
            Amount: <Money amount={booking.refundAmount} currency={booking.currency} inline className="font-semibold" />
            {booking.refundPercentage !== null && <span className="text-muted"> ({booking.refundPercentage}% of the total)</span>}
          </p>
          {!booking.refundId && booking.refundStatus === "pending" && (
            <p className="text-muted">The refund is being issued to your card. This page updates when the payment provider confirms it.</p>
          )}
          {refund && (
            <p className="text-muted">
              Provider status: <span className="font-medium text-foreground">{refund.status}</span> · issued {formatDateTime(refund.createdAt)} · reference{" "}
              <span className="font-mono">{refund.id}</span>
            </p>
          )}
          {error && <Alert tone="warning">{error}</Alert>}
          {booking.refundId && (
            <Button variant="secondary" size="sm" onClick={() => void load()} loading={loading}>
              Refresh refund status
            </Button>
          )}
        </>
      )}
    </div>
  );
}
