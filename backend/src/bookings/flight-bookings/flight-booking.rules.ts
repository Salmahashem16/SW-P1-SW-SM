import { BadRequestException } from '@nestjs/common';
import { randomInt } from 'node:crypto';

import type { BookingStatus } from '../booking-status';
import { toCents } from '../hotel-bookings/hotel-booking.rules';
import type { PassengerType } from '../schemas/flight-booking.schema';

/** FLT-22: seats are held for 10 minutes while the user pays. */
export const FLIGHT_HOLD_MINUTES = 10;

/** FLT-12 (b): infants pay 10% of the cabin fare. */
export const INFANT_FARE_RATIO = 0.1;

export const MAX_PASSENGERS = 9;

/** Statuses whose seats count as taken (holds only until they expire). */
export const SEAT_TAKING_STATUSES: BookingStatus[] = ['pendingPayment', 'confirmed'];

/** Whole years between dateOfBirth and `on` (both read as UTC dates). */
export function ageOn(dateOfBirth: Date, on: Date): number {
  let age = on.getUTCFullYear() - dateOfBirth.getUTCFullYear();
  const beforeBirthday =
    on.getUTCMonth() < dateOfBirth.getUTCMonth() ||
    (on.getUTCMonth() === dateOfBirth.getUTCMonth() &&
      on.getUTCDate() < dateOfBirth.getUTCDate());
  if (beforeBirthday) {
    age -= 1;
  }
  return age;
}

/** FLT-12 (b): the type a passenger of this age must be booked as. */
export function passengerTypeForAge(age: number): PassengerType {
  if (age >= 12) return 'adult';
  if (age >= 2) return 'child';
  return 'infant';
}

export interface PassengerInput {
  firstName: string;
  lastName: string;
  passengerType: PassengerType;
  dateOfBirth: Date;
}

/**
 * FLT-12 (b) + FLT-19: each passenger's type matches their age on the
 * outbound departure date, at least one adult, no more infants than adults.
 * Returns the number of seats needed (adults + children).
 */
export function assertPassengersValid(
  passengers: PassengerInput[],
  outboundDepartureAt: Date,
): number {
  if (passengers.length < 1 || passengers.length > MAX_PASSENGERS) {
    throw new BadRequestException(`A booking needs 1 to ${MAX_PASSENGERS} passengers`);
  }

  for (const passenger of passengers) {
    if (passenger.dateOfBirth > outboundDepartureAt) {
      throw new BadRequestException(
        `${passenger.firstName} ${passenger.lastName}: date of birth is after the flight`,
      );
    }
    const expected = passengerTypeForAge(ageOn(passenger.dateOfBirth, outboundDepartureAt));
    if (expected !== passenger.passengerType) {
      throw new BadRequestException(
        `${passenger.firstName} ${passenger.lastName} must be booked as ${expected}, not ${passenger.passengerType} (age on the departure date)`,
      );
    }
  }

  const adults = passengers.filter((p) => p.passengerType === 'adult').length;
  const infants = passengers.filter((p) => p.passengerType === 'infant').length;
  if (adults < 1) {
    throw new BadRequestException('A booking needs at least one adult');
  }
  if (infants > adults) {
    throw new BadRequestException('Each infant must travel with an adult');
  }

  return passengers.length - infants;
}

/** FLT-12 (b): fare for one segment; adults and children full, infants 10%. */
export function priceSegment(fare: number, passengerTypes: PassengerType[]): number {
  return toCents(
    passengerTypes.reduce(
      (sum, type) => sum + (type === 'infant' ? fare * INFANT_FARE_RATIO : fare),
      0,
    ),
  );
}

export function flightHoldExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + FLIGHT_HOLD_MINUTES * 60 * 1000);
}

/** A Pending Payment booking whose hold has run out. */
export function isFlightHoldExpired(
  booking: { status: BookingStatus; holdExpiresAt?: Date | null },
  now: Date = new Date(),
): boolean {
  return (
    booking.status === 'pendingPayment' &&
    Boolean(booking.holdExpiresAt) &&
    booking.holdExpiresAt! <= now
  );
}

