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

describe('computeFlightCancellation (FLT-09, FLT-26)', () => {
  const now = new Date('2027-01-10T00:00:00.000Z');
  const tiers = {
    tiers: [
      { daysBeforeDeparture: 7, refundPercentage: 100 },
      { daysBeforeDeparture: 3, refundPercentage: 50 },
      { daysBeforeDeparture: 1, refundPercentage: 20 },
    ],
  };
  const segment = (flightId: string, subtotal: number) => ({
    flightId,
    flightNumber: flightId.toUpperCase(),
    subtotal,
    cancellationPolicy: tiers,
  });
  const at = (days: number, status = 'Scheduled') => ({
    departureAt: new Date(now.getTime() + days * 24 * 60 * 60 * 1000),
    status,
  });

  it('uses the tier with the highest threshold not above the days left', () => {
    const quote = computeFlightCancellation([segment('a', 1000)], new Map([['a', at(5)]]), 1000, now);
    expect(quote.eligible).toBe(true);
    expect(quote.appliedTier).toEqual({ daysBeforeDeparture: 3, refundPercentage: 50 });
    expect(quote.refundAmount).toBe(500);
  });

  it('refunds 100% from 7 days and 0% when no tier applies', () => {
    expect(computeFlightCancellation([segment('a', 1000)], new Map([['a', at(8)]]), 1000, now).refundAmount).toBe(1000);
    const late = computeFlightCancellation([segment('a', 1000)], new Map([['a', at(0.5)]]), 1000, now);
    expect(late.eligible).toBe(true);
    expect(late.refundAmount).toBe(0);
  });

  it('cancels a round trip as a whole with the outbound tier', () => {
    const quote = computeFlightCancellation(
      [segment('ret', 1000), segment('out', 1000)],
      new Map([['out', at(5)], ['ret', at(9)]]),
      2000,
      now,
    );
    expect(quote.refundPercentage).toBe(50);
    expect(quote.refundAmount).toBe(1000);
  });

  it('reads the old single-rule policy as one tier', () => {
    const old = { flightId: 'a', flightNumber: 'A', subtotal: 200, cancellationPolicy: { cancellationDeadlineHours: 48, refundPercentage: 80 } };
    expect(computeFlightCancellation([old], new Map([['a', at(3)]]), 200, now).refundAmount).toBe(160);
  });

  it('is not eligible after departure or when the flight is not scheduled', () => {
    expect(computeFlightCancellation([segment('a', 200)], new Map([['a', at(-1)]]), 200, now).eligible).toBe(false);
    expect(computeFlightCancellation([segment('a', 200)], new Map([['a', at(10, 'Cancelled')]]), 200, now).eligible).toBe(false);
  });
});
