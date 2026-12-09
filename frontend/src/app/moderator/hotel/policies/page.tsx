import { Suspense } from "react";

import { ApiErrorState } from "@/components/auth/Protected";
import { PoliciesForm } from "@/components/hotels/dashboard/PoliciesForm";
import { LoadingState } from "@/components/ui/Loading";
import { Card } from "@/components/ui/PageHeader";
import type { Hotel } from "@/lib/hotel-types";
import { serverApi } from "@/lib/server-api";
import { moderatorHotelId } from "../moderator-hotel";

export const metadata = { title: "Policies" };

/** HTL-09 check-in/out times, HTL-10 cancellation tiers. */
export default function HotelPoliciesPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <PoliciesContent />
    </Suspense>
  );
}

async function PoliciesContent() {
  const hotelId = await moderatorHotelId();
  if (!hotelId) return null;

  const result = await serverApi<Hotel>(`/hotels/${hotelId}`);
  if (!result.ok) return <ApiErrorState result={result} />;
  const hotel = result.data;

  return (
    <Card>
      <PoliciesForm
        hotelId={hotel.id}
        checkInTime={hotel.checkInTime}
        checkOutTime={hotel.checkOutTime}
        tiers={hotel.cancellationTiers}
      />
    </Card>
  );
}