/** GEN-11: status a reader should see even before the status job runs. */
export function effectiveFlightStatus(
  booking: {
    status: BookingStatus;
    holdExpiresAt?: Date | null;
    lastArrivalAt?: Date | null;
  },
  now: Date = new Date(),
): BookingStatus {
  if (isFlightHoldExpired(booking, now)) {
    return 'expired';
  }
  if (
    booking.status === 'confirmed' &&
    booking.lastArrivalAt &&
    booking.lastArrivalAt <= now
  ) {
    return 'completed';
  }
  return booking.status;
}

/** Mongo filter: bookings whose seats on this flight + cabin are taken now. */
export function seatTakingFilter(flightId: unknown, cabinClass: string, now: Date = new Date()) {
  return {
    segments: { $elemMatch: { flightId, cabinClass } },
    $or: [
      { status: 'confirmed' },
      { status: 'pendingPayment', holdExpiresAt: { $gt: now } },
    ],
  };
}

const REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** FLT-23: e.g. "FLT-7K3QX9MZ". Uniqueness is enforced by a unique index. */
export function generateFlightBookingReference(): string {
  let code = '';
  for (let i = 0; i < 8; i += 1) {
    code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  }
  return `FLT-${code}`;
}

/*
 * FLT-25: "My bookings" groups, the same three as hotel reservations (HTL-20).
 * Upcoming: paid or still-held trips that haven't ended. Past: completed
 * trips. Cancelled: cancelled bookings and expired holds.
 */
export const FLIGHT_BOOKING_GROUPS = ['upcoming', 'past', 'cancelled'] as const;
export type FlightBookingGroup = (typeof FLIGHT_BOOKING_GROUPS)[number];

export function flightBookingGroup(
  booking: {
    status: BookingStatus;
    holdExpiresAt?: Date | null;
    lastArrivalAt?: Date | null;
  },
  now: Date = new Date(),
): FlightBookingGroup {
  const status = effectiveFlightStatus(booking, now);
  if (status === 'cancelled' || status === 'expired') return 'cancelled';
  if (status === 'completed') return 'past';
  return 'upcoming';
}

/** Mongo filter matching flightBookingGroup() for list queries. */
export function flightBookingGroupFilter(
  group: FlightBookingGroup,
  now: Date = new Date(),
): Record<string, unknown> {
  switch (group) {
    case 'upcoming':
      return {
        $or: [
          { status: 'confirmed', lastArrivalAt: { $gt: now } },
          { status: 'pendingPayment', holdExpiresAt: { $gt: now } },
        ],
      };
    case 'past':
      return {
        $or: [
          { status: 'completed' },
          { status: 'confirmed', lastArrivalAt: { $lte: now } },
        ],
      };
    case 'cancelled':
      return {
        $or: [
          { status: { $in: ['cancelled', 'expired'] } },
          { status: 'pendingPayment', holdExpiresAt: { $lte: now } },
        ],
      };
  }
}

/** FLT-09: one tier of an airline's cancellation policy. */
export interface FlightCancellationTier {
  daysBeforeDeparture: number;
  refundPercentage: number;
}

/**
 * FLT-09: an airline's cancellation policy is a list of tiers. Older data
 * stored a single { cancellationDeadlineHours, refundPercentage } rule; it is
 * read as one tier so existing bookings keep working.
 */
export type FlightCancellationPolicy =
  | { tiers: FlightCancellationTier[] }
  | { cancellationDeadlineHours: number; refundPercentage: number };

export function cancellationTiers(
  policy: FlightCancellationPolicy | null | undefined,
): FlightCancellationTier[] {
  if (!policy) return [];
  if ('tiers' in policy && Array.isArray(policy.tiers)) {
    return [...policy.tiers].sort((a, b) => b.daysBeforeDeparture - a.daysBeforeDeparture);
  }
  if ('cancellationDeadlineHours' in policy) {
    return [{
      daysBeforeDeparture: Math.ceil(policy.cancellationDeadlineHours / 24),
      refundPercentage: policy.refundPercentage,
    }];
  }
  return [];
}

/**
 * FLT-09: the tier with the highest threshold not exceeding the days
 * remaining before departure; 0% when no tier applies.
 */
