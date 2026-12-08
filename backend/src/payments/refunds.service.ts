import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import Stripe from 'stripe';

import type { AuthUser } from '../auth/auth.types';
import type { BookingType } from '../bookings/booking-status';
import { FlightBookingsService } from '../bookings/flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../bookings/hotel-bookings/hotel-bookings.service';
import { FlightBooking } from '../bookings/schemas/flight-booking.schema';
import { HotelBooking } from '../bookings/schemas/hotel-booking.schema';
import type { RefundStatus } from '../bookings/schemas/hotel-booking.schema';
import { DomainEvents } from '../common/events/domain-events';
import { Payment } from './schemas/payment.schema';

@Injectable()
export class RefundsService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(RefundsService.name);
  private readonly running = new Set<string>();
  private timer?: NodeJS.Timeout;
  private reconciling = false;

  constructor(
    private readonly config: ConfigService,
    private readonly events: DomainEvents,

    @InjectModel(Payment.name)
    private readonly payments: Model<Payment>,

    @InjectModel(FlightBooking.name)
    private readonly flightBookings: Model<FlightBooking>,

    @InjectModel(HotelBooking.name)
    private readonly hotelBookings: Model<HotelBooking>,

    private readonly flights: FlightBookingsService,
    private readonly hotels: HotelBookingsService,
    private readonly refunds: RefundsService,
  ) {}

  onModuleInit() {
    this.events.on('flightBooking.cancelled', async (event) => {
      if (event.refundAmount > 0) {
        await this.issueRefund('flight', event.bookingId);
      }
    });

    this.events.on('hotelBooking.cancelled', async (event) => {
      if (event.refundAmount > 0) {
        await this.issueRefund('hotel', event.bookingId);
      }
    });

    // Recover pending refunds if an event was missed or Stripe
    // was temporarily unavailable.
    this.timer = setInterval(() => {
      void this.reconcilePending();
    }, 30000);

    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
    }
  }

  private getStripe(): Stripe {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');

    if (!key || !key.startsWith('sk_test_')) {
      throw new ServiceUnavailableException(
        'Stripe test secret key is not configured',
      );
    }

    return new Stripe(key);
  }

  private mapStatus(status: string | null): RefundStatus {
    if (status === 'succeeded') {
      return 'refunded';
    }

    if (status === 'failed' || status === 'canceled') {
      return 'failed';
    }

    return 'pending';
  }

  private async readBooking(type: BookingType, id: string) {
    if (type === 'flight') {
      return this.flightBookings.findById(id).lean().exec();
    }

    return this.hotelBookings.findById(id).lean().exec();
  }

  private async issueRefund(type: BookingType, bookingId: string) {
    const lock = `${type}:${bookingId}`;

    if (this.running.has(lock)) {
      return;
    }

    this.running.add(lock);

    try {
      const booking = await this.readBooking(type, bookingId);

      if (
        !booking ||
        booking.status !== 'cancelled' ||
        !booking.refundAmount ||
        booking.refundAmount <= 0
      ) {
        return;
      }

      if (
        !booking.refundId &&
        booking.refundStatus !== 'pending'
      ) {
        return;
      }

      const service =
        type === 'flight' ? this.flights : this.hotels;

      // Old development-only payment IDs are not Stripe charges.
      if (!booking.paymentId?.startsWith('pi_')) {
        await service.recordRefund(
          bookingId,
          'failed',
          null,
        );
        return;
      }

      const payment = await this.payments.findOne({
        bookingType: type,
        bookingId: booking._id,
        userId: booking.userId,
        stripePaymentIntentId: booking.paymentId,
      }).exec();

      if (!payment) {
        throw new Error('Matching payment record not found');
      }

      const stripe = this.getStripe();
      const amount = Math.round(booking.refundAmount * 100);

      const intent = await stripe.paymentIntents.retrieve(
        booking.paymentId,
      );

      if (
        intent.status !== 'succeeded' ||
        intent.livemode ||
        amount > intent.amount_received ||
        intent.currency !== booking.currency.toLowerCase()
      ) {
        throw new Error('Payment is not eligible for refund');
      }

      let refund: Stripe.Refund | undefined;

      if (booking.refundId) {
        refund = await stripe.refunds.retrieve(
          booking.refundId,
        );
      } else {
        // Recover an existing refund if Stripe accepted it
        // before the application saved the refund ID.
        const existing = await stripe.refunds.list({
          payment_intent: booking.paymentId,
          limit: 100,
        });

        refund = existing.data.find(
          (r) =>
            r.metadata?.bookingId === bookingId &&
            r.metadata?.bookingType === type,
        );

        if (!refund) {
          refund = await stripe.refunds.create(
            {
              payment_intent: booking.paymentId,
              amount,
              metadata: {
                bookingId,
                bookingType: type,
                userId: String(booking.userId),
              },
            },
            {
              idempotencyKey: `refund-${type}-${bookingId}`,
            },
          );
        }
      }

      if (
        refund.amount !== amount ||
        refund.currency !== booking.currency.toLowerCase()
      ) {
        throw new Error('Refund amount or currency mismatch');
      }

      await service.recordRefund(
        bookingId,
        this.mapStatus(refund.status),
        refund.id,
      );
    } catch (error) {
      // Keep pending refunds recoverable after temporary errors.
      this.logger.error(
        `Refund processing failed for ${lock}: ${String(error)}`,
      );
    } finally {
      this.running.delete(lock);
    }
  }

  private async reconcilePending() {
    if (this.reconciling) {
      return;
    }

    if (
      !this.config.get<string>('STRIPE_SECRET_KEY')
        ?.startsWith('sk_test_')
    ) {
      return;
    }

    this.reconciling = true;

    try {
      const filter = {
  status: 'cancelled' as const,
  refundStatus: 'pending' as const,
  refundAmount: { $gt: 0 },
};

      const [flights, hotels] = await Promise.all([
        this.flightBookings.find(filter)
          .select('_id').lean().exec(),
        this.hotelBookings.find(filter)
          .select('_id').lean().exec(),
      ]);

      for (const booking of flights) {
        await this.issueRefund('flight', String(booking._id));
      }

      for (const booking of hotels) {
        await this.issueRefund('hotel', String(booking._id));
      }
    } catch (error) {
      this.logger.error(
        `Refund reconciliation failed: ${String(error)}`,
      );
    } finally {
      this.reconciling = false;
    }
  }

  /** Synchronize a refund after a verified Stripe webhook. */
  async handleRefundEvent(refundId: string) {
    const [flight, hotel] = await Promise.all([
      this.flightBookings.findOne({ refundId }).lean().exec(),
      this.hotelBookings.findOne({ refundId }).lean().exec(),
    ]);

    if (flight) {
      await this.issueRefund('flight', String(flight._id));
    } else if (hotel) {
      await this.issueRefund('hotel', String(hotel._id));
    }
  }

  /** PAY-03: retrieve a refund belonging to the current user. */
  async getOne(user: AuthUser, refundId: string) {
    const filter = {
      refundId,
      userId: user.userId,
    };

    const [flight, hotel, latePayment] = await Promise.all([
      this.flightBookings.findOne(filter).lean().exec(),
      this.hotelBookings.findOne(filter).lean().exec(),
      this.payments.findOne({
        lateRefundId: refundId,
        userId: user.userId,
      }).lean().exec(),
    ]);

    if (!flight && !hotel && !latePayment) {
      throw new NotFoundException('Refund not found');
    }

    const refund = await this.getStripe().refunds.retrieve(
      refundId,
    );

    return {
      id: refund.id,
      bookingId: String(
        flight?._id ?? hotel?._id ?? latePayment?.bookingId,
      ),
      bookingType: flight
        ? 'flight'
        : hotel
          ? 'hotel'
          : latePayment?.bookingType,
      amount: refund.amount / 100,
      currency: refund.currency.toUpperCase(),
      status: this.mapStatus(refund.status),
      createdAt: new Date(refund.created * 1000),
    };
  }
}