import type { Metadata } from "next";
import { Suspense } from "react";

import { Protected } from "@/components/auth/Protected";
import { HotelBookingForm } from "@/components/bookings/HotelBookingForm";
import { LoadingState } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Book a hotel", robots: { index: false } };

/** HTL-16, HTL-18: rooms, guests, price summary, room hold. */
export default function Page() {
  return (
    <Protected roles={["registeredUser"]}>
      <Suspense fallback={<LoadingState />}>
        <HotelBookingForm />
      </Suspense>
    </Protected>
  );
}
