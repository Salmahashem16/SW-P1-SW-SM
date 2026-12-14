/**
 * Member 4 (Hotels): shapes returned by the backend `hotels` module.
 * Kept in sync with backend/src/hotels (*.service.ts response mappers).
 */

import type { BookingStatus } from "./types";

export interface HotelPhoto {
  id: string;
  url: string;
}

export interface CancellationTier {
  daysBeforeCheckIn: number;
  refundPercentage: number;
}

/** GET /api/hotels/:id (HTL-02); also returned by PATCH /api/hotels/:id. */
export interface Hotel {
  id: string;
  name: string;
  address: string;
  city: string;
  country: string;
  description: string;
  starClass: number | null;
  amenities: string[];
  photos: HotelPhoto[];
  checkInTime: string;
  checkOutTime: string;
  cancellationTiers: CancellationTier[];
  ratingAverage: number | null;
  ratingCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HotelDetails extends Hotel {
  latestReviews: Review[];
  /** Only when checkIn and checkOut were passed. */
  availability: AvailableRooms | null;
}

/** GET /api/hotels/search (HTL-11, HTL-12) */
export interface HotelSearchItem {
  id: string;
  name: string;
  address: string;
  city: string;
  country: string;
  starClass: number | null;
  amenities: string[];
  photo: string | null;
  ratingAverage: number | null;
  ratingCount: number;
  freeRooms: number;
  minPricePerNight: number;
}

export interface HotelSearchResult {
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  rooms: number;
  items: HotelSearchItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** GET /api/hotels/:id/rooms/available (HTL-15) */
export interface AvailableRoom {
  id: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  totalPrice: number;
}

export interface AvailableRooms {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: AvailableRoom[];
}

/** Date ranges: `to` is exclusive, like a check-out date. */
export interface DateRange {
  id: string;
  from: string;
  to: string;
}

/** GET /api/hotels/:id/rooms (moderator view, HTL-03 to HTL-06) */
export interface ManagedRoom {
  id: string;
  hotelId: string;
  name: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  isActive: boolean;
  availability: DateRange[];
  blocks: (DateRange & { reason: string | null })[];
}

/** GET /api/hotels/:id/availability (HTL-08) */
export type DayStatus =
  | { date: string; status: "Available" | "Blocked" | "Unavailable" }
  | { date: string; status: "Booked"; bookingReference: string | null; bookingStatus: BookingStatus };

export interface AvailabilityCalendar {
  hotelId: string;
  from: string;
  to: string;
  rooms: { id: string; name: string; type: string; isActive: boolean; days: DayStatus[] }[];
}

/** GET /api/hotels/:id/reservations (HTL-22) */
export interface HotelReservation {
  id: string;
  bookingReference: string | null;
  guest: { id: string; name: string; email: string } | null;
  checkIn: string;
  checkOut: string;
  rooms: { id: string; name: string | null; adults: number | null; children: number[] }[];
  totalAmount: number;
  currency: string;
  status: BookingStatus;
  createdAt: string;
}

/** HTL-23 / HTL-24 */
export interface Review {
  id: string;
  hotelId: string;
  bookingId: string;
  userId: string | null;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
  author?: { id: string; name: string } | null;
}

export interface ReviewList {
  hotelId: string;
  ratingAverage: number | null;
  ratingCount: number;
  items: Review[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** GET /api/hotel-bookings/:id/review (HTL-23): the user's own review, if any. */
export interface MyReview {
  review: (Review & { hidden: boolean }) | null;
}

/** The fields of Member 5's GET /api/hotel-bookings that the review section reads. */
export interface MyHotelBooking {
  id: string;
  bookingReference: string | null;
  status: BookingStatus;
  hotel: { id: string; name?: string | null };
  checkIn: string;
  checkOut: string;
}

/**
 * Room prices are stored in the platform currency (backend PLATFORM_CURRENCY).
 * Showing them in the user's preferred currency is Member 5's task.
 */
export { PLATFORM_CURRENCY as HOTEL_CURRENCY } from "@/lib/format";

export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Today as YYYY-MM-DD in the user's time zone (for date inputs). */
export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * True for a real calendar day in YYYY-MM-DD form. Date inputs can hand
 * over half-typed values (e.g. a 5-digit year) while the user types.
 */
export function isValidDay(value: string): boolean {
  if (!DAY_PATTERN.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * Adds days to a YYYY-MM-DD date (UTC math, so no DST surprises).
 * Returns "" for an invalid date instead of throwing.
 */
export function addDaysIso(day: string, days: number): string {
  if (!isValidDay(day)) return "";
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * HTL-10 in plain words. Rule (same as FLT-09): the tier with the highest
 * threshold not above the days left applies; no matching tier = no refund.
 */
export function describeTiers(tiers: CancellationTier[]): string[] {
  if (tiers.length === 0) return ["Cancellations are not refunded."];
  const lines = [...tiers]
    .sort((a, b) => b.daysBeforeCheckIn - a.daysBeforeCheckIn)
    .map((t) =>
      t.daysBeforeCheckIn === 0
        ? `Up to the day of check-in: ${t.refundPercentage}% refund`
        : `${t.daysBeforeCheckIn} or more days before check-in: ${t.refundPercentage}% refund`,
    );
  if (!tiers.some((t) => t.daysBeforeCheckIn === 0)) {
    lines.push(`Less than ${Math.min(...tiers.map((t) => t.daysBeforeCheckIn))} days before check-in: no refund`);
  }
  return lines;
}

/** HTL-11: the same date rules the backend checks. Returns an error or null. */
export function stayDatesError(checkIn: string, checkOut: string): string | null {
  if (!checkIn || !checkOut) return "Choose check-in and check-out dates";
  if (!isValidDay(checkIn) || !isValidDay(checkOut)) return "Choose valid dates";
  if (checkIn < todayIso()) return "Check-in cannot be in the past";
  if (checkOut <= checkIn) return "Check-out must be after check-in";
  return null;
}
