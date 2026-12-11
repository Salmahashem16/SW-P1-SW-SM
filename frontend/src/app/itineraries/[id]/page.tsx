import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ApiErrorState, Protected } from "@/components/auth/Protected";
import { ItineraryEditor } from "@/components/itineraries/ItineraryEditor";
import type { Itinerary } from "@/lib/itinerary-types";
import { serverApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Itinerary", robots: { index: false } };

type Params = Promise<{ id: string }>;

/** The owner's itinerary editor. Dynamic SSR for the first load, then a Client Component. */
export default function ItineraryPage({ params }: { params: Params }) {
  return (
    <Protected roles={["registeredUser"]}>
      <Editor params={params} />
    </Protected>
  );
}

async function Editor({ params }: { params: Params }) {
  const { id } = await params;
  const result = await serverApi<Itinerary>(`/itineraries/${encodeURIComponent(id)}`);
  if (!result.ok) {
    if (result.status === 404 || result.status === 400) notFound();
    return <ApiErrorState result={result} />;
  }
  return <ItineraryEditor initial={result.data} />;
}
