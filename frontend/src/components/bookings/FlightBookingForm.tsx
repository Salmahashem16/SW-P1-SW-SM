"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { CurrencyNote, Money } from "@/components/bookings/Currency";
import { useDebouncedQuote } from "@/components/bookings/useDebouncedQuote";
import { Alert, ErrorList } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { SelectField, TextField } from "@/components/ui/FormField";
import { LoadingState } from "@/components/ui/Loading";
import { Card, PageHeader } from "@/components/ui/PageHeader";
import { api, ApiError } from "@/lib/api";
import type { FlightBooking, FlightQuote, PassengerType } from "@/lib/booking-types";
import { PASSENGER_TYPE_LABELS } from "@/lib/booking-types";
import { CABIN_CLASSES, describeTier, formatAirportTime, formatFlightDuration, policyTiers } from "@/lib/flight-types";
import type { CabinClass, FlightDetails } from "@/lib/flight-types";
import {
  blankPassenger,
  derivedTypes,
  groupError,
  MAX_PASSENGERS,
  validatePassenger,
} from "@/lib/passengers";
import type { PassengerDraft, PassengerErrors } from "@/lib/passengers";
import { bookingPath, ROUTES } from "@/lib/routes";

const OBJECT_ID = /^[a-f\d]{24}$/i;
const count = (v: string | null, min: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min ? Math.min(n, MAX_PASSENGERS) : min;
};

/**
 * FLT-19 / FLT-12 / FLT-21 / FLT-22: passenger details and a price summary
 * for the flight(s) picked in search, then hold the seats. Flights come
 * from the URL (?outbound=…&return=…); nothing is typed by hand.
 */
export function FlightBookingForm() {
  const params = useSearchParams();
  const outboundId = params.get("outbound") ?? "";
  const returnId = params.get("return") ?? "";

  if (!OBJECT_ID.test(outboundId) || (returnId && !OBJECT_ID.test(returnId))) {
    return (
      <EmptyState
        icon="✈"
        title="Choose a flight first"
        message="Search for flights, then press Book on a one-way flight, or pick an outbound and a return flight for a round trip."
        action={<ButtonLink href={ROUTES.flights}>Search flights</ButtonLink>}
      />
    );
  }
  return <FlightForm key={`${outboundId}-${returnId}`} outboundId={outboundId} returnId={returnId || null} />;
}

