import { Suspense } from "react";

import { ApiErrorState } from "@/components/auth/Protected";
import { RoomsManager } from "@/components/hotels/dashboard/RoomsManager";
import { TableSkeleton } from "@/components/ui/Loading";
import type { ManagedRoom } from "@/lib/hotel-types";
import { serverApi } from "@/lib/server-api";
import { moderatorHotelId } from "../moderator-hotel";

export const metadata = { title: "Rooms" };

/** HTL-03, HTL-05, HTL-06: the hotel's rooms. */
export default function HotelRoomsPage() {
  return (
    <Suspense fallback={<TableSkeleton />}>
      <RoomsContent />
    </Suspense>
  );
}

async function RoomsContent() {
  const hotelId = await moderatorHotelId();
  if (!hotelId) return null;

  const result = await serverApi<ManagedRoom[]>(`/hotels/${hotelId}/rooms`);
  if (!result.ok) return <ApiErrorState result={result} />;

  return <RoomsManager hotelId={hotelId} rooms={result.data} />;
}
