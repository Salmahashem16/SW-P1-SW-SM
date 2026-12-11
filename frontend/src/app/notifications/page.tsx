import type { Metadata } from "next";

import { Protected } from "@/components/auth/Protected";
import { PageHeader } from "@/components/ui/PageHeader";
import { NotificationList } from "./NotificationList";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };

/** GEN-01: all notifications, paginated (GEN-05). */
export default function NotificationsPage() {
  return (
    <Protected>
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Notifications" description="Booking updates, refunds, schedule changes and account notices." />
        <NotificationList />
      </div>
    </Protected>
  );
}
