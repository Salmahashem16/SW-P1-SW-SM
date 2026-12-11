import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import AirlineManagement from "@/components/airline/AirlineManagement";
import AirlineEditManagement from "@/components/airline/AirlineEditManagement";
import AirlineFlightOperations from "@/components/airline/AirlineFlightOperations";

import { serverApi } from "@/lib/server-api";
import { ROUTES } from "@/lib/routes";

import type { PublicUser } from "@/lib/types";

import type {
  AirlineDetails,
  Airport,
  Flight,
} from "@/lib/flight-types";

export const metadata = {
  title: "Airline Moderator Dashboard",
};

export default function AirlineDashboardPage() {
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      <header>
        <h1 className="text-3xl font-bold">
          Airline Moderator Dashboard
        </h1>

        <p className="mt-2 opacity-70">
          Manage your airline, flights, cabins and policies.
        </p>
      </header>

      <Suspense fallback={<p>Loading dashboard...</p>}>
        <AirlineDashboardContent />
      </Suspense>
    </main>
  );
}

async function AirlineDashboardContent() {
  // Only authenticated airline moderators may access this page.
  const authResult = await serverApi<{
    user: PublicUser;
  }>("/auth/me");

  if (!authResult.ok) {
    if (authResult.status === 401) {
      redirect(
        `${ROUTES.login}?next=${encodeURIComponent(
          ROUTES.airlineDashboard,
        )}`,
      );
    }

    return (
      <p role="alert" className="text-red-600">
        {authResult.message}
      </p>
    );
  }

  const user = authResult.data.user;

  if (user.mustChangePassword) {
    redirect(ROUTES.changePassword);
  }

  if (
    user.role !== "airlineModerator" ||
    user.providerType !== "airline" ||
    !user.providerId
  ) {
    return (
      <div className="space-y-4 rounded-xl border p-8 text-center">
        <h2 className="text-xl font-semibold">
          Access denied
        </h2>

        <p>
          Only assigned airline moderators can access this
          dashboard.
        </p>

        <Link
          href={ROUTES.home}
          className="text-blue-600 hover:underline"
        >
          Return to home
        </Link>
      </div>
    );
  }

  // Retrieve the assigned airline, owned flights and airports.
  const [
    airlineResult,
    flightsResult,
    airportsResult,
  ] = await Promise.all([
    serverApi<AirlineDetails>(
      `/airlines/${user.providerId}`,
    ),
    serverApi<Flight[]>("/flights/mine"),
    serverApi<Airport[]>("/airports"),
  ]);

  if (!airlineResult.ok) {
    return (
      <p role="alert" className="text-red-600">
        {airlineResult.message}
      </p>
    );
  }

  if (!flightsResult.ok) {
    return (
      <p role="alert" className="text-red-600">
        {flightsResult.message}
      </p>
    );
  }

  if (!airportsResult.ok) {
    return (
      <p role="alert" className="text-red-600">
        {airportsResult.message}
      </p>
    );
  }

  const airline = airlineResult.data;
  const flights = flightsResult.data;
  const airports = airportsResult.data;

  // FLT-30: Flight status statistics.
  const scheduledFlights = flights.filter(
    (flight) => flight.status === "Scheduled",
  ).length;

  const cancelledFlights = flights.filter(
    (flight) => flight.status === "Cancelled",
  ).length;

  const departedFlights = flights.filter(
    (flight) => flight.status === "Departed",
  ).length;

  return (
    <div className="space-y-8">
      {/* FLT-01: Assigned airline profile */}
      <section className="space-y-4 rounded-xl border bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm text-slate-500">
              Your assigned airline
            </p>

            <h2 className="text-2xl font-bold">
              {airline.name}
            </h2>

            <p>Airline code: {airline.code}</p>
          </div>

          <span
            className={`rounded-full px-4 py-2 text-sm font-medium ${
              airline.isActive
                ? "bg-green-100 text-green-800"
                : "bg-red-100 text-red-800"
            }`}
          >
            {airline.isActive ? "Active" : "Inactive"}
          </span>
        </div>

        <div className="border-t pt-4">
          <p className="text-sm text-slate-500">
            Logged in as
          </p>

          <p className="font-medium">{user.name}</p>
          <p>{user.email}</p>
        </div>
      </section>

      {/* FLT-30: Flight statistics */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total flights"
          value={flights.length}
          color="text-blue-600"
        />

        <StatCard
          label="Scheduled"
          value={scheduledFlights}
          color="text-green-600"
        />

        <StatCard
          label="Departed"
          value={departedFlights}
          color="text-slate-600"
        />

        <StatCard
          label="Cancelled"
          value={cancelledFlights}
          color="text-red-600"
        />
      </section>

      {/* FLT-01, FLT-03, FLT-04:
          Airline profile, flight creation and cabin creation */}
      <AirlineManagement
        airline={airline}
        airports={airports}
        flights={flights}
      />

      {/* FLT-05, FLT-08, FLT-09:
          Flight editing, cabin editing and policy management */}
      <AirlineEditManagement
        airline={airline}
        airports={airports}
        flights={flights}
      />

      {/* FLT-06, FLT-29, FLT-30:
          Cancellation, bookings, passenger export and status filtering */}
      <AirlineFlightOperations
        flights={flights}
        airports={airports}
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <article className="rounded-xl border bg-white p-6 shadow-sm">
      <p className="text-sm text-slate-500">
        {label}
      </p>

      <p className={`mt-2 text-3xl font-bold ${color}`}>
        {value}
      </p>
    </article>
  );
}