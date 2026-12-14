import { Money } from "@/components/bookings/Currency";
import type { BookingPolicies, FlightPolicies, HotelPolicies } from "@/lib/booking-types";
import { formatDate, formatDateTime } from "@/lib/format";
import { describeTier, policyTiers } from "@/lib/flight-types";

/**
 * PAY-02: the policies the user accepts before paying, written out in plain
 * sentences instead of raw data.
 */
export function PolicySummary({ policies }: { policies: BookingPolicies }) {
  return policies.bookingType === "flight" ? <FlightPolicyText policies={policies} /> : <HotelPolicyText policies={policies} />;
}

function FlightPolicyText({ policies }: { policies: FlightPolicies }) {
  return (
    <div className="space-y-4 text-sm">
      {policies.segments.map((s) => {
        const route = s.origin && s.destination ? `${s.origin.code} → ${s.destination.code}` : null;
        const tiers = policyTiers(s.cancellationPolicy);
        const bp = s.baggagePolicy;
        return (
          <section key={s.flightId} className="rounded-lg border border-border p-4">
            <h4 className="font-semibold">
              {s.flightNumber ?? "Flight"}
              {route && <span className="font-normal text-muted"> · {route}</span>}
              {s.airline && <span className="font-normal text-muted"> · {s.airline.name}</span>}
            </h4>
            {s.departureAt && <p className="text-muted">Departs {formatDateTime(s.departureAt)}</p>}
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                <strong>Cancellation:</strong>{" "}
                {tiers.length > 0 ? (
                  <>
                    you can cancel any time before departure. The refund depends on how many days are left:
                    <ul className="mt-1 list-[circle] pl-5">
                      {tiers.map((t) => (
                        <li key={t.daysBeforeDeparture}>{describeTier(t)}</li>
                      ))}
                      <li>Later than that: no refund</li>
                    </ul>
                    A round trip is cancelled as a whole using the outbound flight&apos;s tier.
                  </>
                ) : (
                  "the airline has not published a cancellation policy."
                )}
              </li>
              <li>
                <strong>Baggage:</strong>{" "}
                {bp ? (
                  bp.maxExtraBags > 0 ? (
                    <>
                      up to {bp.maxExtraBags} extra bag{bp.maxExtraBags === 1 ? "" : "s"} at <Money amount={bp.extraBagPrice} currency={policies.currency} inline /> each, on top of the cabin&apos;s free allowance.
                    </>
                  ) : (
                    "only the cabin's free allowance; extra bags aren't sold."
                  )
                ) : (
                  "the cabin's free allowance applies."
                )}
              </li>
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function TierList({ tiers, currency, total }: { tiers: HotelPolicies["cancellationTiers"]; currency?: string; total?: number }) {
  const sorted = [...tiers].sort((a, b) => b.daysBeforeCheckIn - a.daysBeforeCheckIn);
  if (sorted.length === 0) {
    return <p>This reservation is non-refundable: cancelling gives no money back.</p>;
  }
  return (
    <ul className="list-disc space-y-1 pl-5">
      {sorted.map((t) => (
        <li key={t.daysBeforeCheckIn}>
          Cancel {t.daysBeforeCheckIn === 0 ? "any day before check-in" : `${t.daysBeforeCheckIn}+ day${t.daysBeforeCheckIn === 1 ? "" : "s"} before check-in`}: {t.refundPercentage}% refund
          {currency && total !== undefined && t.refundPercentage > 0 && (
            <>
              {" "}(<Money amount={Math.round(total * t.refundPercentage) / 100} currency={currency} inline />)
            </>
          )}
        </li>
      ))}
      <li>Closer to check-in than any of these: no refund. Cancelling on or after the check-in day isn&apos;t possible.</li>
    </ul>
  );
}

function HotelPolicyText({ policies }: { policies: HotelPolicies }) {
  return (
    <div className="space-y-3 text-sm">
      <p>
        <strong>{policies.hotel?.name ?? "Hotel"}</strong>, {formatDate(policies.checkIn)} to {formatDate(policies.checkOut)}.
      </p>
      <ul className="list-disc space-y-1 pl-5">
        <li>Check-in from {policies.checkInTime ?? "the hotel's standard time"}; check-out by {policies.checkOutTime ?? "the hotel's standard time"}.</li>
      </ul>
      <div>
        <p className="font-semibold">Cancellation</p>
        <TierList tiers={policies.cancellationTiers} currency={policies.currency} total={policies.totalAmount} />
      </div>
    </div>
  );
}
