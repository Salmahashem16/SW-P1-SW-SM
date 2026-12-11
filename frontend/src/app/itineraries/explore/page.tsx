import type { Metadata } from "next";
import { Suspense } from "react";

import { FilterBar } from "@/components/admin/FilterBar";
import { ApiErrorState } from "@/components/auth/Protected";
import { ItineraryCard } from "@/components/itineraries/ItineraryCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { publicItineraryPath } from "@/lib/itinerary-routes";
import type { City, Country, PublicItineraryPage } from "@/lib/itinerary-types";
import { ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";

export const metadata: Metadata = {
  title: "Explore itineraries",
  description: "Browse public trip plans from other travellers: day-by-day cities, activities and budgets.",
};

type Search = Promise<Record<string, string | string[] | undefined>>;
const KEYS = ["q", "country", "city", "minDays", "maxDays", "page"] as const;

/**
 * ITN-21: search public itineraries by keyword (title, country or city),
 * filter by country, city and number of days. Dynamic SSR (results depend
 * on the query and change when owners publish or unpublish).
 */
export default function ExploreItinerariesPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className="space-y-6">
      <PageHeader title="Explore itineraries" description="Find a trip plan you like, then copy it and make it yours." />
      <Suspense fallback={<TableSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Results({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const [result, countries, cities] = await Promise.all([
    serverApi<PublicItineraryPage>(`/itineraries/public/search${toQuery({ ...params, limit: "10" }, [...KEYS, "limit"])}`),
    serverApi<Country[]>("/reference/countries"),
    serverApi<City[]>("/reference/cities"),
  ]);
  const countryList = countries.ok ? countries.data : [];
  const cityList = cities.ok ? cities.data : [];

  const filters = (
    <FilterBar
      filters={[
        { name: "q", label: "Keyword", type: "text", placeholder: "Title, country or city" },
        { name: "country", label: "Country", type: "select", options: countryList.map((c) => ({ value: c.code, label: c.name })) },
        { name: "city", label: "City", type: "select", options: cityList.map((c) => ({ value: c.id, label: c.name })) },
        { name: "minDays", label: "Min days", type: "text", placeholder: "e.g. 3" },
        { name: "maxDays", label: "Max days", type: "text", placeholder: "e.g. 10" },
      ]}
    />
  );

  if (!result.ok) {
    return (
      <>
        {filters}
        <ApiErrorState result={result} />
      </>
    );
  }
  const { items, total, page, limit } = result.data;
  return (
    <div className="space-y-4">
      {filters}
      {items.length === 0 ? (
        <EmptyState icon="🔎" title="No itineraries found" message="Try another keyword or fewer filters." />
      ) : (
        <>
          <p className="text-sm text-muted">
            {total} itinerar{total === 1 ? "y" : "ies"}
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {items.map((it) => (
              <li key={it._id}>
                <ItineraryCard itinerary={it} href={publicItineraryPath(it._id)} countries={countryList} showVisibility={false} />
              </li>
            ))}
          </ul>
          <Pagination page={page} totalPages={Math.ceil(total / limit)} total={total} basePath={ROUTES.publicItineraries} query={params} />
        </>
      )}
    </div>
  );
}
