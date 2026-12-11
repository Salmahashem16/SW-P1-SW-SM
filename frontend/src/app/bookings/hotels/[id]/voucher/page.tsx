import type { Metadata } from "next";
import { Suspense } from "react";

import { Protected } from "@/components/auth/Protected";
import { BookingDocument } from "@/components/bookings/BookingDocument";
import { LoadingState } from "@/components/ui/Loading";

export const metadata: Metadata = { title: "Hotel voucher", robots: { index: false } };

/** HTL-17: printable voucher. */
export default function Page() {
  return (
    <Protected roles={["registeredUser", "admin"]}>
      <Suspense fallback={<LoadingState />}>
        <BookingDocument kind="hotel" />
      </Suspense>
    </Protected>
  );
}
