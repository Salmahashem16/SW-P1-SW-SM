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

/** Member 4: hotel pages. Dates keep the searched stay on the hotel page (HTL-15). */
export const hotelPath = (id: string, stay?: { checkIn?: string; checkOut?: string }) => {
  const query = new URLSearchParams();
  if (stay?.checkIn) query.set("checkIn", stay.checkIn);
  if (stay?.checkOut) query.set("checkOut", stay.checkOut);
  const qs = query.toString();
  return `${ROUTES.hotels}/${id}${qs ? `?${qs}` : ""}`;
};
/** Member 4: admin creates a hotel (HTL-01). Lives under /admin for the admin guard. */
export const adminNewHotelPath = "/admin/hotels/new";

/** Member 5: booking pages. The backend's notification links (GEN-01) use the details paths. */
const bookingBase = (kind: "flight" | "hotel") =>
  kind === "flight" ? `${ROUTES.myBookings}/flights` : `${ROUTES.myBookings}/hotels`;
export const bookingPath = (kind: "flight" | "hotel", id: string) => `${bookingBase(kind)}/${id}`;
export const bookingConfirmationPath = (kind: "flight" | "hotel", id: string, paymentId?: string) =>
  `${bookingBase(kind)}/${id}/confirmation${paymentId ? `?paymentId=${encodeURIComponent(paymentId)}` : ""}`;
/** Flight e-ticket (FLT-23) or hotel voucher (HTL-17), printable. */
export const bookingDocumentPath = (kind: "flight" | "hotel", id: string) =>
  `${bookingBase(kind)}/${id}/${kind === "flight" ? "ticket" : "voucher"}`;

/** FLT-19 / FLT-12: start a flight booking from search results or a flight page. */
export const newFlightBookingPath = (b: {
  outboundFlightId: string;
  returnFlightId?: string;
  cabinClass?: string;
  adults?: number | string;
  children?: number | string;
  infants?: number | string;
}) => {
  const q = new URLSearchParams({ outbound: b.outboundFlightId });
  if (b.returnFlightId) q.set("return", b.returnFlightId);
  if (b.cabinClass) q.set("cabinClass", b.cabinClass);
  for (const key of ["adults", "children", "infants"] as const) {
    if (b[key] !== undefined && b[key] !== "") q.set(key, String(b[key]));
  }
  return `${ROUTES.myBookings}/new/flight?${q.toString()}`;
};

/** HTL-16: start a hotel booking with the rooms picked on the hotel page. */
export const newHotelBookingPath = (b: { hotelId: string; checkIn: string; checkOut: string; roomIds: string[] }) => {
  const q = new URLSearchParams({ hotelId: b.hotelId, checkIn: b.checkIn, checkOut: b.checkOut });
  if (b.roomIds.length) q.set("rooms", b.roomIds.join(","));
  return `${ROUTES.myBookings}/new/hotel?${q.toString()}`;
};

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
