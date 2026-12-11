import type { Metadata } from "next";
import { Suspense } from "react";

import { ApiErrorState, Protected } from "@/components/auth/Protected";
import { ItineraryCard } from "@/components/itineraries/ItineraryCard";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { itineraryPath, newItineraryPath } from "@/lib/itinerary-routes";
import type { Country, Itinerary } from "@/lib/itinerary-types";
import { ROUTES } from "@/lib/routes";
import { serverApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "My itineraries", robots: { index: false } };

type Search = Promise<Record<string, string | string[] | undefined>>;
const PAGE_SIZE = 10;

/** ITN-03: my itineraries, most recently updated first. Dynamic SSR (private, per user). */
export default function MyItinerariesPage({ searchParams }: { searchParams: Search }) {
  return (
    <Protected roles={["registeredUser"]}>
      <div className="space-y-6">
        <PageHeader
          title="My itineraries"
          description="Plan trips day by day, with activities and budgets."
          actions={<ButtonLink href={newItineraryPath}>New itinerary</ButtonLink>}
        />
        <Suspense fallback={<TableSkeleton />}>
          <List searchParams={searchParams} />
        </Suspense>
      </div>
    </Protected>
  );
}

async function List({ searchParams }: { searchParams: Search }) {
  const query = await searchParams;
  const page = Math.max(1, Number(Array.isArray(query.page) ? query.page[0] : query.page) || 1);
  const [result, countries] = await Promise.all([
    serverApi<Itinerary[]>("/itineraries"),
    serverApi<Country[]>("/reference/countries"),
  ]);
  if (!result.ok) return <ApiErrorState result={result} />;

  const items = [...result.data].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  if (items.length === 0) {
    return (
      <EmptyState
        icon="🗺"
        title="No itineraries yet"
        message="Create your first trip plan, or copy a public one."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <ButtonLink href={newItineraryPath}>New itinerary</ButtonLink>
            <ButtonLink href={ROUTES.publicItineraries} variant="secondary">
              Explore public itineraries
            </ButtonLink>
          </div>
        }
      />
    );
  }

  const totalPages = Math.ceil(items.length / PAGE_SIZE);
  const shown = items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2">
        {shown.map((it) => (
          <li key={it._id}>
            <ItineraryCard itinerary={it} href={itineraryPath(it._id)} countries={countries.ok ? countries.data : []} />
          </li>
        ))}
      </ul>
      <Pagination page={page} totalPages={totalPages} total={items.length} basePath={ROUTES.itineraries} />
    </>
  );
}
