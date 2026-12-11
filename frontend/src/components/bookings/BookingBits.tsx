"use client";

import { useEffect, useState } from "react";

import { Badge, statusTone } from "@/components/ui/Badge";
import { REFUND_STATUS_LABELS } from "@/lib/booking-types";
import type { RefundStatus } from "@/lib/booking-types";
import { BOOKING_STATUS_LABELS } from "@/lib/format";
import type { BookingStatus } from "@/lib/types";

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  return <Badge tone={statusTone(status)}>{BOOKING_STATUS_LABELS[status] ?? status}</Badge>;
}

export function RefundStatusBadge({ status }: { status: RefundStatus }) {
  const tone = status === "refunded" ? "success" : status === "failed" ? "danger" : status === "pending" ? "warning" : "neutral";
  return <Badge tone={tone}>{REFUND_STATUS_LABELS[status]}</Badge>;
}

/** The current time, ticking every second while mounted. */
export function useNow(intervalMs = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const handle = window.setInterval(tick, intervalMs);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(handle);
    };
  }, [intervalMs]);
  return now;
}

/** Seconds left on a hold, or null while unknown. 0 once expired. */
export function useHoldSeconds(holdExpiresAt: string | null): number | null {
  const now = useNow();
  if (!holdExpiresAt || now === null) return null;
  return Math.max(0, Math.floor((new Date(holdExpiresAt).getTime() - now) / 1000));
}

/** FLT-22 / HTL-18: the 10-minute hold, counting down. */
export function HoldCountdown({ holdExpiresAt, onExpire }: { holdExpiresAt: string | null; onExpire?: () => void }) {
  const seconds = useHoldSeconds(holdExpiresAt);
  const expired = seconds === 0;

  useEffect(() => {
    if (expired) onExpire?.();
  }, [expired, onExpire]);

  if (seconds === null) return null;
  if (expired) {
    return (
      <p role="status" className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm font-medium text-danger-dark">
        The hold has expired and the seats or rooms were released. Please book again.
      </p>
    );
  }
  const urgent = seconds < 120;
  return (
    <p
      role="timer"
      aria-live={urgent ? "assertive" : "off"}
      className={`rounded-lg border px-4 py-3 text-sm font-medium ${urgent ? "border-danger/30 bg-danger/5 text-danger-dark" : "border-warning/40 bg-warning/10 text-warning-dark"}`}
    >
      Held for you for {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} — finish payment before the timer runs out.
    </p>
  );
}

/** "2 adults, 1 child (age 7)". */
export function guestsLabel(adults: number, children: number[]): string {
  const parts = [`${adults} adult${adults === 1 ? "" : "s"}`];
  if (children.length) {
    parts.push(`${children.length} child${children.length === 1 ? "" : "ren"} (age${children.length === 1 ? "" : "s"} ${children.join(", ")})`);
  }
  return parts.join(", ");
}

/** A small label/value list used on summaries, tickets and vouchers. */
export function Facts({ items, className = "" }: { items: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={`grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 ${className}`}>
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
