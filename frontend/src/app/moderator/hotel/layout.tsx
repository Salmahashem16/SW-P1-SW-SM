import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Protected } from "@/components/auth/Protected";
import { HotelDashboardNav } from "@/components/hotels/dashboard/HotelDashboardNav";
import { Alert } from "@/components/ui/Alert";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = {
  title: { default: "My hotel", template: "%s · My hotel · TripPlanner" },
  robots: { index: false },
};

/**
 * Hotel moderator dashboard (HTL-01 to HTL-10, HTL-22). Dynamic SSR
 * (project description section 9: Admin / Moderator Dashboards): every tab
 * is a server-rendered route; forms are Client Components that refresh it.
 */
export default function HotelDashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Protected roles={["hotelModerator"]}>
      {(user) =>
        user.providerType === "hotel" && user.providerId ? (
          <>
            <PageHeader
              title="Hotel dashboard"
              description="Manage your hotel's profile, rooms, availability, policies and reservations."
            />
            <HotelDashboardNav />
            <div className="mt-6">{children}</div>
          </>
        ) : (
          <div className="mx-auto max-w-lg py-12">
            <Alert tone="warning" title="No hotel assigned">
              Your account is not linked to a hotel yet. Please contact an administrator.
            </Alert>
          </div>
        )
      }
    </Protected>
  );
}
