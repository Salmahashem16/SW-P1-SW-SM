"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { ROLE_LABELS } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { UserRole } from "@/lib/types";
import { useAuth } from "../auth/AuthProvider";
import { ButtonLink } from "../ui/Button";
import { NotificationBell } from "../notifications/NotificationBell";

type NavItem = { href: string; label: string };

/** GEN-14: one menu per role, so each user sees only what they can use. */
function navFor(role: UserRole | null): NavItem[] {
  const publicItems: NavItem[] = [
    { href: ROUTES.flights, label: "Flights" },
    { href: ROUTES.hotels, label: "Hotels" },
    { href: ROUTES.publicItineraries, label: "Itineraries" },
    { href: ROUTES.blog, label: "Blog" },
  ];
  switch (role) {
    case "registeredUser":
      return [
        ...publicItems,
        { href: ROUTES.myBookings, label: "My bookings" },
        { href: ROUTES.itineraries, label: "My trips" },
      ];
    case "airlineModerator":
      return [{ href: ROUTES.airlineDashboard, label: "My airline" }];
    case "hotelModerator":
      return [{ href: ROUTES.hotelDashboard, label: "My hotel" }];
    case "admin":
      return [
        { href: ROUTES.admin, label: "Dashboard" },
        { href: ROUTES.adminAccounts, label: "Accounts" },
        { href: ROUTES.adminBookings, label: "Bookings" },
        { href: ROUTES.adminReports, label: "Reports" },
      ];
    default:
      return publicItems;
  }
}

export function Header() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  // Each menu remembers the page it was opened on, so it closes by itself
  // after navigating.
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const [accountPath, setAccountPath] = useState<string | null>(null);
  const menuOpen = menuPath === pathname;
  const accountOpen = accountPath === pathname;
  const setMenuOpen = (open: boolean) => setMenuPath(open ? pathname : null);
  const setAccountOpen = (open: boolean) => setAccountPath(open ? pathname : null);

  const items = navFor(user?.role ?? null);
  // Highlight only the closest match, so /admin/bookings marks "Bookings"
  // and not also "Dashboard" (/admin).
  const matches = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
  const activeHref = items
    .map((item) => item.href)
    .filter(matches)
    .sort((a, b) => b.length - a.length)[0];
  const isActive = (href: string) => href === activeHref;

  return (
    <header className="sticky top-0 z-30 print:hidden border-b border-border bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
        <Link href={ROUTES.home} className="flex items-center gap-2 text-lg font-bold text-primary">
          <span aria-hidden>✈</span> TripPlanner
        </Link>

        <nav aria-label="Main" className="hidden flex-1 items-center gap-1 md:flex">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${isActive(item.href) ? "bg-primary/10 text-primary" : "text-foreground hover:bg-surface"}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {loading ? (
            <span className="h-8 w-24 animate-pulse rounded-lg bg-surface" aria-hidden />
          ) : user ? (
            <>
              <NotificationBell />
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountOpen(!accountOpen)}
                  aria-haspopup="true"
                  aria-expanded={accountOpen}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden max-w-32 truncate font-medium sm:block">{user.name}</span>
                  <span aria-hidden className="text-muted">▾</span>
                </button>
                {accountOpen && (
                  <div className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-border bg-white py-1 shadow-xl">
                    <div className="border-b border-border px-4 py-2">
                      <p className="truncate text-sm font-medium">{user.email}</p>
                      <p className="text-xs text-muted">{ROLE_LABELS[user.role]}</p>
                    </div>
                    <Link href={ROUTES.profile} className="block px-4 py-2 text-sm hover:bg-surface">
                      My profile
                    </Link>
                    <Link href={ROUTES.notifications} className="block px-4 py-2 text-sm hover:bg-surface">
                      Notifications
                    </Link>
                    <Link href={ROUTES.changePassword} className="block px-4 py-2 text-sm hover:bg-surface">
                      Change password
                    </Link>
                    <button
                      type="button"
                      onClick={() => void logout()}
                      className="block w-full px-4 py-2 text-left text-sm text-danger hover:bg-surface"
                    >
                      Log out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <ButtonLink href={ROUTES.login} variant="ghost" size="sm">
                Log in
              </ButtonLink>
              <ButtonLink href={ROUTES.register} size="sm">
                Sign up
              </ButtonLink>
            </>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label="Menu"
            className="rounded-lg p-2 hover:bg-surface md:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 6h16M4 12h16M4 18h16" />}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-border px-4 py-2 md:hidden">
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`block rounded-lg px-3 py-2 text-sm font-medium ${isActive(item.href) ? "bg-primary/10 text-primary" : "hover:bg-surface"}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
