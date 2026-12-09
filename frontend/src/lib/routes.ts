import type { UserRole } from "./types";

/**
 * Frontend paths shared by the whole team. Use these instead of typing
 * URLs, so links between members' pages stay in sync. The notification
 * links built by the backend (GEN-01) use the same paths.
 */
export const ROUTES = {
  home: "/",
  login: "/login",
  register: "/register",
  changePassword: "/change-password",
  profile: "/profile",
  notifications: "/notifications",

  // Member 2
  blog: "/blog",
  blogNew: "/blog/new",
  myPosts: "/blog/mine",
  // Member 3
  flights: "/flights",
  airlineDashboard: "/moderator/airline",
  // Member 4
  hotels: "/hotels",
  hotelDashboard: "/moderator/hotel",
  // Member 5
  myBookings: "/bookings",
  // Member 6
  itineraries: "/itineraries",
  publicItineraries: "/itineraries/explore",

  // Member 1 (admin)
  admin: "/admin",
  adminAccounts: "/admin/accounts",
  adminCreateModerator: "/admin/moderators/new",
  adminProviders: "/admin/providers",
  adminBookings: "/admin/bookings",
  adminAuditLogs: "/admin/audit-logs",
  // Member 2 (admin moderation, GEN-10)
  adminReports: "/admin/reports",
} as const;

/** Member 2: blog pages with an id or tag in the path. */
export const postPath = (id: string) => `${ROUTES.blog}/${id}`;
export const editPostPath = (id: string) => `${ROUTES.blog}/${id}/edit`;
export const authorPath = (id: string) => `${ROUTES.blog}/authors/${id}`;
/** BLG-08: clicking a tag lists the posts that have it. */
export const tagPath = (tag: string) => `${ROUTES.blog}?tag=${encodeURIComponent(tag)}`;

/** Where each role lands after logging in. */
export function homeForRole(role: UserRole): string {
  switch (role) {
    case "admin":
      return ROUTES.admin;
    case "airlineModerator":
      return ROUTES.airlineDashboard;
    case "hotelModerator":
      return ROUTES.hotelDashboard;
    default:
      return ROUTES.home;
  }
}

/** Only allow same-site relative paths after login (no open redirects). */
export function safeNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//")) {
    return null;
  }
  return next;
}
