import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import { DomainEvents } from '../../common/events/domain-events';
import { PLATFORM_CURRENCY } from '../booking-status';
import { FlightBooking } from '../schemas/flight-booking.schema';

type BookingDoc = FlightBooking & { _id: Types.ObjectId };

export interface FlightCancellationImpact {
  /** Confirmed bookings that become Cancelled with a 100% refund. */
  confirmedBookings: number;
  /** Unexpired Pending Payment holds that are released. */
  pendingHolds: number;
  passengers: number;
  refundTotal: number;
  currency: string;
}

/**
 * FLT-06: what happens to bookings when an airline cancels a flight.
 *
 * Lives in the global BookingsModule so FlightsService (Member 3) can use it
 * without importing the flight-bookings module (no circular import).
 */
@Injectable()
export class FlightCancellationService {
  constructor(
    @InjectModel(FlightBooking.name)
    private readonly bookingModel: Model<FlightBooking>,
    private readonly events: DomainEvents,
  ) {}

  /** For the "are you sure?" step before cancelling (FLT-06). */
  async previewImpact(flightId: Types.ObjectId, now: Date = new Date()): Promise<FlightCancellationImpact> {
    const [confirmed, pendingHolds] = await Promise.all([
      this.bookingModel
        .find({ 'segments.flightId': flightId, status: 'confirmed' })
        .select('totalAmount currency passengers')
        .lean<BookingDoc[]>()
        .exec(),
      this.bookingModel
        .countDocuments({
          'segments.flightId': flightId,
          status: 'pendingPayment',
          holdExpiresAt: { $gt: now },
        })
        .exec(),
    ]);

    return {
      confirmedBookings: confirmed.length,
      pendingHolds,
      passengers: confirmed.reduce((sum, b) => sum + (b.passengers?.length ?? 0), 0),
      refundTotal: roundCents(confirmed.reduce((sum, b) => sum + b.totalAmount, 0)),
      currency: confirmed[0]?.currency ?? PLATFORM_CURRENCY,
    };
  }

  /**
   * FLT-06, called after the flight itself is Cancelled:
   *  - every Confirmed booking with a segment on this flight becomes
   *    Cancelled with a 100% refund of its total (a round trip is cancelled
   *    as a whole, FLT-12); refundStatus 'pending' until PAY-03 issues it;
   *  - every Pending Payment hold on it is released (becomes Expired, the
   *    only other GEN-11 transition from Pending Payment);
   *  - 'flightBooking.cancelled' is emitted per booking for PAY-03 refunds
   *    and GEN-01 notifications.
   * Safe to call again for the same flight: it only touches bookings that
   * are still Confirmed or Pending Payment.
   */
  async cancelBookingsForFlight(
    flightId: Types.ObjectId,
    now: Date = new Date(),
  ): Promise<FlightCancellationImpact> {
    const released = await this.bookingModel
      .updateMany(
        { 'segments.flightId': flightId, status: 'pendingPayment' },
        { $set: { status: 'expired', holdExpiresAt: now } },
      )
      .exec();

    const affected = await this.bookingModel
      .find({ 'segments.flightId': flightId, status: 'confirmed' })
      .select('_id')
      .lean<{ _id: Types.ObjectId }[]>()
      .exec();

    const cancelled: BookingDoc[] = [];
    for (const { _id } of affected) {
      const booking = await this.bookingModel
        .findOneAndUpdate(
          { _id, status: 'confirmed' },
          [
            {
              $set: {
                status: 'cancelled',
                cancelledAt: now,
                cancellationReason: 'flightCancelled',
                refundPercentage: 100,
                refundAmount: '$totalAmount',
                refundStatus: {
                  $cond: [{ $gt: ['$totalAmount', 0] }, 'pending', 'none'],
                },
              },
            },
          ],
          { returnDocument: 'after', updatePipeline: true },
        )
        .lean<BookingDoc>()
        .exec();
      if (booking) {
        cancelled.push(booking);
      }
    }

    for (const booking of cancelled) {
      const segment = booking.segments?.find((s) => String(s.flightId) === String(flightId));
      void this.events.emit('flightBooking.cancelled', {
        bookingId: String(booking._id),
        userId: String(booking.userId),
        airlineId: String(booking.airlineId),
        flightId: String(flightId),
        flightNumber: segment?.flightNumber ?? null,
        bookingReference: booking.bookingReference,
        paymentId: booking.paymentId,
        reason: 'flightCancelled',
        refundAmount: booking.refundAmount ?? 0,
        currency: booking.currency,
      });
    }

    return {
      confirmedBookings: cancelled.length,
      pendingHolds: released.modifiedCount,
      passengers: cancelled.reduce((sum, b) => sum + (b.passengers?.length ?? 0), 0),
      refundTotal: roundCents(cancelled.reduce((sum, b) => sum + (b.refundAmount ?? 0), 0)),
      currency: cancelled[0]?.currency ?? PLATFORM_CURRENCY,
    };
  }
}

function roundCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}
