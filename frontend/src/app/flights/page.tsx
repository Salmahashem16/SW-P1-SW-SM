import { Suspense } from "react";
import Link from "next/link";

import FlightSearchForm from "@/components/flights/FlightSearchForm";
import { RoundTripProvider, SelectFlightButton } from "@/components/flights/RoundTripSelector";
import { ButtonLink } from "@/components/ui/Button";

import { serverApi, toQuery } from "@/lib/server-api";
import { newFlightBookingPath, ROUTES } from "@/lib/routes";

import {
  FLIGHT_SEARCH_KEYS,
  formatAirportTime,
  type Airport,
  type Airline,
  type FlightLeg,
  type FlightSearchResponse,
} from "@/lib/flight-types";

export const metadata = {
  title: "Search Flights",
  description: "Find and compare available flights.",
};

type SearchParams = Record<
  string,
  string | string[] | undefined
>;

interface Props {
  searchParams: Promise<SearchParams>;
}

export default function FlightsPage({
  searchParams,
}: Props) {
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      <header>
        <h1 className="text-3xl font-bold">
          Find your next flight
        </h1>

        <p className="mt-2 opacity-70">
          Search and compare flights to your destination.
        </p>
      </header>

      <Suspense fallback={<p>Loading flights...</p>}>
        <FlightSearchContent
          searchParams={searchParams}
        />
      </Suspense>
    </main>
  );
}

async function FlightSearchContent({
  searchParams,
}: Props) {
  const params = await searchParams;

  const defaults: Record<string, string> = {};

  for (const [key, value] of Object.entries(params)) {
    const single = Array.isArray(value)
      ? value[0]
      : value;

    if (single !== undefined) {
      defaults[key] = single;
    }
  }

  const hasSearch = Boolean(
    defaults.departureAirportId &&
    defaults.arrivalAirportId &&
    defaults.departureDate,
  );

  const query = toQuery(params, FLIGHT_SEARCH_KEYS);

  const [airportsResult, searchResult] = await Promise.all([
    serverApi<Airport[]>("/airports"),

    hasSearch
      ? serverApi<FlightSearchResponse>(
          `/flights/search${query}`,
        )
      : Promise.resolve(null),
  ]);

  if (!airportsResult.ok) {
    return (
      <p role="alert" className="text-red-600">
        {airportsResult.message}
      </p>
    );
  }

  const airports = airportsResult.data;

  const airportMap = new Map(
    airports.map((airport) => [airport._id, airport]),
  );

  const results =
    searchResult?.ok ? searchResult.data : null;

  const airlineIds = Array.from(
    new Set([
      ...(results?.outbound.data ?? []).map(
        (flight) => flight.airlineId,
      ),

      ...(results?.inbound?.data ?? []).map(
        (flight) => flight.airlineId,
      ),
    ]),
  );

  const airlines = await Promise.all(
    airlineIds.map(async (id) => {
      const result = await serverApi<Airline>(
        `/airlines/${id}`,
      );

      return {
        id,
        name: result.ok ? result.data.name : "",
      };
    }),
  );

  const airlineMap = new Map(
    airlines.map((airline) => [
      airline.id,
      airline.name,
    ]),
  );

  const totalPages = Math.max(
    results?.outbound.pagination.totalPages ?? 0,
    results?.inbound?.pagination.totalPages ?? 0,
  );

  const currentPage =
    results?.outbound.pagination.page ?? 1;

  function pageHref(page: number) {
    const nextQuery = toQuery(
      { ...params, page: String(page) },
      FLIGHT_SEARCH_KEYS,
    );

    return `${ROUTES.flights}${nextQuery}`;
  }

  return (
    <div className="space-y-8">
      <FlightSearchForm
        key={query}
        airports={airports}
        defaults={defaults}
      />

      {!hasSearch && (
        <div className="rounded-xl border p-10 text-center">
          Select your airports and travel dates to find flights.
        </div>
      )}

      {searchResult && !searchResult.ok && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 p-4 text-red-700"
        >
          {searchResult.message}
        </p>
      )}

      {results && !results.inbound && (
        <FlightResults
          title="Outbound flights"
          leg={results.outbound}
          airportMap={airportMap}
          airlineMap={airlineMap}
          mode="one-way"
          search={defaults}
        />
      )}

      {results?.inbound && (
        <RoundTripProvider
          cabinClass={defaults.cabinClass}
          pax={{ adults: defaults.adults, children: defaults.children, infants: defaults.infants }}
        >
          <div className="space-y-8">
            <FlightResults
              title="Outbound flights"
              leg={results.outbound}
              airportMap={airportMap}
              airlineMap={airlineMap}
              mode="outbound"
              search={defaults}
            />
            <FlightResults
              title="Return flights"
              leg={results.inbound}
              airportMap={airportMap}
              airlineMap={airlineMap}
              mode="return"
              search={defaults}
            />
          </div>
        </RoundTripProvider>
      )}

      {results && (
        <>
          {totalPages > 1 && (
            <nav
              aria-label="Flight results pagination"
              className="flex items-center justify-center gap-4"
            >
              {currentPage > 1 && (
                <Link
                  href={pageHref(currentPage - 1)}
                  className="rounded-lg border px-4 py-2"
                >
                  Previous
                </Link>
              )}

              <span>
                Page {currentPage} of {totalPages}
              </span>

              {currentPage < totalPages && (
                <Link
                  href={pageHref(currentPage + 1)}
                  className="rounded-lg border px-4 py-2"
                >
                  Next
                </Link>
              )}
            </nav>
          )}
        </>
      )}
    </div>
  );
}

