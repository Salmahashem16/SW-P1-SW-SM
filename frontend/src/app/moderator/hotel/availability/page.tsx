import { Suspense } from "react";

import { ApiErrorState } from "@/components/auth/Protected";
import { AvailabilityManager } from "@/components/hotels/dashboard/AvailabilityManager";
import { LoadingState } from "@/components/ui/Loading";
import type { ManagedRoom } from "@/lib/hotel-types";
import { serverApi } from "@/lib/server-api";
import { moderatorHotelId } from "../moderator-hotel";

export const metadata = { title: "Availability" };

/** HTL-04, HTL-05, HTL-06: bookable and blocked date ranges per room. */
export default function HotelAvailabilityPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <AvailabilityContent />
    </Suspense>
  );
}

async function AvailabilityContent() {
  const hotelId = await moderatorHotelId();
  if (!hotelId) return null;

  const result = await serverApi<ManagedRoom[]>(`/hotels/${hotelId}/rooms`);
  if (!result.ok) return <ApiErrorState result={result} />;

  return <AvailabilityManager hotelId={hotelId} rooms={result.data} />;
}
