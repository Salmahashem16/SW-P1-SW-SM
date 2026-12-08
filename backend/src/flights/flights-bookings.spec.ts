import { FlightsService } from './flights.service';
import { Types } from 'mongoose';
import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';

describe('FLT-29', () => {
  const flightId = new Types.ObjectId();
  const airlineId = new Types.ObjectId();

  const user = {
    role: 'airlineModerator',
    providerType: 'airline',
    providerId: airlineId.toString(),
  } as AuthUser;

  const booking = {
    _id: new Types.ObjectId(),
    bookingReference: 'TEST-001',
    status: 'confirmed',
    totalAmount: 500,
    currency: 'USD',
    segments: [
      {
        flightId,
        cabinClass: 'Economy',
      },
    ],
    passengers: [
      {
        firstName: 'John',
        lastName: 'Smith',
        passengerType: 'adult',
      },
    ],
  };

  const flightModel = {
    findById: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: flightId,
        airlineId,
      }),
    }),
  };

  const bookingModel = {
    find: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue([booking]),
  };

  const service = new FlightsService(
    {} as never,
    {} as never,
    flightModel as never,
    bookingModel as never,
    {} as never,
    {} as never,
  );

  it('returns flight bookings', async () => {
    const result = await service.getFlightBookings(
      flightId.toString(),
      user,
    );

    expect(result).toHaveLength(1);
    expect(result[0].bookingReference).toBe('TEST-001');
    expect(result[0].passengerCount).toBe(1);
    expect(result[0].cabinClass).toBe('Economy');
  });

  it('exports passengers as CSV', async () => {
    const csv = await service.exportFlightPassengers(
      flightId.toString(),
      user,
    );

    expect(csv).toContain('TEST-001');
    expect(csv).toContain('John');
    expect(csv).toContain('Smith');
    expect(csv).toContain('Economy');

    expect(bookingModel.find).toHaveBeenLastCalledWith({
      'segments.flightId': flightId,
      status: 'confirmed',
    });
  });

  it('rejects moderators from another airline', async () => {
    const otherUser = {
      ...user,
      providerId: new Types.ObjectId().toString(),
    };

    await expect(
      service.getFlightBookings(
        flightId.toString(),
        otherUser,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.exportFlightPassengers(
        flightId.toString(),
        otherUser,
      ),
    ).rejects.toThrow(ForbiddenException);
  });
});
