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
import { Airport } from '../../flights/schemas/airport.schema';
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
  QuoteFlightBookingDto,
} from './dto/flight-booking.dto';
import type { PassengerType } from '../schemas/flight-booking.schema';
import {
  assertPassengersValid,
  computeFlightCancellation,
  effectiveFlightStatus,
  flightBookingGroup,
  flightBookingGroupFilter,
  MAX_PASSENGERS,
  flightHoldExpiry,
  generateFlightBookingReference,
  isFlightHoldExpired,
  priceSegment,
  seatTakingFilter,
} from './flight-booking.rules';
import { FlightCancellationService } from './flight-cancellation.service';

type BookingDoc = FlightBooking & { _id: Types.ObjectId };
type FlightDoc = Flight & { _id: Types.ObjectId };

export interface PlaceView {
  code: string;
  name: string;
  city: string;
  country: string;
  timeZone: string;
}

/** Display details for one booked flight, looked up at read time. */
export interface SegmentInfo {
  flightStatus: string | null;
  origin: PlaceView | null;
  destination: PlaceView | null;
  airline: { name: string; code: string } | null;
}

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
    @InjectModel(Airport.name) private readonly airportModel: Model<Airport>,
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
      this.assertReturnFlight(outbound, inbound);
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

  /**
   * FLT-21: what this trip would cost, before holding any seats. Uses the
   * same flights, cabins, seat checks and fare rules as createHold(), so the
   * summary the user sees is the amount they will be charged.
   */
  async quote(dto: QuoteFlightBookingDto) {
    const now = new Date();
    const adults = dto.adults;
    const children = dto.children ?? 0;
    const infants = dto.infants ?? 0;

    if (adults + children + infants > MAX_PASSENGERS) {
      throw new BadRequestException(`A booking needs 1 to ${MAX_PASSENGERS} passengers`);
    }
    if (infants > adults) {
      throw new BadRequestException('Each infant must travel with an adult');
    }

    const outbound = await this.findBookableFlight(dto.outboundFlightId, now);
    const inbound = dto.returnFlightId
      ? await this.findBookableFlight(dto.returnFlightId, now)
      : null;
    if (inbound) {
      this.assertReturnFlight(outbound, inbound);
    }

    const types: PassengerType[] = [
      ...Array<PassengerType>(adults).fill('adult'),
      ...Array<PassengerType>(children).fill('child'),
      ...Array<PassengerType>(infants).fill('infant'),
    ];
    const seatCount = adults + children;

    const legs: { flight: FlightDoc; cabinClass: CabinClass; direction: 'outbound' | 'return' }[] = [
      { flight: outbound, cabinClass: dto.cabinClass, direction: 'outbound' },
    ];
    if (inbound) {
      legs.push({
        flight: inbound,
        cabinClass: dto.returnCabinClass ?? dto.cabinClass,
        direction: 'return',
      });
    }

    const info = await this.describeFlights(legs.map((l) => l.flight._id));
    const segments = [];
    for (const { flight, cabinClass, direction } of legs) {
      const cabin = flight.cabins.find((c) => c.cabinClass === cabinClass);
      if (!cabin) {
        throw new BadRequestException(`Flight ${flight.flightNumber} has no ${cabinClass} cabin`);
      }
      const seatsLeft = Math.max(0, cabin.capacity - (await this.seatsTaken(flight._id, cabinClass, now)));
      const airline = await this.airlineModel.findById(flight.airlineId).lean().exec();
      const route = info.get(String(flight._id));

      segments.push({
        direction,
        flightId: String(flight._id),
        flightNumber: flight.flightNumber,
        airline: route?.airline ?? null,
        origin: route?.origin ?? null,
        destination: route?.destination ?? null,
        departureAt: flight.departureAt,
        arrivalAt: flight.arrivalAt,
        cabinClass,
        fare: cabin.price,
        infantFare: toCents(cabin.price * 0.1),
        lines: [
          { passengerType: 'adult' as const, count: adults, unitPrice: cabin.price },
          { passengerType: 'child' as const, count: children, unitPrice: cabin.price },
          { passengerType: 'infant' as const, count: infants, unitPrice: toCents(cabin.price * 0.1) },
        ].filter((line) => line.count > 0),
        subtotal: priceSegment(cabin.price, types),
        seatsLeft,
        enoughSeats: seatsLeft >= seatCount,
        freeBaggageCount: cabin.freeBaggageCount ?? null,
        maxBagWeightKg: cabin.maxBagWeightKg ?? null,
        cancellationPolicy: airline?.cancellationPolicy ?? null,
        baggagePolicy: airline?.baggagePolicy ?? null,
      });
    }

    return {
      segments,
      passengers: { adults, children, infants },
      seatCount,
      totalAmount: toCents(segments.reduce((sum, s) => sum + s.subtotal, 0)),
      currency: PLATFORM_CURRENCY,
      holdMinutes: 10,
    };
  }

  /** FLT-12 (a): the return leg must fly the same route back, later. */
  private assertReturnFlight(outbound: FlightDoc, inbound: FlightDoc) {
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
    const now = new Date();
    const filter: Record<string, unknown> = {
      userId: new Types.ObjectId(user.userId),
      ...(query.group ? flightBookingGroupFilter(query.group, now) : {}),
    };
    // Upcoming trips read soonest first; history reads newest first.
    const sort: Record<string, 1 | -1> =
      query.group === 'upcoming' ? { departureAt: 1, _id: 1 } : { departureAt: -1, _id: -1 };

    const [items, total] = await Promise.all([
      this.bookingModel
        .find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<BookingDoc[]>()
        .exec(),
      this.bookingModel.countDocuments(filter).exec(),
    ]);

    const info = await this.describeFlights(
      items.flatMap((b) => (b.segments ?? []).map((s) => s.flightId)),
    );

    return {
      items: items.map((b) => this.toResponse(b, now, info)),
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  /** Booking details: the owner, or an admin (ACC-17). */
  async getOne(user: AuthUser, id: string) {
    const booking = await this.findVisible(user, id, ['admin']);
    const info = await this.describeFlights((booking.segments ?? []).map((s) => s.flightId));
    return this.toResponse(booking, new Date(), info);
  }
  /** PAY-02: retrieve the policies applicable to the booking. */
async getPolicies(user: AuthUser, id: string) {
  const booking = await this.findVisible(user, id);
  const info = await this.describeFlights((booking.segments ?? []).map((s) => s.flightId));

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
      airline: info.get(String(segment.flightId))?.airline ?? null,
      origin: info.get(String(segment.flightId))?.origin ?? null,
      destination: info.get(String(segment.flightId))?.destination ?? null,
      cabinClass: segment.cabinClass ?? null,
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

/**
 * FLT-26: the refund the user would get by cancelling now, and the
 * deadline after which cancelling is refused. Never changes anything.
 */
async cancellationPreview(user: AuthUser, id: string) {
  const booking = await this.findVisible(user, id);
  const status = effectiveFlightStatus(booking);
  const quote =
    status === 'confirmed'
      ? await this.quoteCancellation(booking, new Date())
      : null;

  return {
    bookingId: String(booking._id),
    totalAmount: booking.totalAmount,
    currency: booking.currency,
    eligible: quote?.eligible ?? false,
    reason: quote ? quote.reason : 'Only confirmed bookings can be cancelled',
    refundAmount: quote?.refundAmount ?? 0,
    refundPercentage: quote?.refundPercentage ?? 0,
    deadline: quote?.deadline ?? null,
    segments: quote?.segments ?? [],
  };
}

private async quoteCancellation(booking: BookingDoc, now: Date) {
  const segments = booking.segments ?? [];
  const flights = await this.flightModel
    .find({ _id: { $in: segments.map((s) => s.flightId) } })
    .select('departureAt status')
    .lean()
    .exec();

  return computeFlightCancellation(
    segments.map((s) => ({
      flightId: String(s.flightId),
      flightNumber: s.flightNumber ?? null,
      subtotal: s.subtotal ?? null,
      cancellationPolicy: s.cancellationPolicy ?? null,
    })),
    new Map(flights.map((f) => [String(f._id), { departureAt: f.departureAt, status: f.status }])),
    booking.totalAmount,
    now,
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

  const quote = await this.quoteCancellation(booking, now);
  if (!quote.eligible) {
    throw new ConflictException(quote.reason);
  }
  const { refundAmount, refundPercentage } = quote;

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

  /**
   * Airports, airline and live status of each flight, so bookings, tickets
   * and notifications can show a route (e.g. CAI → DXB) instead of an id.
   */
  private async describeFlights(ids: Types.ObjectId[]): Promise<Map<string, SegmentInfo>> {
    const unique = [...new Set(ids.map(String))].map((id) => new Types.ObjectId(id));
    if (unique.length === 0) return new Map();

    const flights = await this.flightModel
      .find({ _id: { $in: unique } })
      .select('departureAirportId arrivalAirportId airlineId status')
      .lean()
      .exec();
    const airportIds = [
      ...new Set(flights.flatMap((f) => [String(f.departureAirportId), String(f.arrivalAirportId)])),
    ].map((id) => new Types.ObjectId(id));
    const airlineIds = [...new Set(flights.map((f) => String(f.airlineId)))].map(
      (id) => new Types.ObjectId(id),
    );
    const [airports, airlines] = await Promise.all([
      this.airportModel.find({ _id: { $in: airportIds } }).lean().exec(),
      this.airlineModel.find({ _id: { $in: airlineIds } }).select('name code').lean().exec(),
    ]);

    const place = (id: unknown): PlaceView | null => {
      const a = airports.find((x) => String(x._id) === String(id));
      return a
        ? { code: a.code, name: a.name, city: a.city, country: a.country, timeZone: a.timeZone }
        : null;
    };

    return new Map(
      flights.map((f) => {
        const airline = airlines.find((a) => String(a._id) === String(f.airlineId));
        return [
          String(f._id),
          {
            flightStatus: f.status ?? null,
            origin: place(f.departureAirportId),
            destination: place(f.arrivalAirportId),
            airline: airline ? { name: airline.name, code: airline.code } : null,
          },
        ];
      }),
    );
  }

  private toResponse(
    booking: BookingDoc,
    now: Date = new Date(),
    info: Map<string, SegmentInfo> = new Map(),
  ) {
    return {
      id: String(booking._id),
      bookingReference: booking.bookingReference ?? null,
      status: effectiveFlightStatus(booking, now),
      group: flightBookingGroup(booking, now),
      airlineId: String(booking.airlineId),
      departureAt: booking.departureAt,
      lastArrivalAt: booking.lastArrivalAt ?? null,
      segments: (booking.segments ?? []).map((s) => ({
        ...(info.get(String(s.flightId)) ?? {
          flightStatus: null,
          origin: null,
          destination: null,
          airline: null,
        }),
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
      refundId: booking.refundId ?? null,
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
