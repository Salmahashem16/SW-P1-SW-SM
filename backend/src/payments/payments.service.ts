import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import Stripe from 'stripe';
import { RefundsService } from './refunds.service';
import type { AuthUser } from '../auth/auth.types';
import { PLATFORM_CURRENCY } from '../bookings/booking-status';
import type { BookingType } from '../bookings/booking-status';
import { FlightBookingsService } from '../bookings/flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../bookings/hotel-bookings/hotel-bookings.service';
import { FlightBooking } from '../bookings/schemas/flight-booking.schema';
import { HotelBooking } from '../bookings/schemas/hotel-booking.schema';
import { isDuplicateKeyError } from '../common/mongo-errors';
import { CreatePaymentDto } from './dto/create-payment.dto';
import { Payment } from './schemas/payment.schema';
import type {
  PaymentDocument,
  PaymentStatus,
} from './schemas/payment.schema';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly config: ConfigService,

    @InjectModel(Payment.name)
    private readonly paymentModel: Model<Payment>,

    @InjectModel(FlightBooking.name)
    private readonly flightBookingModel: Model<FlightBooking>,

    @InjectModel(HotelBooking.name)
    private readonly hotelBookingModel: Model<HotelBooking>,

    private readonly flights: FlightBookingsService,
    private readonly hotels: HotelBookingsService,
    private readonly refunds: RefundsService,
  ) {}

  private getStripe(): Stripe {
    const key = this.config.get<string>('STRIPE_SECRET_KEY');

    if (!key || !key.startsWith('sk_test_')) {
      throw new ServiceUnavailableException(
        'Stripe test secret key is not configured',
      );
    }

    return new Stripe(key);
  }

  /**
   * PAY-01: when a hold expires, its PaymentIntent is cancelled. Runs every
   * minute (PaymentExpiryJob). A payment that already succeeded is left alone;
   * the webhook refunds late payments (finalizeSuccessfulPayment).
   */
  async cancelExpiredIntents(now: Date = new Date()): Promise<number> {
    const due = await this.paymentModel.find({
      status: { $in: ['pending', 'processing', 'failed'] },
      holdExpiresAt: { $lte: now },
    }).exec();

    let cancelled = 0;
    for (const payment of due) {
      const booking = await this.readBooking(payment);
      if (booking && booking.status !== 'pendingPayment' && booking.status !== 'expired') {
        continue;
      }
      if (booking?.status === 'pendingPayment' && booking.holdExpiresAt && booking.holdExpiresAt > now) {
        continue;
      }
      try {
        if (payment.stripePaymentIntentId) {
          const stripe = this.getStripe();
          const intent = await stripe.paymentIntents.retrieve(payment.stripePaymentIntentId);
          if (intent.status === 'succeeded' || intent.status === 'processing') {
            continue;
          }
          if (intent.status !== 'canceled') {
            await stripe.paymentIntents.cancel(intent.id, {
              cancellation_reason: 'abandoned',
            });
          }
        }
        await this.paymentModel.updateOne(
          { _id: payment._id, status: { $in: ['pending', 'processing', 'failed'] } },
          { $set: { status: 'cancelled', failureReason: 'holdExpired' } },
        ).exec();
        cancelled += 1;
      } catch (error) {
        // Try again next minute.
        void error;
      }
    }
    return cancelled;
  }

  private getBookingService(type: BookingType) {
    return type === 'flight' ? this.flights : this.hotels;
  }

  private async findOwnedPayment(
    user: AuthUser,
    id: string,
  ): Promise<PaymentDocument> {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid payment ID');
    }

    const payment = await this.paymentModel.findOne({
      _id: new Types.ObjectId(id),
      userId: new Types.ObjectId(user.userId),
    }).exec();

    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    return payment;
  }

  /** PAY-01: create or reuse a payment for an existing booking. */
  async create(user: AuthUser, dto: CreatePaymentDto) {
    const payable = await this
      .getBookingService(dto.bookingType)
      .getPayable(user, dto.bookingId);

    const amountMinor = Math.round(payable.amount * 100);

    if (
      payable.currency.toUpperCase() !== PLATFORM_CURRENCY ||
      !Number.isSafeInteger(amountMinor) ||
      amountMinor < 50
    ) {
      throw new BadRequestException(
        'Invalid payment amount or currency',
      );
    }

    const filter = {
      bookingType: dto.bookingType,
      bookingId: new Types.ObjectId(payable.bookingId),
    };

    let payment: PaymentDocument | null;

    try {
      payment = await this.paymentModel.findOneAndUpdate(
        filter,
        {
          $setOnInsert: {
            userId: new Types.ObjectId(payable.userId),
            amount: payable.amount,
            currency: payable.currency,
            status: 'pending',
            holdExpiresAt: payable.holdExpiresAt,
          },
        },
        {
          upsert: true,
          returnDocument: 'after',
          setDefaultsOnInsert: true,
        },
      ).exec();
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }

      payment = await this.paymentModel.findOne(filter).exec();
    }

    if (!payment) {
      throw new ConflictException('Could not create payment');
    }

    if (
      String(payment.userId) !== user.userId ||
      payment.amount !== payable.amount ||
      payment.currency !== payable.currency
    ) {
      throw new ConflictException('Payment details do not match booking');
    }

    const intent = await this.getOrCreateIntent(payment);

    return this.toResponse(payment, intent.client_secret);
  }

  /** Reuse one Stripe PaymentIntent per booking. */
  private async getOrCreateIntent(payment: PaymentDocument) {
    const stripe = this.getStripe();

    if (payment.stripePaymentIntentId) {
      return stripe.paymentIntents.retrieve(
        payment.stripePaymentIntentId,
      );
    }

    const intent = await stripe.paymentIntents.create(
      {
        amount: Math.round(payment.amount * 100),
        currency: payment.currency.toLowerCase(),
        allowed_payment_method_types: ['card'],
        metadata: {
          paymentId: String(payment._id),
          bookingId: String(payment.bookingId),
          bookingType: payment.bookingType,
          userId: String(payment.userId),
        },
      },
      {
        idempotencyKey: `payment-${payment._id}`,
      },
    );

    await this.paymentModel.updateOne(
      { _id: payment._id },
      {
        $set: {
          stripePaymentIntentId: intent.id,
        },
      },
    ).exec();

    payment.stripePaymentIntentId = intent.id;

    return intent;
  }

  /** PAY-01: retrieve the current payment record. */
  async getOne(user: AuthUser, id: string) {
    const payment = await this.findOwnedPayment(user, id);
    return this.toResponse(payment);
  }

  /** PAY-01: retry an unsuccessful payment during a valid hold. */
  async retry(user: AuthUser, id: string) {
    const payment = await this.findOwnedPayment(user, id);

    await this
      .getBookingService(payment.bookingType)
      .getPayable(user, String(payment.bookingId));

    if (
      payment.status === 'succeeded' ||
      payment.status === 'cancelled'
    ) {
      throw new ConflictException('Payment cannot be retried');
    }

    const intent = await this.getOrCreateIntent(payment);

    if (
      ![
        'requires_payment_method',
        'requires_confirmation',
        'requires_action',
      ].includes(intent.status)
    ) {
      throw new ConflictException(
        `Payment cannot be retried: ${intent.status}`,
      );
    }

    await this.paymentModel.updateOne(
      {
        _id: payment._id,
        status: { $nin: ['succeeded', 'cancelled'] },
      },
      {
        $inc: { retryCount: 1 },
      },
    ).exec();

    const updated = await this.paymentModel
      .findById(payment._id)
      .exec();

    return this.toResponse(
      updated ?? payment,
      intent.client_secret,
    );
  }

  /** PAY-01: verify Stripe's signature before processing events. */
  async handleWebhook(rawBody: Buffer, signature: string) {
    const stripe = this.getStripe();

    const secret = this.config.get<string>(
      'STRIPE_WEBHOOK_SECRET',
    );

    if (!secret) {
      throw new ServiceUnavailableException(
        'Stripe webhook secret is not configured',
      );
    }

    let event: Stripe.Event;

    try {
      event = stripe.webhooks.constructEvent(
        rawBody,
        signature,
        secret,
      );
    } catch {
      throw new BadRequestException(
        'Invalid Stripe webhook signature',
      );
    }

    if (event.livemode) {
      throw new BadRequestException('Live payments are not supported');
    }

    switch (event.type) {
  case 'payment_intent.succeeded':
  case 'payment_intent.payment_failed':
  case 'payment_intent.canceled': {
    const eventIntent =
      event.data.object as Stripe.PaymentIntent;

    const intent = await stripe.paymentIntents.retrieve(
      eventIntent.id,
    );

    await this.processPaymentIntent(intent);
    break;
  }

  case 'refund.created':
  case 'refund.updated':
  case 'refund.failed': {
    const refund = event.data.object as Stripe.Refund;

    await this.refunds.handleRefundEvent(refund.id);
    break;
  }
}

    return { received: true };
  }

  private async processPaymentIntent(intent: Stripe.PaymentIntent) {
    const payment = await this.paymentModel.findOne({
      stripePaymentIntentId: intent.id,
    }).exec();

    if (!payment) {
      // Ignore Stripe test events unrelated to this application.
      return;
    }

    if (
      intent.metadata.paymentId !== String(payment._id) ||
      intent.metadata.bookingId !== String(payment.bookingId) ||
      intent.metadata.bookingType !== payment.bookingType ||
      intent.metadata.userId !== String(payment.userId) ||
      intent.amount !== Math.round(payment.amount * 100) ||
      intent.currency !== payment.currency.toLowerCase()
    ) {
      throw new ConflictException('Stripe payment details do not match');
    }

    if (intent.status === 'succeeded') {
      if (intent.amount_received !== intent.amount) {
        throw new ConflictException('Incorrect received payment amount');
      }

      if (payment.verifiedAt) {
        return;
      }

      await this.finalizeSuccessfulPayment(payment, intent);
      return;
    }

    let status: PaymentStatus = 'pending';

    if (intent.status === 'canceled') {
      status = 'cancelled';
    } else if (intent.status === 'processing') {
      status = 'processing';
    } else if (intent.last_payment_error) {
      status = 'failed';
    }

    await this.paymentModel.updateOne(
      {
        _id: payment._id,
        status: { $nin: ['succeeded', 'cancelled'] },
      },
      {
        $set: {
          status,
          failureReason:
            intent.last_payment_error?.code ?? null,
        },
      },
    ).exec();
  }

  private async readBooking(payment: PaymentDocument) {
    if (payment.bookingType === 'flight') {
      return this.flightBookingModel
        .findById(payment.bookingId)
        .lean()
        .exec();
    }

    return this.hotelBookingModel
      .findById(payment.bookingId)
      .lean()
      .exec();
  }

  /** Confirm the booking only after verified Stripe success. */
  private async finalizeSuccessfulPayment(
    payment: PaymentDocument,
    intent: Stripe.PaymentIntent,
  ) {
    const service = this.getBookingService(payment.bookingType);

    let booking = await this.readBooking(payment);

    if (
      booking?.status === 'pendingPayment' &&
      booking.holdExpiresAt &&
      booking.holdExpiresAt > new Date()
    ) {
      try {
        await service.confirmPayment(
          String(payment.bookingId),
          intent.id,
        );
      } catch (error) {
        if (!(error instanceof ConflictException)) {
          throw error;
        }
      }

      booking = await this.readBooking(payment);
    }

    if (booking?.paymentId === intent.id) {
      await this.paymentModel.updateOne(
        { _id: payment._id },
        {
          $set: {
            status: 'succeeded',
            verifiedAt: new Date(),
            bookingOutcome: 'booked',
            failureReason: null,
          },
        },
      ).exec();

      return;
    }

    if (
      booking?.status === 'pendingPayment' &&
      booking.holdExpiresAt &&
      booking.holdExpiresAt > new Date()
    ) {
      // Temporary confirmation failure. Let Stripe retry the webhook.
      throw new ConflictException('Booking confirmation must be retried');
    }

    // Payment arrived too late or could not be applied to the booking.
    // Return the customer's money rather than keeping the charge.
    const refund = await this.getStripe().refunds.create(
      {
        payment_intent: intent.id,
        metadata: {
          paymentId: String(payment._id),
          bookingId: String(payment.bookingId),
          reason: 'bookingUnavailable',
        },
      },
      {
        idempotencyKey: `late-refund-${payment._id}`,
      },
    );

    await this.paymentModel.updateOne(
      { _id: payment._id },
      {
        $set: {
          status: 'succeeded',
          bookingOutcome: 'refundRequired',
          lateRefundId: refund.id,
          verifiedAt: new Date(),
        },
      },
    ).exec();
  }

  private toResponse(
    payment: PaymentDocument,
    clientSecret?: string | null,
  ) {
    return {
      id: String(payment._id),
      bookingId: String(payment.bookingId),
      bookingType: payment.bookingType,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      stripePaymentIntentId: payment.stripePaymentIntentId,
      retryCount: payment.retryCount,
      failureReason: payment.failureReason,
      verifiedAt: payment.verifiedAt,
      holdExpiresAt: payment.holdExpiresAt,
      bookingOutcome: payment.bookingOutcome,
      lateRefundId: payment.lateRefundId,
      ...(clientSecret !== undefined ? { clientSecret } : {}),
    };
  }
}