interface ResultsProps {
  title: string;
  leg: FlightLeg;
  airportMap: Map<string, Airport>;
  airlineMap: Map<string, string>;
  /** one-way: Book buttons; outbound/return: pick one of each (FLT-12). */
  mode: "one-way" | "outbound" | "return";
  search: Record<string, string>;
}

function FlightResults({
  title,
  leg,
  airportMap,
  airlineMap,
  mode,
  search,
}: ResultsProps) {
  return (
    <section className="space-y-4">
      <h2 className="text-2xl font-semibold">
        {title} ({leg.pagination.total})
      </h2>

      {leg.data.length === 0 && (
        <div className="rounded-xl border p-8 text-center">
          No flights found on this page.
          Try changing your search criteria.
        </div>
      )}

      {leg.data.map((flight) => {
        const departure = airportMap.get(
          flight.departureAirportId,
        );

        const arrival = airportMap.get(
          flight.arrivalAirportId,
        );

        return (
          <article
            key={flight._id}
            className="space-y-5 rounded-xl border p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-xl font-bold">
                  {flight.flightNumber}
                </h3>

                <p className="text-sm opacity-70">
                  {airlineMap.get(flight.airlineId) ||
                    "Airline information unavailable"}
                </p>
              </div>

              <span className="rounded-full bg-green-100 px-3 py-1 text-sm text-green-800">
                {flight.status}
              </span>
            </div>

            <div className="grid gap-6 md:grid-cols-3">
              <div>
                <p className="text-sm opacity-70">
                  Departure
                </p>

                <p className="text-2xl font-bold">
                  {departure?.code ?? "Unknown"}
                </p>

                <p>{departure?.city}</p>

                <p className="mt-2 text-sm">
                  {formatAirportTime(
                    flight.departureAt,
                    departure?.timeZone,
                  )}
                </p>
              </div>

              <div className="flex items-center justify-center">
                <span className="text-2xl">
                  ───── ✈ ─────
                </span>
              </div>

              <div>
                <p className="text-sm opacity-70">
                  Arrival
                </p>

                <p className="text-2xl font-bold">
                  {arrival?.code ?? "Unknown"}
                </p>

                <p>{arrival?.city}</p>

                <p className="mt-2 text-sm">
                  {formatAirportTime(
                    flight.arrivalAt,
                    arrival?.timeZone,
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-4 border-t pt-4">
              <div>
                <p className="font-medium">
                  {flight.selectedCabin.cabinClass}
                </p>

                <p className="text-sm opacity-70">
                  {flight.selectedCabin.freeBaggageCount}
                  {" free bags, up to "}
                  {flight.selectedCabin.maxBagWeightKg} kg each
                </p>
              </div>

              <div>
                <p className="text-sm opacity-70">
                  Base cabin fare
                </p>

                <p className="text-2xl font-bold">
                  {flight.currency}{" "}
                  {flight.displayedPrice.toFixed(2)}
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  href={`${ROUTES.flights}/${flight._id}`}
                  className="rounded-lg border border-border px-5 py-2 hover:bg-surface"
                >
                  View flight
                </Link>
                {mode === "one-way" ? (
                  <ButtonLink
                    href={newFlightBookingPath({
                      outboundFlightId: flight._id,
                      cabinClass: flight.selectedCabin.cabinClass,
                      adults: search.adults,
                      children: search.children,
                      infants: search.infants,
                    })}
                  >
                    Book
                  </ButtonLink>
                ) : (
                  <SelectFlightButton
                    leg={mode}
                    flight={{
                      id: flight._id,
                      flightNumber: flight.flightNumber,
                      route: `${departure?.code ?? "?"} → ${arrival?.code ?? "?"}`,
                      departureAt: flight.departureAt,
                      arrivalAt: flight.arrivalAt,
                    }}
                  />
                )}
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}