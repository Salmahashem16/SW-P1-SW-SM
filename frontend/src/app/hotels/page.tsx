import { Suspense } from "react";
import type { Metadata } from "next";

import { ApiErrorState } from "@/components/auth/Protected";
import { HotelAdminActions } from "@/components/hotels/HotelAdminActions";
import { HotelCard } from "@/components/hotels/HotelCard";
import { HotelSearchForm } from "@/components/hotels/HotelSearchForm";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import type { HotelSearchResult } from "@/lib/hotel-types";
import { ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";

export const metadata: Metadata = {
  title: "Hotels",
  description: "Search hotels by city or country and dates. Filter by price and rating, and see which rooms are free.",
};

type Search = Record<string, string | string[] | undefined>;

const QUERY_KEYS = ["city", "country", "checkIn", "checkOut", "guests", "rooms", "minPrice", "maxPrice", "minRating", "sortBy", "order", "page"] as const;

/**
 * HTL-11 search, HTL-12 filters and sorting. Dynamic SSR (project description
 * section 9: Flight / Hotel Search): results depend on the dates and live
 * availability, and the URL holds the search so it can be shared.
 */
export default function HotelsPage({ searchParams }: { searchParams: Promise<Search> }) {
  return (
    <>
      <PageHeader title="Hotels" description="Find a hotel with free rooms for your dates." actions={<HotelAdminActions />} />
      <Suspense fallback={<TableSkeleton rows={4} />}>
        <HotelSearchForm />
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function Results({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const hasPlace = Boolean(first(params.city)?.trim() || first(params.country)?.trim());
  if (!hasPlace || !first(params.checkIn) || !first(params.checkOut) || !first(params.guests)) {
    return (
      <EmptyState
        icon="🏨"
        title="Where are you going?"
        message="Enter a city or country, your dates and the number of guests to see hotels with free rooms."
      />
    );
  }

  const result = await serverApi<HotelSearchResult>(`/hotels/search${toQuery(params, QUERY_KEYS)}`);
  if (!result.ok) {
    if (result.status === 400) {
      return (
        <Alert tone="warning" title="Please check your search">
          {result.message}
        </Alert>
      );
    }
    return <ApiErrorState result={result} />;
  }

  const { items, page, totalPages, total, checkIn, checkOut, nights, guests, rooms } = result.data;
  if (items.length === 0) {
    return (
      <EmptyState
        icon="🔍"
        title="No hotels found"
        message="No hotel has enough free rooms for these dates and guests. Try other dates, fewer rooms or wider filters."
      />
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted" role="status">
        {total} hotel{total === 1 ? "" : "s"} · {nights} night{nights === 1 ? "" : "s"} · {guests} guest{guests === 1 ? "" : "s"} · {rooms} room
        {rooms === 1 ? "" : "s"}
      </p>
      <ul className="space-y-4">
        {items.map((hotel) => (
          <li key={hotel.id}>
            <HotelCard hotel={hotel} checkIn={checkIn} checkOut={checkOut} nights={nights} />
          </li>
        ))}
      </ul>
      <Pagination page={page} totalPages={totalPages} total={total} basePath={ROUTES.hotels} query={params} />
    </div>
  );
}
