
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { UpdateFlightDto } from './dto/update-flight.dto';
import type { AuthUser } from '../auth/auth.types';
import { CreateAirlineDto } from './dto/create-airline.dto';
import { UpdateAirlineDto } from './dto/update-airline.dto';
import { CreateFlightDto } from './dto/create-flight.dto';
import { Airline } from './schemas/airline.schema';
import { Airport } from './schemas/airport.schema';
import { Flight } from './schemas/flight.schema';
import { localTimeToUtc } from './flight-time.util';
import { UpdateCancellationPolicyDto } from './dto/update-cancellation-policy.dto';
import { CreateCabinDto } from './dto/create-cabin.dto';
import { UpdateCabinDto } from './dto/update-cabin.dto';
import { UpdateBaggagePolicyDto } from './dto/update-baggage-policy.dto';
import { FlightBooking } from '../bookings/schemas/flight-booking.schema';
import { SearchFlightsDto } from './dto/search-flights.dto';
import { FlightCancellationService } from '../bookings/flight-bookings/flight-cancellation.service';
import { DomainEvents } from '../common/events/domain-events';
import { ImageStorageService } from '../common/uploads/image-storage.service';
import type { UploadedImage } from '../common/uploads/image-upload';

@Injectable()
export class FlightsService {
  constructor(
    @InjectModel(Airline.name)
    private readonly airlineModel: Model<Airline>,

    @InjectModel(Airport.name)
    private readonly airportModel: Model<Airport>,

    @InjectModel(Flight.name)
    private readonly flightModel: Model<Flight>,
    @InjectModel(FlightBooking.name)
    private readonly flightBookingModel: Model<FlightBooking>,
    private readonly flightCancellations: FlightCancellationService,
    private readonly events: DomainEvents,
    private readonly imageStorage: ImageStorageService,
  ) {}

  async getAirports() {
    return this.airportModel
      .find()
      .select('code name city country timeZone')
      .sort({ country: 1, city: 1, code: 1 })
      .lean()
      .exec();
  }

  async createAirline(dto: CreateAirlineDto) {
    const code = dto.code.trim().toUpperCase();

    const existingAirline = await this.airlineModel
      .findOne({ code })
      .exec();

    if (existingAirline) {
      throw new ConflictException(
        'Airline code already exists',
      );
    }

    try {
      return await this.airlineModel.create({
        name: dto.name.trim(),
        code,
        logo: dto.logo ?? null,
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'Airline code already exists',
        );
      }

      throw error;
    }
  }

  async getAirline(id: string) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Airline not found');
    }

    const airline = await this.airlineModel
      .findById(id)
      .lean()
      .exec();

    if (!airline) {
      throw new NotFoundException('Airline not found');
    }

    return airline;
  }

  async updateAirline(
    id: string,
    dto: UpdateAirlineDto,
    user: AuthUser,
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Airline not found');
    }

    if (
      user.role !== 'airlineModerator' ||
      user.providerType !== 'airline' ||
      user.providerId !== id
    ) {
      throw new ForbiddenException(
        'You can only update your assigned airline',
      );
    }

    const update: Record<string, string> = {};

    if (dto.name !== undefined) {
      update.name = dto.name.trim();
    }

    if (dto.code !== undefined) {
      update.code = dto.code.trim().toUpperCase();
    }

    if (dto.logo !== undefined) {
      update.logo = dto.logo;
    }

    try {
      const airline = await this.airlineModel
        .findByIdAndUpdate(
          id,
          { $set: update },
          {
            new: true,
            runValidators: true,
          },
        )
        .exec();

      if (!airline) {
        throw new NotFoundException(
          'Airline not found',
        );
      }

      return airline;
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'Airline code already exists',
        );
      }

      throw error;
    }
  }

  // FLT-01 / GEN-08: Upload or replace the airline logo.
