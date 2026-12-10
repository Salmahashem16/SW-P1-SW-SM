"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ROUTES } from "@/lib/routes";

const TABS = [
  { href: ROUTES.hotelDashboard, label: "Profile" },
  { href: `${ROUTES.hotelDashboard}/rooms`, label: "Rooms" },
  { href: `${ROUTES.hotelDashboard}/availability`, label: "Availability" },
  { href: `${ROUTES.hotelDashboard}/calendar`, label: "Room calendar" },
  { href: `${ROUTES.hotelDashboard}/policies`, label: "Policies" },
  { href: `${ROUTES.hotelDashboard}/reservations`, label: "Reservations" },
];

export function HotelDashboardNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Hotel dashboard" className="overflow-x-auto border-b border-border">
      <ul className="flex min-w-max gap-1">
        {TABS.map((tab) => {
          const active = pathname === tab.href;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={`inline-block border-b-2 px-4 py-2 text-sm font-medium ${
                  active ? "border-primary text-primary" : "border-transparent text-muted hover:text-foreground"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
