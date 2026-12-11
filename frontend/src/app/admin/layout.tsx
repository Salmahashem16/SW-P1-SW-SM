import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AdminNav } from "@/components/admin/AdminNav";
import { Protected } from "@/components/auth/Protected";

export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin · TripPlanner" },
  robots: { index: false },
};

/** Every /admin page is for admins only (ACC-11). Dynamic SSR. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Protected roles={["admin"]}>
      <AdminNav />
      {children}
    </Protected>
  );
}
