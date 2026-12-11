import type { Metadata } from "next";

import { Protected } from "@/components/auth/Protected";
import { ItineraryForm } from "@/components/itineraries/ItineraryForm";
import { Card, PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "New itinerary", robots: { index: false } };

/** ITN-01: create an itinerary. Client form inside a protected page. */
export default function NewItineraryPage() {
  return (
    <Protected roles={["registeredUser"]}>
      <div className="mx-auto max-w-2xl space-y-6">
        <PageHeader title="New itinerary" description="Start with the basics. You can add days, activities and budgets next." />
        <Card>
          <ItineraryForm />
        </Card>
      </div>
    </Protected>
  );
}