async uploadAirlineLogo(
  id: string,
  file: UploadedImage | undefined,
  user: AuthUser,
) {
  if (!Types.ObjectId.isValid(id)) {
    throw new NotFoundException('Airline not found');
  }

  this.assertAirlineOwnership(user, id);

  await this.getAirline(id);

  if (!file) {
    throw new BadRequestException(
      'Please select a logo image',
    );
  }

  const [saved] = await this.imageStorage.saveAll([file]);

  try {
    return await this.updateAirline(
      id,
      {
        logo: saved.url,
      },
      user,
    );
  } catch (error) {
    await this.imageStorage.remove(saved.filename);
    throw error;
  }
}

// FLT-01: Remove the current airline logo.
async removeAirlineLogo(
  id: string,
  user: AuthUser,
) {
  if (!Types.ObjectId.isValid(id)) {
    throw new NotFoundException('Airline not found');
  }

  this.assertAirlineOwnership(user, id);

  const airline = await this.airlineModel
    .findByIdAndUpdate(
      id,
      {
        $set: {
          logo: null,
        },
      },
      {
        new: true,
        runValidators: true,
      },
    )
    .exec();

  if (!airline) {
    throw new NotFoundException('Airline not found');
  }

  return airline;
}

  // FLT-30: Automatically mark scheduled flights as departed.
async markDepartedFlights(
  now: Date = new Date(),
): Promise<number> {
  const result = await this.flightModel
    .updateMany(
      {
        status: 'Scheduled',
        departureAt: { $lte: now },
      },
      {
        $set: {
          status: 'Departed',
        },
      },
    )
    .exec();

  return result.modifiedCount;
}

async getMyAirlineFlights(user: AuthUser) {
  if (
    user.role !== 'airlineModerator' ||
    user.providerType !== 'airline' ||
    !user.providerId ||
    !Types.ObjectId.isValid(user.providerId)
  ) {
    throw new ForbiddenException(
      'You are not assigned to an airline',
    );
  }

  return this.flightModel
    .find({
      airlineId: user.providerId,
    })
    .sort({ departureAt: 1 })
    .lean()
    .exec();
}

async getFlightDetails(flightId: string) {
  if (!Types.ObjectId.isValid(flightId)) {
    throw new NotFoundException('Flight not found');
  }

  const flight = await this.flightModel
    .findById(flightId)
    .populate('airlineId', 'name code logo isActive')
    .populate(
      'departureAirportId',
      'code name city country timeZone',
    )
    .populate(
      'arrivalAirportId',
      'code name city country timeZone',
    )
    .lean()
    .exec();

  if (!flight) {
    throw new NotFoundException('Flight not found');
  }

  // Prevent inactive airline flights from appearing publicly.
  const airline = flight.airlineId as unknown as {
    isActive: boolean;
  };

  if (!airline || !airline.isActive) {
    throw new NotFoundException('Flight not found');
  }

  if (
    flight.status !== 'Scheduled' ||
    new Date(flight.departureAt).getTime() <= Date.now()
  ) {
    throw new NotFoundException(
      'Flight is not available for booking',
    );
  }

  return flight;
}

