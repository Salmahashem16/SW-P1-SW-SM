"use client";

import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";

import { Button, ButtonLink } from "@/components/ui/Button";
import { formatDateTime } from "@/lib/format";
import { newFlightBookingPath } from "@/lib/routes";

/**
 * FLT-12 (a): on round-trip results, pick one outbound and one return
 * flight, then book them together. The selection stays on this page.
 */

export interface PickedFlight {
  id: string;
  flightNumber: string;
  route: string;
  departureAt: string;
  arrivalAt: string;
}

interface Selection {
  outbound: PickedFlight | null;
  inbound: PickedFlight | null;
  toggle: (leg: "outbound" | "return", flight: PickedFlight) => void;
}

const RoundTripContext = createContext<Selection | null>(null);

export function RoundTripProvider({
  cabinClass,
  pax,
  children,
}: {
  cabinClass?: string;
  pax: { adults?: string; children?: string; infants?: string };
  children: ReactNode;
}) {
  const [outbound, setOutbound] = useState<PickedFlight | null>(null);
  const [inbound, setInbound] = useState<PickedFlight | null>(null);

  const toggle: Selection["toggle"] = (leg, flight) => {
    const set = leg === "outbound" ? setOutbound : setInbound;
    set((current) => (current?.id === flight.id ? null : flight));
  };

  const order =
    outbound && inbound && new Date(inbound.departureAt) <= new Date(outbound.arrivalAt)
      ? "The return flight must leave after the outbound flight lands."
      : null;

  return (
    <RoundTripContext.Provider value={{ outbound, inbound, toggle }}>
      {children}
      <div className="sticky bottom-3 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-white p-4 shadow-lg" aria-live="polite">
        <div className="grid gap-1 text-sm sm:grid-cols-2 sm:gap-6">
          <Leg label="Outbound" flight={outbound} />
          <Leg label="Return" flight={inbound} />
        </div>
        <div className="flex flex-col items-end gap-1">
          {outbound && inbound && !order ? (
            <ButtonLink
              href={newFlightBookingPath({
                outboundFlightId: outbound.id,
                returnFlightId: inbound.id,
                cabinClass,
                adults: pax.adults,
                children: pax.children,
                infants: pax.infants,
              })}
            >
              Book round trip
            </ButtonLink>
          ) : (
            <Button disabled>Book round trip</Button>
          )}
          <span className="text-xs text-muted">{order ?? (!outbound || !inbound ? "Select one outbound and one return flight." : "")}</span>
        </div>
      </div>
    </RoundTripContext.Provider>
  );
}

function Leg({ label, flight }: { label: string; flight: PickedFlight | null }) {
  return (
    <p>
      <span className="text-muted">{label}: </span>
      {flight ? (
        <span className="font-medium">
          {flight.flightNumber} · {flight.route} · {formatDateTime(flight.departureAt)}
        </span>
      ) : (
        <span className="text-muted">not selected</span>
      )}
    </p>
  );
}

export function SelectFlightButton({ leg, flight }: { leg: "outbound" | "return"; flight: PickedFlight }) {
  const ctx = useContext(RoundTripContext);
  if (!ctx) return null;
  const selected = (leg === "outbound" ? ctx.outbound : ctx.inbound)?.id === flight.id;
  return (
    <Button variant={selected ? "primary" : "secondary"} aria-pressed={selected} onClick={() => ctx.toggle(leg, flight)}>
      {selected ? "✓ Selected" : leg === "outbound" ? "Select outbound" : "Select return"}
    </Button>
  );
}
