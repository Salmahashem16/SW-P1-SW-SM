import { Suspense } from "react";

import { LoadingState } from "@/components/ui/Loading";
import { Card, PageHeader } from "@/components/ui/PageHeader";
import { ProviderStatusForm } from "./ProviderStatusForm";

export const metadata = { title: "Providers" };

/** ACC-15: deactivate / reactivate a hotel or airline. */
export default function ProvidersPage() {
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="Hotels & airlines"
        description="A deactivated provider is hidden from search and can't be booked. Existing confirmed bookings stay valid, and its moderators are notified."
      />
      <Card>
        <Suspense fallback={<LoadingState />}>
          <ProviderStatusForm />
        </Suspense>
      </Card>
    </div>
  );
}
