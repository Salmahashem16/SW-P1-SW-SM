"use client";

import { useEffect, useState } from "react";

import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/FormField";
import { Card } from "@/components/ui/PageHeader";
import { api } from "@/lib/api";
import type { Airport } from "@/lib/flight-types";
import { addDays, dayOf, type City, type CityGroup, type Itinerary } from "@/lib/itinerary-types";
import { cityName } from "@/lib/reference";
import { ROUTES } from "@/lib/routes";

/**
 * ITN-25: hotels for one city group (check-in = its first day, check-out =
 * the day after its last day). Opens Member 4's hotel search, filled in.
 */
export function HotelsForGroup({ group, cities }: { group: CityGroup; cities: City[] }) {
  const [guests, setGuests] = useState("2");
  const [rooms, setRooms] = useState("1");
  const query = new URLSearchParams({
    city: cityName(cities, group.cityId),
    checkIn: group.firstDay,
    checkOut: addDays(group.lastDay, 1),
    guests,
    rooms,
  });
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="w-24">
        <TextField label="Guests" type="number" min={1} max={20} value={guests} onChange={(e) => setGuests(e.target.value)} />
      </div>
      <div className="w-24">
        <TextField label="Rooms" type="number" min={1} max={10} value={rooms} onChange={(e) => setRooms(e.target.value)} />
      </div>
      <ButtonLink href={`${ROUTES.hotels}?${query.toString()}`} variant="secondary" size="sm">
        Find hotels
      </ButtonLink>
    </div>
  );
}

/**
 * ITN-26: flights from an airport the user picks to an airport in the city
 * of the first day. Outbound defaults to the start date and the return to
 * the last day. Opens Member 3's flight search, filled in.
 */
export function FlightsForTrip({ itinerary, cities }: { itinerary: Itinerary; cities: City[] }) {
  const [airports, setAirports] = useState<Airport[] | null>(null);
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [tripType, setTripType] = useState<"round-trip" | "one-way">("round-trip");

  useEffect(() => {
    let active = true;
    api<Airport[]>("/airports")
      .then((list) => active && setAirports(list))
      .catch(() => active && setAirports([]));
    return () => {
      active = false;
    };
  }, []);

  const firstDay = itinerary.days[0];
  const lastDay = itinerary.days.at(-1);
  if (!firstDay || !lastDay) {
    return (
      <Card>
        <h2 className="text-lg font-semibold">Flights</h2>
        <p className="mt-1 text-sm text-muted">Add a day with a city first.</p>
      </Card>
    );
  }

  const city = cityName(cities, firstDay.cityId);
  const destinations = (airports ?? []).filter((a) => a.city.toLowerCase() === city.toLowerCase());
  const to = destination || destinations[0]?._id || "";
  const query = new URLSearchParams({
    departureAirportId: origin,
    arrivalAirportId: to,
    departureDate: dayOf(itinerary.startDate),
    tripType,
    adults: "1",
  });
  if (tripType === "round-trip") query.set("returnDate", dayOf(lastDay.date));

  return (
    <Card>
      <h2 className="text-lg font-semibold">Flights to {city}</h2>
      <p className="text-sm text-muted">
        Out on day 1{tripType === "round-trip" ? ` and back on day ${lastDay.dayNumber}` : ""}. You can change the dates on the search page.
      </p>
      {airports !== null && destinations.length === 0 ? (
        <div className="mt-3">
          <Alert tone="info">There is no airport in {city}.</Alert>
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SelectField label="From" value={origin} onChange={(e) => setOrigin(e.target.value)}>
            <option value="">Choose an airport</option>
            {(airports ?? [])
              .filter((a) => !destinations.some((d) => d._id === a._id))
              .map((a) => (
                <option key={a._id} value={a._id}>
                  {a.city} ({a.code})
                </option>
              ))}
          </SelectField>
          <SelectField label="To" value={to} onChange={(e) => setDestination(e.target.value)}>
            {destinations.map((a) => (
              <option key={a._id} value={a._id}>
                {a.name} ({a.code})
              </option>
            ))}
          </SelectField>
          <SelectField label="Trip" value={tripType} onChange={(e) => setTripType(e.target.value as "round-trip" | "one-way")}>
            <option value="round-trip">Round trip</option>
            <option value="one-way">One way</option>
          </SelectField>
          <div className="flex items-end">
            {origin && to ? (
              <ButtonLink href={`${ROUTES.flights}?${query.toString()}`} variant="secondary">
                Search flights
              </ButtonLink>
            ) : (
              <p className="text-sm text-muted">Choose where you fly from.</p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
