import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import { notFound } from "next/navigation";

import { serverApi } from "@/lib/server-api";
import { ROUTES, newFlightBookingPath } from "@/lib/routes";

import {
  formatAirportTime,
  formatFlightDuration,
  type AirlineDetails,
  type FlightDetails,
} from "@/lib/flight-types";

export const metadata = {
  title: "Flight Details",
  description: "View flight schedules, cabins and airline policies.",
};

interface Props {
  params: Promise<{ id: string }>;
}

export default function FlightDetailsPage({
  params,
}: Props) {
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <Link
        href={ROUTES.flights}
        className="text-blue-600 hover:underline"
      >
        ← Back to flight search
      </Link>

      <Suspense fallback={<p>Loading flight details...</p>}>
        <FlightDetailsContent params={params} />
      </Suspense>
    </main>
  );
}

async function FlightDetailsContent({ params }: Props) {
  const { id } = await params;

  const result = await serverApi<FlightDetails>(
    `/flights/${encodeURIComponent(id)}`,
  );

  if (!result.ok) {
    if (result.status === 404) {
      notFound();
    }

    return (
      <p
        role="alert"
        className="rounded-lg bg-red-50 p-4 text-red-700"
      >
        {result.message}
      </p>
    );
  }

  const flight = result.data;

  const departure = flight.departureAirportId;
  const arrival = flight.arrivalAirportId;
  const airline = flight.airlineId;

  if (!departure || !arrival || !airline) {
    return (
      <p role="alert" className="text-red-600">
        Flight information is incomplete.
      </p>
    );
  }

  const airlineResult = await serverApi<AirlineDetails>(
    `/airlines/${airline._id}`,
  );

  const airlineDetails = airlineResult.ok
    ? airlineResult.data
    : null;

  const duration = formatFlightDuration(
    flight.departureAt,
    flight.arrivalAt,
  );

  const logo = airline.logo;

  const validLogo = Boolean(
    logo &&
      (/^https?:\/\//i.test(logo) ||
        (logo.startsWith("/") && !logo.startsWith("//"))),
  );

  const statusStyle =
    flight.status === "Scheduled"
      ? "bg-green-100 text-green-800"
      : flight.status === "Cancelled"
        ? "bg-red-100 text-red-800"
        : "bg-slate-100 text-slate-800";

  return (
    <div className="space-y-8">
      {/* FLT-17: Flight overview */}
      <section className="space-y-6 rounded-xl border p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {logo && validLogo && (
              <Image
                src={logo}
                alt={`${airline.name} logo`}
                width={64}
                height={64}
                unoptimized
                className="rounded-lg object-contain"
              />
            )}

            <div>
              <h1 className="text-3xl font-bold">
                Flight {flight.flightNumber}
              </h1>

              <p className="mt-1 opacity-70">
                {airline.name} ({airline.code})
              </p>
            </div>
          </div>

          {/* FLT-30: Flight status */}
          <span
            className={`rounded-full px-4 py-2 text-sm font-medium ${statusStyle}`}
          >
            {flight.status}
          </span>
        </div>

        {/* GEN-06: Airport local times */}
        <div className="grid items-center gap-6 border-t pt-6 md:grid-cols-3">
          <div>
            <p className="text-sm opacity-70">
              Departure
            </p>

            <h2 className="text-4xl font-bold">
              {departure.code}
            </h2>

            <p className="font-medium">
              {departure.city}, {departure.country}
            </p>

            <p className="text-sm opacity-70">
              {departure.name}
            </p>

            <p className="mt-4 font-semibold">
              {formatAirportTime(
                flight.departureAt,
                departure.timeZone,
              )}
            </p>

            <p className="text-xs opacity-60">
              Local time: {departure.timeZone}
            </p>
          </div>

          <div className="space-y-2 text-center">
            <p className="text-sm opacity-70">
              Flight duration
            </p>

            <p className="text-2xl font-bold">
              {duration}
            </p>

            <p className="text-xl">
              ───── ✈ ─────
            </p>

            <p className="text-sm opacity-70">
              Direct flight
            </p>
          </div>

          <div className="md:text-right">
            <p className="text-sm opacity-70">
              Arrival
            </p>

            <h2 className="text-4xl font-bold">
              {arrival.code}
            </h2>

            <p className="font-medium">
              {arrival.city}, {arrival.country}
            </p>

            <p className="text-sm opacity-70">
              {arrival.name}
            </p>

            <p className="mt-4 font-semibold">
              {formatAirportTime(
                flight.arrivalAt,
                arrival.timeZone,
              )}
            </p>

            <p className="text-xs opacity-60">
              Local time: {arrival.timeZone}
            </p>
          </div>
        </div>
      </section>

      {/* FLT-04 and FLT-17: Cabin information */}
      <section className="space-y-4">
        <h2 className="text-2xl font-bold">
          Cabin classes
        </h2>

        {flight.cabins.length === 0 ? (
          <div className="rounded-xl border p-8 text-center">
            No cabin classes have been configured for this flight.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {flight.cabins.map((cabin) => (
              <article
                key={cabin._id}
                className="space-y-5 rounded-xl border p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xl font-semibold">
                    {cabin.cabinClass}
                  </h3>

                  <span className="rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-800">
                    Cabin class
                  </span>
                </div>

                <div>
                  <p className="text-sm opacity-70">
                    Base cabin fare
                  </p>

                  <p className="text-3xl font-bold">
                    {cabin.currency}{" "}
                    {cabin.price.toFixed(2)}
                  </p>
                </div>

                <div className="space-y-2 border-t pt-4 text-sm">
                  <p>
                    Free baggage:{" "}
                    <strong>
                      {cabin.freeBaggageCount} bag(s)
                    </strong>
                  </p>

                  <p>
                    Maximum weight per bag:{" "}
                    <strong>
                      {cabin.maxBagWeightKg} kg
                    </strong>
                  </p>
                </div>

                <p className="text-xs opacity-70">
                  Seat availability and final pricing are
                  confirmed during booking.
                </p>
                <Link
                  href={newFlightBookingPath({ outboundFlightId: flight._id, cabinClass: cabin.cabinClass })}
                  className="mt-3 inline-block rounded-lg bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
                >
                  Book {cabin.cabinClass}
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* FLT-08 and FLT-09: Airline policies */}
      <section className="space-y-4">
        <h2 className="text-2xl font-bold">
          Airline policies
        </h2>

        {!airlineResult.ok ? (
          <p
            role="alert"
            className="rounded-lg bg-red-50 p-4 text-red-700"
          >
            Could not load airline policies:{" "}
            {airlineResult.message}
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {/* Extra baggage */}
            <article className="space-y-4 rounded-xl border p-6">
              <h3 className="text-xl font-semibold">
                Extra baggage
              </h3>

              {airlineDetails?.baggagePolicy ? (
                <>
                  <p>
                    Price per extra bag:{" "}
                    <strong>
                      {airlineDetails.baggagePolicy.extraBagPrice.toFixed(2)}
                    </strong>
                  </p>

                  <p>
                    Maximum extra bags:{" "}
                    <strong>
                      {airlineDetails.baggagePolicy.maxExtraBags}
                    </strong>
                  </p>
                </>
              ) : (
                <p className="opacity-70">
                  No extra baggage policy has been configured.
                </p>
              )}
            </article>

            {/* Cancellation policy */}
            <article className="space-y-4 rounded-xl border p-6">
              <h3 className="text-xl font-semibold">
                Cancellation policy
              </h3>

              {airlineDetails?.cancellationPolicy ? (
                <>
                  <p>
                    Cancellation deadline:{" "}
                    <strong>
                      {
                        airlineDetails.cancellationPolicy
                          .cancellationDeadlineHours
                      }{" "}
                      hours before departure
                    </strong>
                  </p>

                  <p>
                    Refund percentage:{" "}
                    <strong>
                      {
                        airlineDetails.cancellationPolicy
                          .refundPercentage
                      }
                      %
                    </strong>
                  </p>
                </>
              ) : (
                <p className="opacity-70">
                  No cancellation policy has been configured.
                </p>
              )}
            </article>
          </div>
        )}
      </section>
    </div>
  );
}
