import { Types } from 'mongoose';

import { FlightCancellationService } from './flight-cancellation.service';

/** FLT-06: affected bookings and refunds when a flight is cancelled. */
describe('FlightCancellationService', () => {
  const flightId = new Types.ObjectId();
  const now = new Date('2027-01-10T10:00:00.000Z');

  const confirmedBooking = {
    _id: new Types.ObjectId(),
    userId: new Types.ObjectId(),
    airlineId: new Types.ObjectId(),
    bookingReference: 'FLT-ABCDEFGH',
    paymentId: 'pi_1',
    status: 'cancelled',
    totalAmount: 420,
    refundAmount: 420,
    currency: 'USD',
    segments: [{ flightId, cabinClass: 'Economy', flightNumber: 'MS100' }],
    passengers: [
      { firstName: 'A', lastName: 'One', passengerType: 'adult' },
      { firstName: 'I', lastName: 'Two', passengerType: 'infant' },
    ],
  };

  const query = <T>(value: T) => ({
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(value),
  });

  function setup() {
    const bookingModel = {
      updateMany: jest.fn().mockReturnValue(query({ modifiedCount: 3 })),
      find: jest.fn().mockReturnValue(query([{ _id: confirmedBooking._id }])),
      findOneAndUpdate: jest.fn().mockReturnValue(query(confirmedBooking)),
    };
    const events = { emit: jest.fn().mockResolvedValue(undefined) };
    const service = new FlightCancellationService(bookingModel as never, events as never);
    return { service, bookingModel, events };
  }

  it('releases holds, cancels confirmed bookings with a 100% refund and notifies', async () => {
    const { service, bookingModel, events } = setup();

    const impact = await service.cancelBookingsForFlight(flightId, now);

    expect(bookingModel.updateMany).toHaveBeenCalledWith(
      { 'segments.flightId': flightId, status: 'pendingPayment' },
      { $set: { status: 'expired', holdExpiresAt: now } },
    );

    const [filter, pipeline] = bookingModel.findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({ _id: confirmedBooking._id, status: 'confirmed' });
    expect(pipeline[0].$set).toMatchObject({
      status: 'cancelled',
      cancellationReason: 'flightCancelled',
      refundPercentage: 100,
      refundAmount: '$totalAmount',
    });

    expect(events.emit).toHaveBeenCalledWith(
      'flightBooking.cancelled',
      expect.objectContaining({
        bookingId: String(confirmedBooking._id),
        reason: 'flightCancelled',
        refundAmount: 420,
        flightNumber: 'MS100',
      }),
    );

    expect(impact).toEqual({
      confirmedBookings: 1,
      pendingHolds: 3,
      passengers: 2,
      refundTotal: 420,
      currency: 'USD',
    });
  });

  it('skips a booking that changed meanwhile', async () => {
    const { service, bookingModel, events } = setup();
    bookingModel.findOneAndUpdate.mockReturnValue(query(null));

    const impact = await service.cancelBookingsForFlight(flightId, now);

    expect(events.emit).not.toHaveBeenCalled();
    expect(impact.confirmedBookings).toBe(0);
    expect(impact.refundTotal).toBe(0);
  });
});
