import type { Metadata } from "next";
import { Suspense } from "react";

import { Protected } from "@/components/auth/Protected";
import { BookingDetails } from "@/components/bookings/BookingDetails";
import { LoadingState } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Flight booking", robots: { index: false } };

/** FLT-25 details, checkout and FLT-26 cancellation. Notification links (GEN-01) open here. */
export default function Page() {
  return (
    <Protected roles={["registeredUser", "admin"]}>
      <Suspense fallback={<LoadingState />}>
        <BookingDetails kind="flight" />
      </Suspense>
    </Protected>
  );
}
