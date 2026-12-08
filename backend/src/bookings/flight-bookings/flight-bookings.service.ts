import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import type { AuthUser } from '../../auth/auth.types';
import { assertOwnerOrRole } from '../../auth/ownership';
import { DomainEvents } from '../../common/events/domain-events';
import { isDuplicateKeyError } from '../../common/mongo-errors';
import { Airline } from '../../flights/schemas/airline.schema';
import { Flight } from '../../flights/schemas/flight.schema';
import type { CabinClass } from '../../flights/schemas/flight.schema';
import { toObjectId } from '../../hotels/hotel-access';
import { PLATFORM_CURRENCY } from '../booking-status';
import { toCents } from '../hotel-bookings/hotel-booking.rules';
import { FlightBooking } from '../schemas/flight-booking.schema';
import type { RefundStatus } from '../schemas/hotel-booking.schema';
import {
  CreateFlightBookingDto,
  ListMyFlightBookingsQueryDto,
} from './dto/flight-booking.dto';
import {
  assertPassengersValid,
  effectiveFlightStatus,
  flightHoldExpiry,
  generateFlightBookingReference,
  isFlightHoldExpired,
  priceSegment,
  seatTakingFilter,
} from './flight-booking.rules';
import { FlightCancellationService } from './flight-cancellation.service';

type BookingDoc = FlightBooking & { _id: Types.ObjectId };
type FlightDoc = Flight & { _id: Types.ObjectId };

/**
 * Flight bookings (Member 5): FLT-22 holds with segments and passengers,
 * FLT-23 confirmation, FLT-25 my bookings, and the GEN-11 lifecycle.
 * FLT-06 (airline cancels a flight) is in FlightCancellationService.
 */
@Injectable()
export class FlightBookingsService {
  constructor(
    @InjectModel(FlightBooking.name)
    private readonly bookingModel: Model<FlightBooking>,
    @InjectModel(Flight.name) private readonly flightModel: Model<Flight>,
    @InjectModel(Airline.name) private readonly airlineModel: Model<Airline>,
    private readonly cancellations: FlightCancellationService,
    private readonly events: DomainEvents,
  ) {}

  /**
   * FLT-22: hold seats for 10 minutes as one Pending Payment booking with a
   * segment per flight (FLT-12 round trip = 2) and every passenger's details
   * (FLT-19). Seats are only taken if enough remain in each chosen cabin.
   */
  async createHold(user: AuthUser, dto: CreateFlightBookingDto) {
    const now = new Date();
    const outbound = await this.findBookableFlight(dto.outboundFlightId, now);
    const inbound = dto.returnFlightId
      ? await this.findBookableFlight(dto.returnFlightId, now)
      : null;

    if (inbound) {
      if (String(inbound._id) === String(outbound._id)) {
        throw new BadRequestException('The return flight must be a different flight');
      }
      if (
        String(inbound.departureAirportId) !== String(outbound.arrivalAirportId) ||
        String(inbound.arrivalAirportId) !== String(outbound.departureAirportId)
      ) {
        throw new BadRequestException(
          'The return flight must fly back from the outbound arrival airport to the outbound departure airport',
        );
      }
      if (inbound.departureAt <= outbound.arrivalAt) {
        throw new BadRequestException('The return flight must depart after the outbound flight arrives');
      }
    }

    const passengers = dto.passengers.map((p) => ({
      firstName: p.firstName.trim(),
      lastName: p.lastName.trim(),
      passengerType: p.passengerType,
      dateOfBirth: parseDay(p.dateOfBirth),
      documentNumber: p.documentNumber.trim(),
    }));
    const seatCount = assertPassengersValid(passengers, outbound.departureAt);
    const types = passengers.map((p) => p.passengerType);

    const legs: { flight: FlightDoc; cabinClass: CabinClass }[] = [
      { flight: outbound, cabinClass: dto.cabinClass },
    ];
    if (inbound) {
      legs.push({ flight: inbound, cabinClass: dto.returnCabinClass ?? dto.cabinClass });
    }

    const segments = [];
    for (const { flight, cabinClass } of legs) {
      const cabin = flight.cabins.find((c) => c.cabinClass === cabinClass);
      if (!cabin) {
        throw new BadRequestException(`Flight ${flight.flightNumber} has no ${cabinClass} cabin`);
      }
      const taken = await this.seatsTaken(flight._id, cabinClass, now);
      if (cabin.capacity - taken < seatCount) {
        throw new ConflictException(
          `Not enough ${cabinClass} seats left on flight ${flight.flightNumber}`,
        );
      }
      const airline = await this.airlineModel
          .findById(flight.airlineId)
          .lean()
          .exec();

      if (!airline || !airline.cancellationPolicy) {
        throw new ConflictException(
          `Cancellation policy is unavailable for flight ${flight.flightNumber}`,
        );
      }
      segments.push({
        flightId: flight._id,
        cabinClass,
        airlineId: flight.airlineId,
        flightNumber: flight.flightNumber,
        departureAt: flight.departureAt,
        arrivalAt: flight.arrivalAt,
        fare: cabin.price,
        subtotal: priceSegment(cabin.price, types),
        cancellationPolicy: airline.cancellationPolicy,
        baggagePolicy: airline.baggagePolicy,
      });
    }

    const booking = await this.bookingModel.create({
      userId: new Types.ObjectId(user.userId),
      airlineId: outbound.airlineId,
      departureAt: outbound.departureAt,
      lastArrivalAt: (inbound ?? outbound).arrivalAt,
      segments,
      passengers,
      seatCount,
      totalAmount: toCents(segments.reduce((sum, s) => sum + s.subtotal, 0)),
      currency: PLATFORM_CURRENCY,
      status: 'pendingPayment',
      holdExpiresAt: flightHoldExpiry(now),
    });

    // Write, then verify: if parallel holds overbooked a cabin, or the flight
    // was cancelled meanwhile, give the seats back. Racing requests may both
    // lose, but never both win.
    await this.releaseIfRaced(booking._id, legs, now);

    return this.toResponse(booking.toObject() as BookingDoc);
  }