function FlightForm({ outboundId, returnId }: { outboundId: string; returnId: string | null }) {
  const params = useSearchParams();
  const router = useRouter();
  const [flights, setFlights] = useState<FlightDetails[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const initial = useMemo(() => {
    const adults = count(params.get("adults"), 1);
    const children = count(params.get("children"), 0);
    const infants = count(params.get("infants"), 0);
    const plan: PassengerType[] = [
      ...Array<PassengerType>(adults).fill("adult"),
      ...Array<PassengerType>(children).fill("child"),
      ...Array<PassengerType>(infants).fill("infant"),
    ].slice(0, MAX_PASSENGERS);
    return plan;
  }, [params]);

  const [plan, setPlan] = useState<PassengerType[]>(initial);
  const [passengers, setPassengers] = useState<PassengerDraft[]>(() => initial.map(blankPassenger));
  const [cabinClass, setCabinClass] = useState<CabinClass>(
    (CABIN_CLASSES as readonly string[]).includes(params.get("cabinClass") ?? "") ? (params.get("cabinClass") as CabinClass) : "Economy",
  );
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([outboundId, returnId].filter((x): x is string => Boolean(x)).map((id) => api<FlightDetails>(`/flights/${id}`)))
      .then((list) => {
        if (alive) setFlights(list);
      })
      .catch((e: unknown) => {
        if (alive) setLoadError(e instanceof ApiError ? e.message : "Could not load the flight");
      });
    return () => {
      alive = false;
    };
  }, [outboundId, returnId]);

  const departureAt = flights?.[0]?.departureAt ?? null;
  const types = derivedTypes(passengers, departureAt);
  // Until a date of birth is entered, price that passenger as planned in search.
  const priced = types.map((t, i) => t ?? plan[i] ?? "adult");
  const counts = {
    adults: priced.filter((t) => t === "adult").length,
    children: priced.filter((t) => t === "child").length,
    infants: priced.filter((t) => t === "infant").length,
  };
  const allKnown = types.every((t) => t !== null);

  const quoteBody =
    flights && counts.adults >= 1 && counts.infants <= counts.adults
      ? { outboundFlightId: outboundId, ...(returnId ? { returnFlightId: returnId } : {}), cabinClass, ...counts }
      : null;
  const { quote, error: quoteError, loading: quoteLoading } = useDebouncedQuote<FlightQuote>("/flight-bookings/quote", quoteBody);

  const errors: PassengerErrors[] = passengers.map((p) => validatePassenger(p, departureAt));
  const group = groupError(types);
  const cabins = flights
    ? CABIN_CLASSES.filter((c) => flights.every((f) => f.cabins.some((x) => x.cabinClass === c)))
    : [];

  const update = (i: number, field: keyof PassengerDraft, value: string) =>
    setPassengers((list) => list.map((p, j) => (j === i ? { ...p, [field]: value } : p)));
  const showError = (i: number, field: keyof PassengerDraft) =>
    submitted || touched[`${i}.${field}`] ? errors[i][field] : undefined;

  const add = () => {
    setPassengers((list) => [...list, blankPassenger()]);
    setPlan((p) => [...p, "adult"]);
  };
  const remove = (i: number) => {
    setPassengers((list) => list.filter((_, j) => j !== i));
    setPlan((p) => p.filter((_, j) => j !== i));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    setServerErrors([]);
    if (errors.some((x) => Object.keys(x).length > 0) || group || !allKnown) return;
    setSaving(true);
    try {
      const booking = await api<FlightBooking>("/flight-bookings", {
        method: "POST",
        body: {
          outboundFlightId: outboundId,
          ...(returnId ? { returnFlightId: returnId } : {}),
          cabinClass,
          passengers: passengers.map((p, i) => ({
            firstName: p.firstName.trim(),
            lastName: p.lastName.trim(),
            dateOfBirth: p.dateOfBirth,
            documentNumber: p.documentNumber.trim(),
            passengerType: types[i],
          })),
        },
      });
      router.push(bookingPath("flight", booking.id));
    } catch (err) {
      setServerErrors(err instanceof ApiError ? err.messages : ["Could not hold the seats. Please try again."]);
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <div className="space-y-4">
        <Alert tone="error" title="This flight can't be booked">
          {loadError}
        </Alert>
        <ButtonLink href={ROUTES.flights} variant="secondary">
          Back to flight search
        </ButtonLink>
      </div>
    );
  }
  if (!flights) return <LoadingState label="Loading flight…" />;

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-6">
        <PageHeader title={returnId ? "Book your round trip" : "Book your flight"} description="Enter each passenger exactly as on their passport or ID." />

        <Card>
          <div className="space-y-3">
            {flights.map((f, i) => (
              <FlightStrip key={f._id} flight={f} label={flights.length > 1 ? (i === 0 ? "Outbound" : "Return") : undefined} />
            ))}
          </div>
          <div className="mt-4 max-w-xs">
            <SelectField label="Cabin class" value={cabinClass} onChange={(e) => setCabinClass(e.target.value as CabinClass)}>
              {cabins.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </SelectField>
          </div>
        </Card>

        {passengers.map((p, i) => {
          const type = types[i];
          return (
            <Card key={i}>
              <fieldset className="space-y-4">
                <legend className="sr-only">Passenger {i + 1}</legend>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold" aria-hidden>
                    Passenger {i + 1}
                  </h2>
                  <div className="flex items-center gap-2">
                    {type ? (
                      <Badge tone="info">Booked as {PASSENGER_TYPE_LABELS[type]}</Badge>
                    ) : (
                      <span className="text-xs text-muted">Type is set from the date of birth</span>
                    )}
                    {passengers.length > 1 && (
                      <Button variant="ghost" size="sm" onClick={() => remove(i)} aria-label={`Remove passenger ${i + 1}`}>
                        Remove
                      </Button>
                    )}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  {(
                    [
                      ["firstName", "First name", "text", "given-name"],
                      ["lastName", "Last name", "text", "family-name"],
                    ] as const
                  ).map(([field, label, inputType, autoComplete]) => (
                    <TextField
                      key={field}
                      label={label}
                      type={inputType}
                      autoComplete={autoComplete}
                      required
                      maxLength={100}
                      value={p[field]}
                      error={showError(i, field)}
                      onChange={(e) => update(i, field, e.target.value)}
                      onBlur={() => setTouched((t) => ({ ...t, [`${i}.${field}`]: true }))}
                    />
                  ))}
                  <TextField
                    label="Date of birth"
                    type="date"
                    required
                    max={departureAt?.slice(0, 10)}
                    value={p.dateOfBirth}
                    error={showError(i, "dateOfBirth")}
                    hint="Adults are 12+, children 2–11, infants under 2 on the departure date."
                    onChange={(e) => update(i, "dateOfBirth", e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, [`${i}.dateOfBirth`]: true }))}
                  />
                  <TextField
                    label="Passport / ID number"
                    required
                    maxLength={50}
                    value={p.documentNumber}
                    error={showError(i, "documentNumber")}
                    onChange={(e) => update(i, "documentNumber", e.target.value)}
                    onBlur={() => setTouched((t) => ({ ...t, [`${i}.documentNumber`]: true }))}
                  />
                </div>
              </fieldset>
            </Card>
          );
        })}

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" onClick={add} disabled={passengers.length >= MAX_PASSENGERS}>
            Add passenger
          </Button>
          <span className="text-xs text-muted">Up to {MAX_PASSENGERS} passengers per booking.</span>
        </div>
        {group && <Alert tone="warning">{group}</Alert>}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
        <Card>
          <h2 className="text-lg font-semibold">Price summary</h2>
          {quoteLoading && !quote && <p className="mt-3 text-sm text-muted">Calculating…</p>}
          {quoteError && (
            <div className="mt-3">
              <Alert tone="error">{quoteError}</Alert>
            </div>
          )}
          {quote && (
            <div className={`mt-3 space-y-4 text-sm ${quoteLoading ? "opacity-60" : ""}`}>
              {quote.segments.map((s) => (
                <div key={s.flightId}>
                  <p className="font-medium">
                    {s.direction === "return" ? "Return" : "Outbound"} · {s.flightNumber} · {s.cabinClass}
                  </p>
                  <ul className="mt-1 space-y-1">
                    {s.lines.map((l) => (
                      <li key={l.passengerType} className="flex justify-between gap-2 text-muted">
                        <span>
                          {l.count} × {PASSENGER_TYPE_LABELS[l.passengerType].split(" (")[0].toLowerCase()} @{" "}
                          <Money amount={l.unitPrice} currency={quote.currency} inline approxClassName="hidden" />
                        </span>
                        <Money amount={l.unitPrice * l.count} currency={quote.currency} approxClassName="hidden" />
                      </li>
                    ))}
                  </ul>
                  {!s.enoughSeats && <p className="mt-1 text-danger">Only {s.seatsLeft} seat{s.seatsLeft === 1 ? "" : "s"} left in this cabin.</p>}
                  {s.enoughSeats && s.seatsLeft <= 5 && <p className="mt-1 text-warning-dark">Only {s.seatsLeft} seats left.</p>}
                  {policyTiers(s.cancellationPolicy).length > 0 && (
                    <p className="mt-1 text-xs text-muted">
                      Cancellation: {policyTiers(s.cancellationPolicy).map(describeTier).join(" · ")}; otherwise no refund.
                    </p>
                  )}
                </div>
              ))}
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <span className="font-semibold">Total</span>
                <Money amount={quote.totalAmount} currency={quote.currency} className="text-right text-xl font-bold" />
              </div>
              {!allKnown && <p className="text-xs text-muted">Final price is set from each passenger&apos;s date of birth.</p>}
              <CurrencyNote />
            </div>
          )}
          <ErrorList messages={serverErrors} />
          <Button type="submit" className="mt-4 w-full" loading={saving} disabled={Boolean(quoteError) || quote?.segments.some((s) => !s.enoughSeats)}>
            Hold seats &amp; continue to payment
          </Button>
          <p className="mt-2 text-xs text-muted">
            Seats are held for {quote?.holdMinutes ?? 10} minutes while you review the policies and pay. Nothing is charged yet.
          </p>
        </Card>
      </aside>
    </form>
  );
}

function FlightStrip({ flight, label }: { flight: FlightDetails; label?: string }) {
  const from = flight.departureAirportId;
  const to = flight.arrivalAirportId;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-4 text-sm">
      <div>
        {label && <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>}
        <p className="text-base font-semibold">
          {from.code} → {to.code}
          <span className="ml-2 font-normal text-muted">
            {flight.flightNumber} · {flight.airlineId.name}
          </span>
        </p>
        <p className="text-muted">
          {formatAirportTime(flight.departureAt, from.timeZone)} → {formatAirportTime(flight.arrivalAt, to.timeZone)}
        </p>
      </div>
      <span className="text-muted">{formatFlightDuration(flight.departureAt, flight.arrivalAt)}</span>
    </div>
  );
}