async searchFlights(dto: SearchFlightsDto) {
  const {
    departureAirportId,
    arrivalAirportId,
    departureDate,
    returnDate,
    cabinClass,
    minPrice,
    maxPrice,
    sortBy = 'departure',
    sortOrder = 'asc',
    page = 1,
    limit = 10,
    tripType = 'one-way',
  } = dto;

  const adults = dto.adults ?? 1;
  const children = dto.children ?? 0;
  const infants = dto.infants ?? 0;

  const passengerCount = adults + children;

  // Validate route.
  if (departureAirportId === arrivalAirportId) {
    throw new BadRequestException(
      'Departure and arrival airports must be different',
    );
  }

  // Validate passenger counts.
  if (infants > adults) {
    throw new BadRequestException(
      'Infants cannot exceed the number of adults',
    );
  }

  // Validate calendar dates, not just their format.
  const isValidDate = (value: string): boolean => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  };

  if (!isValidDate(departureDate)) {
    throw new BadRequestException(
      'Invalid departure date',
    );
  }

  if (tripType === 'round-trip') {
    if (!returnDate || !isValidDate(returnDate)) {
      throw new BadRequestException(
        'A valid return date is required for round-trip searches',
      );
    }

    if (returnDate < departureDate) {
      throw new BadRequestException(
        'Return date cannot be before departure date',
      );
    }
  } else if (returnDate !== undefined) {
    throw new BadRequestException(
      'Return date is only allowed for round-trip searches',
    );
  }

  if (
    minPrice !== undefined &&
    maxPrice !== undefined &&
    minPrice > maxPrice
  ) {
    throw new BadRequestException(
      'Minimum price cannot exceed maximum price',
    );
  }

  // Check that both airports exist.
  const airports = await Promise.all([
    this.airportModel.exists({
      _id: departureAirportId,
    }),
    this.airportModel.exists({
      _id: arrivalAirportId,
    }),
  ]);

  if (!airports[0] || !airports[1]) {
    throw new BadRequestException(
      'Departure or arrival airport does not exist',
    );
  }

  // Only flights belonging to active airlines are searchable.
  const activeAirlines = await this.airlineModel
    .find({ isActive: true })
    .select('_id')
    .lean()
    .exec();

  const activeAirlineIds = activeAirlines.map(
    (airline) => airline._id,
  );

  const searchLeg = async (
    fromAirportId: string,
    toAirportId: string,
    travelDate: string,
  ) => {
    const flights = await this.flightModel
      .find({
        departureAirportId: fromAirportId,
        arrivalAirportId: toAirportId,
        departureLocalDate: travelDate,
        departureAt: { $gt: new Date() },
        status: 'Scheduled',
        airlineId: { $in: activeAirlineIds },
      })
      .lean()
      .exec();

    // FLT-11: available seats = total - booked (Confirmed) - held (live holds).
    const now = new Date();
    const takenRows = flights.length === 0 ? [] : await this.flightBookingModel
      .aggregate<{ _id: { flightId: unknown; cabinClass: string }; seats: number }>([
        {
          $match: {
            'segments.flightId': { $in: flights.map((f) => f._id) },
            $or: [
              { status: 'confirmed' },
              { status: 'pendingPayment', holdExpiresAt: { $gt: now } },
            ],
          },
        },
        { $unwind: '$segments' },
        { $match: { 'segments.flightId': { $in: flights.map((f) => f._id) } } },
        {
          $group: {
            _id: { flightId: '$segments.flightId', cabinClass: '$segments.cabinClass' },
            seats: { $sum: '$seatCount' },
          },
        },
      ])
      .exec();
    const taken = new Map(
      takenRows.map((r) => [`${String(r._id.flightId)}:${r._id.cabinClass}`, r.seats]),
    );
    const seatsLeft = (flightId: unknown, cabin: { cabinClass: string; capacity: number }) =>
      Math.max(0, cabin.capacity - (taken.get(`${String(flightId)}:${cabin.cabinClass}`) ?? 0));

    const results = flights.flatMap((flight) => {
      const eligibleCabins = flight.cabins.filter(
        (cabin) =>
          (!cabinClass ||
            cabin.cabinClass === cabinClass) &&
          seatsLeft(flight._id, cabin) >= passengerCount &&
          (minPrice === undefined ||
            cabin.price >= minPrice) &&
          (maxPrice === undefined ||
            cabin.price <= maxPrice),
      );

      if (eligibleCabins.length === 0) {
        return [];
      }

      // Choose the cheapest eligible cabin for each flight.
      const selectedCabin = eligibleCabins.reduce(
        (cheapest, current) =>
          current.price < cheapest.price
            ? current
            : cheapest,
      );

      return [
        {
          ...flight,
          selectedCabin,
          displayedPrice: selectedCabin.price,
          currency: selectedCabin.currency,
        },
      ];
    });

    const direction = sortOrder === 'desc' ? -1 : 1;

    results.sort((a, b) => {
      if (sortBy === 'price') {
        return (
          (a.displayedPrice - b.displayedPrice) *
          direction
        );
      }

      if (sortBy === 'arrival') {
        return (
          (new Date(a.arrivalAt).getTime() -
            new Date(b.arrivalAt).getTime()) *
          direction
        );
      }

      return (
        (new Date(a.departureAt).getTime() -
          new Date(b.departureAt).getTime()) *
        direction
      );
    });

    const total = results.length;
    const totalPages = Math.ceil(total / limit);
    const skip = (page - 1) * limit;

    return {
      data: results.slice(skip, skip + limit),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  };

  const outbound = await searchLeg(
    departureAirportId,
    arrivalAirportId,
    departureDate,
  );

  if (tripType === 'one-way') {
    return {
      tripType,
      outbound,
    };
  }

  const inbound = await searchLeg(
    arrivalAirportId,
    departureAirportId,
    returnDate!,
  );

  return {
    tripType,
    outbound,
    inbound,
  };
}

  async createFlight(
    dto: CreateFlightDto,
    user: AuthUser,
  ) {
    if (
      user.role !== 'airlineModerator' ||
      user.providerType !== 'airline' ||
      !user.providerId ||
      !Types.ObjectId.isValid(user.providerId)
    ) {
      throw new ForbiddenException(
        'Only assigned airline moderators can create flights',
      );
    }

    if (
      dto.departureAirportId ===
      dto.arrivalAirportId
    ) {
      throw new BadRequestException(
        'Departure and arrival airports must be different',
      );
    }

    const airline = await this.airlineModel
      .findById(user.providerId)
      .exec();

    if (!airline || !airline.isActive) {
      throw new ForbiddenException(
        'Assigned airline is not active',
      );
    }

    const [departureAirport, arrivalAirport] =
      await Promise.all([
        this.airportModel
          .findById(dto.departureAirportId)
          .exec(),
        this.airportModel
          .findById(dto.arrivalAirportId)
          .exec(),
      ]);

    if (
      !departureAirport ||
      !arrivalAirport
    ) {
      throw new BadRequestException(
        'Both airports must exist in the reference dataset',
      );
    }

    const departureAt = localTimeToUtc(
      dto.departureLocalTime,
      departureAirport.timeZone,
    );

    const arrivalAt = localTimeToUtc(
      dto.arrivalLocalTime,
      arrivalAirport.timeZone,
    );

    if (
      departureAt.getTime() <= Date.now()
    ) {
      throw new BadRequestException(
        'Departure time must be in the future',
      );
    }

    if (
      arrivalAt.getTime() <=
      departureAt.getTime()
    ) {
      throw new BadRequestException(
        'Arrival must be after departure',
      );
    }

    const flightNumber = dto.flightNumber
      .trim()
      .toUpperCase();

    const departureLocalDate =
      dto.departureLocalTime.slice(0, 10);

    const duplicate = await this.flightModel
      .exists({
        airlineId: airline._id,
        flightNumber,
        departureLocalDate,
      })
      .exec();

    if (duplicate) {
      throw new ConflictException(
        'Flight number already exists for this airline on this date',
      );
    }

    try {
      return await this.flightModel.create({
        airlineId: airline._id,
        flightNumber,
        departureAirportId:
          departureAirport._id,
        arrivalAirportId:
          arrivalAirport._id,
        departureAt,
        arrivalAt,
        departureLocalDate,
        status: 'Scheduled',
        cabins: [],
      });
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'Flight number already exists for this airline on this date',
        );
      }

      throw error;
    }
  }

