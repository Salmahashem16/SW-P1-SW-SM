import type { Metadata } from "next";
import { Suspense } from "react";

import { Protected } from "@/components/auth/Protected";
import { MyBookings } from "@/components/bookings/MyBookings";
import { ButtonLink } from "@/components/ui/Button";
import { LoadingState } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "My bookings", robots: { index: false } };

/** FLT-25 / HTL-20: the user's flight bookings and hotel reservations. */
export default function MyBookingsPage() {
  return (
    <Protected roles={["registeredUser"]}>
      <div className="mx-auto max-w-4xl">
        <PageHeader
          title="My bookings"
          description="Your flights and hotel stays, with payment, tickets, cancellation and refunds."
          actions={
            <>
              <ButtonLink href={ROUTES.flights} variant="secondary" size="sm">
                Book a flight
              </ButtonLink>
              <ButtonLink href={ROUTES.hotels} variant="secondary" size="sm">
                Book a hotel
              </ButtonLink>
            </>
          }
        />
        <Suspense fallback={<LoadingState />}>
          <MyBookings />
        </Suspense>
      </div>
    </Protected>
  );
}
