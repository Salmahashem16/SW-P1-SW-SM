import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import type { Airline } from '../../flights/schemas/airline.schema';
import {
  BOOKING_REFERENCE_INDEX_OPTIONS,
  BOOKING_STATUSES,
  PLATFORM_CURRENCY,
} from '../booking-status';
import type { BookingStatus } from '../booking-status';
import { REFUND_STATUSES } from './hotel-booking.schema';
import type { RefundStatus } from './hotel-booking.schema';

export type FlightBookingDocument = HydratedDocument<FlightBooking>;

/** FLT-12 (b): adult 12+, child 2-11, infant under 2. */
export const PASSENGER_TYPES = ['adult', 'child', 'infant'] as const;
export type PassengerType = (typeof PASSENGER_TYPES)[number];

/** Why a flight booking was cancelled. */
export const FLIGHT_CANCELLATION_REASONS = ['flightCancelled', 'user'] as const;
export type FlightCancellationReason =
  (typeof FLIGHT_CANCELLATION_REASONS)[number];

/**
 * One flight of the booking (FLT-12: one-way = 1 segment, round trip = 2).
 * `flightId` and `cabinClass` are read by FLT-29 (Member 3).
 */
@Schema({ _id: false })
export class FlightBookingSegment {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Flight',
    required: true,
  })
  flightId: Types.ObjectId;

  @Prop({ type: String })
  cabinClass?: string;

  /** Snapshots taken when the booking was made. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Airline' })
  airlineId?: Types.ObjectId;

  @Prop({ type: String })
  flightNumber?: string;

  @Prop({ type: Date })
  departureAt?: Date;

  @Prop({ type: Date })
  arrivalAt?: Date;

  /** Cabin fare per seat at booking time (FLT-05: later changes don't apply). */
  @Prop({ type: Number, min: 0 })
  fare?: number;

  /** Fares of all passengers on this segment (infants pay 10%). */
  @Prop({ type: Number, min: 0 })
  subtotal?: number;

  /** PAY-02 / FLT-26: cancellation policy at booking time. */
@Prop({ type: MongooseSchema.Types.Mixed, default: undefined })
cancellationPolicy?: Airline['cancellationPolicy'];

@Prop({ type: MongooseSchema.Types.Mixed, default: null })
baggagePolicy?: Airline['baggagePolicy'];
}



export const FlightBookingSegmentSchema =
  SchemaFactory.createForClass(FlightBookingSegment);

/** FLT-19 passenger details. firstName/lastName/passengerType read by FLT-29. */
@Schema({ _id: false })
export class FlightBookingPassenger {
  @Prop({ required: true, trim: true })
  firstName: string;

  @Prop({ required: true, trim: true })
  lastName: string;

  @Prop({ type: String, enum: [...PASSENGER_TYPES] })
  passengerType?: PassengerType;

  @Prop({ type: Date })
  dateOfBirth?: Date;

  @Prop({ type: String, trim: true })
  documentNumber?: string;
}

export const FlightBookingPassengerSchema =
  SchemaFactory.createForClass(FlightBookingPassenger);

/**
 * Owner: Member 5 (Bookings & Payments).
 *
 * Please keep these fields and names; ACC-17 reads them:
 *   userId, airlineId, departureAt (outbound departure, UTC),
 *   totalAmount, currency, status, bookingReference, createdAt.
 * FLT-29 (Member 3) reads segments.flightId, segments.cabinClass and
 * passengers.firstName / lastName / passengerType.
 */
@Schema({ timestamps: true })
export class FlightBooking {
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  userId: Types.ObjectId;

  /** Airline of the outbound segment. */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Airline',
    required: true,
    index: true,
  })
  airlineId: Types.ObjectId;

  /** Outbound segment's departure time in UTC. */
  @Prop({ type: Date, required: true })
  departureAt: Date;

  /** Last segment's arrival time in UTC; the booking is Completed after it. */
  @Prop({ type: Date, default: null })
  lastArrivalAt: Date | null;

  @Prop({ required: true, min: 0 })
  totalAmount: number;

  @Prop({ default: PLATFORM_CURRENCY })
  currency: string;

  @Prop({
    type: String,
    required: true,
    enum: [...BOOKING_STATUSES],
    default: 'pendingPayment',
    index: true,
  })
  status: BookingStatus;

  /** Set when the booking is Confirmed (FLT-23). */
  @Prop({ type: String, default: null })
  bookingReference: string | null;

  @Prop({ type: [FlightBookingSegmentSchema], default: undefined })
  segments?: FlightBookingSegment[];

  @Prop({ type: [FlightBookingPassengerSchema], default: undefined })
  passengers?: FlightBookingPassenger[];

  /** Seats taken on each segment: adults + children (infants sit on a lap). */
  @Prop({ type: Number, default: 0, min: 0 })
  seatCount: number;

  /** FLT-22: end of the Pending Payment hold; null once Confirmed. */
  @Prop({ type: Date, default: null, index: true })
  holdExpiresAt: Date | null;

/** PAY-02: payment is blocked until the policies are accepted. */
@Prop({ type: Date, default: null })
policiesAcceptedAt: Date | null;

  /** PAY-01: id of the verified payment (e.g. Stripe PaymentIntent). */
  @Prop({ type: String, default: null })
  paymentId: string | null;

  @Prop({ type: Date, default: null })
  confirmedAt: Date | null;

  @Prop({ type: Date, default: null })
  completedAt: Date | null;

  /** FLT-06 / FLT-26 */
  @Prop({ type: Date, default: null })
  cancelledAt: Date | null;

  @Prop({ type: String, enum: [...FLIGHT_CANCELLATION_REASONS], default: null })
  cancellationReason: FlightCancellationReason | null;

  @Prop({ type: Number, default: null })
  refundPercentage: number | null;

  @Prop({ type: Number, default: null })
  refundAmount: number | null;

  /** PAY-03: set by the payment service once the refund is issued. */
  @Prop({ type: String, enum: [...REFUND_STATUSES], default: 'none' })
  refundStatus: RefundStatus;

  @Prop({ type: String, default: null })
  refundId: string | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const FlightBookingSchema = SchemaFactory.createForClass(FlightBooking);

FlightBookingSchema.index(
  { bookingReference: 1 },
  BOOKING_REFERENCE_INDEX_OPTIONS,
);
FlightBookingSchema.index({ createdAt: -1 });
FlightBookingSchema.index({ userId: 1, departureAt: -1 });
// FLT-29, FLT-06 and seat counting look bookings up by flight.
FlightBookingSchema.index({ 'segments.flightId': 1, status: 1 });