async updateFlight(
  flightId: string,
  dto: UpdateFlightDto,
  user: AuthUser,
) {
  if (!Types.ObjectId.isValid(flightId)) {
    throw new NotFoundException('Flight not found');
  }

  const flight = await this.flightModel
    .findById(flightId)
    .exec();

  if (!flight) {
    throw new NotFoundException('Flight not found');
  }

  this.assertAirlineOwnership(
    user,
    flight.airlineId.toString(),
  );

  if (flight.status !== 'Scheduled') {
    throw new BadRequestException(
      'Only Scheduled flights can be updated',
    );
  }

  if (Object.keys(dto).length === 0) {
    throw new BadRequestException(
      'At least one field must be provided',
    );
  }

  const departureAirportId =
    dto.departureAirportId ??
    flight.departureAirportId.toString();

  const arrivalAirportId =
    dto.arrivalAirportId ??
    flight.arrivalAirportId.toString();

  if (departureAirportId === arrivalAirportId) {
    throw new BadRequestException(
      'Departure and arrival airports must be different',
    );
  }

  const [departureAirport, arrivalAirport] =
    await Promise.all([
      this.airportModel.findById(departureAirportId).exec(),
      this.airportModel.findById(arrivalAirportId).exec(),
    ]);

  if (!departureAirport || !arrivalAirport) {
    throw new BadRequestException(
      'Both airports must exist in the reference dataset',
    );
  }

  // Preserve existing UTC times unless new local times are supplied.
  // If an airport changes, a new local time is required for that airport.
  if (
    dto.departureAirportId !== undefined &&
    dto.departureLocalTime === undefined
  ) {
    throw new BadRequestException(
      'Departure local time is required when changing departure airport',
    );
  }

  if (
    dto.arrivalAirportId !== undefined &&
    dto.arrivalLocalTime === undefined
  ) {
    throw new BadRequestException(
      'Arrival local time is required when changing arrival airport',
    );
  }

  const departureAt = dto.departureLocalTime
    ? localTimeToUtc(
        dto.departureLocalTime,
        departureAirport.timeZone,
      )
    : flight.departureAt;

  const arrivalAt = dto.arrivalLocalTime
    ? localTimeToUtc(
        dto.arrivalLocalTime,
        arrivalAirport.timeZone,
      )
    : flight.arrivalAt;

  if (departureAt.getTime() <= Date.now()) {
    throw new BadRequestException(
      'Departure time must be in the future',
    );
  }

  if (arrivalAt.getTime() <= departureAt.getTime()) {
    throw new BadRequestException(
      'Arrival must be after departure',
    );
  }

  const flightNumber = dto.flightNumber
    ? dto.flightNumber.trim().toUpperCase()
    : flight.flightNumber;

  const departureLocalDate = dto.departureLocalTime
    ? dto.departureLocalTime.slice(0, 10)
    : flight.departureLocalDate;

  try {
    const updated = await this.flightModel
      .findOneAndUpdate(
        {
          _id: flightId,
          status: 'Scheduled',
        },
        {
          $set: {
            flightNumber,
            departureAirportId:
              new Types.ObjectId(departureAirportId),
            arrivalAirportId:
              new Types.ObjectId(arrivalAirportId),
            departureAt,
            arrivalAt,
            departureLocalDate,
          },
        },
        {
          new: true,
          runValidators: true,
        },
      )
      .exec();

    if (!updated) {
      throw new ConflictException(
        'Flight is no longer available for updating',
      );
    }

    // FLT-05 / GEN-01: tell passengers with Confirmed bookings.
    await this.notifyScheduleChange(
      flight,
      updated,
      departureAirport,
      arrivalAirport,
    );

    return updated;
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    ) {
      throw new ConflictException(
        'Flight number already exists for this airline on this date',
      );
    }

    throw error;
  }
}

  /**
   * FLT-05: "Any time change sends an in-app notification to passengers with
   * Confirmed bookings." Times are shown in each airport's local time
   * (GEN-06). Airports can't change once a flight has bookings, so the
   * current airports are also the old ones for every booked passenger.
   */
  private async notifyScheduleChange(
    before: { departureAt: Date; arrivalAt: Date },
    after: { _id: Types.ObjectId; flightNumber: string; departureAt: Date; arrivalAt: Date },
    departureAirport: { code: string; timeZone: string },
    arrivalAirport: { code: string; timeZone: string },
  ): Promise<void> {
    const departureChanged =
      before.departureAt.getTime() !== after.departureAt.getTime();
    const arrivalChanged =
      before.arrivalAt.getTime() !== after.arrivalAt.getTime();
    if (!departureChanged && !arrivalChanged) {
      return;
    }

    const userIds: Types.ObjectId[] = await this.flightBookingModel
      .distinct('userId', {
        'segments.flightId': after._id,
        status: 'confirmed',
      })
      .exec();
    if (userIds.length === 0) {
      return;
    }

    const format = (date: Date, airport: { code: string; timeZone: string }) =>
      `${new Intl.DateTimeFormat('en-GB', {
        timeZone: airport.timeZone,
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(date)} (${airport.code} local time)`;

    void this.events.emit('flight.scheduleChanged', {
      flightId: after._id.toString(),
      flightNumber: after.flightNumber,
      userIds: userIds.map((id) => id.toString()),
      oldDeparture: format(before.departureAt, departureAirport),
      newDeparture: format(after.departureAt, departureAirport),
      oldArrival: format(before.arrivalAt, arrivalAirport),
      newArrival: format(after.arrivalAt, arrivalAirport),
    });
  }

  async addCabin(
    flightId: string,
    dto: CreateCabinDto,
    user: AuthUser,
  ) {
    if (!Types.ObjectId.isValid(flightId)) {
      throw new NotFoundException('Flight not found');
    }

    const flight = await this.flightModel
      .findById(flightId)
      .exec();

    if (!flight) {
      throw new NotFoundException('Flight not found');
    }

    this.assertAirlineOwnership(user, flight.airlineId.toString());

    if (flight.status !== 'Scheduled') {
      throw new BadRequestException(
        'Cabins can only be added to Scheduled flights',
      );
    }

    const updated = await this.flightModel
      .findOneAndUpdate(
        {
          _id: flight._id,
          status: 'Scheduled',
          cabins: {
            $not: {
              $elemMatch: {
                cabinClass: dto.cabinClass,
              },
            },
          },
        },
        {
          $push: {
            cabins: {
              cabinClass: dto.cabinClass,
              capacity: dto.capacity,
              price: dto.price,
              currency: dto.currency,
              freeBaggageCount: dto.freeBaggageCount,
              maxBagWeightKg: dto.maxBagWeightKg,
            },
          },
        },
        {
          new: true,
          runValidators: true,
        },
      )
      .exec();

    if (!updated) {
      throw new ConflictException(
        'Cabin already exists or flight is no longer Scheduled',
      );
    }

    return updated;
  }

  async updateCabin(
    flightId: string,
    cabinId: string,
    dto: UpdateCabinDto,
    user: AuthUser,
  ) {
    if (
      !Types.ObjectId.isValid(flightId) ||
      !Types.ObjectId.isValid(cabinId)
    ) {
      throw new NotFoundException('Flight or cabin not found');
    }

    const flight = await this.flightModel
      .findById(flightId)
      .exec();

    if (!flight) {
      throw new NotFoundException('Flight not found');
    }

    this.assertAirlineOwnership(user, flight.airlineId.toString());

    if (flight.status !== 'Scheduled') {
      throw new BadRequestException(
        'Only Scheduled flights can be updated',
      );
    }

    const cabin = flight.cabins.find(
      (item) =>
        String(
          (item as typeof item & { _id: Types.ObjectId })._id,
        ) === cabinId,
    );

    if (!cabin) {
      throw new NotFoundException('Cabin not found');
    }

    if (
      dto.capacity !== undefined &&
      dto.capacity < cabin.capacity
    ) {
      throw new ConflictException(
        'Capacity reductions require booked and held seat checks',
      );
    }

    const update: Record<string, number> = {};

    if (dto.capacity !== undefined) {
      update['cabins.$.capacity'] = dto.capacity;
    }

    if (dto.price !== undefined) {
      update['cabins.$.price'] = dto.price;
    }

    if (dto.freeBaggageCount !== undefined) {
      update['cabins.$.freeBaggageCount'] =
        dto.freeBaggageCount;
    }

    if (dto.maxBagWeightKg !== undefined) {
      update['cabins.$.maxBagWeightKg'] =
        dto.maxBagWeightKg;
    }

    if (Object.keys(update).length === 0) {
      throw new BadRequestException(
        'At least one field must be provided',
      );
    }

    const updated = await this.flightModel
      .findOneAndUpdate(
        {
          _id: flightId,
          status: 'Scheduled',
          cabins: {
            $elemMatch: {
              _id: new Types.ObjectId(cabinId),
              ...(dto.capacity !== undefined
                ? { capacity: { $lte: dto.capacity } }
                : {}),
            },
          },
        },
        { $set: update },
        { new: true, runValidators: true },
      )
      .exec();

    if (!updated) {
      throw new ConflictException(
        'Cabin update could not be completed',
      );
    }

    return updated;
  }

  async updateBaggagePolicy(
    airlineId: string,
    dto: UpdateBaggagePolicyDto,
    user: AuthUser,
  ) {
    if (!Types.ObjectId.isValid(airlineId)) {
      throw new NotFoundException('Airline not found');
    }

    this.assertAirlineOwnership(user, airlineId);

    const airline = await this.airlineModel
      .findByIdAndUpdate(
        airlineId,
        {
          $set: {
            baggagePolicy: {
              extraBagPrice: dto.extraBagPrice,
              maxExtraBags: dto.maxExtraBags,
            },
          },
        },
        {
          new: true,
          runValidators: true,
        },
      )
      .exec();

    if (!airline) {
      throw new NotFoundException('Airline not found');
    }

    return airline;
  }

