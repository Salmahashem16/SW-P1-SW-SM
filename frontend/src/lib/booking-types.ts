/**
 * Member 5 (Bookings & payments): shapes returned by backend/src/bookings,
 * backend/src/payments and backend/src/currency. Kept in sync with the
 * toResponse() mappers there.
 */
import type { BookingStatus } from "./types";
import type { CancellationTier } from "./hotel-types";

export type BookingKind = "flight" | "hotel";
export type BookingGroup = "upcoming" | "past" | "cancelled";
export type RefundStatus = "none" | "pending" | "refunded" | "failed";
export type PassengerType = "adult" | "child" | "infant";

export const BOOKING_GROUPS: { value: BookingGroup; label: string }[] = [
  { value: "upcoming", label: "Upcoming" },
  { value: "past", label: "Past" },
  { value: "cancelled", label: "Cancelled" },
];

export interface Place {
  code: string;
  name: string;
  city: string;
  country: string;
  timeZone: string;
}

export type { CancellationPolicy as FlightCancellationPolicy } from "@/lib/flight-types";
import type { CancellationPolicy as FlightCancellationPolicy } from "@/lib/flight-types";

export interface FlightBaggagePolicy {
  extraBagPrice: number;
  maxExtraBags: number;
}

interface BookingCommon {
  id: string;
  bookingReference: string | null;
  status: BookingStatus;
  group: BookingGroup;
  totalAmount: number;
  currency: string;
  holdExpiresAt: string | null;
  policiesAcceptedAt: string | null;
  paymentId: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  refundPercentage: number | null;
  refundAmount: number | null;
  refundStatus: RefundStatus;
  refundId: string | null;
  createdAt: string;
}

export interface FlightSegment {
  flightId: string;
  flightNumber: string | null;
  cabinClass: string | null;
  airlineId: string | null;
  airline: { name: string; code: string } | null;
  origin: Place | null;
  destination: Place | null;
  flightStatus: string | null;
  departureAt: string | null;
  arrivalAt: string | null;
  fare: number | null;
  subtotal: number | null;
}

export interface FlightPassenger {
  firstName: string;
  lastName: string;
  passengerType: PassengerType | null;
  dateOfBirth: string | null;
  documentNumber: string | null;
}

/** GET /api/flight-bookings/:id (FLT-25) */
export interface FlightBooking extends BookingCommon {
  airlineId: string;
  departureAt: string;
  lastArrivalAt: string | null;
  segments: FlightSegment[];
  passengers: FlightPassenger[];
  seatCount: number;
  cancellationReason: string | null;
}

export interface HotelBookingRoom {
  roomId: string;
  name: string;
  type: string | null;
  pricePerNight: number;
  adults: number;
  children: number[];
  subtotal: number;
}

/** GET /api/hotel-bookings/:id (HTL-20) */
export interface HotelBooking extends BookingCommon {
  hotel: {
    id: string;
    name?: string | null;
    city?: string | null;
    country?: string | null;
    address?: string | null;
  };
  checkIn: string;
  checkOut: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  nights: number;
  rooms: HotelBookingRoom[];
  cancellationTiers: CancellationTier[];
}

export type AnyBooking = FlightBooking | HotelBooking;

/** GET /api/bookings/flight/:id/policies (PAY-02) */
export interface FlightPolicies {
  bookingId: string;
  bookingType: "flight";
  totalAmount: number;
  currency: string;
  policiesAcceptedAt: string | null;
  segments: {
    flightId: string;
    flightNumber: string | null;
    airline: { name: string; code: string } | null;
    origin: Place | null;
    destination: Place | null;
    cabinClass: string | null;
    departureAt: string | null;
    cancellationPolicy: FlightCancellationPolicy | null;
    baggagePolicy: FlightBaggagePolicy | null;
  }[];
}

/** GET /api/bookings/hotel/:id/policies (PAY-02) */
export interface HotelPolicies {
  bookingId: string;
  bookingType: "hotel";
  hotel: { id: string; name: string } | null;
  checkIn: string;
  checkOut: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  cancellationTiers: CancellationTier[];
  totalAmount: number;
  currency: string;
  policiesAcceptedAt: string | null;
}

export type BookingPolicies = FlightPolicies | HotelPolicies;

