import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

import {
  BOOKING_TYPES,
  PLATFORM_CURRENCY,
} from '../../bookings/booking-status';

import type { BookingType } from '../../bookings/booking-status';

export const PAYMENT_STATUSES = [
  'pending',
  'processing',
  'succeeded',
  'failed',
  'cancelled',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export type PaymentDocument = HydratedDocument<Payment>;

@Schema({ timestamps: true })
export class Payment {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  userId: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    required: true,
  })
  bookingId: Types.ObjectId;

  @Prop({
    type: String,
    enum: [...BOOKING_TYPES],
    required: true,
  })
  bookingType: BookingType;

  @Prop({ type: Number, required: true, min: 0 })
  amount: number;

  @Prop({ type: String, default: PLATFORM_CURRENCY })
  currency: string;

  @Prop({
    type: String,
    enum: [...PAYMENT_STATUSES],
    default: 'pending',
  })
  status: PaymentStatus;

  @Prop({ type: String, default: null })
  stripePaymentIntentId: string | null;

  @Prop({ type: Date, default: null })
  verifiedAt: Date | null;

  @Prop({ type: String, default: null })
  failureReason: string | null;

  @Prop({ type: Date, default: null })
  holdExpiresAt: Date | null;

  @Prop({ type: Number, default: 0 })
  retryCount: number;

  @Prop({
  type: String,
  enum: ['pending', 'booked', 'refundRequired'],
  default: 'pending',
  })
bookingOutcome: 'pending' | 'booked' | 'refundRequired';

@Prop({ type: String, default: null })
lateRefundId: string | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);

PaymentSchema.index(
  { bookingType: 1, bookingId: 1 },
  { unique: true },
);

PaymentSchema.index(
  { stripePaymentIntentId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      stripePaymentIntentId: { $type: 'string' },
    },
  },
);