async updateCancellationPolicy(
  airlineId: string,
  dto: UpdateCancellationPolicyDto,
  user: AuthUser,
) {
  if (!Types.ObjectId.isValid(airlineId)) {
    throw new NotFoundException('Airline not found');
  }

  // Only the moderator assigned to this airline can update its policy.
  this.assertAirlineOwnership(user, airlineId);

  const thresholds = dto.tiers.map((t) => t.daysBeforeDeparture);
  if (new Set(thresholds).size !== thresholds.length) {
    throw new BadRequestException(
      'Each cancellation tier needs a different days-before-departure value',
    );
  }

  const airline = await this.airlineModel
    .findOneAndUpdate(
      {
        _id: airlineId,
        isActive: true,
      },
      {
        $set: {
          cancellationPolicy: {
            tiers: [...dto.tiers]
              .map((t) => ({
                daysBeforeDeparture: t.daysBeforeDeparture,
                refundPercentage: t.refundPercentage,
              }))
              .sort((a, b) => b.daysBeforeDeparture - a.daysBeforeDeparture),
          },
        },
      },
      {
        new: true,
        runValidators: true,
      },
    )
    .exec();

  if (!airline) {
    throw new NotFoundException(
      'Active airline not found',
    );
  }

  return airline;
}

async cancelFlight(
  flightId: string,
  user: AuthUser,
) {
  if (!Types.ObjectId.isValid(flightId)) {
    throw new NotFoundException('Flight not found');
  }

  const flight = await this.flightModel
    .findById(flightId)
    .exec();

  if (!flight) {
    throw new NotFoundException('Flight not found');
  }

  this.assertAirlineOwnership(
    user,
    flight.airlineId.toString(),
  );

  if (flight.status === 'Cancelled') {
    throw new ConflictException(
      'Flight has already been cancelled',
    );
  }

  if (
  flight.status !== 'Scheduled' ||
  flight.departureAt.getTime() <= Date.now()
) {
  throw new BadRequestException(
    'Only future Scheduled flights can be cancelled',
  );
}

  const cancelled = await this.flightModel
    .findOneAndUpdate(
      {
        _id: flightId,
        status: 'Scheduled',
        departureAt: { $gt: new Date() },
      },
      {
        $set: {
          status: 'Cancelled',
        },
      },
      {
        new: true,
        runValidators: true,
      },
    )
    .exec();

  if (!cancelled) {
    throw new ConflictException(
      'Flight status changed during cancellation',
    );
  }

  // FLT-06: Confirmed bookings on this flight become Cancelled with a 100%
  // refund (PAY-03), pending holds are released, passengers are notified.
  const affectedBookings =
    await this.flightCancellations.cancelBookingsForFlight(cancelled._id);

  return { ...cancelled.toObject(), affectedBookings };
}