  private async releaseIfRaced(
    bookingId: Types.ObjectId,
    legs: { flight: FlightDoc; cabinClass: CabinClass }[],
    now: Date,
  ) {
    for (const { flight, cabinClass } of legs) {
      const [fresh, taken] = await Promise.all([
        this.flightModel.findById(flight._id).lean<FlightDoc>().exec(),
        this.seatsTaken(flight._id, cabinClass, now),
      ]);
      const capacity = fresh?.cabins.find((c) => c.cabinClass === cabinClass)?.capacity ?? 0;
      if (!fresh || fresh.status !== 'Scheduled' || taken > capacity) {
        await this.bookingModel.deleteOne({ _id: bookingId }).exec();
        throw new ConflictException(
          'These seats were just taken or the flight changed. Please search again.',
        );
      }
    }
  }

  /** Seats on this flight + cabin taken by Confirmed bookings and live holds. */
  async seatsTaken(flightId: Types.ObjectId, cabinClass: string, now: Date = new Date()): Promise<number> {
    const [row] = await this.bookingModel
      .aggregate<{ seats: number }>([
        { $match: seatTakingFilter(flightId, cabinClass, now) },
        { $group: { _id: null, seats: { $sum: '$seatCount' } } },
      ])
      .exec();
    return row?.seats ?? 0;
  }

