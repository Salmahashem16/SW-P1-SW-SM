import type { Metadata } from "next";
import { Suspense } from "react";

import { Protected } from "@/components/auth/Protected";
import { FlightBookingForm } from "@/components/bookings/FlightBookingForm";
import { LoadingState } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Book a flight", robots: { index: false } };

/** FLT-19, FLT-21, FLT-22: passengers, price summary, seat hold. */
export default function Page() {
  return (
    <Protected roles={["registeredUser"]}>
      <Suspense fallback={<LoadingState />}>
        <FlightBookingForm />
      </Suspense>
    </Protected>
  );
}