/** FLT-06: what cancelling this flight would do, shown before confirming. */
async previewFlightCancellation(
  flightId: string,
  user: AuthUser,
) {
  const flight = await this.getOwnedFlight(flightId, user);

  return {
    flightId: String(flight._id),
    flightNumber: flight.flightNumber,
    status: flight.status,
    ...(await this.flightCancellations.previewImpact(flight._id)),
  };
}

async getFlightBookings(
  flightId: string,
  user: AuthUser,
) {
  const flight = await this.getOwnedFlight(
    flightId,
    user,
  );

  const bookings = await this.flightBookingModel
    .find({
      'segments.flightId': flight._id,
    })
    .select(
      'bookingReference status totalAmount currency segments passengers createdAt',
    )
    .sort({ createdAt: -1 })
    .lean()
    .exec();

  return bookings.map((booking) => ({
    id: booking._id,
    bookingReference: booking.bookingReference,
    status: booking.status,
    totalAmount: booking.totalAmount,
    currency: booking.currency,
    createdAt: booking.createdAt,
    passengerCount: booking.passengers?.length ?? 0,
    cabinClass: booking.segments?.find(
      (segment) =>
        segment.flightId.toString() === flightId,
    )?.cabinClass,
  }));
}

async exportFlightPassengers(
  flightId: string,
  user: AuthUser,
): Promise<string> {
  const flight = await this.getOwnedFlight(
    flightId,
    user,
  );

  const bookings = await this.flightBookingModel
    .find({
      'segments.flightId': flight._id,
      status: 'confirmed',
    })
    .select('bookingReference segments passengers')
    .lean()
    .exec();

  const rows: string[][] = [
    [
      'Booking Reference',
      'First Name',
      'Last Name',
      'Passenger Type',
      'Cabin Class',
    ],
  ];

  for (const booking of bookings) {
    const segment = booking.segments?.find(
      (item) =>
        item.flightId.toString() === flightId,
    );

    for (const passenger of booking.passengers ?? []) {
      rows.push([
        booking.bookingReference ?? '',
        passenger.firstName,
        passenger.lastName,
        passenger.passengerType ?? '',
        segment?.cabinClass ?? '',
      ]);
    }
  }

  return rows
    .map((row) =>
      row.map((value) => this.escapeCsv(value)).join(','),
    )
    .join('\r\n');
}
private async getOwnedFlight(
  flightId: string,
  user: AuthUser,
) {
  if (!Types.ObjectId.isValid(flightId)) {
    throw new NotFoundException('Flight not found');
  }

  const flight = await this.flightModel
    .findById(flightId)
    .exec();

  if (!flight) {
    throw new NotFoundException('Flight not found');
  }

  this.assertAirlineOwnership(
    user,
    flight.airlineId.toString(),
  );

  return flight;
}

private escapeCsv(value: unknown): string {
  let text = String(value ?? '');

  // Prevent spreadsheet formula injection.
  if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(text)) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}
  private assertAirlineOwnership(
    user: AuthUser,
    airlineId: string,
  ): void {
    if (
      user.role !== 'airlineModerator' ||
      user.providerType !== 'airline' ||
      user.providerId !== airlineId
    ) {
      throw new ForbiddenException(
        'You can only manage your assigned airline',
      );
    }
  }

}
