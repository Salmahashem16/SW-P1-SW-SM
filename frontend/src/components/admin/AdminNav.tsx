"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ROUTES } from "@/lib/routes";

const ITEMS = [
  { href: ROUTES.admin, label: "Overview" },
  { href: ROUTES.adminAccounts, label: "Accounts" },
  { href: ROUTES.adminCreateModerator, label: "New moderator" },
  { href: ROUTES.adminProviders, label: "Providers" },
  { href: ROUTES.adminBookings, label: "Bookings" },
  { href: ROUTES.adminReports, label: "Reports" },
  { href: ROUTES.adminAuditLogs, label: "Audit log" },
];

/** Admin section menu (GEN-14). */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="-mx-4 mb-6 overflow-x-auto px-4">
      <ul className="flex min-w-max gap-1 border-b border-border">
        {ITEMS.map((item) => {
          const active = item.href === ROUTES.admin ? pathname === item.href : pathname.startsWith(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px inline-block border-b-2 px-3 py-2 text-sm font-medium ${active ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"}`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
