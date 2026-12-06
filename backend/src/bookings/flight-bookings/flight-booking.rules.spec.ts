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
