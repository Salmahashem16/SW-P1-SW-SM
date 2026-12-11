import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { FlightsController } from './flights.controller';
import { FlightsService } from './flights.service';
import { FlightStatusJob } from './flight-status.job';
import { UploadsModule } from '../common/uploads/uploads.module';

import {
  Airline,
  AirlineSchema,
} from './schemas/airline.schema';

import {
  Airport,
  AirportSchema,
} from './schemas/airport.schema';

import {
  Flight,
  FlightSchema,
} from './schemas/flight.schema';

import {
  FlightBooking,
  FlightBookingSchema,
} from '../bookings/schemas/flight-booking.schema';

@Module({
  imports: [
    UploadsModule,
    MongooseModule.forFeature([
      {
        name: Airline.name,
        schema: AirlineSchema,
      },
      {
        name: Airport.name,
        schema: AirportSchema,
      },
      {
        name: Flight.name,
        schema: FlightSchema,
      },
      {
        name: FlightBooking.name,
        schema: FlightBookingSchema,
      },
    ]),
  ],

  controllers: [FlightsController],

  providers: [
    FlightsService,
    FlightStatusJob,
  ],

  exports: [
    MongooseModule,
    FlightsService,
  ],
})
export class FlightsModule {}