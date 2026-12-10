"use client";

import { useAuth } from "@/components/auth/AuthProvider";
import { ButtonLink } from "@/components/ui/Button";
import { adminNewHotelPath, ROUTES } from "@/lib/routes";

/** Admins: "Add hotel" (HTL-01). Hotel moderators: link to their dashboard. */
export function HotelAdminActions() {
  const { user } = useAuth();
  if (user?.role === "admin") return <ButtonLink href={adminNewHotelPath}>+ Add hotel</ButtonLink>;
  if (user?.role === "hotelModerator") {
    return (
      <ButtonLink href={ROUTES.hotelDashboard} variant="secondary">
        My hotel dashboard
      </ButtonLink>
    );
  }
  return null;
}
