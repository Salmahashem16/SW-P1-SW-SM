import { BadRequestException } from '@nestjs/common';

import {
  ageOn,
  assertPassengersValid,
  effectiveFlightStatus,
  generateFlightBookingReference,
  passengerTypeForAge,
  priceSegment,
} from './flight-booking.rules';

const day = (d: string) => new Date(`${d}T00:00:00.000Z`);
const departure = new Date('2027-01-15T08:30:00.000Z');

describe('flight booking rules', () => {
  it('computes age on the departure date', () => {
    expect(ageOn(day('2015-01-15'), departure)).toBe(12);
    expect(ageOn(day('2015-01-16'), departure)).toBe(11);
  });

  it('maps ages to passenger types (FLT-12 b)', () => {
    expect(passengerTypeForAge(30)).toBe('adult');
    expect(passengerTypeForAge(12)).toBe('adult');
    expect(passengerTypeForAge(11)).toBe('child');
    expect(passengerTypeForAge(2)).toBe('child');
    expect(passengerTypeForAge(1)).toBe('infant');
  });

  it('counts seats for adults and children only', () => {
    const seats = assertPassengersValid(
      [
        { firstName: 'A', lastName: 'One', passengerType: 'adult', dateOfBirth: day('1990-03-01') },
        { firstName: 'C', lastName: 'Two', passengerType: 'child', dateOfBirth: day('2018-03-01') },
        { firstName: 'I', lastName: 'Three', passengerType: 'infant', dateOfBirth: day('2026-03-01') },
      ],
      departure,
    );
    expect(seats).toBe(2);
  });

  it('rejects a type that does not match the date of birth', () => {
    expect(() =>
      assertPassengersValid(
        [{ firstName: 'A', lastName: 'B', passengerType: 'child', dateOfBirth: day('1990-03-01') }],
        departure,
      ),
    ).toThrow(BadRequestException);
  });

  it('needs an adult and no more infants than adults', () => {
    expect(() =>
      assertPassengersValid(
        [{ firstName: 'C', lastName: 'B', passengerType: 'child', dateOfBirth: day('2018-03-01') }],
        departure,
      ),
    ).toThrow('at least one adult');

    expect(() =>
      assertPassengersValid(
        [
          { firstName: 'A', lastName: 'B', passengerType: 'adult', dateOfBirth: day('1990-03-01') },
          { firstName: 'I', lastName: 'One', passengerType: 'infant', dateOfBirth: day('2026-03-01') },
          { firstName: 'I', lastName: 'Two', passengerType: 'infant', dateOfBirth: day('2026-04-01') },
        ],
        departure,
      ),
    ).toThrow('infant');
  });

  it('charges infants 10% of the fare', () => {
    expect(priceSegment(200, ['adult', 'child', 'infant'])).toBe(420);
  });

  it('reads expired holds and finished trips correctly (GEN-11)', () => {
    const now = new Date('2027-01-20T00:00:00.000Z');
    expect(
      effectiveFlightStatus({ status: 'pendingPayment', holdExpiresAt: day('2027-01-19') }, now),
    ).toBe('expired');
    expect(
      effectiveFlightStatus({ status: 'confirmed', lastArrivalAt: day('2027-01-19') }, now),
    ).toBe('completed');
    expect(
      effectiveFlightStatus({ status: 'confirmed', lastArrivalAt: day('2027-01-21') }, now),
    ).toBe('confirmed');
  });

  it('generates FLT- references', () => {
    expect(generateFlightBookingReference()).toMatch(/^FLT-[A-Z2-9]{8}$/);
  });
});

import {
  computeFlightCancellation,
  flightBookingGroup,
} from './flight-booking.rules';

describe('flight booking groups (FLT-25)', () => {
  const now = new Date('2027-01-10T00:00:00.000Z');
  const later = new Date('2027-01-20T00:00:00.000Z');
  const earlier = new Date('2027-01-01T00:00:00.000Z');

  it('puts live holds and future trips in upcoming', () => {
    expect(flightBookingGroup({ status: 'pendingPayment', holdExpiresAt: later }, now)).toBe('upcoming');
    expect(flightBookingGroup({ status: 'confirmed', lastArrivalAt: later }, now)).toBe('upcoming');
  });

  it('puts finished trips in past', () => {
    expect(flightBookingGroup({ status: 'confirmed', lastArrivalAt: earlier }, now)).toBe('past');
    expect(flightBookingGroup({ status: 'completed' }, now)).toBe('past');
  });

  it('puts cancelled bookings and expired holds in cancelled', () => {
    expect(flightBookingGroup({ status: 'cancelled' }, now)).toBe('cancelled');
    expect(flightBookingGroup({ status: 'pendingPayment', holdExpiresAt: earlier }, now)).toBe('cancelled');
  });
});

describe('computeFlightCancellation (FLT-26)', () => {
  const now = new Date('2027-01-10T00:00:00.000Z');
  const segment = (flightId: string, subtotal: number, hours: number, pct: number) => ({
    flightId,
    flightNumber: flightId.toUpperCase(),
    subtotal,
    cancellationPolicy: { cancellationDeadlineHours: hours, refundPercentage: pct },
  });

  it('refunds each segment by its policy and reports the earliest deadline', () => {
    const flights = new Map([
      ['a', { departureAt: new Date('2027-01-15T10:00:00.000Z'), status: 'Scheduled' }],
      ['b', { departureAt: new Date('2027-01-20T10:00:00.000Z'), status: 'Scheduled' }],
    ]);
    const quote = computeFlightCancellation(
      [segment('a', 200, 24, 50), segment('b', 100, 48, 100)],
      flights,
      300,
      now,
    );
    expect(quote.eligible).toBe(true);
    expect(quote.refundAmount).toBe(200);
    expect(quote.refundPercentage).toBeCloseTo(66.67, 2);
    expect(quote.deadline?.toISOString()).toBe('2027-01-14T10:00:00.000Z');
    expect(quote.segments.map((s) => s.refundAmount)).toEqual([100, 100]);
  });

  it('is not eligible after the deadline', () => {
    const flights = new Map([
      ['a', { departureAt: new Date('2027-01-10T12:00:00.000Z'), status: 'Scheduled' }],
    ]);
    const quote = computeFlightCancellation([segment('a', 200, 24, 50)], flights, 200, now);
    expect(quote.eligible).toBe(false);
    expect(quote.reason).toBe('The cancellation deadline has passed');
  });

  it('is not eligible when the flight is no longer scheduled', () => {
    const flights = new Map([
      ['a', { departureAt: new Date('2027-02-10T12:00:00.000Z'), status: 'Cancelled' }],
    ]);
    const quote = computeFlightCancellation([segment('a', 200, 24, 50)], flights, 200, now);
    expect(quote.eligible).toBe(false);
  });
});
