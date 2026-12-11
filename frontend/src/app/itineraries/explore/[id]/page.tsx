import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CloneButton } from "@/components/itineraries/CloneButton";
import { ItineraryView } from "@/components/itineraries/ItineraryView";
import { LoadingState } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { ReportButton } from "@/components/ui/ReportButton";
import { formatDate } from "@/lib/format";
import type { City, Country, Itinerary } from "@/lib/itinerary-types";
import { authorPath, ROUTES } from "@/lib/routes";
import { serverApi } from "@/lib/server-api";

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const result = await serverApi<Itinerary>(`/itineraries/public/${encodeURIComponent(id)}`);
  if (!result.ok) return { title: "Itinerary" };
  return {
    title: result.data.title,
    description: `A ${result.data.days.length}-day trip plan starting ${formatDate(result.data.startDate)}.`,
  };
}

/**
 * ITN-21: a public itinerary, read-only to everyone (ITN-20), with its
 * author, days, activities and budget. Registered users can copy it or
 * report it (GEN-09). Dynamic SSR: it disappears as soon as the owner makes
 * it private.
 */
export default function PublicItineraryPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<LoadingState />}>
      <PublicItinerary params={params} />
    </Suspense>
  );
}

async function PublicItinerary({ params }: { params: Params }) {
  const { id } = await params;
  const result = await serverApi<Itinerary>(`/itineraries/public/${encodeURIComponent(id)}`);
  if (!result.ok) notFound();
  const itinerary = result.data;

  const [author, countries, cities] = await Promise.all([
    serverApi<{ author: { name: string } }>(`/authors/${itinerary.ownerId}`),
    serverApi<Country[]>("/reference/countries"),
    serverApi<City[]>("/reference/cities"),
  ]);
  const countryNames = itinerary.countries
    .map((c) => (countries.ok ? countries.data.find((x) => x.code === c)?.name : null) ?? c)
    .join(", ");

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link href={ROUTES.publicItineraries} className="text-sm font-medium text-primary hover:underline">
        ← Explore itineraries
      </Link>
      <PageHeader
        title={itinerary.title}
        description={
          <>
            {countryNames} · starts {formatDate(itinerary.startDate)} · {itinerary.days.length} day{itinerary.days.length === 1 ? "" : "s"} · by{" "}
            {author.ok ? (
              <Link href={authorPath(itinerary.ownerId)} className="font-medium text-primary hover:underline">
                {author.data.author.name}
              </Link>
            ) : (
              "a traveller"
            )}
          </>
        }
        actions={
          <div className="flex flex-wrap items-start gap-2">
            <CloneButton itineraryId={itinerary._id} ownerId={itinerary.ownerId} />
            <ReportButton targetType="itinerary" targetId={itinerary._id} authorId={itinerary.ownerId} />
          </div>
        }
      />
      <ItineraryView itinerary={itinerary} cities={cities.ok ? cities.data : []} />
    </div>
  );
}
