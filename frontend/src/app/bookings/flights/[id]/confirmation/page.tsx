import type { Metadata } from "next";
import { Suspense } from "react";

import { Protected } from "@/components/auth/Protected";
import { BookingConfirmation } from "@/components/bookings/BookingConfirmation";
import { LoadingState } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Booking confirmation", robots: { index: false } };

/** FLT-23: waits for the verified payment, then shows the reference. */
export default function Page() {
  return (
    <Protected roles={["registeredUser"]}>
      <Suspense fallback={<LoadingState />}>
        <BookingConfirmation kind="flight" />
      </Suspense>
    </Protected>
  );
}
