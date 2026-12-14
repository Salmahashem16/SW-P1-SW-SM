import type { AuditAction, BookingStatus, UserRole, UserStatus } from "./types";

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function timeAgo(value: string): string {
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return formatDate(value);
}

/** PAY-04: the single platform currency for prices, payments and refunds (backend PLATFORM_CURRENCY). */
export const PLATFORM_CURRENCY = "EGP";

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
}

export const ROLE_LABELS: Record<UserRole, string> = {
  registeredUser: "Registered user",
  admin: "Admin",
  airlineModerator: "Airline moderator",
  hotelModerator: "Hotel moderator",
};

export const STATUS_LABELS: Record<UserStatus, string> = {
  active: "Active",
  suspended: "Suspended",
  deactivated: "Deactivated",
};

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pendingPayment: "Pending payment",
  confirmed: "Confirmed",
  completed: "Completed",
  expired: "Expired",
  cancelled: "Cancelled",
};

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  "moderator.created": "Moderator created",
  "account.suspended": "Account suspended",
  "account.reactivated": "Account reactivated",
  "account.password_reset": "Password reset",
  "provider.deactivated": "Provider deactivated",
  "provider.reactivated": "Provider reactivated",
  "report.dismissed": "Report dismissed",
  "content.hidden": "Content hidden",
  "content.unhidden": "Content unhidden",
  "content.deleted": "Content deleted",
};
