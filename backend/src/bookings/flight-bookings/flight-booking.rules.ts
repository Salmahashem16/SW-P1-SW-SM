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

export interface CancellationSegmentInput {
  flightId: string;
  flightNumber: string | null;
  subtotal: number | null;
  cancellationPolicy: {
    cancellationDeadlineHours: number;
    refundPercentage: number;
  } | null;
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
  /** The earliest deadline across segments: after it, cancelling is refused. */
  deadline: Date | null;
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
 * preview and the cancellation itself so they can never disagree. Every
 * segment must still be Scheduled and before its airline's deadline.
 */
export function computeFlightCancellation(
  segments: CancellationSegmentInput[],
  flightsById: Map<string, CancellationFlightState>,
  totalAmount: number,
  now: Date = new Date(),
): FlightCancellationQuote {
  let reason: string | null = null;
  let refund = 0;
  let earliest: Date | null = null;
  const details: FlightCancellationQuote['segments'] = [];

  if (segments.length === 0) {
    reason = 'Booking segments are unavailable';
  }

  for (const segment of segments) {
    const policy = segment.cancellationPolicy;
    const flight = flightsById.get(segment.flightId);

    if (!policy || !flight || segment.subtotal == null) {
      reason ??= 'Cancellation policy or flight details unavailable';
      details.push({
        flightId: segment.flightId,
        flightNumber: segment.flightNumber,
        departureAt: flight?.departureAt ?? null,
        deadline: null,
        refundPercentage: null,
        subtotal: segment.subtotal,
        refundAmount: null,
      });
      continue;
    }

    const deadline = new Date(
      flight.departureAt.getTime() - policy.cancellationDeadlineHours * 60 * 60 * 1000,
    );
    const hoursBeforeDeparture =
      (flight.departureAt.getTime() - now.getTime()) / (1000 * 60 * 60);

    if (flight.status !== 'Scheduled') {
      reason ??= 'Flight is no longer eligible for customer cancellation';
    } else if (
      hoursBeforeDeparture <= 0 ||
      hoursBeforeDeparture < policy.cancellationDeadlineHours
    ) {
      reason ??= 'The cancellation deadline has passed';
    }

    const segmentRefund = segment.subtotal * (policy.refundPercentage / 100);
    refund += segmentRefund;
    if (!earliest || deadline < earliest) earliest = deadline;

    details.push({
      flightId: segment.flightId,
      flightNumber: segment.flightNumber,
      departureAt: flight.departureAt,
      deadline,
      refundPercentage: policy.refundPercentage,
      subtotal: segment.subtotal,
      refundAmount: toCents(segmentRefund),
    });
  }

  const refundAmount = Math.min(totalAmount, Math.round(refund * 100) / 100);
  const refundPercentage =
    totalAmount > 0 ? Math.round((refundAmount / totalAmount) * 10000) / 100 : 0;

  return {
    eligible: reason === null,
    reason,
    refundAmount,
    refundPercentage,
    deadline: earliest,
    segments: details,
  };
}
