/** Shapes returned by the NestJS backend. Shared by every member. */

export const USER_ROLES = [
  "registeredUser",
  "admin",
  "airlineModerator",
  "hotelModerator",
] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["active", "suspended", "deactivated"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export type ProviderType = "hotel" | "airline";

/** GET /api/auth/me and every "user" in auth/profile responses. */
export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  phone: string | null;
  preferredCurrency: string;
  mustChangePassword: boolean;
  providerType: ProviderType | null;
  providerId: string | null;
  createdAt: string | null;
}

/** GEN-05: every paginated list from the backend. */
export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** GET /api/admin/accounts (ACC-14) */
export interface AccountRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  providerType: ProviderType | null;
  providerId: string | null;
  registeredAt: string | null;
}

/** GET /api/admin/bookings (ACC-17) */
export interface AdminBookingRow {
  id: string;
  type: "flight" | "hotel";
  reference: string | null;
  user: { id: string; name: string; email: string } | null;
  provider: { id: string; name: string } | null;
  startDate: string | null;
  endDate: string | null;
  amount: number;
  currency: string;
  status: BookingStatus;
  createdAt: string;
}

export const BOOKING_STATUSES = [
  "pendingPayment",
  "confirmed",
  "completed",
  "expired",
  "cancelled",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

/** GET /api/admin/audit-logs (GEN-07) */
export const AUDIT_ACTIONS = [
  "moderator.created",
  "account.suspended",
  "account.reactivated",
  "account.password_reset",
  "provider.deactivated",
  "provider.reactivated",
  "report.dismissed",
  "content.hidden",
  "content.unhidden",
  "content.deleted",
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditLogRow {
  _id: string;
  actorId: { _id: string; name: string; email: string } | string | null;
  action: AuditAction;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

/** GET /api/notifications (GEN-01) */
export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage extends Paginated<NotificationItem> {
  unreadCount: number;
}