export function refundTierFor(
  policy: FlightCancellationPolicy | null | undefined,
  departureAt: Date,
  now: Date = new Date(),
): { tier: FlightCancellationTier | null; daysRemaining: number } {
  const daysRemaining = (departureAt.getTime() - now.getTime()) / (24 * 60 * 60 * 1000);
  const tier = cancellationTiers(policy).find((t) => t.daysBeforeDeparture <= daysRemaining) ?? null;
  return { tier, daysRemaining };
}

export interface CancellationSegmentInput {
  flightId: string;
  flightNumber: string | null;
  subtotal: number | null;
  cancellationPolicy: FlightCancellationPolicy | null;
}

export interface CancellationFlightState {
  departureAt: Date;
  status: string;
}

export interface FlightCancellationQuote {
  eligible: boolean;
  /** Why the booking can't be cancelled now; null when it can. */
  reason: string | null;
  refundAmount: number;
  refundPercentage: number;
  /** Departure of the outbound flight: after it, cancelling is refused (FLT-26). */
  deadline: Date | null;
  /** FLT-09: days left before the outbound departure, and the tier used. */
  daysRemaining: number | null;
  appliedTier: FlightCancellationTier | null;
  segments: {
    flightId: string;
    flightNumber: string | null;
    departureAt: Date | null;
    deadline: Date | null;
    refundPercentage: number | null;
    subtotal: number | null;
    refundAmount: number | null;
  }[];
}

/**
 * FLT-26: the refund for cancelling a whole booking now. Used by both the
 * preview and the cancellation itself so they can never disagree. A booking
 * can be cancelled any time before departure while its flights are
 * Scheduled. The refund uses the airline's tiers (FLT-09); a round trip is
 * cancelled as a whole using the outbound segment's tier (FLT-12 a).
 */
export function computeFlightCancellation(
  segments: CancellationSegmentInput[],
  flightsById: Map<string, CancellationFlightState>,
  totalAmount: number,
  now: Date = new Date(),
): FlightCancellationQuote {
  let reason: string | null = null;
  if (segments.length === 0) reason = 'Booking segments are unavailable';

  const flights = segments.map((s) => flightsById.get(s.flightId) ?? null);
  if (flights.some((f) => !f)) reason ??= 'Flight details unavailable';
  if (flights.some((f) => f && f.status !== 'Scheduled')) {
    reason ??= 'Flight is no longer eligible for customer cancellation';
  }

  // The outbound segment is the one that departs first.
  let outboundIndex = -1;
  flights.forEach((f, i) => {
    if (f && (outboundIndex < 0 || f.departureAt < flights[outboundIndex]!.departureAt)) outboundIndex = i;
  });
  const outbound = outboundIndex >= 0 ? segments[outboundIndex] : null;
  const outboundFlight = outboundIndex >= 0 ? flights[outboundIndex] : null;

  let percentage = 0;
  let appliedTier: FlightCancellationTier | null = null;
  let daysRemaining: number | null = null;
  if (outbound && outboundFlight) {
    if (outboundFlight.departureAt.getTime() <= now.getTime()) {
      reason ??= 'The flight has already departed';
    }
    const result = refundTierFor(outbound.cancellationPolicy, outboundFlight.departureAt, now);
    appliedTier = result.tier;
    daysRemaining = Math.max(0, Math.round(result.daysRemaining * 100) / 100);
    percentage = result.tier?.refundPercentage ?? 0;
  }

  const refundAmount = reason === null
    ? Math.min(totalAmount, Math.round(totalAmount * percentage) / 100)
    : 0;

  const details: FlightCancellationQuote['segments'] = segments.map((segment, i) => {
    const flight = flights[i];
    const segmentRefund = segment.subtotal == null ? null : toCents(segment.subtotal * (percentage / 100));
    return {
      flightId: segment.flightId,
      flightNumber: segment.flightNumber,
      departureAt: flight?.departureAt ?? null,
      deadline: flight?.departureAt ?? null,
      refundPercentage: percentage,
      subtotal: segment.subtotal,
      refundAmount: segmentRefund,
    };
  });

  return {
    eligible: reason === null,
    reason,
    refundAmount,
    refundPercentage: percentage,
    deadline: outboundFlight?.departureAt ?? null,
    daysRemaining,
    appliedTier,
    segments: details,
  };
}
