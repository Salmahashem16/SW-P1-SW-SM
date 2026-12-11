import type { Metadata } from "next";
import { Suspense } from "react";

import { Protected } from "@/components/auth/Protected";
import { BookingDocument } from "@/components/bookings/BookingDocument";
import { LoadingState } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "E-ticket", robots: { index: false } };

/** FLT-23: printable e-ticket. */
export default function Page() {
  return (
    <Protected roles={["registeredUser", "admin"]}>
      <Suspense fallback={<LoadingState />}>
        <BookingDocument kind="flight" />
      </Suspense>
    </Protected>
  );
}
