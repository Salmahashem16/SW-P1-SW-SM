import Link from "next/link";

import { Badge } from "@/components/ui/Badge";
import { formatDate } from "@/lib/format";
import type { Country, Itinerary } from "@/lib/itinerary-types";

/** One itinerary in a list: title, countries, start date, days and visibility (ITN-03, ITN-21). */
export function ItineraryCard({
  itinerary,
  href,
  countries,
  showVisibility = true,
}: {
  itinerary: Itinerary;
  href: string;
  countries: Country[];
  showVisibility?: boolean;
}) {
  const names = itinerary.countries.map((c) => countries.find((x) => x.code === c)?.name ?? c).join(", ");
  const days = itinerary.days?.length ?? 0;
  return (
    <Link href={href} className="block h-full rounded-xl border border-border bg-white p-4 transition-colors hover:border-primary/50">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-semibold">{itinerary.title}</h2>
        {showVisibility && <Badge tone={itinerary.isPublic ? "success" : "neutral"}>{itinerary.isPublic ? "Public" : "Private"}</Badge>}
      </div>
      <p className="mt-1 text-sm text-muted">{names || "No countries"}</p>
      <p className="mt-2 text-sm">
        Starts {formatDate(itinerary.startDate)} · {days} day{days === 1 ? "" : "s"}
      </p>
    </Link>
  );
}
