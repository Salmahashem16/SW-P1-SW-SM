import Link from "next/link";
import { Suspense } from "react";

import { ApiErrorState } from "@/components/auth/Protected";
import { HotelProfileForm } from "@/components/hotels/HotelProfileForm";
import { HotelPhotosManager } from "@/components/hotels/dashboard/HotelPhotosManager";
import { Badge } from "@/components/ui/Badge";
import { LoadingState } from "@/components/ui/Loading";
import { Card } from "@/components/ui/PageHeader";
import type { Hotel } from "@/lib/hotel-types";
import { hotelPath } from "@/lib/routes";
import { serverApi } from "@/lib/server-api";
import { moderatorHotelId } from "./moderator-hotel";

export const metadata = { title: "Profile" };

/** HTL-01: the moderator edits their hotel's profile and photos. */
export default function HotelProfilePage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ProfileContent />
    </Suspense>
  );
}

async function ProfileContent() {
  const hotelId = await moderatorHotelId();
  if (!hotelId) return null;

  const result = await serverApi<Hotel>(`/hotels/${hotelId}`);
  if (!result.ok) return <ApiErrorState result={result} />;
  const hotel = result.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Badge tone={hotel.isActive ? "success" : "danger"}>{hotel.isActive ? "Active" : "Deactivated by admin"}</Badge>
        <span className="text-muted">
          Rating: {hotel.ratingAverage !== null ? `${hotel.ratingAverage.toFixed(1)} / 5 (${hotel.ratingCount})` : "no ratings yet"}
        </span>
        <Link href={hotelPath(hotel.id)} className="font-medium text-primary hover:underline">
          View public page →
        </Link>
      </div>
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Hotel profile</h2>
        <HotelProfileForm hotel={hotel} />
      </Card>
      <Card>
        <h2 className="mb-4 text-lg font-semibold">Photos</h2>
        <HotelPhotosManager hotelId={hotel.id} photos={hotel.photos} />
      </Card>
    </div>
  );
}