/** POST /api/flight-bookings/quote (FLT-21) */
export interface FlightQuote {
  segments: {
    direction: "outbound" | "return";
    flightId: string;
    flightNumber: string;
    airline: { name: string; code: string } | null;
    origin: Place | null;
    destination: Place | null;
    departureAt: string;
    arrivalAt: string;
    cabinClass: string;
    fare: number;
    infantFare: number;
    lines: { passengerType: PassengerType; count: number; unitPrice: number }[];
    subtotal: number;
    seatsLeft: number;
    enoughSeats: boolean;
    freeBaggageCount: number | null;
    maxBagWeightKg: number | null;
    cancellationPolicy: FlightCancellationPolicy | null;
    baggagePolicy: FlightBaggagePolicy | null;
  }[];
  passengers: { adults: number; children: number; infants: number };
  seatCount: number;
  totalAmount: number;
  currency: string;
  holdMinutes: number;
}

/** POST /api/hotel-bookings/quote (HTL-16) */
export interface HotelQuote {
  hotel: { id: string; name: string; city: string; country: string } | null;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: {
    roomId: string;
    name: string;
    type: string | null;
    maxOccupancy: number;
    pricePerNight: number;
    adults: number;
    children: number[];
    subtotal: number;
  }[];
  totalAmount: number;
  currency: string;
  checkInTime: string | null;
  checkOutTime: string | null;
  cancellationTiers: CancellationTier[];
  holdMinutes: number;
}

/** GET /api/flight-bookings/:id/cancellation-preview (FLT-26) */
export interface FlightCancellationPreview {
  bookingId: string;
  totalAmount: number;
  currency: string;
  eligible: boolean;
  reason: string | null;
  refundAmount: number;
  refundPercentage: number;
  deadline: string | null;
  segments: {
    flightId: string;
    flightNumber: string | null;
    departureAt: string | null;
    deadline: string | null;
    refundPercentage: number | null;
    subtotal: number | null;
    refundAmount: number | null;
  }[];
}

/** GET /api/hotel-bookings/:id/cancellation-preview (HTL-21) */
export interface HotelCancellationPreview {
  bookingId: string;
  totalAmount: number;
  currency: string;
  daysBeforeCheckIn: number;
  appliedTier: CancellationTier | null;
  refundPercentage: number;
  refundAmount: number;
}

export type PaymentStatus = "pending" | "processing" | "succeeded" | "failed" | "cancelled";

/** POST /api/payments, GET /api/payments/:id (PAY-01) */
export interface Payment {
  id: string;
  bookingId: string;
  bookingType: BookingKind;
  amount: number;
  currency: string;
  status: PaymentStatus;
  retryCount: number;
  failureReason: string | null;
  verifiedAt: string | null;
  holdExpiresAt: string | null;
  bookingOutcome: string | null;
  lateRefundId: string | null;
  clientSecret?: string | null;
}

/** GET /api/refunds/:id (PAY-03) */
export interface Refund {
  id: string;
  bookingId: string;
  bookingType: BookingKind;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
}

/** GET /api/currency/rates */
export interface CurrencyRates {
  base: string;
  rates: Record<string, number>;
  available: boolean;
  stale: boolean;
  source: string | null;
  updatedAt: string | null;
  indicative: true;
}

export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  none: "No refund",
  pending: "Refund processing",
  refunded: "Refunded",
  failed: "Refund failed",
};

export const PASSENGER_TYPE_LABELS: Record<PassengerType, string> = {
  adult: "Adult (12+)",
  child: "Child (2–11)",
  infant: "Infant (under 2)",
};

export function isFlightBooking(b: AnyBooking): b is FlightBooking {
  return "segments" in b;
}

/** "CAI → DXB" for a flight booking, or the hotel name. */
export function bookingTitle(b: AnyBooking): string {
  if (isFlightBooking(b)) {
    const first = b.segments[0];
    const from = first?.origin?.code;
    const to = first?.destination?.code;
    const route = from && to ? `${from} → ${to}` : (first?.flightNumber ?? "Flight");
    return b.segments.length > 1 ? `${route} (round trip)` : route;
  }
  return b.hotel.name ?? "Hotel reservation";
}