  /** FLT-25: the user's flight bookings, newest departure first. */
  async listMine(user: AuthUser, query: ListMyFlightBookingsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const filter = { userId: new Types.ObjectId(user.userId) };

    const [items, total] = await Promise.all([
      this.bookingModel
        .find(filter)
        .sort({ departureAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<BookingDoc[]>()
        .exec(),
      this.bookingModel.countDocuments(filter).exec(),
    ]);

    return {
      items: items.map((b) => this.toResponse(b)),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  /** Booking details: the owner, or an admin (ACC-17). */
  async getOne(user: AuthUser, id: string) {
    return this.toResponse(await this.findVisible(user, id, ['admin']));
  }
  /** PAY-02: retrieve the policies applicable to the booking. */
async getPolicies(user: AuthUser, id: string) {
  const booking = await this.findVisible(user, id);

  return {
    bookingId: String(booking._id),
    bookingType: 'flight' as const,
    totalAmount: booking.totalAmount,
    currency: booking.currency,
    policiesAcceptedAt: booking.policiesAcceptedAt ?? null,
    segments: (booking.segments ?? []).map((segment) => ({
      flightId: String(segment.flightId),
      flightNumber: segment.flightNumber ?? null,
      airlineId: segment.airlineId
        ? String(segment.airlineId)
        : null,
      departureAt: segment.departureAt ?? null,
      cancellationPolicy: segment.cancellationPolicy ?? null,
      baggagePolicy: segment.baggagePolicy ?? null,
    })),
  };
}

/** PAY-02: store policy acceptance with a timestamp. */
async acceptPolicies(user: AuthUser, id: string) {
  const booking = await this.findVisible(user, id);
  const now = new Date();

  if (
    booking.status !== 'pendingPayment' ||
    isFlightHoldExpired(booking)
  ) {
    throw new ConflictException(
      'Booking is no longer awaiting payment',
    );
  }

  if (
    !booking.segments?.length ||
    booking.segments.some((s) => !s.cancellationPolicy)
  ) {
    throw new ConflictException(
      'Booking policies are unavailable. Please book again.',
    );
  }

  const updated = await this.bookingModel
    .findOneAndUpdate(
      {
        _id: booking._id,
        status: 'pendingPayment',
        holdExpiresAt: { $gt: now },
      },
      [
        {
          $set: {
            policiesAcceptedAt: {
              $ifNull: ['$policiesAcceptedAt', now],
            },
          },
        },
      ],
      {
        returnDocument: 'after',
        updatePipeline: true,
      },
    )
    .lean<BookingDoc>()
    .exec();

  if (!updated) {
    throw new ConflictException(
      'Booking is no longer awaiting payment',
    );
  }

  return {
    bookingId: String(updated._id),
    policiesAcceptedAt: updated.policiesAcceptedAt,
  };
}

  /** For the payment service (PAY-01): what to charge. */
  async getPayable(user: AuthUser, id: string) {
  const booking = await this.findVisible(user, id);

  if (booking.status !== 'pendingPayment' || isFlightHoldExpired(booking)) {
    throw new ConflictException(
      isFlightHoldExpired(booking) || booking.status === 'expired'
        ? 'The hold on these seats has expired. Please book again.'
        : `Booking is ${booking.status}, not awaiting payment`,
    );
  }

  if (!booking.policiesAcceptedAt) {
    throw new BadRequestException(
      'Accept the flight policies before paying',
    );
  }

  return {
    bookingId: String(booking._id),
    bookingType: 'flight' as const,
    userId: String(booking.userId),
    amount: booking.totalAmount,
    currency: booking.currency,
    holdExpiresAt: booking.holdExpiresAt,
  };
}

  /**
   * FLT-23: called after the payment is verified. The held seats become
   * booked seats and the booking gets a unique reference.
   */
  async confirmPayment(bookingId: string, paymentId: string) {
    const id = toObjectId(bookingId, 'Booking');
    const now = new Date();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const confirmed = await this.bookingModel
          .findOneAndUpdate(
            {
              _id: id,
              status: 'pendingPayment',
              holdExpiresAt: { $gt: now },
              policiesAcceptedAt: { $ne: null },
            },
            {
              $set: {
                status: 'confirmed',
                bookingReference: generateFlightBookingReference(),
                paymentId,
                confirmedAt: now,
                holdExpiresAt: null,
              },
            },
            { returnDocument: 'after' },
          )
          .lean<BookingDoc>()
          .exec();

        if (!confirmed) {
          return this.explainNotConfirmable(id, paymentId);
        }

        // FLT-06 race: if a flight was cancelled while this payment went
        // through, apply the cancellation (100% refund) to this booking too.
        const flightIds = (confirmed.segments ?? []).map((s) => s.flightId);
        const cancelledFlights = await this.flightModel
          .find({ _id: { $in: flightIds }, status: 'Cancelled' })
          .select('_id')
          .lean<{ _id: Types.ObjectId }[]>()
          .exec();
        for (const flight of cancelledFlights) {
          await this.cancellations.cancelBookingsForFlight(flight._id, now);
        }
        if (cancelledFlights.length > 0) {
          const after = await this.bookingModel.findById(id).lean<BookingDoc>().exec();
          return this.toResponse(after!);
        }

        void this.events.emit('flightBooking.confirmed', {
          bookingId: String(confirmed._id),
          userId: String(confirmed.userId),
          airlineId: String(confirmed.airlineId),
          bookingReference: confirmed.bookingReference!,
          flightNumbers: (confirmed.segments ?? []).map((s) => s.flightNumber ?? ''),
          departureAt: confirmed.departureAt.toISOString(),
          passengerCount: confirmed.passengers?.length ?? 0,
          totalAmount: confirmed.totalAmount,
          currency: confirmed.currency,
        });

        return this.toResponse(confirmed);
      } catch (error) {
        if (!isDuplicateKeyError(error)) {
          throw error;
        }
      }
    }

    throw new ConflictException('Could not generate a booking reference, please retry');
  }

  private async explainNotConfirmable(id: Types.ObjectId, paymentId: string) {
    const booking = await this.bookingModel.findById(id).lean<BookingDoc>().exec();
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    if (booking.status === 'confirmed' && booking.paymentId === paymentId) {
      return this.toResponse(booking);
    }
    throw new ConflictException(
      isFlightHoldExpired(booking) || booking.status === 'expired'
        ? 'The hold on these seats has expired'
        : `Booking is ${booking.status} and cannot be confirmed`,
    );
  }

/** FLT-26: customer cancels a confirmed flight booking. */
async cancel(user: AuthUser, id: string) {
  const booking = await this.findVisible(user, id);
  const now = new Date();

  if (booking.status !== 'confirmed') {
    throw new ConflictException(
      'Only confirmed bookings can be cancelled',
    );
  }

  if (!booking.segments?.length) {
    throw new ConflictException(
      'Booking segments are unavailable',
    );
  }

  const flights = await this.flightModel
    .find({
      _id: {
        $in: booking.segments.map((s) => s.flightId),
      },
    })
    .lean()
    .exec();

  let refundAmount = 0;

  for (const segment of booking.segments) {
    const policy = segment.cancellationPolicy;

    const flight = flights.find(
      (f) => String(f._id) === String(segment.flightId),
    );

    if (!policy || !flight || segment.subtotal == null) {
      throw new ConflictException(
        'Cancellation policy or flight details unavailable',
      );
    }

    if (flight.status !== 'Scheduled') {
      throw new ConflictException(
        'Flight is no longer eligible for customer cancellation',
      );
    }

    const hoursBeforeDeparture =
      (flight.departureAt.getTime() - now.getTime()) /
      (1000 * 60 * 60);

    if (
      hoursBeforeDeparture <= 0 ||
      hoursBeforeDeparture < policy.cancellationDeadlineHours
    ) {
      throw new ConflictException(
        'The cancellation deadline has passed',
      );
    }

    refundAmount +=
      segment.subtotal * (policy.refundPercentage / 100);
  }

  refundAmount = Math.min(
    booking.totalAmount,
    Math.round(refundAmount * 100) / 100,
  );

  const refundPercentage =
    booking.totalAmount > 0
      ? Math.round(
          (refundAmount / booking.totalAmount) * 10000,
        ) / 100
      : 0;

  const cancelled = await this.bookingModel
    .findOneAndUpdate(
      {
        _id: booking._id,
        status: 'confirmed',
      },
      {
        $set: {
          status: 'cancelled',
          cancelledAt: now,
          cancellationReason: 'user',
          refundPercentage,
          refundAmount,
          refundStatus: refundAmount > 0 ? 'pending' : 'none',
        },
      },
      {
        returnDocument: 'after',
      },
    )
    .lean<BookingDoc>()
    .exec();

  if (!cancelled) {
    throw new ConflictException(
      'Booking is no longer eligible for cancellation',
    );
  }

  void this.events.emit('flightBooking.cancelled', {
    bookingId: String(cancelled._id),
    userId: String(cancelled.userId),
    airlineId: String(cancelled.airlineId),
    flightId: cancelled.segments?.[0]
      ? String(cancelled.segments[0].flightId)
      : null,
    flightNumber:
      cancelled.segments?.[0]?.flightNumber ?? null,
    bookingReference: cancelled.bookingReference,
    paymentId: cancelled.paymentId,
    reason: 'user',
    refundAmount,
    currency: cancelled.currency,
  });

  return this.toResponse(cancelled);
}

  /** PAY-03: the payment service reports the refund outcome. */
  async recordRefund(bookingId: string, status: RefundStatus, refundId: string | null) {
    const before = await this.bookingModel
      .findOneAndUpdate(
        { _id: toObjectId(bookingId, 'Booking'), status: 'cancelled' },
        { $set: { refundStatus: status, refundId } },
        // 'before', so a repeated report of the same refund notifies only once.
        { returnDocument: 'before' },
      )
      .lean<BookingDoc>()
      .exec();
    if (!before) {
      throw new NotFoundException('Cancelled booking not found');
    }
    const updated = { ...before, refundStatus: status, refundId };

    // GEN-01: tell the user once the money has actually been refunded.
    if (status === 'refunded' && before.refundStatus !== 'refunded') {
      void this.events.emit('booking.refunded', {
        bookingType: 'flight',
        bookingId: String(before._id),
        userId: String(before.userId),
        bookingReference: before.bookingReference,
        amount: before.refundAmount ?? 0,
        currency: before.currency,
      });
    }

    return this.toResponse(updated);
  }

  /** GEN-11 / FLT-22: holds past their expiry become Expired. */
  async expireHolds(now: Date = new Date()): Promise<number> {
    const result = await this.bookingModel
      .updateMany(
        { status: 'pendingPayment', holdExpiresAt: { $lte: now } },
        { $set: { status: 'expired' } },
      )
      .exec();
    return result.modifiedCount;
  }

  /** GEN-11: Confirmed bookings become Completed after the last arrival. */
  async completeTrips(now: Date = new Date()): Promise<number> {
    const result = await this.bookingModel
      .updateMany(
        { status: 'confirmed', lastArrivalAt: { $lte: now } },
        { $set: { status: 'completed', completedAt: now } },
      )
      .exec();
    return result.modifiedCount;
  }

  // --- helpers ---

  /** FLT-30: only Scheduled, future flights of active airlines are bookable. */
  private async findBookableFlight(id: string, now: Date): Promise<FlightDoc> {
    const flight = await this.flightModel
      .findById(toObjectId(id, 'Flight'))
      .lean<FlightDoc>()
      .exec();
    if (!flight) {
      throw new NotFoundException('Flight not found');
    }
    if (flight.status !== 'Scheduled' || flight.departureAt <= now) {
      throw new BadRequestException(`Flight ${flight.flightNumber} is not open for booking`);
    }
    const airline = await this.airlineModel
      .findOne({ _id: flight.airlineId, isActive: true })
      .select('_id')
      .lean()
      .exec();
    if (!airline) {
      throw new BadRequestException(`Flight ${flight.flightNumber} is not open for booking`);
    }
    return flight;
  }

  /** ACC-11: other users' bookings look like they don't exist. */
  private async findVisible(
    user: AuthUser,
    id: string,
    extraRoles: AuthUser['role'][] = [],
  ): Promise<BookingDoc> {
    const booking = await this.bookingModel
      .findById(toObjectId(id, 'Booking'))
      .lean<BookingDoc>()
      .exec();
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }
    assertOwnerOrRole(user, booking.userId, extraRoles, 'Booking not found');
    return booking;
  }

  private toResponse(booking: BookingDoc, now: Date = new Date()) {
    return {
      id: String(booking._id),
      bookingReference: booking.bookingReference ?? null,
      status: effectiveFlightStatus(booking, now),
      airlineId: String(booking.airlineId),
      departureAt: booking.departureAt,
      segments: (booking.segments ?? []).map((s) => ({
        flightId: String(s.flightId),
        cabinClass: s.cabinClass ?? null,
        airlineId: s.airlineId ? String(s.airlineId) : null,
        flightNumber: s.flightNumber ?? null,
        departureAt: s.departureAt ?? null,
        arrivalAt: s.arrivalAt ?? null,
        fare: s.fare ?? null,
        subtotal: s.subtotal ?? null,
      })),
      passengers: (booking.passengers ?? []).map((p) => ({
        firstName: p.firstName,
        lastName: p.lastName,
        passengerType: p.passengerType ?? null,
        dateOfBirth: p.dateOfBirth ? p.dateOfBirth.toISOString().slice(0, 10) : null,
        documentNumber: p.documentNumber ?? null,
      })),
      seatCount: booking.seatCount ?? 0,
      totalAmount: booking.totalAmount,
      currency: booking.currency,
      holdExpiresAt: booking.status === 'pendingPayment' ? booking.holdExpiresAt : null,
      policiesAcceptedAt: booking.policiesAcceptedAt ?? null,
      paymentId: booking.paymentId ?? null,
      confirmedAt: booking.confirmedAt ?? null,
      cancelledAt: booking.cancelledAt ?? null,
      cancellationReason: booking.cancellationReason ?? null,
      refundPercentage: booking.refundPercentage ?? null,
      refundAmount: booking.refundAmount ?? null,
      refundStatus: booking.refundStatus ?? 'none',
      createdAt: booking.createdAt,
    };
  }
}

function parseDay(day: string): Date {
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
    throw new BadRequestException(`${day} is not a valid date`);
  }
  return date;
}
